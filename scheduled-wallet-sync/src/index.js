async function fetchRecentSuccessfulTransactions(secretKey, perPage = 50) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 5000) : null;

  try {
    const res = await fetch(
      `https://api.paystack.co/transaction?status=success&perPage=${perPage}`,
      {
        headers: {
          Authorization: `Bearer ${secretKey}`,
          'Content-Type': 'application/json',
        },
        ...(controller ? { signal: controller.signal } : {}),
      }
    );
    if (!res.ok) return [];
    const data = await res.json().catch(() => null);
    return Array.isArray(data?.data) ? data.data : [];
  } catch {
    return [];
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function indexUsersForMatching(users) {
  const byAccount = new Map();
  const byEmail = new Map();

  for (const user of users) {
    const acct = String(user?.virtual_account_number || '').trim();
    const email = String(user?.email || '').trim().toLowerCase();
    if (acct && !byAccount.has(acct)) {
      byAccount.set(acct, user);
    }
    if (email && !byEmail.has(email)) {
      byEmail.set(email, user);
    }
  }

  return { byAccount, byEmail };
}

async function getExistingReferences(db, references) {
  const existing = new Set();
  if (!references.length) return existing;

  const chunkSize = 50;
  for (let i = 0; i < references.length; i += chunkSize) {
    const chunk = references.slice(i, i + chunkSize);
    const placeholders = chunk.map(() => '?').join(', ');
    const res = await db
      .prepare(`SELECT reference FROM wallet_ledger WHERE reference IN (${placeholders})`)
      .bind(...chunk)
      .all();

    const rows = Array.isArray(res?.results) ? res.results : [];
    for (const row of rows) {
      if (row?.reference) {
        existing.add(String(row.reference));
      }
    }
  }

  return existing;
}

export async function runWalletSync(env) {
  if (!env?.DB) {
    throw new Error('Database binding DB is missing.');
  }

  const secretKey = String(env?.PAYSTACK_SECRET_KEY || '').trim();
  if (!secretKey) {
    return { ok: false, reason: 'missing_paystack_secret' };
  }

  const usersRes = await env.DB
    .prepare(
      `SELECT id, uuid, email, balance, virtual_account_number
       FROM users
       WHERE virtual_account_number IS NOT NULL
         AND TRIM(virtual_account_number) != ''`
    )
    .all();

  const users = Array.isArray(usersRes?.results) ? usersRes.results : [];
  if (users.length === 0) {
    return {
      ok: true,
      paystackCalls: 0,
      checkedUsers: 0,
      creditedTransactions: 0,
    };
  }

  const txList = await fetchRecentSuccessfulTransactions(secretKey, 50);
  if (txList.length === 0) {
    return {
      ok: true,
      paystackCalls: 1,
      checkedUsers: users.length,
      creditedTransactions: 0,
    };
  }

  const { byAccount, byEmail } = indexUsersForMatching(users);
  const runningBalances = new Map(
    users.map((u) => [String(u.id), Number(u.balance) || 0])
  );

  const matchedCandidates = [];
  const seenRefsInBatch = new Set();

  for (const tx of txList) {
    const ref = String(tx?.reference || '').trim();
    const amountNaira = Number(Number(tx?.amount || 0) / 100);
    if (!ref || !Number.isFinite(amountNaira) || amountNaira <= 0) continue;
    if (seenRefsInBatch.has(ref)) continue;

    const txAcct = String(
      tx?.authorization?.receiver_bank_account_number ||
        tx?.metadata?.receiver_account_number ||
        ''
    ).trim();
    const txEmail = String(tx?.customer?.email || '').trim().toLowerCase();

    const matchedUser =
      (txAcct && byAccount.get(txAcct)) ||
      (txEmail && byEmail.get(txEmail)) ||
      null;

    if (!matchedUser) continue;

    seenRefsInBatch.add(ref);
    matchedCandidates.push({
      user: matchedUser,
      ref,
      amountNaira,
      txAcct,
    });
  }

  if (matchedCandidates.length === 0) {
    return {
      ok: true,
      paystackCalls: 1,
      checkedUsers: users.length,
      creditedTransactions: 0,
    };
  }

  const candidateRefs = matchedCandidates.map((c) => c.ref);
  const existingRefs = await getExistingReferences(env.DB, candidateRefs);
  const newDeposits = matchedCandidates.filter((c) => !existingRefs.has(c.ref));

  if (newDeposits.length === 0) {
    return {
      ok: true,
      paystackCalls: 1,
      checkedUsers: users.length,
      creditedTransactions: 0,
    };
  }

  const statements = [];
  let creditedTransactions = 0;

  for (const deposit of newDeposits) {
    const userKey = String(deposit.user.id);
    const beforeBal = runningBalances.get(userKey) ?? 0;
    const afterBal = Number((beforeBal + deposit.amountNaira).toFixed(2));
    const ledgerId = crypto.randomUUID();
    const ledgerUserId = deposit.user.uuid || deposit.user.id;
    const description = deposit.txAcct
      ? `Synced bank transfer (${deposit.txAcct})`
      : 'Synced Paystack deposit';

    runningBalances.set(userKey, afterBal);
    creditedTransactions += 1;

    statements.push(
      env.DB
        .prepare(
          `INSERT INTO wallet_ledger (
            id, user_id, entry_type, amount, balance_before, balance_after, reference, description
          ) VALUES (?, ?, 'credit', ?, ?, ?, ?, ?)`
        )
        .bind(
          ledgerId,
          ledgerUserId,
          deposit.amountNaira,
          beforeBal,
          afterBal,
          deposit.ref,
          description
        ),
      env.DB
        .prepare('UPDATE users SET balance = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
        .bind(afterBal, deposit.user.id)
    );
  }

  try {
    await env.DB.batch(statements);
  } catch {
    for (const deposit of newDeposits) {
      const already = await env.DB
        .prepare('SELECT id FROM wallet_ledger WHERE reference = ? LIMIT 1')
        .bind(deposit.ref)
        .first();
      if (already) continue;

      const freshUser = await env.DB
        .prepare('SELECT balance FROM users WHERE id = ? LIMIT 1')
        .bind(deposit.user.id)
        .first();
      const base = Number(freshUser?.balance) || 0;
      const next = Number((base + deposit.amountNaira).toFixed(2));
      const lid = crypto.randomUUID();
      const uid = deposit.user.uuid || deposit.user.id;

      try {
        await env.DB.batch([
          env.DB
            .prepare(
              `INSERT INTO wallet_ledger (
                id, user_id, entry_type, amount, balance_before, balance_after, reference, description
              ) VALUES (?, ?, 'credit', ?, ?, ?, ?, ?)`
            )
            .bind(
              lid,
              uid,
              deposit.amountNaira,
              base,
              next,
              deposit.ref,
              'Synced bank transfer deposit'
            ),
          env.DB
            .prepare('UPDATE users SET balance = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
            .bind(next, deposit.user.id),
        ]);
      } catch {}
    }
  }

  return {
    ok: true,
    paystackCalls: 1,
    checkedUsers: users.length,
    creditedTransactions,
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/api/wallet/sync') {
      const authHeader = request.headers.get('Authorization') || '';
      if (!env?.CRON_SECRET || authHeader !== `Bearer ${env.CRON_SECRET}`) {
        return new Response(JSON.stringify({ ok: false, error: 'Unauthorized' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      try {
        const summary = await runWalletSync(env);
        return new Response(JSON.stringify(summary), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      } catch (err) {
        return new Response(
          JSON.stringify({ ok: false, error: err?.message || 'Wallet sync failed.' }),
          {
            status: 500,
            headers: { 'Content-Type': 'application/json' },
          }
        );
      }
    }

    if (env?.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response(JSON.stringify({ ok: false, error: 'Assets binding missing.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  },
};
