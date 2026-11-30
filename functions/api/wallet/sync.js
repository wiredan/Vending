import { jsonResponse } from '../auth/_helpers.js';

function toMoneyNumber(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Number(num.toFixed(2));
}

function extractReceiverAccount(tx) {
  return String(
    tx?.authorization?.receiver_bank_account_number ||
      tx?.metadata?.receiver_account_number ||
      tx?.metadata?.virtual_account_number ||
      tx?.dedicated_account?.account_number ||
      ''
  ).trim();
}

export async function syncUserVirtualAccountDeposits(env, userRow) {
  let syncedNewDeposits = 0;
  let currentBalance = toMoneyNumber(userRow?.balance);
  const ledgerUserId = userRow?.uuid || userRow?.id;

  if (!env?.PAYSTACK_SECRET_KEY || !userRow?.virtual_account_number) {
    return { currentBalance, syncedNewDeposits };
  }

  const userAcct = String(userRow.virtual_account_number || '').trim();
  const userEmail = String(userRow.email || '').trim().toLowerCase();
  const userCustomerCode = String(userRow.paystack_customer_code || '').trim();

  const paystackRes = await fetch(
    'https://api.paystack.co/transaction?status=success&perPage=100',
    {
      headers: {
        Authorization: `Bearer ${env.PAYSTACK_SECRET_KEY}`,
        'Content-Type': 'application/json',
      },
    }
  );

  if (!paystackRes.ok) {
    return { currentBalance, syncedNewDeposits };
  }

  const paystackData = await paystackRes.json().catch(() => null);
  const txList = Array.isArray(paystackData?.data) ? paystackData.data : [];

  for (const tx of txList) {
    if (String(tx?.status || '').toLowerCase() !== 'success') continue;

    const txEmail = String(tx?.customer?.email || '').trim().toLowerCase();
    const txCustomerCode = String(tx?.customer?.customer_code || '').trim();
    const txAcct = extractReceiverAccount(tx);

    const matchesUser =
      (userAcct && txAcct && txAcct === userAcct) ||
      (userCustomerCode && txCustomerCode && txCustomerCode === userCustomerCode) ||
      (userEmail && txEmail && txEmail === userEmail);

    if (!matchesUser) continue;

    const ref = String(tx?.reference || '').trim();
    const amountNaira = toMoneyNumber(Number(tx?.amount || 0) / 100);
    if (!ref || amountNaira <= 0) continue;

    const existingLedger = await env.DB
      .prepare('SELECT id FROM wallet_ledger WHERE reference = ? LIMIT 1')
      .bind(ref)
      .first();

    if (existingLedger) continue;

    const freshUser = await env.DB
      .prepare('SELECT balance FROM users WHERE id = ? LIMIT 1')
      .bind(userRow.id)
      .first();

    const beforeBal = toMoneyNumber(freshUser?.balance ?? currentBalance);
    const afterBal = toMoneyNumber(beforeBal + amountNaira);
    const ledgerId = crypto.randomUUID();

    try {
      await env.DB.batch([
        env.DB
          .prepare(
            `INSERT INTO wallet_ledger (id, user_id, entry_type, amount, balance_before, balance_after, reference, description)
             VALUES (?, ?, 'credit', ?, ?, ?, ?, ?)`
          )
          .bind(
            ledgerId,
            ledgerUserId,
            amountNaira,
            beforeBal,
            afterBal,
            ref,
            txAcct
              ? `Virtual account bank transfer (${txAcct})`
              : 'Virtual account bank transfer deposit'
          ),
        env.DB
          .prepare(
            `UPDATE users
             SET balance = ROUND(CAST(COALESCE(balance, 0) AS REAL) + ?, 2),
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = ?`
          )
          .bind(amountNaira, userRow.id),
      ]);

      currentBalance = afterBal;
      syncedNewDeposits += 1;
    } catch {
      // Unique reference conflict from a concurrent sync request; skip safely
    }
  }

  const latestRow = await env.DB
    .prepare('SELECT balance FROM users WHERE id = ? LIMIT 1')
    .bind(userRow.id)
    .first();

  if (latestRow) {
    currentBalance = toMoneyNumber(latestRow.balance);
  }

  return { currentBalance, syncedNewDeposits };
}

export async function onRequestPost(context) {
  const { request, env } = context;

  try {
    if (!env?.DB) {
      return jsonResponse({ success: false, error: 'Database binding DB is missing.' }, 500);
    }

    const body = await request.json().catch(() => ({}));
    const uid = String(body?.user_id || body?.userId || request.headers.get('X-User-Id') || '').trim();
    const email = String(body?.email || '').trim().toLowerCase();

    if (!uid && !email) {
      return jsonResponse({ success: false, error: 'userId or email is required.' }, 400);
    }

    const userRow = uid
      ? await env.DB.prepare('SELECT * FROM users WHERE id = ? OR uuid = ? LIMIT 1').bind(uid, uid).first()
      : await env.DB.prepare('SELECT * FROM users WHERE lower(email) = lower(?) LIMIT 1').bind(email).first();

    if (!userRow) {
      return jsonResponse({ success: false, error: 'User account not found.' }, 404);
    }

    const { currentBalance, syncedNewDeposits } = await syncUserVirtualAccountDeposits(env, userRow);

    return jsonResponse({
      success: true,
      balance: currentBalance,
      current_balance: currentBalance,
      synced_new_deposits: syncedNewDeposits,
    });
  } catch (err) {
    return jsonResponse({ success: false, error: err?.message || 'Wallet sync failed.' }, 500);
  }
}
