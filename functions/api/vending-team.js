import { jsonResponse } from './auth/_helpers.js';

function extractGbFromName(name) {
  const str = String(name || '');
  const gbMatch = str.match(/(\d+(?:\.\d+)?)\s*GB/i);
  if (gbMatch) return Number(gbMatch[1]) || 0;
  const mbMatch = str.match(/(\d+(?:\.\d+)?)\s*MB/i);
  if (mbMatch) return Number(((Number(mbMatch[1]) || 0) / 1024).toFixed(3));
  return 0;
}

function toMoney(val) {
  const n = Number(val);
  return Number.isFinite(n) ? Number(n.toFixed(2)) : 0;
}

async function fetchLockedFundsFromD1(db) {
  if (!db) return { totalLockedFunds: 0, lockedFundsBreakdown: [] };

  try {
    const tableCheck = await db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('locked_funds', 'escrow_locks', 'wallet_locks') LIMIT 1"
      )
      .first();

    if (tableCheck?.name) {
      const tbl = tableCheck.name;
      const rowsRes = await db.prepare(`SELECT * FROM ${tbl} LIMIT 500`).all();
      const rows = Array.isArray(rowsRes?.results) ? rowsRes.results : [];
      const activeRows = rows.filter((r) => {
        const status = String(r.status || '').toLowerCase();
        return !status || status === 'locked' || status === 'active' || status === 'held';
      });
      const total = activeRows.reduce(
        (sum, r) => sum + toMoney(r.locked_amount ?? r.amount ?? r.balance ?? 0),
        0
      );
      return { totalLockedFunds: toMoney(total), lockedFundsBreakdown: activeRows };
    }

    const userColsRes = await db.prepare('PRAGMA table_info(users)').all();
    const cols = new Set(
      (Array.isArray(userColsRes?.results) ? userColsRes.results : []).map((c) =>
        String(c.name || '').toLowerCase()
      )
    );
    const lockCol = ['locked_balance', 'locked_amount', 'escrow_balance', 'held_balance'].find((c) =>
      cols.has(c)
    );

    if (lockCol) {
      const lockedUsersRes = await db
        .prepare(
          `SELECT id, uuid, email, full_name, ${lockCol} AS locked_amount
           FROM users
           WHERE CAST(COALESCE(${lockCol}, 0) AS REAL) > 0
           ORDER BY CAST(COALESCE(${lockCol}, 0) AS REAL) DESC
           LIMIT 500`
        )
        .all();
      const rows = Array.isArray(lockedUsersRes?.results) ? lockedUsersRes.results : [];
      const total = rows.reduce((sum, r) => sum + toMoney(r.locked_amount), 0);
      return { totalLockedFunds: toMoney(total), lockedFundsBreakdown: rows };
    }
  } catch {}

  return { totalLockedFunds: 0, lockedFundsBreakdown: [] };
}

export async function onRequestGet(context) {
  const { request, env } = context;

  const callerId = String(request.headers.get('X-User-Id') || '').trim();
  const callerEmailHeader = String(request.headers.get('X-User-Email') || '').trim().toLowerCase();
  const hasAuthHeader = Boolean(request.headers.get('Authorization'));

  const debug = {
    hasDbBinding: Boolean(env?.DB),
    callerId: callerId || null,
    callerEmailHeader: callerEmailHeader || null,
    hasAuthHeader,
    callerFound: null,
    tablesInDb: [],
    totalsRowRaw: null,
    userDirectoryRowsCount: 0,
    ordersRowsCount: 0,
    queryErrors: [],
  };

  try {
    if (!env?.DB) {
      return jsonResponse(
        {
          success: false,
          error: 'Database binding DB is missing.',
          debug,
        },
        500
      );
    }

    try {
      const tablesRes = await env.DB
        .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
        .all();
      debug.tablesInDb = Array.isArray(tablesRes?.results)
        ? tablesRes.results.map((t) => t.name)
        : [];
    } catch (e) {
      debug.queryErrors.push(`tables: ${e?.message || String(e)}`);
    }

    if (callerId || callerEmailHeader) {
      const lookupVal = callerId || callerEmailHeader;
      try {
        const caller = await env.DB
          .prepare('SELECT id, uuid, email, role, is_admin FROM users WHERE id = ? OR uuid = ? OR LOWER(email) = LOWER(?) LIMIT 1')
          .bind(lookupVal, lookupVal, lookupVal)
          .first();

        debug.callerFound = caller
          ? {
              id: caller.id,
              uuid: caller.uuid,
              email: caller.email,
              role: caller.role,
              is_admin: caller.is_admin,
            }
          : null;

        const allowed =
          caller &&
          (String(caller.email).toLowerCase() === 'mtlhumaid@gmail.com' ||
            caller.role === 'admin' ||
            Number(caller.is_admin) === 1);

        if (!allowed) {
          return jsonResponse(
            {
              success: false,
              error: 'Unauthorized team access.',
              debug,
            },
            403
          );
        }
      } catch (e) {
        debug.queryErrors.push(`callerLookup: ${e?.message || String(e)}`);
      }
    }

    let totalsRow = null;
    try {
      totalsRow = await env.DB
        .prepare('SELECT COUNT(*) AS total_users_count, COALESCE(SUM(CAST(COALESCE(balance, 0) AS REAL)), 0) AS total_all_users_balance FROM users')
        .first();
      debug.totalsRowRaw = totalsRow;
    } catch (e) {
      debug.queryErrors.push(`totalsRow: ${e?.message || String(e)}`);
    }

    let userDirectory = [];
    try {
      const usersRes = await env.DB
        .prepare('SELECT id, uuid, email, full_name, role, is_admin, balance, virtual_account_number, virtual_bank_name, virtual_account_name, created_at FROM users ORDER BY CAST(COALESCE(balance, 0) AS REAL) DESC, created_at DESC LIMIT 500')
        .all();
      userDirectory = Array.isArray(usersRes?.results) ? usersRes.results : [];
      debug.userDirectoryRowsCount = userDirectory.length;
    } catch (e) {
      debug.queryErrors.push(`usersRes: ${e?.message || String(e)}`);
    }

    const { totalLockedFunds, lockedFundsBreakdown } = await fetchLockedFundsFromD1(env.DB);

    let orders = [];
    try {
      const ordersRes = await env.DB
        .prepare('SELECT * FROM vending_orders ORDER BY created_at DESC LIMIT 200')
        .all();
      orders = Array.isArray(ordersRes?.results) ? ordersRes.results : [];
      debug.ordersRowsCount = orders.length;
    } catch (e) {
      debug.queryErrors.push(`ordersRes: ${e?.message || String(e)}`);
    }

    let totalRevenue = 0;
    let totalVolumeGB = 0;
    const dailyMap = new Map();
    const agentMap = new Map();

    const recentSales = orders.map((o) => {
      const amount = Number(o.amount || o.retail_price || 0);
      const gb = o.type === 'data' ? extractGbFromName(o.product_name || o.product_code) : 0;
      totalRevenue += amount;
      totalVolumeGB = Number((totalVolumeGB + gb).toFixed(2));

      const dateKey = String(o.created_at || '').slice(0, 10) || 'Today';
      const dayEntry = dailyMap.get(dateKey) || { date: dateKey, totalOrders: 0, volumeGB: 0, revenue: 0 };
      dayEntry.totalOrders += 1;
      dayEntry.volumeGB = Number((dayEntry.volumeGB + gb).toFixed(2));
      dayEntry.revenue = Number((dayEntry.revenue + amount).toFixed(2));
      dailyMap.set(dateKey, dayEntry);

      const agentKey = String(o.user_uuid || o.user_id || 'UNKNOWN');
      const agentEntry = agentMap.get(agentKey) || {
        userUuid: agentKey,
        agentId: agentKey,
        agentName: o.user_name || agentKey,
        ordersCount: 0,
        volumeGB: 0,
        revenueGenerated: 0,
      };
      agentEntry.ordersCount += 1;
      agentEntry.volumeGB = Number((agentEntry.volumeGB + gb).toFixed(2));
      agentEntry.revenueGenerated = Number((agentEntry.revenueGenerated + amount).toFixed(2));
      agentMap.set(agentKey, agentEntry);

      return {
        id: o.id,
        userUuid: agentKey,
        userId: agentKey,
        userName: o.user_name || agentKey,
        agentName: o.user_name || agentKey,
        productName: o.product_name || o.product_code,
        amount,
        price: amount,
        created_at: o.created_at,
      };
    });

    const dailyBreakdown = Array.from(dailyMap.values());
    const agentPerformance = Array.from(agentMap.values());
    const allUsersBalance = toMoney(totalsRow?.total_all_users_balance);
    const allUsersCount = Number(totalsRow?.total_users_count ?? userDirectory.length) || 0;

    return jsonResponse({
      success: true,
      summary: {
        totalRevenue,
        totalVolumeGB,
        totalOrders: orders.length,
        activeAgents: agentPerformance.length,
        totalUsers: allUsersCount,
        totalAllUsersBalance: allUsersBalance,
        totalLockedFunds,
      },
      userDirectory,
      lockedFundsBreakdown,
      dailyBreakdown,
      agentPerformance,
      recentSales,
      debug,
    });
  } catch (err) {
    return jsonResponse(
      {
        success: false,
        error: err?.message || 'Failed to load team sales.',
        debug,
      },
      500
    );
  }
}
