const memoryCatalogCache = new Map();
const CACHE_TTL_MS = 60_000;
const REQUEST_TIMEOUT_MS = 10_000;

export const MELEDATA_BASE_URL = 'https://api.meledata.ng/api/v1/developer';
export const AGENT_PROFIT_MARGIN_RATE = 0.45; // 45% default profit margin for Agents; 0% on airtime
export const DATA_PROFIT_MARGIN_RATE = AGENT_PROFIT_MARGIN_RATE;

export const DATA_BUNDLE_TYPES_BY_NETWORK = {
  mtn: ['sme', 'sme2', 'cg', 'gifting', 'hot', 'social'],
  glo: ['cg', 'sme', 'gifting', 'share'],
  '9mobile': ['cg', 'sme', 'gifting'],
  airtel: ['sme', 'cg', 'gifting', 'hot', 'social'],
};

export const DATA_TYPE_LABELS = {
  all: 'All Data',
  data: 'Data Bundle',
  sme: 'SME',
  sme2: 'SME2 (Always On)',
  cg: 'Corporate Gifting (CG)',
  gifting: 'Gifting',
  share: 'Data Share',
  hot: 'Hot Deals',
  social: 'Social Plans',
};

export const MELE_DATA_ROUTES = {
  catalog: '/developer/data/plans',
  plansAlias: '/developer/plans',
  purchase: '/developer/data',
  purchaseAlias: '/developer/data/purchase',
  airtime: '/developer/topup',
  airtimeAlias: '/developer/airtime/purchase',
  status: '/developer/data/status',
  airtimeStatus: '/developer/airtime/status',
  transactionStatus: '/developer/transaction/status',
  wallet: '/developer/user',
  walletAlias: '/developer/wallet',
  webhook: '/developer/webhook/config',
};

const NETWORK_CONFIG = {
  mtn: { code: 'MTN', numericId: 1, supportedTypes: DATA_BUNDLE_TYPES_BY_NETWORK.mtn },
  glo: { code: 'GLO', numericId: 2, supportedTypes: DATA_BUNDLE_TYPES_BY_NETWORK.glo },
  '9mobile': { code: '9MOBILE', numericId: 3, supportedTypes: DATA_BUNDLE_TYPES_BY_NETWORK['9mobile'] },
  airtel: { code: 'AIRTEL', numericId: 4, supportedTypes: DATA_BUNDLE_TYPES_BY_NETWORK.airtel },
};

let schemaReadyPromise = null;

export function toMoneyNumber(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Number(num.toFixed(2));
}

export function resolveProfitMarginRate(marginOrEnv) {
  const rawValue =
    marginOrEnv && typeof marginOrEnv === 'object'
      ? (marginOrEnv.AGENT_DATA_MARGIN_RATE ?? marginOrEnv.AGENT_PROFIT_MARGIN_RATE)
      : marginOrEnv;

  if (rawValue === undefined || rawValue === null || String(rawValue).trim() === '') {
    return AGENT_PROFIT_MARGIN_RATE;
  }

  const parsed = Number(String(rawValue).replace('%', '').trim());
  if (!Number.isFinite(parsed) || parsed < 0) {
    return AGENT_PROFIT_MARGIN_RATE;
  }

  return parsed > 1 ? parsed / 100 : parsed;
}

export function computeRetailPrice(basePrice, isData = true, marginOrEnv = AGENT_PROFIT_MARGIN_RATE) {
  const cleanBase = toMoneyNumber(basePrice);
  if (cleanBase <= 0) return 0;
  if (!isData) return cleanBase;
  const marginRate = resolveProfitMarginRate(marginOrEnv);
  return toMoneyNumber(cleanBase * (1 + marginRate));
}

function networkEntry(key) {
  return { key, ...NETWORK_CONFIG[key] };
}

function matchNetworkKeyword(value) {
  const s = String(value ?? '').trim().toLowerCase();
  if (!s) return null;
  if (s.includes('9mobile') || s.includes('etisalat') || s === '3') return '9mobile';
  if (s.includes('airtel') || s === '4') return 'airtel';
  if (s.includes('glo') || s === '2') return 'glo';
  if (s.includes('mtn') || s === '1') return 'mtn';
  return null;
}

export function resolveMeleNetwork(networkParam) {
  if (typeof networkParam === 'number') {
    if (networkParam === 2) return networkEntry('glo');
    if (networkParam === 3) return networkEntry('9mobile');
    if (networkParam === 4) return networkEntry('airtel');
    return networkEntry('mtn');
  }
  return networkEntry(matchNetworkKeyword(networkParam) || 'mtn');
}

function inferNetworkFromPlan(raw, fallbackNetwork = 'mtn') {
  const explicitNet =
    raw?.network ??
    raw?.network_name ??
    raw?.networkName ??
    raw?.provider ??
    raw?.telco ??
    raw?.network_id ??
    raw?.networkId;

  const explicitMatch = matchNetworkKeyword(explicitNet);
  if (explicitMatch) return networkEntry(explicitMatch);

  const labelMatch = matchNetworkKeyword(raw?.name || raw?.plan_name || raw?.title || '');
  if (labelMatch) return networkEntry(labelMatch);

  return resolveMeleNetwork(fallbackNetwork);
}

function normalizeRequestedType(typeParam) {
  const raw = String(typeParam ?? 'all').trim().toLowerCase();
  if (!raw || raw === 'all' || raw === '*' || raw === 'everything') return 'all';
  if (raw === 'data' || raw === 'bundle' || raw === 'bundles') return 'all';
  if (raw === 'corporate' || raw === 'corporate_gifting' || raw === 'corporate gifting' || raw === 'cg') {
    return 'cg';
  }
  if (raw === 'sme2' || raw === 'sme 2' || raw === 'always_on' || raw === 'always on') return 'sme2';
  if (raw === 'sme_data' || raw === 'sme data' || raw === 'sme') return 'sme';
  if (raw === 'gift' || raw === 'gifting' || raw === 'data_gifting') return 'gifting';
  if (raw === 'share' || raw === 'data_share' || raw === 'awuf') return 'share';
  if (raw === 'hot' || raw === 'hot_deals' || raw === 'hot deals') return 'hot';
  if (raw === 'social' || raw === 'social_plan' || raw === 'social plans') return 'social';
  return raw;
}

function classifyPlanChannel(rawType, rawName) {
  const combined = `${rawType || ''} ${rawName || ''}`.toLowerCase();
  if (/\bsme\s*2\b/.test(combined) || combined.includes('always on')) return 'sme2';
  if (combined.includes('corporate') || /\bcg\b/.test(combined)) return 'cg';
  if (combined.includes('share') || combined.includes('awuf')) return 'share';
  if (/\bhot\b/.test(combined)) return 'hot';
  if (combined.includes('social')) return 'social';
  if (/\bsme\b/.test(combined)) return 'sme';
  if (combined.includes('gift')) return 'gifting';
  return 'data';
}

function buildPlanDisplayName(raw, productCode) {
  const rawName = String(raw?.name || raw?.plan_name || raw?.title || raw?.size || '').trim();
  const validity = String(raw?.validity || raw?.duration || '').trim();
  if (validity && !rawName.toLowerCase().includes(validity.toLowerCase())) {
    return `${rawName} - ${validity}`;
  }
  return rawName || `Plan #${productCode}`;
}

function extractLiveBasePrice(raw) {
  const candidates = [
    raw?.basePrice,
    raw?.reseller_price,
    raw?.resellerPrice,
    raw?.price,
    raw?.amount,
    raw?.cost,
  ];
  for (const val of candidates) {
    const money = toMoneyNumber(val);
    if (money > 0) return money;
  }
  return 0;
}

function attachMarginPricing(plan, marginRate) {
  const basePrice = toMoneyNumber(plan.basePrice);
  const retailPrice = computeRetailPrice(basePrice, true, marginRate);
  return {
    ...plan,
    basePrice,
    retailPrice,
    price: retailPrice,
    marginPercent: Math.round(marginRate * 100),
  };
}

function normalizeMelePlan(raw, index, fallbackNetwork = 'mtn', marginRate = AGENT_PROFIT_MARGIN_RATE) {
  const netInfo = inferNetworkFromPlan(raw, fallbackNetwork);
  const planId = Number(raw?.planId ?? raw?.plan_id ?? raw?.plan ?? raw?.id ?? 0);
  const productCode = planId > 0 ? String(planId) : String(raw?.productCode || raw?.code || `plan-${index}`).trim();

  const basePrice = extractLiveBasePrice(raw);
  const fullName = buildPlanDisplayName(raw, productCode);
  const dataType = classifyPlanChannel(raw?.dataType || raw?.type || raw?.plan_type, fullName);
  const routePath = `${MELEDATA_BASE_URL}${MELE_DATA_ROUTES.purchase}`;

  return attachMarginPricing(
    {
      id: productCode,
      planId: planId > 0 ? planId : Number(productCode) || 0,
      productCode,
      name: fullName,
      network: netInfo.key,
      networkCode: netInfo.code,
      networkId: netInfo.numericId,
      supportedTypes: netInfo.supportedTypes,
      dataType,
      channel: dataType,
      route: routePath,
      dataTypeLabel: DATA_TYPE_LABELS[dataType] || dataType.toUpperCase(),
      basePrice,
    },
    marginRate
  );
}

async function fetchJsonWithTimeout(url, headers = {}, timeoutMs = REQUEST_TIMEOUT_MS) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetch(url, {
      headers,
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (!res.ok) return null;
    return await res.json().catch(() => null);
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function extractPlanArray(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.plans)) return payload.plans;
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload?.data?.plans)) return payload.data.plans;
  return [];
}

async function fetchLiveMelePlans(apiKey, marginRate, networkCode = '', fallbackNetwork = 'mtn') {
  if (!apiKey) return [];
  const authHeaders = {
    Authorization: `Token ${apiKey}`,
    'X-API-Key': apiKey,
    'Content-Type': 'application/json',
  };

  const candidateUrls = networkCode
    ? [
        `${MELEDATA_BASE_URL}/data/plans?network=${encodeURIComponent(networkCode)}`,
        `${MELEDATA_BASE_URL}/plans?network=${encodeURIComponent(networkCode)}`,
        `${MELEDATA_BASE_URL}/data/plans`,
        `${MELEDATA_BASE_URL}/plans`,
      ]
    : [
        `${MELEDATA_BASE_URL}/data/plans`,
        `${MELEDATA_BASE_URL}/plans`,
      ];

  for (const url of candidateUrls) {
    const payload = await fetchJsonWithTimeout(url, authHeaders, REQUEST_TIMEOUT_MS);
    const list = extractPlanArray(payload);
    if (list.length > 0) {
      return list
        .map((item, idx) => normalizeMelePlan(item, idx, fallbackNetwork, marginRate))
        .filter((item) => item.planId > 0 && item.basePrice > 0 && item.retailPrice > 0);
    }
  }

  return [];
}

async function ensureCatalogCacheTable(db) {
  if (!db) return false;
  if (!schemaReadyPromise) {
    schemaReadyPromise = db
      .prepare(
        `CREATE TABLE IF NOT EXISTS meledata_catalog_cache (
          cache_key TEXT PRIMARY KEY,
          network TEXT NOT NULL,
          data_type TEXT NOT NULL,
          plans_json TEXT NOT NULL,
          fetched_at INTEGER NOT NULL
        )`
      )
      .run()
      .then(() => true)
      .catch(() => {
        schemaReadyPromise = null;
        return false;
      });
  }
  return schemaReadyPromise;
}

function serializeBaseSnapshots(plans) {
  const baseSnapshots = plans.map(({ retailPrice, price, marginPercent, ...baseOnly }) => baseOnly);
  return JSON.stringify(baseSnapshots);
}

async function persistLivePlansToD1(env, networkKey, dataType, allNetworkPlans, filteredPlans) {
  const db = env?.DB;
  if (!db) return;

  try {
    const ready = await ensureCatalogCacheTable(db);
    if (!ready) return;

    const now = Date.now();
    const statements = [];

    if (Array.isArray(allNetworkPlans) && allNetworkPlans.length > 0) {
      statements.push(
        db
          .prepare(
            `INSERT INTO meledata_catalog_cache (cache_key, network, data_type, plans_json, fetched_at)
             VALUES (?, ?, 'all', ?, ?)
             ON CONFLICT(cache_key) DO UPDATE SET
               plans_json = excluded.plans_json,
               fetched_at = excluded.fetched_at`
          )
          .bind(`${networkKey}::all`, networkKey, serializeBaseSnapshots(allNetworkPlans), now)
      );
    }

    if (dataType && dataType !== 'all' && Array.isArray(filteredPlans) && filteredPlans.length > 0) {
      statements.push(
        db
          .prepare(
            `INSERT INTO meledata_catalog_cache (cache_key, network, data_type, plans_json, fetched_at)
             VALUES (?, ?, ?, ?, ?)
             ON CONFLICT(cache_key) DO UPDATE SET
               plans_json = excluded.plans_json,
               fetched_at = excluded.fetched_at`
          )
          .bind(`${networkKey}::${dataType}`, networkKey, dataType, serializeBaseSnapshots(filteredPlans), now)
      );
    }

    if (statements.length > 0) {
      await db.batch(statements);
    }
  } catch {}
}

async function readPersistedPlansFromD1(env, networkKey, dataType, marginRate) {
  const db = env?.DB;
  if (!db) return [];

  try {
    const ready = await ensureCatalogCacheTable(db);
    if (!ready) return [];

    const scopedKey = `${networkKey}::${dataType}`;
    const allKey = `${networkKey}::all`;
    const row = await db
      .prepare(
        `SELECT plans_json
         FROM meledata_catalog_cache
         WHERE cache_key IN (?, ?)
         ORDER BY CASE WHEN cache_key = ? THEN 0 ELSE 1 END, fetched_at DESC
         LIMIT 1`
      )
      .bind(scopedKey, allKey, scopedKey)
      .first();

    if (!row?.plans_json) return [];
    const parsed = JSON.parse(row.plans_json);
    if (!Array.isArray(parsed) || parsed.length === 0) return [];

    return parsed
      .map((item, idx) => normalizeMelePlan(item, idx, networkKey, marginRate))
      .filter((item) => item.planId > 0 && item.basePrice > 0 && item.retailPrice > 0);
  } catch {
    return [];
  }
}

function matchesRequestedChannel(item, requestedType) {
  const type = normalizeRequestedType(requestedType);
  if (!type || type === 'all' || type === 'data') return true;
  return item.dataType === type;
}

function filterAndSortForNetwork(plans, networkKey, dataType) {
  const normalizedType = normalizeRequestedType(dataType);
  const networkPlans = plans
    .filter((item) => item.network === networkKey)
    .sort((a, b) => a.retailPrice - b.retailPrice);

  const channelFiltered = networkPlans.filter((item) => matchesRequestedChannel(item, normalizedType));
  const isBroadQuery = !normalizedType || normalizedType === 'all' || normalizedType === 'data';
  return channelFiltered.length > 0 ? channelFiltered : isBroadQuery ? networkPlans : [];
}

export async function getAgentCatalogPackages(networkParam, typeParam, env) {
  const netInfo = resolveMeleNetwork(networkParam);
  const dataType = normalizeRequestedType(typeParam);
  const marginRate = resolveProfitMarginRate(env);
  const cacheKey = `agent::${netInfo.key}::${dataType}::${marginRate}`;

  const memHit = memoryCatalogCache.get(cacheKey);
  if (memHit && Date.now() - memHit.ts < CACHE_TTL_MS) {
    return memHit.items;
  }

  const apiKey = String(env?.MELEDATA_API_KEY || '').trim();
  const livePlans = await fetchLiveMelePlans(apiKey, marginRate, netInfo.code, netInfo.key);

  let finalItems = [];
  if (livePlans.length > 0) {
    const allNetworkPlans = filterAndSortForNetwork(livePlans, netInfo.key, 'all');
    finalItems = filterAndSortForNetwork(livePlans, netInfo.key, dataType);
    if (allNetworkPlans.length > 0 || finalItems.length > 0) {
      await persistLivePlansToD1(env, netInfo.key, dataType, allNetworkPlans, finalItems);
    }
  }

  if (finalItems.length === 0) {
    const persistedPlans = await readPersistedPlansFromD1(env, netInfo.key, dataType, marginRate);
    finalItems = filterAndSortForNetwork(persistedPlans, netInfo.key, dataType);
  }

  if (finalItems.length > 0) {
    memoryCatalogCache.set(cacheKey, { items: finalItems, ts: Date.now() });
  }

  return finalItems;
}

export const getCatalogPackages = getAgentCatalogPackages;
