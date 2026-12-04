const memoryAgentCatalogCache = new Map();
const CACHE_TTL_MS = 60_000;
const REQUEST_TIMEOUT_MS = 4_000;

export const MELEDATA_BASE_URL = 'https://api.meledata.ng/api/v1/developer';
export const AGENT_PROFIT_MARGIN_RATE = 0.45;

const NETWORK_CONFIG = {
  mtn: { code: 'MTN', numericId: 1 },
  glo: { code: 'GLO', numericId: 2 },
  '9mobile': { code: '9MOBILE', numericId: 3 },
  airtel: { code: 'AIRTEL', numericId: 4 },
};

let schemaReadyPromise = null;

export function toMoneyNumber(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Number(num.toFixed(2));
}

export function resolveAgentMarginRate(marginOrEnv) {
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

export function computeAgentPrice(basePrice, isData = true, marginOrEnv = AGENT_PROFIT_MARGIN_RATE) {
  const cleanBase = toMoneyNumber(basePrice);
  if (cleanBase <= 0) return 0;
  if (!isData) return cleanBase;
  const marginRate = resolveAgentMarginRate(marginOrEnv);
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

function classifyPlanChannel(rawType, rawName) {
  const combined = `${rawType || ''} ${rawName || ''}`.toLowerCase();
  if (combined.includes('corporate') || combined.includes('cg')) return 'cg';
  if (combined.includes('share')) return 'share';
  if (combined.includes('sme')) return 'sme';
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

function attachAgentPricing(plan, marginRate) {
  const basePrice = toMoneyNumber(plan.basePrice);
  const retailPrice = computeAgentPrice(basePrice, true, marginRate);
  return {
    ...plan,
    basePrice,
    retailPrice,
    price: retailPrice,
  };
}

function normalizeAgentPlan(raw, index, fallbackNetwork = 'mtn', marginRate = AGENT_PROFIT_MARGIN_RATE) {
  const netInfo = inferNetworkFromPlan(raw, fallbackNetwork);
  const planId = Number(raw?.planId ?? raw?.plan_id ?? raw?.plan ?? raw?.id ?? 0);
  const productCode =
    planId > 0
      ? String(planId)
      : String(raw?.productCode || raw?.code || `plan-${index}`).trim();

  const basePrice = extractLiveBasePrice(raw);
  const fullName = buildPlanDisplayName(raw, productCode);
  const dataType = classifyPlanChannel(raw?.dataType || raw?.type || raw?.plan_type, fullName);

  return attachAgentPricing(
    {
      id: productCode,
      planId: planId > 0 ? planId : Number(productCode) || 0,
      productCode,
      name: fullName,
      network: netInfo.key,
      networkCode: netInfo.code,
      networkId: netInfo.numericId,
      dataType,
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

async function fetchLiveMelePlans(apiKey, marginRate) {
  if (!apiKey) return [];
  const authHeaders = {
    Authorization: `Token ${apiKey}`,
    'X-API-Key': apiKey,
    'Content-Type': 'application/json',
  };

  const candidateUrls = [
    `${MELEDATA_BASE_URL}/plans`,
    `${MELEDATA_BASE_URL}/data/plans`,
  ];

  for (const url of candidateUrls) {
    const payload = await fetchJsonWithTimeout(url, authHeaders, REQUEST_TIMEOUT_MS);
    const list = extractPlanArray(payload);
    if (list.length > 0) {
      return list
        .map((item, idx) => normalizeAgentPlan(item, idx, 'mtn', marginRate))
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

function agentCacheKey(networkKey, dataType = 'all') {
  const dt = String(dataType || 'all').trim().toLowerCase() || 'all';
  return `agent::${networkKey}::${dt}`;
}

async function persistLivePlansToD1(env, networkKey, dataType, channelPlans, allNetworkPlans = []) {
  const db = env?.DB;
  if (!db) return;

  const toSnapshots = (list) =>
    JSON.stringify(
      list.map(({ retailPrice, price, marginPercent, ...baseOnly }) => baseOnly)
    );

  try {
    const ready = await ensureCatalogCacheTable(db);
    if (!ready) return;

    const now = Date.now();
    const statements = [];
    const normalizedType = String(dataType || 'all').trim().toLowerCase() || 'all';

    if (Array.isArray(channelPlans) && channelPlans.length > 0 && normalizedType !== 'all') {
      statements.push(
        db
          .prepare(
            `INSERT INTO meledata_catalog_cache (cache_key, network, data_type, plans_json, fetched_at)
             VALUES (?, ?, ?, ?, ?)
             ON CONFLICT(cache_key) DO UPDATE SET
               plans_json = excluded.plans_json,
               fetched_at = excluded.fetched_at`
          )
          .bind(
            agentCacheKey(networkKey, normalizedType),
            networkKey,
            `agent_${normalizedType}`,
            toSnapshots(channelPlans),
            now
          )
      );
    }

    const fullNetSource =
      Array.isArray(allNetworkPlans) && allNetworkPlans.length > 0 ? allNetworkPlans : channelPlans;
    if (Array.isArray(fullNetSource) && fullNetSource.length > 0) {
      statements.push(
        db
          .prepare(
            `INSERT INTO meledata_catalog_cache (cache_key, network, data_type, plans_json, fetched_at)
             VALUES (?, ?, 'agent_all', ?, ?)
             ON CONFLICT(cache_key) DO UPDATE SET
               plans_json = excluded.plans_json,
               fetched_at = excluded.fetched_at`
          )
          .bind(agentCacheKey(networkKey, 'all'), networkKey, toSnapshots(fullNetSource), now)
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

    const normalizedType = String(dataType || 'all').trim().toLowerCase() || 'all';
    const scopedKey = agentCacheKey(networkKey, normalizedType);
    const allKey = agentCacheKey(networkKey, 'all');
    const standardScopedKey = `${networkKey}::${normalizedType}`;
    const standardAllKey = `${networkKey}::all`;
    const row = await db
      .prepare(
        `SELECT plans_json
         FROM meledata_catalog_cache
         WHERE cache_key IN (?, ?, ?, ?)
         ORDER BY CASE cache_key
           WHEN ? THEN 0
           WHEN ? THEN 1
           WHEN ? THEN 2
           ELSE 3
         END, fetched_at DESC
         LIMIT 1`
      )
      .bind(scopedKey, allKey, standardScopedKey, standardAllKey, scopedKey, allKey, standardScopedKey)
      .first();

    if (!row?.plans_json) return [];
    const parsed = JSON.parse(row.plans_json);
    if (!Array.isArray(parsed) || parsed.length === 0) return [];

    return parsed
      .map((item, idx) => normalizeAgentPlan(item, idx, networkKey, marginRate))
      .filter((item) => item.planId > 0 && item.basePrice > 0 && item.retailPrice > 0);
  } catch {
    return [];
  }
}

function matchesRequestedChannel(item, requestedType) {
  const type = String(requestedType || 'all').trim().toLowerCase();
  if (!type || type === 'all' || type === 'data') return true;
  if (item.dataType === type) return true;
  if (type === 'share' && (item.dataType === 'sme' || item.dataType === 'gifting')) return true;
  return false;
}

function isHidden110MbOneDayPlan(item) {
  const text = `${item?.name || ''} ${item?.plan_name || ''} ${item?.title || ''} ${item?.size || ''} ${item?.validity || ''}`
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

  const has110Mb = /\b110\s*mb\b/.test(text);
  const hasOneDay = /\b1\s*day\b/.test(text);
  return has110Mb && hasOneDay;
}

function filterAndSortForNetwork(plans, networkKey, dataType) {
  const networkPlans = plans
    .filter((item) => item.network === networkKey && !isHidden110MbOneDayPlan(item))
    .sort((a, b) => a.retailPrice - b.retailPrice);

  const channelMatches = networkPlans.filter((item) => matchesRequestedChannel(item, dataType));
  if (channelMatches.length > 0) {
    return channelMatches;
  }

  return String(dataType || 'all').trim().toLowerCase() !== 'all' ? networkPlans : [];
}

export async function getAgentCatalogPackages(networkParam, typeParam, env) {
  const netInfo = resolveMeleNetwork(networkParam);
  const dataType = String(typeParam || 'all').trim().toLowerCase() || 'all';
  const marginRate = resolveAgentMarginRate(env);
  const cacheKey = `agent::${netInfo.key}::${dataType}::${marginRate}`;

  const memHit = memoryAgentCatalogCache.get(cacheKey);
  if (memHit && Date.now() - memHit.ts < CACHE_TTL_MS) {
    return memHit.items;
  }

  const apiKey = String(env?.MELEDATA_API_KEY || '').trim();
  const livePlans = await fetchLiveMelePlans(apiKey, marginRate);

  let finalItems = [];
  if (livePlans.length > 0) {
    const allNetworkPlans = livePlans.filter(
      (item) => item.network === netInfo.key && !isHidden110MbOneDayPlan(item)
    );
    finalItems = filterAndSortForNetwork(livePlans, netInfo.key, dataType);
    if (finalItems.length > 0 || allNetworkPlans.length > 0) {
      await persistLivePlansToD1(env, netInfo.key, dataType, finalItems, allNetworkPlans);
    }
  } else {
    const persistedPlans = await readPersistedPlansFromD1(env, netInfo.key, dataType, marginRate);
    finalItems = filterAndSortForNetwork(persistedPlans, netInfo.key, dataType);
  }

  if (finalItems.length > 0) {
    memoryAgentCatalogCache.set(cacheKey, { items: finalItems, ts: Date.now() });
  }

  return finalItems;
}

export const getCatalogPackages = getAgentCatalogPackages;
