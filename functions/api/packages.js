import { getCatalogPackages } from './utils/meledataCatalog.js';
import { getPayplusCatalogPackages } from './utils/payplusCatalog.js';
import { getNetworkRouteStatus } from './utils/networkRoutes.js';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-User-Id',
};

function createJsonResponse(payload, status = 200) {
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
    const network = String(url.searchParams.get('network') || 'mtn').trim().toLowerCase() || 'mtn';
    const type = String(url.searchParams.get('type') || 'all').trim().toLowerCase() || 'all';
    const forceRefresh =
      url.searchParams.get('refresh') === '1' || url.searchParams.get('refresh') === 'true';
    const includeDebug =
      url.searchParams.get('debug') === '1' || url.searchParams.get('debug') === 'true';

    const hasMeleKey = Boolean(String(env?.MELEDATA_API_KEY || '').trim());
    const hasPayplusKey = Boolean(String(env?.PAYPLUS_API_KEY || '').trim());

    let provider = hasMeleKey ? 'mele' : 'payplus';
    let packages = hasMeleKey
      ? await getCatalogPackages(network, type, env, { forceRefresh })
      : await getPayplusCatalogPackages(network, type, env, { forceRefresh });

    let safePackages = Array.isArray(packages) ? packages : [];

    // Optional fallback if MeleData returns nothing and PayPlus is configured
    if (safePackages.length === 0 && hasMeleKey && hasPayplusKey) {
      const fallback = await getPayplusCatalogPackages(network, type, env, { forceRefresh });
      if (Array.isArray(fallback) && fallback.length > 0) {
        safePackages = fallback;
        provider = 'payplus-fallback';
      }
    }

    const payload = {
      success: true,
      network,
      type,
      packages: safePackages,
    };

    if (safePackages.length === 0 && includeDebug) {
      const routeStatus = getNetworkRouteStatus(network, type);
      payload.debug = {
        provider,
        hasMeleKey,
        hasPayplusKey,
        hasDb: Boolean(env?.DB),
        forceRefresh,
        routeStatus,
      };
    }

    return withCors(createJsonResponse(payload));
  } catch (err) {
    return withCors(
      createJsonResponse(
        { success: false, error: err?.message || 'Failed to load packages.', packages: [] },
        500
      )
    );
  }
}
