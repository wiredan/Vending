import { jsonResponse } from './auth/_helpers.js';
import {
  DATA_BUNDLE_TYPES_BY_NETWORK,
  DATA_TYPE_LABELS,
  MELE_DATA_ROUTES,
  MELEDATA_BASE_URL,
  getAgentCatalogPackages,
  resolveMeleNetwork,
} from './utils/agentCatalog.js';

const AGENT_DATA_MARGIN_RATE = 0.45;
const ALL_NETWORK_KEYS = ['mtn', 'glo', 'airtel', '9mobile'];
const ALL_DATA_BUNDLE_TYPES = ['sme', 'sme2', 'cg', 'gifting', 'share', 'hot', 'social'];
const ROUTE_MAP = {
  baseUrl: MELEDATA_BASE_URL,
  catalog: `${MELEDATA_BASE_URL}${MELE_DATA_ROUTES.catalog}`,
  plans: `${MELEDATA_BASE_URL}${MELE_DATA_ROUTES.plansAlias}`,
  purchase: `${MELEDATA_BASE_URL}${MELE_DATA_ROUTES.purchase}`,
  purchaseAlias: `${MELEDATA_BASE_URL}${MELE_DATA_ROUTES.purchaseAlias}`,
  airtime: `${MELEDATA_BASE_URL}${MELE_DATA_ROUTES.airtime}`,
  airtimeAlias: `${MELEDATA_BASE_URL}${MELE_DATA_ROUTES.airtimeAlias}`,
  status: `${MELEDATA_BASE_URL}${MELE_DATA_ROUTES.status}`,
  airtimeStatus: `${MELEDATA_BASE_URL}${MELE_DATA_ROUTES.airtimeStatus}`,
  transactionStatus: `${MELEDATA_BASE_URL}${MELE_DATA_ROUTES.transactionStatus}`,
  wallet: `${MELEDATA_BASE_URL}${MELE_DATA_ROUTES.wallet}`,
  walletAlias: `${MELEDATA_BASE_URL}${MELE_DATA_ROUTES.walletAlias}`,
  webhook: `${MELEDATA_BASE_URL}${MELE_DATA_ROUTES.webhook}`,
};
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-User-Id',
};

function createJsonResponse(payload, status = 200) {
  if (typeof jsonResponse === 'function') {
    return jsonResponse(payload, status);
  }
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function withCors(response) {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(CORS_HEADERS)) {
    headers.set(key, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function toMoneyNumber(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Number(num.toFixed(2));
}

function isAgentRecord(row) {
  if (!row || typeof row !== 'object') return false;
  const role = String(row.role || '').trim().toLowerCase();
  const agentFlag = Number(row.is_agent ?? row.isAgent ?? 0) === 1;
  const adminFlag = Number(row.is_admin ?? row.isAdmin ?? 0) === 1;
  return role === 'agent' || role === 'admin' || role === 'super_admin' || agentFlag || adminFlag;
}

function resolveAgentRate(env) {
  const raw = env?.AGENT_DATA_MARGIN_RATE ?? env?.AGENT_PROFIT_MARGIN_RATE;
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return AGENT_DATA_MARGIN_RATE;
  }
  const parsed = Number(String(raw).replace('%', '').trim());
  if (!Number.isFinite(parsed) || parsed < 0) return AGENT_DATA_MARGIN_RATE;
  return parsed > 1 ? parsed / 100 : parsed;
}

function normalizeRequestedBundleType(rawType) {
  const t = String(rawType ?? 'all').trim().toLowerCase();
  if (!t || t === 'all' || t === '*' || t === 'everything') return 'all';
  if (t === 'data' || t === 'bundle' || t === 'bundles') return 'all';
  if (t === 'corporate' || t === 'corporate_gifting' || t === 'corporate gifting' || t === 'cg') {
    return 'cg';
  }
  if (t === 'sme2' || t === 'sme 2' || t === 'always_on' || t === 'always on') return 'sme2';
  if (t === 'sme_data' || t === 'sme data' || t === 'sme') return 'sme';
  if (t === 'gift' || t === 'gifting' || t === 'data_gifting') return 'gifting';
  if (t === 'share' || t === 'data_share' || t === 'awuf') return 'share';
  if (t === 'hot' || t === 'hot_deals' || t === 'hot deals') return 'hot';
  if (t === 'social' || t === 'social_plan' || t === 'social plans') return 'social';
  return t;
}

function getBundleTypesForNetwork(netKey) {
  const list = DATA_BUNDLE_TYPES_BY_NETWORK?.[netKey];
  return Array.isArray(list) && list.length > 0 ? list : ALL_DATA_BUNDLE_TYPES;
}

function buildBundleTypeCatalog(netKey = 'all') {
  const keys =
    netKey && netKey !== 'all'
      ? getBundleTypesForNetwork(netKey)
      : ALL_DATA_BUNDLE_TYPES;

  return keys.map((key) => ({
    key,
    label: DATA_TYPE_LABELS?.[key] || key.toUpperCase(),
  }));
}

function buildNetworkRoutes(netInfo) {
  return {
    ...ROUTE_MAP,
    purchaseForNetwork: `${ROUTE_MAP.purchase} (network: "${netInfo.code}" / ${netInfo.numericId})`,
    catalogForNetwork: `${ROUTE_MAP.catalog}?network=${encodeURIComponent(netInfo.code)}`,
  };
}

async function verifyAgentCaller(request, env, explicitUid = '') {
  const uid = String(explicitUid || request.headers.get('X-User-Id') || '').trim();
  if (!uid) {
    return { ok: false, status: 401, error: 'Authenticated Agent userId is required.' };
  }
  if (!env?.DB) {
    return { ok: false, status: 500, error: 'Database binding DB is missing.' };
  }
  const userRow = await env.DB
    .prepare('SELECT * FROM users WHERE id = ? OR uuid = ? OR LOWER(email) = LOWER(?) LIMIT 1')
    .bind(uid, uid, uid)
    .first();
  if (!userRow) {
    return { ok: false, status: 404, error: 'User account not found.' };
  }
  if (!isAgentRecord(userRow)) {
    return { ok: false, status: 403, error: 'Account is not registered as an Agent.' };
  }
  return { ok: true, user: userRow };
}

function formatNetworkPackages(rawPackages, netInfo, dataType, activeAgentRate, marginPercent) {
  const supportedTypes = getBundleTypesForNetwork(netInfo.key);
  const netRoutes = buildNetworkRoutes(netInfo);

  return (Array.isArray(rawPackages) ? rawPackages : []).map((pkg, idx) => {
    const itemNet = pkg?.network ? resolveMeleNetwork(pkg.network) : netInfo;
    const basePrice = toMoneyNumber(pkg?.basePrice ?? pkg?.reseller_price ?? pkg?.cost ?? 0);
    const existingRetail = toMoneyNumber(pkg?.retailPrice ?? pkg?.price ?? pkg?.amount ?? 0);
    const agentRetailPrice =
      basePrice > 0
        ? toMoneyNumber(basePrice * (1 + activeAgentRate))
        : existingRetail;

    const rawCode = String(pkg?.productCode || pkg?.id || `agent-${itemNet.key}-${idx}`);
    const resolvedType = normalizeRequestedBundleType(
      pkg?.dataType || (dataType && dataType !== 'all' ? dataType : 'data')
    );

    return {
      ...pkg,
      id: `${itemNet.key}-${rawCode}`,
      productCode: rawCode,
      network: itemNet.key,
      networkCode: itemNet.code,
      dataType: resolvedType === 'all' ? 'data' : resolvedType,
      dataTypeLabel: DATA_TYPE_LABELS?.[resolvedType] || String(resolvedType).toUpperCase(),
      supportedBundleTypes: supportedTypes,
      routes: netRoutes,
      route: pkg?.route || ROUTE_MAP.purchase,
      basePrice,
      retailPrice: agentRetailPrice,
      price: agentRetailPrice,
      marginPercent,
    };
  });
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function onRequestGet(context) {
  const { request, env } = context || {};

  if (!request) {
    return withCors(
      createJsonResponse({ success: false, error: 'Missing request context.', packages: [] }, 400)
    );
  }

  try {
    const url = new URL(request.url);
    const uid = url.searchParams.get('userId') || url.searchParams.get('user_id') || '';
    const authCheck = await verifyAgentCaller(request, env, uid);
    if (!authCheck.ok) {
      return withCors(createJsonResponse({ success: false, error: authCheck.error }, authCheck.status));
    }

    const rawNetwork = String(url.searchParams.get('network') || 'all').trim().toLowerCase();
    const isAllNetworks = !rawNetwork || rawNetwork === 'all';
    const dataType = normalizeRequestedBundleType(
      url.searchParams.get('type') || url.searchParams.get('dataType') || 'all'
    );
    const activeAgentRate = resolveAgentRate(env);

    const agentEnv = {
      ...env,
      AGENT_DATA_MARGIN_RATE: activeAgentRate,
      AGENT_PROFIT_MARGIN_RATE: activeAgentRate,
    };

    const marginPercent = Math.round(activeAgentRate * 100);

    if (isAllNetworks) {
      const bundleTypesByNetwork = Object.fromEntries(
        ALL_NETWORK_KEYS.map((key) => [key, buildBundleTypeCatalog(key)])
      );
      const routesByNetwork = Object.fromEntries(
        ALL_NETWORK_KEYS.map((key) => [key, buildNetworkRoutes(resolveMeleNetwork(key))])
      );

      const results = await Promise.all(
        ALL_NETWORK_KEYS.map(async (netKey) => {
          const netInfo = resolveMeleNetwork(netKey);
          const rawPackages = await getAgentCatalogPackages(netInfo.key, dataType, agentEnv);
          return formatNetworkPackages(rawPackages, netInfo, dataType, activeAgentRate, marginPercent);
        })
      );

      const packages = results.flat();

      return withCors(
        createJsonResponse({
          success: true,
          network: 'all',
          type: dataType,
          dataType,
          marginPercent,
          bundleTypes: buildBundleTypeCatalog('all'),
          bundleTypesByNetwork,
          routes: ROUTE_MAP,
          routesByNetwork,
          packages,
        })
      );
    }

    const netInfo = resolveMeleNetwork(rawNetwork);
    const rawPackages = await getAgentCatalogPackages(netInfo.key, dataType, agentEnv);
    const packages = formatNetworkPackages(rawPackages, netInfo, dataType, activeAgentRate, marginPercent);

    return withCors(
      createJsonResponse({
        success: true,
        network: netInfo.key,
        type: dataType,
        dataType,
        marginPercent,
        bundleTypes: buildBundleTypeCatalog(netInfo.key),
        bundleTypesByNetwork: {
          [netInfo.key]: buildBundleTypeCatalog(netInfo.key),
        },
        routes: buildNetworkRoutes(netInfo),
        packages,
      })
    );
  } catch (err) {
    return withCors(
      createJsonResponse(
        { success: false, error: err?.message || 'Failed to load Agent packages.', packages: [] },
        500
      )
    );
  }
}

export const handleGetAgentPackages = onRequestGet;
export default onRequestGet;
