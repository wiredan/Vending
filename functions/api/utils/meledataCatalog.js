const memoryCatalogCache = new Map();
const CACHE_TTL_MS = 60_000;
const REQUEST_TIMEOUT_MS = 4_000;

export const MELEDATA_BASE_URL = 'https://api.meledata.ng/api/v1/developer';
export const DATA_PROFIT_MARGIN_RATE = 0.5; // 50% default profit margin on all data plans; 0% on airtime

const NETWORK_CONFIG = {
  mtn: { code: 'MTN', numericId: 1 },
  glo: { code: 'GLO', numericId: 2 },
  '9mobile': { code: '9MOBILE', numericId: 3 },
  airtel: { code: 'AIRTEL', numericId: 4 },
};

// Official Mele Data Reseller Mapping Catalog fallback (auto-overridden whenever live API returns plans)
const MELEDATA_FALLBACK_PLANS = [
  // 9MOBILE
  { planId: 629, network: '9mobile', dataType: 'cg', name: '500MB (Corporate Gifting) - 30 Days', basePrice: 250 },
  { planId: 630, network: '9mobile', dataType: 'cg', name: '1GB (Corporate Gifting) - 30 Days', basePrice: 490 },
  { planId: 631, network: '9mobile', dataType: 'sme', name: '1.5GB (SME) - 30 Days', basePrice: 740 },
  { planId: 632, network: '9mobile', dataType: 'cg', name: '2GB (Corporate Gifting) - 30 Days', basePrice: 980 },
  { planId: 633, network: '9mobile', dataType: 'cg', name: '3GB (Corporate Gifting) - 30 Days', basePrice: 1480 },
  { planId: 634, network: '9mobile', dataType: 'sme', name: '4GB (SME) - 30 Days', basePrice: 1980 },
  { planId: 635, network: '9mobile', dataType: 'cg', name: '5GB (Corporate Gifting) - 30 Days', basePrice: 2480 },
  { planId: 636, network: '9mobile', dataType: 'cg', name: '10GB (Corporate Gifting) - 30 Days', basePrice: 4850 },

  // AIRTEL
  { planId: 625, network: 'airtel', dataType: 'sme', name: '200MB (SME) - 2 Days', basePrice: 150 },
  { planId: 619, network: 'airtel', dataType: 'sme', name: '600MB (SME) - 2 Days', basePrice: 230 },
  { planId: 592, network: 'airtel', dataType: 'sme', name: '1GB (SME) Social Plan Data - 30 Days', basePrice: 350 },
  { planId: 623, network: 'airtel', dataType: 'sme', name: 'HOT 1GB (SME) - 3 Days', basePrice: 350 },
  { planId: 626, network: 'airtel', dataType: 'sme', name: '1GB (SME) - 1 Day', basePrice: 400 },
  { planId: 624, network: 'airtel', dataType: 'sme', name: 'HOT 1.5GB (SME) - 1 Day', basePrice: 480 },
  { planId: 571, network: 'airtel', dataType: 'gifting', name: '1GB (Gifting) - 1 Day', basePrice: 500 },
  { planId: 573, network: 'airtel', dataType: 'gifting', name: '1.5GB (Gifting) Social - 7 Days', basePrice: 500 },
  { planId: 454, network: 'airtel', dataType: 'sme', name: '2GB (SME) - 2 Days', basePrice: 600 },
  { planId: 628, network: 'airtel', dataType: 'sme', name: '1.5GB (SME) - 7 Days', basePrice: 650 },
  { planId: 620, network: 'airtel', dataType: 'gifting', name: '1GB (Gifting) - 7 Days', basePrice: 790 },
  { planId: 574, network: 'airtel', dataType: 'gifting', name: '2GB (Gifting) - 30 Days', basePrice: 1500 },
  { planId: 455, network: 'airtel', dataType: 'sme', name: '5GB (SME) - 7 Days', basePrice: 1700 },
  { planId: 575, network: 'airtel', dataType: 'gifting', name: '3GB (Gifting) - 30 Days', basePrice: 2000 },
  { planId: 622, network: 'airtel', dataType: 'sme', name: '4GB (SME) - 30 Days', basePrice: 2490 },
  { planId: 577, network: 'airtel', dataType: 'gifting', name: '6GB (Gifting) - 7 Days', basePrice: 2500 },
  { planId: 627, network: 'airtel', dataType: 'sme', name: '8GB (SME) - 7 Days', basePrice: 2500 },
  { planId: 593, network: 'airtel', dataType: 'gifting', name: '8GB (Gifting) - 30 Days', basePrice: 3500 },
  { planId: 578, network: 'airtel', dataType: 'gifting', name: '10GB (Gifting) - 7 Days', basePrice: 3500 },
  { planId: 449, network: 'airtel', dataType: 'sme', name: '10GB (SME) - 30 Days', basePrice: 3600 },
  { planId: 579, network: 'airtel', dataType: 'gifting', name: '10GB (Gifting) - 30 Days', basePrice: 4000 },
  { planId: 594, network: 'airtel', dataType: 'sme', name: '18GB (SME) - 7 Days', basePrice: 5500 },
  { planId: 479, network: 'airtel', dataType: 'gifting', name: '25GB (Gifting) - 30 Days', basePrice: 8000 },

  // GLO
  { planId: 596, network: 'glo', dataType: 'cg', name: '500MB (Corporate Gifting) - 30 Days', basePrice: 250 },
  { planId: 597, network: 'glo', dataType: 'cg', name: '1GB (Corporate Gifting) - 30 Days', basePrice: 399 },
  { planId: 598, network: 'glo', dataType: 'cg', name: '2GB (Corporate Gifting) - 30 Days', basePrice: 820 },
  { planId: 599, network: 'glo', dataType: 'cg', name: '3GB (Corporate Gifting) - 30 Days', basePrice: 1200 },
  { planId: 600, network: 'glo', dataType: 'cg', name: '5GB (Corporate Gifting) - 30 Days', basePrice: 1980 },
  { planId: 601, network: 'glo', dataType: 'cg', name: '10GB (Corporate Gifting) - 30 Days', basePrice: 4200 },

  // MTN
  { planId: 553, network: 'mtn', dataType: 'gifting', name: '110MB (Gifting) - 1 Day', basePrice: 110 },
  { planId: 546, network: 'mtn', dataType: 'sme', name: '500MB (SME) - 7 Days', basePrice: 299 },
  { planId: 530, network: 'mtn', dataType: 'sme', name: '1GB (SME) - 7 Days', basePrice: 399 },
  { planId: 555, network: 'mtn', dataType: 'gifting', name: '1.2GB (Gifting) All Social - 30 Days', basePrice: 450 },
  { planId: 604, network: 'mtn', dataType: 'sme', name: '1GB (SME) - 30 Days', basePrice: 500 },
  { planId: 558, network: 'mtn', dataType: 'gifting', name: '1.5GB (Gifting) - 2 Days', basePrice: 600 },
  { planId: 561, network: 'mtn', dataType: 'gifting', name: '2.5GB (Gifting) - 1 Day', basePrice: 750 },
  { planId: 531, network: 'mtn', dataType: 'sme', name: '2GB (SME) - 7 Days', basePrice: 800 },
  { planId: 563, network: 'mtn', dataType: 'gifting', name: '2.5GB (Gifting) - 2 Days', basePrice: 900 },
  { planId: 605, network: 'mtn', dataType: 'sme', name: '2GB (SME) - 30 Days', basePrice: 900 },
  { planId: 564, network: 'mtn', dataType: 'gifting', name: '1.5GB (Gifting) - 7 Days', basePrice: 1000 },
  { planId: 565, network: 'mtn', dataType: 'gifting', name: '3.2GB (Gifting) - 2 Days', basePrice: 1000 },
  { planId: 539, network: 'mtn', dataType: 'sme', name: '3GB (SME) - 7 Days', basePrice: 1200 },
  { planId: 607, network: 'mtn', dataType: 'sme', name: 'HOT 5GB (SME) - 2 Days', basePrice: 1300 },
  { planId: 606, network: 'mtn', dataType: 'sme', name: '3GB (SME) - 30 Days', basePrice: 1300 },
  { planId: 529, network: 'mtn', dataType: 'sme', name: '5GB (SME) - 30 Days', basePrice: 1599 },
  { planId: 567, network: 'mtn', dataType: 'gifting', name: '6GB (Gifting) - 7 Days', basePrice: 2500 },
  { planId: 591, network: 'mtn', dataType: 'sme', name: '10GB (SME) - 30 Days', basePrice: 3398 },
  { planId: 569, network: 'mtn', dataType: 'gifting', name: '11GB (Gifting) - 7 Days', basePrice: 3430 },
  { planId: 614, network: 'mtn', dataType: 'gifting', name: '11GB (Gifting) - 7 Days', basePrice: 3450 },
  { planId: 568, network: 'mtn', dataType: 'gifting', name: '7GB (Gifting) - 30 Days', basePrice: 3500 },
  { planId: 541, network: 'mtn', dataType: 'gifting', name: '10GB (Gifting) - 30 Days', basePrice: 4450 },
  { planId: 615, network: 'mtn', dataType: 'sme', name: 'MTN Always ON 18.6GB (SME2) - 30 Days', basePrice: 5500 },
  { planId: 550, network: 'mtn', dataType: 'gifting', name: '20GB (Gifting) - 7 Days', basePrice: 5500 },
  { planId: 617, network: 'mtn', dataType: 'sme', name: '20GB (SME) - 30 Days', basePrice: 7200 },
  { planId: 616, network: 'mtn', dataType: 'sme', name: 'MTN Always ON 45GB (SME2) - 30 Days', basePrice: 9000 },
  { planId: 608, network: 'mtn', dataType: 'gifting', name: '60GB (Gifting) - 30 Days', basePrice: 14800 },
  { planId: 536, network: 'mtn', dataType: 'gifting', name: '75GB (Gifting) - 30 Days', basePrice: 18500 },
  { planId: 524, network: 'mtn', dataType: 'gifting', name: '90GB (Gifting) - 60 Days', basePrice: 27000 },
  { planId: 609, network: 'mtn', dataType: 'gifting', name: '120GB (Gifting) - 30 Days', basePrice: 27000 },
  { planId: 610, network: 'mtn', dataType: 'gifting', name: '450GB (Gifting) - 90 Days', basePrice: 88000 },
  { planId: 538, network: 'mtn', dataType: 'gifting', name: '800GB (Gifting) - 365 Days', basePrice: 125000 },
  { planId: 611, network: 'mtn', dataType: 'gifting', name: '1500GB (Gifting) - 365 Days', basePrice: 223000 },
];

export function toMoneyNumber(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Number(num.toFixed(2));
}

export function resolveProfitMarginRate(marginOrEnv) {
  const rawValue =
    marginOrEnv && typeof marginOrEnv === 'object'
      ? marginOrEnv.DATA_PROFIT_MARGIN_RATE
      : marginOrEnv;

  if (rawValue === undefined || rawValue === null || String(rawValue).trim() === '') {
    return DATA_PROFIT_MARGIN_RATE;
  }

  const parsed = Number(String(rawValue).replace('%', '').trim());
  if (!Number.isFinite(parsed) || parsed < 0) {
    return DATA_PROFIT_MARGIN_RATE;
  }

  return parsed > 1 ? parsed / 100 : parsed;
}

export function computeRetailPrice(basePrice, isData = true, marginOrEnv = DATA_PROFIT_MARGIN_RATE) {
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

function extractVolumeSignature(name) {
  const match = String(name || '').match(/(\d+(?:\.\d+)?)\s*(tb|gb|mb)/i);
  if (!match) return String(name || '').toLowerCase().trim();
  const value = Number(match[1]);
  const unit = match[2].toLowerCase();
  const mb = unit === 'tb' ? value * 1024 * 1024 : unit === 'gb' ? value * 1024 : value;
  return `${Math.round(mb)}mb`;
}

function extractValidityDays(name) {
  const match = String(name || '').match(/(\d+)\s*days?/i);
  return match ? `${Number(match[1])}d` : 'std';
}

function normalizeMelePlan(raw, index, fallbackNetwork = 'mtn', marginRate = DATA_PROFIT_MARGIN_RATE) {
  const netInfo = inferNetworkFromPlan(raw, fallbackNetwork);
  const planId = Number(raw?.planId ?? raw?.plan_id ?? raw?.plan ?? raw?.id ?? 0);
  const productCode = planId > 0 ? String(planId) : String(raw?.productCode || raw?.code || `plan-${index}`).trim();

  const basePrice = toMoneyNumber(
    raw?.basePrice ?? raw?.reseller_price ?? raw?.price ?? raw?.amount ?? raw?.cost ?? 0
  );
  const retailPrice = computeRetailPrice(basePrice, true, marginRate);
  const fullName = buildPlanDisplayName(raw, productCode);
  const dataType = classifyPlanChannel(raw?.dataType || raw?.type || raw?.plan_type, fullName);

  return {
    id: productCode,
    planId: planId > 0 ? planId : Number(productCode) || 0,
    productCode,
    name: fullName,
    network: netInfo.key,
    networkCode: netInfo.code,
    networkId: netInfo.numericId,
    dataType,
    basePrice,
    retailPrice,
    price: retailPrice,
    marginPercent: Math.round(marginRate * 100),
    _volumeKey: extractVolumeSignature(fullName),
    _validityKey: extractValidityDays(fullName),
  };
}

function applyLowestPriceAcrossChannelsAndNetworks(allNormalizedPlans) {
  // Lowest retail price per (volume + validity) across ALL networks
  const globalLowestByBucket = new Map();
  // Lowest retail price per (network + volume + validity) across ALL bundle channels (gifting, sme, cg, share, data)
  const networkLowestByBucket = new Map();

  for (const plan of allNormalizedPlans) {
    const bucket = `${plan._volumeKey}::${plan._validityKey}`;
    const prevGlobal = globalLowestByBucket.get(bucket);
    if (prevGlobal === undefined || plan.retailPrice < prevGlobal) {
      globalLowestByBucket.set(bucket, plan.retailPrice);
    }

    const netBucket = `${plan.network}::${bucket}`;
    const prevNet = networkLowestByBucket.get(netBucket);
    if (prevNet === undefined || plan.retailPrice < prevNet) {
      networkLowestByBucket.set(netBucket, plan.retailPrice);
    }
  }

  return allNormalizedPlans.map((plan) => {
    const bucket = `${plan._volumeKey}::${plan._validityKey}`;
    const netBucket = `${plan.network}::${bucket}`;
    const cheapestSameNetworkPrice = toMoneyNumber(networkLowestByBucket.get(netBucket) ?? plan.retailPrice);
    const cheapestGlobalPrice = toMoneyNumber(globalLowestByBucket.get(bucket) ?? cheapestSameNetworkPrice);
    const effectivePrice = cheapestSameNetworkPrice > 0 ? cheapestSameNetworkPrice : plan.retailPrice;

    const { _volumeKey, _validityKey, ...cleanPlan } = plan;
    return {
      ...cleanPlan,
      retailPrice: effectivePrice,
      price: effectivePrice,
      cheapestChannelPrice: cheapestSameNetworkPrice,
      cheapestNetworkPrice: cheapestGlobalPrice,
    };
  });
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
        .map((item, idx) => normalizeMelePlan(item, idx, 'mtn', marginRate))
        .filter((item) => item.planId > 0 && item.retailPrice > 0);
    }
  }

  return [];
}

function matchesRequestedChannel(item, requestedType) {
  const type = String(requestedType || 'all').trim().toLowerCase();
  if (!type || type === 'all' || type === 'data') return true;
  if (item.dataType === type) return true;
  // Allow standard/general plans when user selects 'data' or 'share' on networks without dedicated share tags
  if (type === 'share' && (item.dataType === 'sme' || item.dataType === 'gifting')) return true;
  return false;
}

export async function getCatalogPackages(networkParam, typeParam, env) {
  const netInfo = resolveMeleNetwork(networkParam);
  const dataType = String(typeParam || 'all').trim().toLowerCase();
  const marginRate = resolveProfitMarginRate(env);
  const cacheKey = `${netInfo.key}::${dataType}::${marginRate}`;

  const memHit = memoryCatalogCache.get(cacheKey);
  if (memHit && Date.now() - memHit.ts < CACHE_TTL_MS) {
    return memHit.items;
  }

  const apiKey = String(env?.MELEDATA_API_KEY || '').trim();
  const livePlans = await fetchLiveMelePlans(apiKey, marginRate);
  const rawSourcePlans =
    livePlans.length > 0
      ? livePlans
      : MELEDATA_FALLBACK_PLANS.map((item, idx) => normalizeMelePlan(item, idx, item.network, marginRate));

  const pricedSourcePlans = applyLowestPriceAcrossChannelsAndNetworks(rawSourcePlans);

  const networkPlans = pricedSourcePlans
    .filter((item) => item.network === netInfo.key)
    .sort((a, b) => a.retailPrice - b.retailPrice);

  const channelFiltered = networkPlans.filter((item) => matchesRequestedChannel(item, dataType));
  const isBroadQuery = !dataType || dataType === 'all' || dataType === 'data';
  const finalItems =
    channelFiltered.length > 0 ? channelFiltered : isBroadQuery ? networkPlans : [];

  if (finalItems.length > 0) {
    memoryCatalogCache.set(cacheKey, { items: finalItems, ts: Date.now() });
  }

  return finalItems;
}
