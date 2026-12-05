import { jsonResponse } from './auth/_helpers.js';
import { getAgentCatalogPackages, resolveMeleNetwork } from './utils/agentCatalog.js';

const AGENT_DATA_MARGIN_RATE = 0.45;
const ALL_NETWORK_KEYS = ['mtn', 'glo', 'airtel', '9mobile'];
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
  return (Array.isArray(rawPackages) ? rawPackages : []).map((pkg, idx) => {
    const itemNet = pkg?.network ? resolveMeleNetwork(pkg.network) : netInfo;
    const basePrice = toMoneyNumber(pkg?.basePrice ?? pkg?.reseller_price ?? pkg?.cost ?? 0);
    const existingRetail = toMoneyNumber(pkg?.retailPrice ?? pkg?.price ?? pkg?.amount ?? 0);
    const agentRetailPrice =
      basePrice > 0
        ? toMoneyNumber(basePrice * (1 + activeAgentRate))
        : existingRetail;

    const rawCode = String(pkg?.productCode || pkg?.id || `agent-${itemNet.key}-${idx}`);

    return {
      ...pkg,
      id: String(pkg?.id || `${itemNet.key}-${rawCode}`),
      productCode: rawCode,
      network: itemNet.key,
      networkCode: itemNet.code,
      dataType: String(pkg?.dataType || dataType || 'data'),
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
    const dataType = String(url.searchParams.get('type') || url.searchParams.get('dataType') || 'all')
      .trim()
      .toLowerCase() || 'all';
    const activeAgentRate = resolveAgentRate(env);

    const agentEnv = {
      ...env,
      AGENT_DATA_MARGIN_RATE: activeAgentRate,
      AGENT_PROFIT_MARGIN_RATE: activeAgentRate,
    };

    const marginPercent = Math.round(activeAgentRate * 100);

    if (isAllNetworks) {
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
