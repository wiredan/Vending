/* ============================================================
   Standalone PayPlus Nigeria Catalog & Fulfillment Helper
   Path: functions/api/utils/payplusCatalog.js
   - Does NOT modify or delete any Mele Data files
   - Zero hardcoded plan prices
   - Default profit margin: 60% (0.60)
   ============================================================ */

import { getNetworkRouteStatus } from './networkRoutes.js';

const memoryCatalogCache = new Map();
const CACHE_TTL_MS = 60_000;
const REQUEST_TIMEOUT_MS = 8_000;
const PURCHASE_TIMEOUT_MS = 25_000;

export const PAYPLUS_BASE_URL = 'https://app.payplusnigeria.com/api';
export const PAYPLUS_PROFIT_MARGIN_RATE = 0.60;

// Matches pricing table: MTN = 1, AIRTEL = 2, GLO = 4 (9MOBILE = 3 fallback)
const PAYPLUS_NETWORK_CONFIG = {
  mtn: { code: 'MTN', numericId: 1 },
  airtel: { code: 'AIRTEL', numericId: 2 },
  '9mobile': { code: '9MOBILE', numericId: 3 },
  glo: { code: 'GLO', numericId: 4 },
};

let schemaReadyPromise = null;

export function toMoneyNumber(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Number(num.toFixed(2));
}

export function resolvePayplusMarginRate(marginOrEnv) {
  const rawValue =
    marginOrEnv && typeof marginOrEnv === 'object'
      ? (marginOrEnv.PAYPLUS_PROFIT_MARGIN_RATE ?? marginOrEnv.DATA_PROFIT_MARGIN_RATE)
      : marginOrEnv;

  if (rawValue === undefined || rawValue === null || String(rawValue).trim() === '') {
    return PAYPLUS_PROFIT_MARGIN_RATE;
  }

  const parsed = Number(String(rawValue).replace('%', '').trim());
  if (!Number.isFinite(parsed) || parsed < 0) {
    return PAYPLUS_PROFIT_MARGIN_RATE;
  }

  return parsed > 1 ? parsed / 100 : parsed;
}

export function computePayplusRetailPrice(
  basePrice,
  isData = true,
  marginOrEnv = PAYPLUS_PROFIT_MARGIN_RATE
) {
  const cleanBase = toMoneyNumber(basePrice);
  if (cleanBase <= 0) return 0;
  if (!isData) return cleanBase;
  const marginRate = resolvePayplusMarginRate(marginOrEnv);
  return toMoneyNumber(cleanBase * (1 + marginRate));
}

function networkEntry(key) {
  return { key, ...PAYPLUS_NETWORK_CONFIG[key] };
}

function matchPayplusNetworkKeyword(value) {
  const s = String(value ?? '').trim().toLowerCase();
  if (!s) return null;
  if (s.includes('9mobile') || s.includes('etisalat') || s === '3') return '9mobile';
  if (s.includes('airtel') || s === '2') return 'airtel';
  if (s.includes('glo') || s === '4') return 'glo';
  if (s.includes('mtn') || s === '1') return 'mtn';
  return null;
}

export function resolvePayplusNetwork(networkParam) {
  if (typeof networkParam === 'number') {
    if (networkParam === 2) return networkEntry('airtel');
    if (networkParam === 3) return networkEntry('9mobile');
    if (networkParam === 4) return networkEntry('glo');
    return networkEntry('mtn');
  }
  return networkEntry(matchPayplusNetworkKeyword(networkParam) || 'mtn');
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

  const explicitMatch = matchPayplusNetworkKeyword(explicitNet);
  if (explicitMatch) return networkEntry(explicitMatch);

  const labelMatch = matchPayplusNetworkKeyword(raw?.name || raw?.plan_name || raw?.title || '');
  if (labelMatch) return networkEntry(labelMatch);

  return resolvePayplusNetwork(fallbackNetwork);
}

function classifyPlanChannel(rawType, rawName) {
  const typeText = String(rawType || '').toLowerCase();
  const nameText = String(rawName || '').toLowerCase();

  if (typeText.includes('corporate') || /\bcg\b/.test(typeText)) return 'cg';
  if (typeText.includes('share')) return 'share';
  if (typeText.includes('sme')) return 'sme';
  if (typeText.includes('gift')) return 'gifting';

  if (nameText.includes('corporate') || /\bcg\b/.test(nameText)) return 'cg';
  if (nameText.includes('share')) return 'share';
  if (nameText.includes('sme')) return 'sme';
  if (nameText.includes('gift')) return 'gifting';

  return 'data';
}

function buildPlanDisplayName(raw, productCode) {
  const rawName = String(
    raw?.name || raw?.plan_name || raw?.title || raw?.plan || raw?.data_size || raw?.size || ''
  ).trim();
  const validity = String(raw?.validity || raw?.duration || '').trim();
  if (validity && !rawName.toLowerCase().includes(validity.toLowerCase())) {
    return `${rawName} - ${validity}`;
  }
  return rawName || `Plan #${productCode}`;
}

function extractLiveBasePrice(raw) {
  const candidates = [
    raw?.api_price,
    raw?.apiPrice,
    raw?.api,
    raw?.basePrice,
    raw?.reseller_price,
    raw?.resellerPrice,
    raw?.smart_price,
    raw?.smart,
    raw?.price,
    raw?.amount,
    raw?.plan_amount,
    raw?.cost,
  ];
  for (const val of candidates) {
    const money = toMoneyNumber(String(val ?? '').replace(/[₦,\s]/g, ''));
    if (money > 0) return money;
  }
  return 0;
}

function attachMarginPricing(plan, marginRate) {
  const basePrice = toMoneyNumber(plan.basePrice);
  const retailPrice = computePayplusRetailPrice(basePrice, true, marginRate);
  return {
    ...plan,
    provider: 'payplus',
    basePrice,
    retailPrice,
    price: retailPrice,
    marginPercent: Math.round(marginRate * 100),
  };
}

function normalizePayplusPlan(
  raw,
  index,
  fallbackNetwork = 'mtn',
  marginRate = PAYPLUS_PROFIT_MARGIN_RATE
) {
  const netInfo = inferNetworkFromPlan(raw, fallbackNetwork);
  const rawCode = raw?.productCode ?? raw?.product_code ?? raw?.plan_code ?? raw?.planCode ?? raw?.code;
  const rawId = raw?.planId ?? raw?.plan_id ?? raw?.plan ?? raw?.id;
  const numericId = Number(rawId);
  const productCode = String(
    (Number.isFinite(numericId) && numericId > 0 ? numericId : '') ||
      rawCode ||
      (rawId !== undefined && rawId !== null ? String(rawId).trim() : '') ||
      `plan-${index}`
  ).trim();

  const basePrice = extractLiveBasePrice(raw);
  const fullName = buildPlanDisplayName(raw, productCode);
  const dataType = classifyPlanChannel(
    raw?.dataType || raw?.type || raw?.plan_type || raw?.planType || raw?.category,
    fullName
  );

  return attachMarginPricing(
    {
      id: productCode,
      planId: Number.isFinite(numericId) && numericId > 0 ? numericId : 0,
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
  if (Array.isArray(payload?.data?.data)) return payload.data.data;
  return [];
}

async function fetchLivePayplusPlans(apiKey, marginRate) {
  if (!apiKey) return [];

  const authHeaders = {
    Authorization: `Token ${apiKey}`,
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };

  const candidateUrls = [
    `${PAYPLUS_BASE_URL}/data/plans`,
    `${PAYPLUS_BASE_URL}/plans`,
    `${PAYPLUS_BASE_URL}/pricing`,
  ];

  for (const url of candidateUrls) {
    const payload = await fetchJsonWithTimeout(url, authHeaders, REQUEST_TIMEOUT_MS);
    const list = extractPlanArray(payload);
    if (list.length > 0) {
      return list
        .map((item, idx) => normalizePayplusPlan(item, idx, 'mtn', marginRate))
        .filter((item) => Boolean(item.productCode) && item.basePrice > 0 && item.retailPrice > 0);
    }
  }

  return [];
}

async function ensureCatalogCacheTable(db) {
  if (!db) return false;
  if (!schemaReadyPromise) {
    schemaReadyPromise = db
      .prepare(
        `CREATE TABLE IF NOT EXISTS payplus_catalog_cache (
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

async function persistLivePlansToD1(env, networkKey, dataType, plans, fullNetworkPlans = null) {
  const db = env?.DB;
  if (!db || (!Array.isArray(plans) && !Array.isArray(fullNetworkPlans))) return;

  try {
    const ready = await ensureCatalogCacheTable(db);
    if (!ready) return;

    const now = Date.now();
    const scopedKey = `${networkKey}::${dataType}`;
    const allKey = `${networkKey}::all`;
    const statements = [];

    if (Array.isArray(plans) && plans.length > 0) {
      const baseSnapshots = plans.map(({ retailPrice, price, marginPercent, ...baseOnly }) => baseOnly);
      statements.push(
        db
          .prepare(
            `INSERT INTO payplus_catalog_cache (cache_key, network, data_type, plans_json, fetched_at)
             VALUES (?, ?, ?, ?, ?)
             ON CONFLICT(cache_key) DO UPDATE SET
               plans_json = excluded.plans_json,
               fetched_at = excluded.fetched_at`
          )
          .bind(scopedKey, networkKey, dataType, JSON.stringify(baseSnapshots), now)
      );
    }

    if (Array.isArray(fullNetworkPlans) && fullNetworkPlans.length > 0) {
      const fullSnapshots = fullNetworkPlans.map(
        ({ retailPrice, price, marginPercent, ...baseOnly }) => baseOnly
      );
      statements.push(
        db
          .prepare(
            `INSERT INTO payplus_catalog_cache (cache_key, network, data_type, plans_json, fetched_at)
             VALUES (?, ?, 'all', ?, ?)
             ON CONFLICT(cache_key) DO UPDATE SET
               plans_json = excluded.plans_json,
               fetched_at = excluded.fetched_at`
          )
          .bind(allKey, networkKey, JSON.stringify(fullSnapshots), now)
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
         FROM payplus_catalog_cache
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
      .map((item, idx) => normalizePayplusPlan(item, idx, networkKey, marginRate))
      .filter((item) => Boolean(item.productCode) && item.basePrice > 0 && item.retailPrice > 0);
  } catch {
    return [];
  }
}

function matchesRequestedChannel(item, requestedType) {
  const type = String(requestedType || 'all').trim().toLowerCase();
  if (!type || type === 'all') return true;
  return item.dataType === type;
}

function sortCheapestFirst(items) {
  return [...items].sort((a, b) => {
    const priceA = Number(a?.retailPrice ?? a?.price ?? a?.basePrice ?? Number.POSITIVE_INFINITY);
    const priceB = Number(b?.retailPrice ?? b?.price ?? b?.basePrice ?? Number.POSITIVE_INFINITY);
    if (priceA !== priceB) return priceA - priceB;

    const baseA = Number(a?.basePrice ?? priceA);
    const baseB = Number(b?.basePrice ?? priceB);
    if (baseA !== baseB) return baseA - baseB;

    return String(a?.name || '').localeCompare(String(b?.name || ''));
  });
}

function filterAndSortForNetwork(plans, networkKey, dataType) {
  if (!getNetworkRouteStatus(networkKey, dataType).available) {
    return [];
  }

  return sortCheapestFirst(
    plans.filter(
      (item) =>
        item.network === networkKey &&
        matchesRequestedChannel(item, dataType)
    )
  );
}

export async function getPayplusCatalogPackages(networkParam, typeParam, env, options = {}) {
  const netInfo = resolvePayplusNetwork(networkParam);
  const dataType = String(typeParam || 'all').trim().toLowerCase();

  if (!getNetworkRouteStatus(netInfo.key, dataType).available) {
    return [];
  }

  const marginRate = resolvePayplusMarginRate(env);
  const forceRefresh = Boolean(options?.forceRefresh);
  const cacheKey = `${netInfo.key}::${dataType}::${marginRate}`;

  if (!forceRefresh) {
    const memHit = memoryCatalogCache.get(cacheKey);
    if (memHit && Date.now() - memHit.ts < CACHE_TTL_MS) {
      return memHit.items;
    }
  }

  const apiKey = String(env?.PAYPLUS_API_KEY || '').trim();
  const livePlans = await fetchLivePayplusPlans(apiKey, marginRate);

  let finalItems = [];
  if (livePlans.length > 0) {
    const fullNetworkPlans = sortCheapestFirst(
      livePlans.filter((item) => item.network === netInfo.key)
    );
    finalItems = filterAndSortForNetwork(livePlans, netInfo.key, dataType);
    if (finalItems.length > 0 || fullNetworkPlans.length > 0) {
      await persistLivePlansToD1(env, netInfo.key, dataType, finalItems, fullNetworkPlans);
    }
  } else {
    const persistedPlans = await readPersistedPlansFromD1(env, netInfo.key, dataType, marginRate);
    finalItems = filterAndSortForNetwork(persistedPlans, netInfo.key, dataType);
  }

  if (finalItems.length > 0) {
    memoryCatalogCache.set(cacheKey, { items: finalItems, ts: Date.now() });
  }

  return finalItems;
}

export async function executePayplusPurchase({
  apiKey,
  orderType,
  networkParam,
  phone,
  planCode,
  amount,
  requestRef,
  timeoutMs = PURCHASE_TIMEOUT_MS,
}) {
  const cleanKey = String(apiKey || '').trim();
  if (!cleanKey) {
    return { fulfilled: false, gatewayRef: requestRef };
  }

  const netInfo = resolvePayplusNetwork(networkParam);
  const endpoint =
    orderType === 'data' ? `${PAYPLUS_BASE_URL}/data/` : `${PAYPLUS_BASE_URL}/topup/`;

  const payload =
    orderType === 'data'
      ? {
          network: netInfo.numericId,
          mobile_number: phone,
          plan: planCode,
          Ported_number: true,
          'request-id': requestRef,
        }
      : {
          network: String(netInfo.numericId),
          mobile_number: phone,
          amount,
          airtime_type: 'VTU',
          Ported_number: true,
          'request-id': requestRef,
        };

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Token ${cleanKey}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      ...(controller ? { signal: controller.signal } : {}),
    });
    const json = await res.json().catch(() => null);

    if (!res.ok || !json || typeof json !== 'object') {
      return { fulfilled: false, gatewayRef: requestRef };
    }

    const statusText = String(json.status ?? '').trim().toLowerCase();
    const messageText = String(json.message ?? '').trim().toLowerCase();
    const isFailed =
      json.error ||
      json.success === false ||
      json.status === false ||
      json.status === 0 ||
      statusText === '0' ||
      /\b(fail|failed|failure|error|invalid|insufficient|declined|rejected|reversed|refunded|cancelled|canceled)\b/i.test(
        `${statusText} ${messageText}`
      );

    if (isFailed) {
      return { fulfilled: false, gatewayRef: requestRef };
    }

    const isSuccess =
      json.success === true ||
      json.status === true ||
      json.status === 1 ||
      statusText === '1' ||
      /\b(success|successful|completed|delivered)\b/i.test(`${statusText} ${messageText}`);

    const gatewayRef = String(
      json.transid || json.reference || json.data?.transid || json.data?.reference || requestRef
    ).trim();

    return {
      fulfilled: Boolean(isSuccess),
      gatewayRef: gatewayRef || requestRef,
    };
  } catch {
    return { fulfilled: false, gatewayRef: requestRef };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
