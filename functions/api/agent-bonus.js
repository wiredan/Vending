import { jsonResponse } from './auth/_helpers.js';

export const AGENT_SALES_BONUS_RATE = 0.1; // 10% bonus on agent sales

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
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

function isAgent(row) {
  if (!row || typeof row !== 'object') return false;
  const role = String(row.role || '').trim().toLowerCase();
  const flag = Number(row.is_agent ?? row.isAgent ?? 0) === 1;
  return role === 'agent' || flag;
}

async function ensureBonusSchema(db) {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS agent_bonus_claims (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        eligible_sales REAL NOT NULL,
        bonus_rate REAL NOT NULL,
        bonus_amount REAL NOT NULL,
        claimed_at TEXT DEFAULT CURRENT_TIMESTAMP
      )`
    )
    .run();

  await db
    .prepare(
      `CREATE INDEX IF NOT EXISTS idx_agent_bonus_claims_user_id
       ON agent_bonus_claims(user_id)`
    )
    .run();
}

async function getTableColumns(db, tableName) {
  try {
    const res = await db.prepare(`PRAGMA table_info(${tableName})`).all();
    const rows = Array.isArray(res?.results) ? res.results : [];
    return new Set(rows.map((r) => String(r?.name || '').toLowerCase()).filter(Boolean));
  } catch {
    return new Set();
  }
}

async function queryCompletedSalesTotal(db, uids) {
  if (!uids.length) return 0;
  const placeholders = uids.map(() => '?').join(', ');

  // Prefer vending_orders if present, otherwise fall back to transactions
  for (const tableName of ['vending_orders', 'transactions']) {
    const cols = await getTableColumns(db, tableName);
    if (cols.size === 0) continue;

    const amountCol = cols.has('amount')
      ? 'amount'
      : cols.has('price')
        ? 'price'
        : cols.has('total_amount')
          ? 'total_amount'
          : null;
    if (!amountCol) continue;

    const userCols = ['user_id', 'user_uuid', 'agent_id', 'agent_uuid'].filter((c) => cols.has(c));
    if (!userCols.length) continue;

    const userWhere = userCols.map((c) => `${c} IN (${placeholders})`).join(' OR ');
    const userBinds = userCols.flatMap(() => uids);

    const statusCondition = cols.has('status')
      ? "AND LOWER(COALESCE(status, '')) IN ('completed', 'success', 'successful', 'delivered')"
      : '';

    const typeCondition =
      tableName === 'transactions' && cols.has('type')
        ? "AND LOWER(COALESCE(type, '')) IN ('data', 'airtime', 'voucher', 'vending', 'purchase')"
        : '';

    const row = await db
      .prepare(
        `SELECT COALESCE(SUM(CAST(${amountCol} AS REAL)), 0) AS total_sales
         FROM ${tableName}
         WHERE 1 = 1
           ${statusCondition}
           ${typeCondition}
           AND (${userWhere})`
      )
      .bind(...userBinds)
      .first();

    return toMoney(row?.total_sales);
  }

  return 0;
}

export async function getAgentBonusSummary(db, userRow) {
  await ensureBonusSchema(db);

  const uids = Array.from(new Set([userRow.id, userRow.uuid].filter(Boolean)));
  const placeholders = uids.map(() => '?').join(', ');

  const totalCompletedSales = await queryCompletedSalesTotal(db, uids);

  const claimedRow = await db
    .prepare(
      `SELECT COALESCE(SUM(CAST(bonus_amount AS REAL)), 0) AS total_claimed_bonus
       FROM agent_bonus_claims
       WHERE user_id IN (${placeholders})`
    )
    .bind(...uids)
    .first();

  const totalBonusEarned = toMoney(totalCompletedSales * AGENT_SALES_BONUS_RATE);
  const totalBonusClaimed = toMoney(claimedRow?.total_claimed_bonus);
  const claimableBonus = toMoney(Math.max(0, totalBonusEarned - totalBonusClaimed));

  return {
    bonusRatePercent: AGENT_SALES_BONUS_RATE * 100,
    totalCompletedSales,
    totalBonusEarned,
    totalBonusClaimed,
    claimableBonus,
  };
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function onRequestGet(context) {
  const { request, env } = context || {};

  try {
    if (!env?.DB) {
      return withCors(createJsonResponse({ success: false, error: 'Database binding DB is missing.' }, 500));
    }

    const url = new URL(request.url);
    const uid = String(
      url.searchParams.get('userId') ||
        url.searchParams.get('user_id') ||
        request.headers.get('X-User-Id') ||
        ''
    ).trim();

    if (!uid) {
      return withCors(createJsonResponse({ success: false, error: 'Agent userId is required.' }, 400));
    }

    const userRow = await env.DB
      .prepare('SELECT * FROM users WHERE id = ? OR uuid = ? LIMIT 1')
      .bind(uid, uid)
      .first();

    if (!userRow) {
      return withCors(createJsonResponse({ success: false, error: 'User account not found.' }, 404));
    }

    if (!isAgent(userRow)) {
      return withCors(createJsonResponse({ success: false, error: 'Account is not registered as an Agent.' }, 403));
    }

    const summary = await getAgentBonusSummary(env.DB, userRow);
    return withCors(
      createJsonResponse({
        success: true,
        ...summary,
      })
    );
  } catch (err) {
    return withCors(
      createJsonResponse({ success: false, error: err?.message || 'Failed to load bonus summary.' }, 500)
    );
  }
}

export async function onRequestPost(context) {
  const { request, env } = context || {};

  try {
    if (!env?.DB) {
      return withCors(createJsonResponse({ success: false, error: 'Database binding DB is missing.' }, 500));
    }

    const body = await request.json().catch(() => ({}));
    const uid = String(body?.userId || body?.user_id || request.headers.get('X-User-Id') || '').trim();
    if (!uid) {
      return withCors(createJsonResponse({ success: false, error: 'Agent userId is required.' }, 400));
    }

    const userRow = await env.DB
      .prepare('SELECT * FROM users WHERE id = ? OR uuid = ? LIMIT 1')
      .bind(uid, uid)
      .first();

    if (!userRow) {
      return withCors(createJsonResponse({ success: false, error: 'User account not found.' }, 404));
    }

    if (!isAgent(userRow)) {
      return withCors(createJsonResponse({ success: false, error: 'Account is not registered as an Agent.' }, 403));
    }

    // Re-read fresh user balance and bonus summary right before claiming
    const freshUser = await env.DB
      .prepare('SELECT * FROM users WHERE id = ? LIMIT 1')
      .bind(userRow.id)
      .first();

    const activeUser = freshUser || userRow;
    const summary = await getAgentBonusSummary(env.DB, activeUser);
    if (summary.claimableBonus <= 0) {
      return withCors(
        createJsonResponse(
          {
            success: false,
            error: 'No unclaimed 10% sales bonus available yet.',
            ...summary,
          },
          400
        )
      );
    }

    const bonusAmount = summary.claimableBonus;
    const claimId = crypto.randomUUID();
    const ledgerId = crypto.randomUUID();
    const ledgerUserId = activeUser.uuid || activeUser.id;
    const balanceBefore = toMoney(activeUser.balance);
    const balanceAfter = toMoney(balanceBefore + bonusAmount);

    await env.DB.batch([
      env.DB
        .prepare(
          `INSERT INTO agent_bonus_claims (id, user_id, eligible_sales, bonus_rate, bonus_amount)
           VALUES (?, ?, ?, ?, ?)`
        )
        .bind(claimId, ledgerUserId, summary.totalCompletedSales, AGENT_SALES_BONUS_RATE, bonusAmount),
      env.DB
        .prepare(
          `UPDATE users
           SET balance = ?,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = ?`
        )
        .bind(balanceAfter, activeUser.id),
      env.DB
        .prepare(
          `INSERT INTO wallet_ledger (id, user_id, entry_type, amount, balance_before, balance_after, reference, description)
           VALUES (?, ?, 'credit', ?, ?, ?, ?, '10% Agent Sales Bonus Claim')`
        )
        .bind(ledgerId, ledgerUserId, bonusAmount, balanceBefore, balanceAfter, claimId),
    ]);

    return withCors(
      createJsonResponse({
        success: true,
        message: `Claimed ₦${bonusAmount.toLocaleString()} (10% sales bonus).`,
        bonusClaimed: bonusAmount,
        newBalance: balanceAfter,
        balance: balanceAfter,
        current_balance: balanceAfter,
        totalCompletedSales: summary.totalCompletedSales,
        totalBonusEarned: summary.totalBonusEarned,
        totalBonusClaimed: toMoney(summary.totalBonusClaimed + bonusAmount),
        claimableBonus: 0,
      })
    );
  } catch (err) {
    return withCors(createJsonResponse({ success: false, error: err?.message || 'Failed to claim bonus.' }, 500));
  }
}

export default onRequestPost;
