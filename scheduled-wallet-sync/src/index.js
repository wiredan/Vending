async function paystackGet(path, secretKey) {
  const res = await fetch(`https://api.paystack.co${path}`, {
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/json',
    },
  });
  if (!res.ok) return null;
  return await res.json().catch(() => null);
}

async function syncUserDeposits(env, userRow, secretKey) {
  let currentBalance = Number(userRow.balance) || 0;
  let creditedCount = 0;
  const ledgerUserId = userRow.uuid || userRow.id;
  const targetAccount = String(userRow.virtual_account_number || '').trim();
  const targetEmail = String(userRow.email || '').trim().toLowerCase();

  let txList = [];

  if (targetEmail) {
    const custRes = await paystackGet(
      `/customer/${encodeURIComponent(targetEmail)}`,
      secretKey
    );
    const customerId = custRes?.data?.id;
    if (customerId) {
      const txRes = await paystackGet(
        `/transaction?customer=${encodeURIComponent(String(customerId))}&status=success&perPage=25`,
        secretKey
      );
      if (Array.isArray(txRes?.data)) {
        txList = txRes.data;
      }
    }
  }

  if (txList.length === 0) {
    const fallbackRes = await paystackGet('/transaction?status=success&perPage=25', secretKey);
    if (Array.isArray(fallbackRes?.data)) {
      txList = fallbackRes.data;
    }
  }

  for (const tx of txList) {
    const txEmail = String(tx?.customer?.email || '').trim().toLowerCase();
    const txAcct = String(
      tx?.authorization?.receiver_bank_account_number ||
        tx?.metadata?.receiver_account_number ||
        ''
    ).trim();

    const matchesUser =
      (targetAccount && txAcct && txAcct === targetAccount) ||
      (targetEmail && txEmail && txEmail === targetEmail);

    if (!matchesUser) continue;

    const ref = String(tx?.reference || '').trim();
    const amountNaira = Number(Number(tx?.amount || 0) / 100);
    if (!ref || !Number.isFinite(amountNaira) || amountNaira <= 0) continue;

    const existing = await env.DB
      .prepare('SELECT id FROM wallet_ledger WHERE reference = ? LIMIT 1')
      .bind(ref)
      .first();

    if (existing) continue;

    const beforeBal = currentBalance;
    const afterBal = Number((beforeBal + amountNaira).toFixed(2));
    const ledgerId = crypto.randomUUID();

    try {
      await env.DB.batch([
        env.DB
          .prepare(
            `INSERT INTO wallet_ledger (
              id, user_id, entry_type, amount, balance_before, balance_after, reference, description
            ) VALUES (?, ?, 'credit', ?, ?, ?, ?, ?)`
          )
          .bind(
            ledgerId,
            ledgerUserId,
            amountNaira,
            beforeBal,
            afterBal,
            ref,
            `Auto-synced bank transfer (${targetAccount || targetEmail})`
          ),
        env.DB
          .prepare('UPDATE users SET balance = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
          .bind(afterBal, userRow.id),
      ]);

      currentBalance = afterBal;
      creditedCount += 1;
    } catch {
      const refreshed = await env.DB
        .prepare('SELECT balance FROM users WHERE id = ? LIMIT 1')
        .bind(userRow.id)
        .first();
      if (refreshed) {
        currentBalance = Number(refreshed.balance) || currentBalance;
      }
    }
  }

  return { creditedCount, currentBalance };
}

export async function runScheduledSync(env) {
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
         AND TRIM(virtual_account_number) != ''
       ORDER BY updated_at DESC
       LIMIT 100`
    )
    .all();

  const users = Array.isArray(usersRes?.results) ? usersRes.results : [];
  let totalCreditedUsers = 0;

  for (const userRow of users) {
    const result = await syncUserDeposits(env, userRow, secretKey);
    if (result.creditedCount > 0) {
      totalCreditedUsers += 1;
    }
  }

  return {
    ok: true,
    checkedUsers: users.length,
    totalCreditedUsers,
  };
}

export default {
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(runScheduledSync(env));
  },

  async fetch(request, env) {
    // Optional internal health check; blocks public trigger unless authorized
    const authHeader = request.headers.get('Authorization') || '';
    if (!env?.CRON_SECRET || authHeader !== `Bearer ${env.CRON_SECRET}`) {
      return new Response(JSON.stringify({ ok: false, error: 'Unauthorized' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    const summary = await runScheduledSync(env);
    return new Response(JSON.stringify(summary), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  },
};
