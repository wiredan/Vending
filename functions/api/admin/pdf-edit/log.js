const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
};

const ALLOWED_SAVE_MODES = new Set(['stream', 'flatten', 'overlay']);
const ALLOWED_STATUSES = new Set(['exported', 'failed']);

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: JSON_HEADERS,
  });
}

function getBearerToken(request) {
  const auth = request.headers.get('Authorization') || '';
  const match = auth.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : '';
}

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    out[k] = decodeURIComponent(v);
  }
  return out;
}

/**
 * Verifies the caller is an authenticated admin against D1.
 * Replace or wire this to your existing datapurchase.uk session/JWT helper.
 */
async function requireAdmin(context) {
  const { request, env } = context;
  if (!env?.DB) {
    return { ok: false, status: 500, error: 'Database binding (DB) is missing' };
  }

  const cookies = parseCookies(request.headers.get('Cookie') || '');
  const token = getBearerToken(request) || cookies.dp_session || cookies.session || '';
  if (!token) {
    return { ok: false, status: 401, error: 'Authentication required' };
  }

  // Expected schema: sessions(token, user_id, expires_at) joined with users(id, email, role)
  // If your project stores hashed tokens or JWTs, swap this query for your existing verifier.
  const admin = await env.DB
    .prepare(
      `SELECT u.id, u.email, u.role
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ?1
         AND (s.expires_at IS NULL OR s.expires_at > strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
       LIMIT 1`
    )
    .bind(token)
    .first();

  if (!admin) {
    return { ok: false, status: 401, error: 'Invalid or expired session' };
  }

  if (String(admin.role || '').toLowerCase() !== 'admin') {
    return { ok: false, status: 403, error: 'Admin access required' };
  }

  return { ok: true, admin };
}

function sanitizeText(value, maxLen = 255) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function toNonNegativeInt(value, fallback = 0, max = 1_000_000_000) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.min(Math.floor(n), max);
}

export async function onRequestGet(context) {
  const auth = await requireAdmin(context);
  if (!auth.ok) {
    return jsonResponse({ ok: false, error: auth.error }, auth.status);
  }

  const url = new URL(context.request.url);
  const limit = Math.min(Math.max(toNonNegativeInt(url.searchParams.get('limit'), 25), 1), 100);

  const { results } = await context.env.DB
    .prepare(
      `SELECT id, admin_user_id, admin_email, file_name, file_size_bytes,
              pages_total, edits_count, save_mode, status, notes, created_at
       FROM admin_pdf_edit_logs
       ORDER BY created_at DESC
       LIMIT ?1`
    )
    .bind(limit)
    .all();

  return jsonResponse({ ok: true, logs: results || [] });
}

export async function onRequestPost(context) {
  const auth = await requireAdmin(context);
  if (!auth.ok) {
    return jsonResponse({ ok: false, error: auth.error }, auth.status);
  }

  let payload;
  try {
    payload = await context.request.json();
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON body' }, 400);
  }

  const fileName = sanitizeText(payload?.file_name, 180);
  if (!fileName) {
    return jsonResponse({ ok: false, error: 'file_name is required' }, 400);
  }

  const saveMode = ALLOWED_SAVE_MODES.has(payload?.save_mode) ? payload.save_mode : 'flatten';
  const status = ALLOWED_STATUSES.has(payload?.status) ? payload.status : 'exported';
  const fileSizeBytes = toNonNegativeInt(payload?.file_size_bytes, 0, 200_000_000);
  const pagesTotal = Math.max(toNonNegativeInt(payload?.pages_total, 1, 10_000), 1);
  const editsCount = toNonNegativeInt(payload?.edits_count, 0, 100_000);
  const notes = sanitizeText(payload?.notes, 500) || null;

  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();

  await context.env.DB
    .prepare(
      `INSERT INTO admin_pdf_edit_logs (
         id, admin_user_id, admin_email, file_name, file_size_bytes,
         pages_total, edits_count, save_mode, status, notes, created_at
       ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)`
    )
    .bind(
      id,
      String(auth.admin.id),
      auth.admin.email || null,
      fileName,
      fileSizeBytes,
      pagesTotal,
      editsCount,
      saveMode,
      status,
      notes,
      createdAt
    )
    .run();

  return jsonResponse(
    {
      ok: true,
      log: {
        id,
        admin_user_id: String(auth.admin.id),
        admin_email: auth.admin.email || null,
        file_name: fileName,
        file_size_bytes: fileSizeBytes,
        pages_total: pagesTotal,
        edits_count: editsCount,
        save_mode: saveMode,
        status,
        notes,
        created_at: createdAt,
      },
    },
    201
  );
}
