import { jsonResponse } from '../auth/_helpers.js';
import { syncUserVirtualAccountDeposits } from './sync.js';

export async function onRequestGet(context) {
  const { request, env } = context;

  try {
    if (!env?.DB) {
      return jsonResponse({ success: false, error: 'Database binding DB is missing.' }, 500);
    }

    const url = new URL(request.url);
    const uid = String(
      url.searchParams.get('userId') ||
        url.searchParams.get('user_id') ||
        url.searchParams.get('id') ||
        url.searchParams.get('uuid') ||
        request.headers.get('X-User-Id') ||
        ''
    ).trim();

    if (!uid) {
      return jsonResponse({ success: false, error: 'userId is required.' }, 400);
    }

    const typeParam = String(url.searchParams.get('type') || '').trim().toLowerCase();
    const entryTypeFilter =
      typeParam === 'credit' || typeParam === 'debit' ? typeParam : '';

    const limit = Math.max(1, Math.min(200, Number(url.searchParams.get('limit') || 50) || 50));
    const offset = Math.max(0, Number(url.searchParams.get('offset') || 0) || 0);

    let userRow = await env.DB
      .prepare('SELECT * FROM users WHERE id = ? OR uuid = ? LIMIT 1')
      .bind(uid, uid)
      .first();

    if (userRow && url.searchParams.get('sync') !== 'false') {
      try {
        await syncUserVirtualAccountDeposits(env, userRow);
        userRow = await env.DB
          .prepare('SELECT * FROM users WHERE id = ? LIMIT 1')
          .bind(userRow.id)
          .first();
      } catch {}
    }

    const identifiers = Array.from(
      new Set([uid, userRow?.id, userRow?.uuid].filter(Boolean).map(String))
    );

    const placeholders = identifiers.map(() => '?').join(', ');
    const whereParts = [`user_id IN (${placeholders})`];
    const bindings = [...identifiers];

    if (entryTypeFilter) {
      whereParts.push('lower(entry_type) = ?');
      bindings.push(entryTypeFilter);
    }

    const whereClause = whereParts.join(' AND ');

    const countRow = await env.DB
      .prepare(`SELECT COUNT(*) AS total FROM wallet_ledger WHERE ${whereClause}`)
      .bind(...bindings)
      .first();

    const summaryRow = await env.DB
      .prepare(
        `SELECT
          COALESCE(SUM(CASE WHEN lower(entry_type) = 'credit' THEN amount ELSE 0 END), 0) AS total_credits,
          COALESCE(SUM(CASE WHEN lower(entry_type) = 'debit' THEN amount ELSE 0 END), 0) AS total_debits
         FROM wallet_ledger
         WHERE user_id IN (${placeholders})`
      )
      .bind(...identifiers)
      .first();

    const rowsResult = await env.DB
      .prepare(
        `SELECT
          id, user_id, entry_type, amount, balance_before, balance_after, reference, description, created_at
         FROM wallet_ledger
         WHERE ${whereClause}
         ORDER BY created_at DESC, rowid DESC
         LIMIT ? OFFSET ?`
      )
      .bind(...bindings, limit, offset)
      .all();

    const rows = Array.isArray(rowsResult?.results) ? rowsResult.results : [];
    const entries = rows.map((row) => ({
      id: row.id,
      userId: row.user_id,
      entryType: String(row.entry_type || '').toLowerCase(),
      amount: Number(row.amount) || 0,
      balanceBefore: Number(row.balance_before) || 0,
      balanceAfter: Number(row.balance_after) || 0,
      reference: row.reference || '',
      description: row.description || '',
      createdAt: row.created_at,
    }));

    return jsonResponse({
      success: true,
      entries,
      total: Number(countRow?.total) || entries.length,
      limit,
      offset,
      currentBalance: userRow ? Number(userRow.balance) || 0 : null,
      summary: {
        totalCredits: Number(Number(summaryRow?.total_credits || 0).toFixed(2)),
        totalDebits: Number(Number(summaryRow?.total_debits || 0).toFixed(2)),
      },
    });
  } catch (err) {
    return jsonResponse({ success: false, error: err?.message || 'Failed to load wallet ledger.' }, 500);
  }
}
