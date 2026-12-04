import { getCatalogPackages } from './utils/meledataCatalog.js';
import { jsonResponse } from './auth/_helpers.js';

const DEFAULT_AGENT_DATA_MARGIN_RATE = 0.45;
const DEFAULT_RETAIL_DATA_MARGIN_RATE = 0.50;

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

function resolveMarginRate(rawValue, fallbackRate) {
  if (rawValue === undefined || rawValue === null || String(rawValue).trim() === '') {
    return fallbackRate;
  }
  const cleaned = String(rawValue).replace('%', '').trim();
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return fallbackRate;
  }
  return parsed > 1 ? parsed / 100 : parsed;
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
    .prepare(
      'SELECT id, uuid, email, role FROM users WHERE id = ? OR uuid = ? OR LOWER(email) = LOWER(?) LIMIT 1'
    )
    .bind(cleanId, cleanId, cleanId)
    .first();

  if (!userRow) {
    return { ok: false, error: 'User account not found.' };
  }

  if (!isAgentRecord(userRow)) {
    return { ok: false, error: 'Account is not registered as an Agent.' };
  }

  return { ok: true, user: userRow };
}

function parseCachedPlansJson(plansJson) {
  if (Array.isArray(plansJson)) return plansJson;
  if (typeof plansJson !== 'string' || !plansJson.trim()) return [];
  try {
    const parsed = JSON.parse(plansJson);
    if (Array.isArray(parsed)) return parsed;
    if (Array.isArray(parsed?.packages)) return parsed.packages;
    if (Array.isArray(parsed?.plans)) return parsed.plans;
    return [];
  } catch {
    return [];
  }
}

async function loadFallbackCachedPackages(db, network, type) {
  if (!db) return [];
  const net = String(network || '').trim().toLowerCase();
  const dt = String(type || 'all').trim().toLowerCase() || 'all';
  if (!net) return [];

  const candidateKeys =
    dt && dt !== 'all' ? [`${net}::${dt}`, `${net}::all`] : [`${net}::all`];

  for (const key of candidateKeys) {
    try {
      const row = await db
        .prepare('SELECT plans_json FROM meledata_catalog_cache WHERE cache_key = ? LIMIT 1')
        .bind(key)
        .first();
      const list = parseCachedPlansJson(row?.plans_json);
      if (list.length > 0) {
        return list;
      }
    } catch {
      // Ignore fallback cache read errors and continue
    }
  }

  if (dt && dt !== 'all') {
    try {
      const row = await db
        .prepare(
          'SELECT plans_json FROM meledata_catalog_cache WHERE LOWER(network) = ? AND LOWER(data_type) = ? ORDER BY fetched_at DESC LIMIT 1'
        )
        .bind(net, dt)
        .first();
      const list = parseCachedPlansJson(row?.plans_json);
      if (list.length > 0) {
        return list;
      }
    } catch {
      // Ignore fallback cache read errors
    }
  }

  return [];
}

function toAgentPackage(pkg, agentMarginRate, retailMarginRate) {
  if (!pkg || typeof pkg !== 'object') return pkg;

  const { marginPercent, ...cleanPkg } = pkg;
  const dataType = String(cleanPkg.dataType || cleanPkg.data_type || '')
    .trim()
    .toLowerCase();
  const isAirtimeOrVoucher = dataType === 'airtime' || dataType === 'voucher';

  if (isAirtimeOrVoucher) {
    const flatPrice = toMoney(
      cleanPkg.basePrice ?? cleanPkg.retailPrice ?? cleanPkg.price ?? cleanPkg.amount ?? 0
    );
    return {
      ...cleanPkg,
      ...(flatPrice > 0
        ? { retailPrice: flatPrice, price: flatPrice, agentRetailPrice: flatPrice }
        : {}),
    };
  }

  const explicitBase = toMoney(
    cleanPkg.basePrice ?? cleanPkg.reseller_price ?? cleanPkg.cost ?? 0
  );
  let agentPrice = 0;

  if (explicitBase > 0) {
    agentPrice = toMoney(explicitBase * (1 + agentMarginRate));
  } else {
    const rawRetail = toMoney(
      cleanPkg.retailPrice ?? cleanPkg.price ?? cleanPkg.amount ?? 0
    );
    if (rawRetail > 0) {
      const priorMarginPct = Number(marginPercent);
      const divisor =
        Number.isFinite(priorMarginPct) && priorMarginPct > 0
          ? 1 + priorMarginPct / 100
          : 1 + retailMarginRate;
      const estimatedBase = rawRetail / divisor;
      agentPrice = toMoney(estimatedBase * (1 + agentMarginRate));
    }
  }

  return {
    ...cleanPkg,
    ...(agentPrice > 0
      ? { retailPrice: agentPrice, price: agentPrice, agentRetailPrice: agentPrice }
      : {}),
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
        url.searchParams.get('email') ||
        request.headers.get('X-User-Id') ||
        ''
    ).trim();

    const authCheck = await verifyAgentCaller(env.DB, callerId);
    if (!authCheck.ok) {
      return withCors(
        createJsonResponse({ success: false, error: authCheck.error, packages: [] }, 403)
      );
    }

    const agentMarginRate = resolveMarginRate(
      env?.AGENT_DATA_MARGIN_RATE,
      DEFAULT_AGENT_DATA_MARGIN_RATE
    );
    const retailMarginRate = resolveMarginRate(
      env?.DATA_MARGIN_RATE,
      DEFAULT_RETAIL_DATA_MARGIN_RATE
    );

    let packages = [];
    try {
      const fetched = await getCatalogPackages(network, type, env);
      if (Array.isArray(fetched)) {
        packages = fetched;
      }
    } catch {
      packages = [];
    }

    if (!Array.isArray(packages) || packages.length === 0) {
      packages = await loadFallbackCachedPackages(env.DB, network, type);
    }

    const agentPackages = Array.isArray(packages)
      ? packages.map((pkg) => toAgentPackage(pkg, agentMarginRate, retailMarginRate))
      : [];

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
