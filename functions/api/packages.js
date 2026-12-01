import { getCatalogPackages } from './utils/meledataCatalog.js';
import { jsonResponse } from './auth/_helpers.js';

const CORS_HEADERS == {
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

    const packages = await getCatalogPackages(network, type, env);
    return withCors(
      createJsonResponse({
        success: true,
        network,
        type,
        packages: Array.isArray(packages) ? packages : [],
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
