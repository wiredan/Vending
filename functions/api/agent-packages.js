import { getCatalogPackages } from './utils/meledataCatalog.js';
import { jsonResponse } from './auth/_helpers.js';

const AGENT_DATA_MARGIN_RATE = 0.45;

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

function toMoney(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Number(num.toFixed(2));
}

function isAgentRecord(row) {
  if (!row || typeof row !== 'object') return false;
  const role = String(row.role || '').trim().toLowerCase();
  const flag = Number(row.is_agent ?? row.isAgent ?? 0) === 1;
  return role === 'agent' || flag;
}

async function verifyAgentCaller(db, callerId) {
  const cleanId = String(callerId || '').trim();
  if (!db || !cleanId || cleanId.toLowerCase() === 'guest') {
    return { ok: false, error: 'Agent userId is required.' };
  }

  const userRow = await db
    .prepare('SELECT id, uuid, email, role FROM users WHERE id = ? OR uuid = ? LIMIT 1')
    .bind(cleanId, cleanId)
    .first();

  if (!userRow) {
    return { ok: false, error: 'User account not found.' };
  }

  if (!isAgentRecord(userRow)) {
    return { ok: false, error: 'Account is not registered as an Agent.' };
  }

  return { ok: true, user: userRow };
}

function toAgentPackage(pkg) {
  if (!pkg || typeof pkg !== 'object') return pkg;

  const { marginPercent, ...cleanPkg } = pkg;
  const dataType = String(cleanPkg.dataType || '').trim().toLowerCase();
  const isAirtimeOrVoucher = dataType === 'airtime' || dataType === 'voucher';

  if (isAirtimeOrVoucher) {
    const flatPrice = toMoney(
      cleanPkg.basePrice ?? cleanPkg.retailPrice ?? cleanPkg.price ?? cleanPkg.amount ?? 0
    );
    return {
      ...cleanPkg,
      ...(flatPrice > 0 ? { retailPrice: flatPrice, price: flatPrice } : {}),
    };
  }

  const explicitBase = toMoney(
    cleanPkg.basePrice ?? cleanPkg.reseller_price ?? cleanPkg.cost ?? 0
  );
  let agentPrice = 0;

  if (explicitBase > 0) {
    agentPrice = toMoney(explicitBase * (1 + AGENT_DATA_MARGIN_RATE));
  } else {
    const rawRetail = toMoney(
      cleanPkg.retailPrice ?? cleanPkg.price ?? cleanPkg.amount ?? 0
    );
    if (rawRetail > 0) {
      const priorMarginPct = Number(marginPercent);
      const divisor =
        Number.isFinite(priorMarginPct) && priorMarginPct > 0
          ? 1 + priorMarginPct / 100
          : 1.5;
      const estimatedBase = rawRetail / divisor;
      agentPrice = toMoney(estimatedBase * (1 + AGENT_DATA_MARGIN_RATE));
    }
  }

  return {
    ...cleanPkg,
    ...(agentPrice > 0 ? { retailPrice: agentPrice, price: agentPrice } : {}),
  };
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
    if (!env?.DB) {
      return withCors(
        createJsonResponse(
          { success: false, error: 'Database binding DB is missing.', packages: [] },
          500
        )
      );
    }

    const url = new URL(request.url);
    const network =
      String(url.searchParams.get('network') || 'mtn').trim().toLowerCase() || 'mtn';
    const type =
      String(url.searchParams.get('type') || 'all').trim().toLowerCase() || 'all';
    const callerId = String(
      url.searchParams.get('userId') ||
        url.searchParams.get('user_id') ||
        request.headers.get('X-User-Id') ||
        ''
    ).trim();

    const authCheck = await verifyAgentCaller(env.DB, callerId);
    if (!authCheck.ok) {
      return withCors(
        createJsonResponse({ success: false, error: authCheck.error, packages: [] }, 403)
      );
    }

    const packages = await getCatalogPackages(network, type, env);
    const agentPackages = Array.isArray(packages) ? packages.map(toAgentPackage) : [];

    return withCors(
      createJsonResponse({
        success: true,
        network,
        type,
        packages: agentPackages,
      })
    );
  } catch (err) {
    return withCors(
      createJsonResponse(
        { success: false, error: err?.message || 'Failed to load packages.', packages: [] },
        500
      )
    );
  }
}
