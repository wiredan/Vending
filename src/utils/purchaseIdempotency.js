/**
 * Shared client + server idempotency helpers (30s-35s window)
 * to guarantee a single order intent cannot execute or debit twice.
 */

const STORAGE_PREFIX = 'vending_active_intent::';
export const CLIENT_INTENT_WINDOW_MS = 35_000;
export const SERVER_LOCK_TTL_MS = 35_000;
export const SERVER_BUCKET_MS = 30_000;

/**
 * Generates a unique UUID v4 or fallback key for a single logical purchase attempt.
 */
export function createOrderIntentKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `intent-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

/**
 * Canonical fingerprint of order parameters so a lock key
 * cannot be reused with altered phone, amount, or plan parameters.
 */
export function buildOrderFingerprint(payload = {}) {
  const parts = [
    String(payload.userId || payload.user_id || '').trim(),
    String(payload.type || 'data').trim().toLowerCase(),
    String(payload.network || '').trim().toLowerCase(),
    String(payload.dataType || '').trim().toLowerCase(),
    String(payload.productCode || '').trim(),
    String(Number(payload.amount || payload.retailPrice || 0).toFixed(2)),
    String(payload.phone || '').trim(),
    String(Number(payload.quantity || 1)),
  ];
  return parts.join('|');
}

/**
 * Client-side persistence across page reloads / rapid double-clicks
 * within the 35-second window.
 */
export function getOrCreateClientIntent(payload, windowMs = CLIENT_INTENT_WINDOW_MS) {
  const safeWindowMs = Number.isFinite(Number(windowMs)) && Number(windowMs) > 0
    ? Number(windowMs)
    : CLIENT_INTENT_WINDOW_MS;
  const fingerprint = buildOrderFingerprint(payload);
  const storageKey = `${STORAGE_PREFIX}${fingerprint}`;

  try {
    if (typeof sessionStorage !== 'undefined') {
      const raw = sessionStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.key && Number(parsed.expiresAt) > Date.now()) {
          return { key: String(parsed.key), isReused: true, storageKey };
        }
      }
    }
  } catch {
    // Ignore storage access errors
  }

  const freshKey = createOrderIntentKey();
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(
        storageKey,
        JSON.stringify({ key: freshKey, expiresAt: Date.now() + safeWindowMs })
      );
    }
  } catch {
    // Ignore storage quota / private mode errors
  }

  return { key: freshKey, isReused: false, storageKey };
}

/**
 * Clears the client session intent key when an order is explicitly rejected/failed.
 */
export function clearClientIntent(storageKey) {
  if (!storageKey) return;
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(storageKey);
    }
  } catch {
    // Ignore storage errors
  }
}

/**
 * SERVER-SIDE (Cloudflare D1):
 * Atomically claims an idempotency key BEFORE debiting balance or calling Meledata.
 * Uses INSERT ... ON CONFLICT DO NOTHING so concurrent requests cannot race.
 */
export async function claimD1PurchaseLock(
  db,
  { idempotencyKey, userId, payload, ttlMs = SERVER_LOCK_TTL_MS }
) {
  const safeTtlMs = Number.isFinite(Number(ttlMs)) && Number(ttlMs) > 0
    ? Number(ttlMs)
    : SERVER_LOCK_TTL_MS;
  const now = Date.now();
  const requestHash = buildOrderFingerprint({ ...payload, userId });

  await db
    .prepare('DELETE FROM vending_idempotency_locks WHERE expires_at <= ?')
    .bind(now)
    .run()
    .catch(() => {});

  const insertRes = await db
    .prepare(
      `INSERT INTO vending_idempotency_locks (
        idempotency_key, user_id, request_hash, status, created_at, expires_at
      ) VALUES (?, ?, ?, 'processing', ?, ?)
      ON CONFLICT(idempotency_key) DO NOTHING`
    )
    .bind(idempotencyKey, userId, requestHash, now, now + safeTtlMs)
    .run();

  if (Number(insertRes?.meta?.changes ?? 0) === 1) {
    return { acquired: true, requestHash };
  }

  const existing = await db
    .prepare('SELECT * FROM vending_idempotency_locks WHERE idempotency_key = ? LIMIT 1')
    .bind(idempotencyKey)
    .first();

  if (!existing) {
    return {
      acquired: false,
      conflict: true,
      status: 409,
      body: { success: false, error: 'Duplicate order locked.' },
    };
  }

  if (existing.user_id !== userId || existing.request_hash !== requestHash) {
    return {
      acquired: false,
      conflict: true,
      status: 409,
      body: { success: false, error: 'Idempotency key mismatch with order parameters.' },
    };
  }

  if (existing.status === 'failed') {
    const reclaim = await db
      .prepare(
        `UPDATE vending_idempotency_locks
         SET status = 'processing', response_json = NULL, expires_at = ?
         WHERE idempotency_key = ? AND status = 'failed'`
      )
      .bind(now + safeTtlMs, idempotencyKey)
      .run();

    if (Number(reclaim?.meta?.changes ?? 0) === 1) {
      return { acquired: true, requestHash };
    }
  }

  if (existing.status === 'completed' || existing.status === 'pending') {
    let parsedBody = null;
    try {
      parsedBody = existing.response_json ? JSON.parse(existing.response_json) : null;
    } catch {
      parsedBody = null;
    }

    return {
      acquired: false,
      replayed: true,
      status: Number(existing.http_status || (existing.status === 'completed' ? 200 : 202)),
      body: parsedBody || {
        success: existing.status === 'completed',
        pending: existing.status === 'pending',
        message: 'Duplicate request prevented — returning original order result.',
        reference: existing.gateway_ref || existing.order_id,
        orderId: existing.order_id,
      },
    };
  }

  return {
    acquired: false,
    inFlight: true,
    status: 409,
    body: {
      success: false,
      pending: true,
      error: 'Order is already being processed. Please wait.',
    },
  };
}

/**
 * SERVER-SIDE (Cloudflare D1):
 * Finalizes the lock row with the outcome so retries within 35s receive the exact result.
 */
export async function finalizeD1PurchaseLock(
  db,
  { idempotencyKey, status, httpStatus, responseBody, orderId, gatewayRef }
) {
  try {
    await db
      .prepare(
        `UPDATE vending_idempotency_locks
         SET status = ?,
             http_status = ?,
             response_json = ?,
             order_id = COALESCE(?, order_id),
             gateway_ref = COALESCE(?, gateway_ref)
         WHERE idempotency_key = ?`
      )
      .bind(
        status,
        httpStatus,
        JSON.stringify(responseBody),
        orderId || null,
        gatewayRef || null,
        idempotencyKey
      )
      .run();
  } catch (err) {
    console.error('finalizeD1PurchaseLock error:', err);
  }
}
