import {
  hashPassword,
  verifyPassword,
  signToken,
  formatPublicUser,
} from '../../functions/api/auth/_helpers.js';
import { getCatalogPackages } from '../../functions/api/utils/meledataCatalog.js';
import * as purchaseModule from '../../functions/api/vending/purchase.js';

const VENDING_CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-User-Id',
};

function withVendingCors(response) {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(VENDING_CORS_HEADERS)) {
    headers.set(key, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function fetchRecentSuccessfulTransactions(secretKey, perPage = 100) {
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
  const byIdOrUuid = new Map();

  for (const user of users) {
    const acct = String(user?.virtual_account_number || '').trim();
    const email = String(user?.email || '').trim().toLowerCase();
    if (acct && !byAccount.has(acct)) {
      byAccount.set(acct, user);
    }
    if (email && !byEmail.has(email)) {
      byEmail.set(email, user);
    }
    if (user?.id !== undefined && user?.id !== null) {
      byIdOrUuid.set(String(user.id), user);
    }
    if (user?.uuid) {
      byIdOrUuid.set(String(user.uuid), user);
    }
  }

  return { byAccount, byEmail, byIdOrUuid };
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

export async function runWalletSync(env, options = {}) {
  if (!env?.DB) {
    throw new Error('Database binding DB is missing.');
  }

  const targetUserId = String(options?.userId || '').trim();
  const targetEmail = String(options?.email || '').trim().toLowerCase();

  const secretKey = String(env?.PAYSTACK_SECRET_KEY || '').trim();
  if (!secretKey) {
    let targetBalance = null;
    if (targetUserId || targetEmail) {
      const row = targetUserId
        ? await env.DB
            .prepare('SELECT id, uuid, email, balance FROM users WHERE id = ? OR uuid = ? LIMIT 1')
            .bind(targetUserId, targetUserId)
            .first()
        : await env.DB
            .prepare('SELECT id, uuid, email, balance FROM users WHERE lower(email) = lower(?) LIMIT 1')
            .bind(targetEmail)
            .first();
      if (row) targetBalance = Number(row.balance) || 0;
    }
    return {
      ok: false,
      success: false,
      reason: 'missing_paystack_secret',
      synced_new_deposits: 0,
      creditedTransactions: 0,
      current_balance: targetBalance,
    };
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
      success: true,
      paystackCalls: 0,
      checkedUsers: 0,
      creditedTransactions: 0,
      synced_new_deposits: 0,
      current_balance: null,
    };
  }

  const { byAccount, byEmail, byIdOrUuid } = indexUsersForMatching(users);
  const scopedUser =
    (targetUserId && byIdOrUuid.get(targetUserId)) ||
    (targetEmail && byEmail.get(targetEmail)) ||
    null;

  const txList = await fetchRecentSuccessfulTransactions(secretKey, 100);
  const runningBalances = new Map(
    users.map((u) => [String(u.id), Number(u.balance) || 0])
  );

  if (txList.length === 0) {
    const latestBal = scopedUser
      ? runningBalances.get(String(scopedUser.id)) ?? 0
      : null;
    return {
      ok: true,
      success: true,
      paystackCalls: 1,
      checkedUsers: users.length,
      creditedTransactions: 0,
      synced_new_deposits: 0,
      current_balance: latestBal,
    };
  }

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
        tx?.metadata?.virtual_account_number ||
        tx?.metadata?.account_number ||
        tx?.dedicated_account?.account_number ||
        ''
    ).trim();
    const txEmail = String(tx?.customer?.email || '').trim().toLowerCase();

    const matchedUser =
      (txAcct && byAccount.get(txAcct)) ||
      (txEmail && byEmail.get(txEmail)) ||
      null;

    if (!matchedUser) continue;

    if (scopedUser && String(matchedUser.id) !== String(scopedUser.id)) {
      continue;
    }

    seenRefsInBatch.add(ref);
    matchedCandidates.push({
      user: matchedUser,
      ref,
      amountNaira,
      txAcct,
    });
  }

  if (matchedCandidates.length === 0) {
    const latestBal = scopedUser
      ? runningBalances.get(String(scopedUser.id)) ?? 0
      : null;
    return {
      ok: true,
      success: true,
      paystackCalls: 1,
      checkedUsers: users.length,
      creditedTransactions: 0,
      synced_new_deposits: 0,
      current_balance: latestBal,
    };
  }

  const candidateRefs = matchedCandidates.map((c) => c.ref);
  const existingRefs = await getExistingReferences(env.DB, candidateRefs);
  const newDeposits = matchedCandidates.filter((c) => !existingRefs.has(c.ref));

  if (newDeposits.length === 0) {
    const latestBal = scopedUser
      ? runningBalances.get(String(scopedUser.id)) ?? 0
      : null;
    return {
      ok: true,
      success: true,
      paystackCalls: 1,
      checkedUsers: users.length,
      creditedTransactions: 0,
      synced_new_deposits: 0,
      current_balance: latestBal,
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
        runningBalances.set(String(deposit.user.id), next);
      } catch {}
    }
  }

  let latestBalance = null;
  if (scopedUser) {
    const freshScoped = await env.DB
      .prepare('SELECT balance FROM users WHERE id = ? LIMIT 1')
      .bind(scopedUser.id)
      .first();
    latestBalance = Number(freshScoped?.balance ?? runningBalances.get(String(scopedUser.id)) ?? 0);
  }

  return {
    ok: true,
    success: true,
    paystackCalls: 1,
    checkedUsers: users.length,
    creditedTransactions,
    synced_new_deposits: creditedTransactions,
    current_balance: latestBalance,
  };
}

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function normalizePhone(rawPhone) {
  const digits = String(rawPhone || '').replace(/\D+/g, '');
  if (!digits) return '';
  if (digits.startsWith('234') && digits.length >= 13) {
    return `0${digits.slice(3, 13)}`;
  }
  return digits;
}

function isDeliverableEmail(value) {
  const email = String(value || '').trim().toLowerCase();
  if (!email || !email.includes('@')) return false;
  if (email.endsWith('.local')) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function resolvePaystackEmail({ explicitEmail, userEmail, phone, userId }) {
  if (isDeliverableEmail(explicitEmail)) {
    return String(explicitEmail).trim().toLowerCase();
  }
  if (isDeliverableEmail(userEmail)) {
    return String(userEmail).trim().toLowerCase();
  }
  const cleanPhone = normalizePhone(phone);
  if (cleanPhone) {
    return `${cleanPhone}@datapurchase.uk`;
  }
  const cleanUid = String(userId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  return cleanUid ? `user-${cleanUid}@datapurchase.uk` : '';
}

function buildVirtualAccountPayload(row) {
  if (!row?.virtual_account_number) return null;
  const accountName =
    String(row.virtual_account_name || '').trim() ||
    String(row.full_name || '').trim() ||
    String(row.phone || '').trim() ||
    String(row.email || '').trim() ||
    'Wiredan User';

  return {
    accountNumber: String(row.virtual_account_number).trim(),
    bankName: String(row.virtual_bank_name || '').trim() || 'Paystack-Titan',
    accountName,
    accountHolderName: accountName,
  };
}

async function savePaystackCustomerCode(db, userId, customerCode) {
  const cleanCode = String(customerCode || '').trim();
  if (!db || !userId || !cleanCode) return;
  try {
    await db
      .prepare(
        `UPDATE users
         SET paystack_customer_code = COALESCE(NULLIF(paystack_customer_code, ''), ?),
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`
      )
      .bind(cleanCode, userId)
      .run();
  } catch {}
}

async function provisionPaystackTitanAccount(secretKey, { email, firstName, lastName, phone, customerCode: existingCode }) {
  const cleanKey = String(secretKey || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanKey || !cleanEmail) {
    return {
      accountNumber: null,
      bankName: null,
      accountName: '',
      customerCode: String(existingCode || '').trim() || null,
      pending: true,
      error: !cleanKey
        ? 'PAYSTACK_SECRET_KEY is not configured.'
        : 'Valid email is required for Paystack virtual account provisioning.',
    };
  }

  const headers = {
    Authorization: `Bearer ${cleanKey}`,
    'Content-Type': 'application/json',
  };

  try {
    let customerCode = String(existingCode || '').trim();

    if (!customerCode) {
      const customerRes = await fetch('https://api.paystack.co/customer', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          email: cleanEmail,
          first_name: String(firstName || '').trim() || 'Wiredan',
          last_name: String(lastName || '').trim() || 'User',
          ...(phone ? { phone: String(phone).trim() } : {}),
        }),
      });
      const customerJson = await customerRes.json().catch(() => null);
      customerCode = String(
        customerJson?.data?.customer_code || customerJson?.data?.id || ''
      ).trim();

      if (!customerCode) {
        const lookupRes = await fetch(
          `https://api.paystack.co/customer/${encodeURIComponent(cleanEmail)}`,
          { method: 'GET', headers }
        );
        const lookupJson = await lookupRes.json().catch(() => null);
        customerCode = String(
          lookupJson?.data?.customer_code || lookupJson?.data?.id || ''
        ).trim();
      }

      if (!customerCode) {
        return {
          accountNumber: null,
          bankName: null,
          accountName: '',
          customerCode: null,
          pending: true,
          error:
            customerJson?.message ||
            'Paystack-Titan virtual account is not yet assigned. Awaiting Paystack provisioning.',
        };
      }
    }

    const dvaRes = await fetch('https://api.paystack.co/dedicated_account', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        customer: customerCode,
        preferred_bank: 'titan-paystack',
      }),
    });
    const dvaJson = await dvaRes.json().catch(() => null);
    const dvaData = dvaJson?.data || null;
    const accountNumber = String(dvaData?.account_number || '').trim();

    if (!dvaRes.ok || !dvaJson?.status || !accountNumber) {
      return {
        accountNumber: null,
        bankName: null,
        accountName: String(dvaData?.account_name || '').trim() || '',
        customerCode,
        pending: true,
        error:
          dvaJson?.message ||
          'Paystack-Titan virtual account is not yet assigned. Awaiting Paystack provisioning.',
      };
    }

    return {
      accountNumber,
      bankName: String(dvaData?.bank?.name || 'Paystack-Titan').trim() || 'Paystack-Titan',
      accountName: String(dvaData?.account_name || '').trim() || '',
      customerCode,
      pending: false,
      error: null,
    };
  } catch (err) {
    return {
      accountNumber: null,
      bankName: null,
      accountName: '',
      customerCode: String(existingCode || '').trim() || null,
      pending: true,
      error:
        err?.message ||
        'Paystack-Titan virtual account is not yet assigned. Awaiting Paystack provisioning.',
    };
  }
}

async function handleCreateVirtualAccount(request, env) {
  if (!env?.DB) {
    return jsonResponse({ success: false, error: 'Database binding DB is missing.' }, 500);
  }

  if (request.method !== 'POST') {
    return jsonResponse({ success: false, error: 'Method not allowed' }, 405);
  }

  const body = await request.json().catch(() => ({}));
  const uid = String(
    body?.userId || body?.user_id || request.headers.get('X-User-Id') || ''
  ).trim();
  const email = String(body?.email || '').trim().toLowerCase();
  const firstName = String(body?.firstName || body?.first_name || '').trim();
  const lastName = String(body?.lastName || body?.last_name || '').trim();
  const phone = normalizePhone(String(body?.phone || body?.phoneNumber || '').trim());

  const userRow = uid
    ? await env.DB
        .prepare('SELECT * FROM users WHERE id = ? OR uuid = ? LIMIT 1')
        .bind(uid, uid)
        .first()
    : email
      ? await env.DB
          .prepare('SELECT * FROM users WHERE lower(email) = lower(?) LIMIT 1')
          .bind(email)
          .first()
      : phone
        ? await env.DB
            .prepare('SELECT * FROM users WHERE phone = ? LIMIT 1')
            .bind(phone)
            .first()
        : null;

  if (!userRow) {
    return jsonResponse({ success: false, error: 'User account not found.' }, 404);
  }

  const resolvedPhone = phone || String(userRow.phone || '').trim();
  const resolvedEmail = resolvePaystackEmail({
    explicitEmail: email,
    userEmail: userRow.email,
    phone: resolvedPhone,
    userId: userRow.uuid || userRow.id,
  });
  const savedEmail = isDeliverableEmail(email)
    ? email
    : isDeliverableEmail(userRow.email)
      ? String(userRow.email).trim().toLowerCase()
      : resolvedEmail;
  const resolvedFirst = firstName || String(userRow.first_name || '').trim();
  const resolvedLast = lastName || String(userRow.last_name || '').trim();

  let accountNumber = String(userRow.virtual_account_number || '').trim() || null;
  let bankName = accountNumber
    ? String(userRow.virtual_bank_name || '').trim() || 'Paystack-Titan'
    : null;
  let accountName =
    String(userRow.virtual_account_name || '').trim() ||
    `${resolvedFirst} ${resolvedLast}`.trim() ||
    userRow.full_name ||
    resolvedPhone ||
    resolvedEmail ||
    'Wiredan User';
  let provisioningError =
    'Paystack-Titan virtual account is not yet assigned. Awaiting Paystack provisioning.';

  if (!accountNumber || String(userRow.virtual_bank_name || '').trim() === 'Wiredan-Vault') {
    const titanAcct = await provisionPaystackTitanAccount(env?.PAYSTACK_SECRET_KEY, {
      email: resolvedEmail,
      firstName: resolvedFirst,
      lastName: resolvedLast,
      phone: resolvedPhone,
      customerCode: userRow.paystack_customer_code || '',
    });

    if (titanAcct?.customerCode) {
      await savePaystackCustomerCode(env.DB, userRow.id, titanAcct.customerCode);
    }

    if (titanAcct?.accountNumber) {
      accountNumber = titanAcct.accountNumber;
      bankName = titanAcct.bankName || 'Paystack-Titan';
      if (titanAcct.accountName) {
        accountName = titanAcct.accountName;
      }
    } else {
      if (titanAcct?.error) {
        provisioningError = titanAcct.error;
      }
      if (String(userRow.virtual_bank_name || '').trim() === 'Wiredan-Vault') {
        accountNumber = null;
        bankName = null;
      }
    }
  }

  const combinedName = `${firstName} ${lastName}`.trim();
  const nextKycVerified = accountNumber ? 1 : Number(userRow.kyc_verified) ? 1 : 0;
  const nextKycStatus = accountNumber
    ? 'verified'
    : String(userRow.kyc_status || '').trim() || 'unverified';

  await env.DB
    .prepare(
      `UPDATE users
       SET email = COALESCE(NULLIF(?, ''), email),
           first_name = COALESCE(NULLIF(?, ''), first_name),
           last_name = COALESCE(NULLIF(?, ''), last_name),
           full_name = CASE WHEN COALESCE(full_name, '') = '' AND ? != '' THEN ? ELSE full_name END,
           phone = COALESCE(NULLIF(?, ''), phone),
           kyc_verified = ?,
           kyc_status = ?,
           virtual_account_number = ?,
           virtual_bank_name = ?,
           virtual_account_name = ?,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`
    )
    .bind(
      savedEmail,
      firstName,
      lastName,
      combinedName,
      combinedName,
      resolvedPhone,
      nextKycVerified,
      nextKycStatus,
      accountNumber,
      bankName,
      accountName,
      userRow.id
    )
    .run();

  if (!accountNumber) {
    return jsonResponse({
      success: false,
      pending: true,
      accountNumber: null,
      bankName: null,
      accountName,
      accountHolderName: accountName,
      error: provisioningError,
    });
  }

  return jsonResponse({
    success: true,
    accountNumber,
    bankName,
    accountName,
    accountHolderName: accountName,
  });
}

async function handleWalletBalance(request, env) {
  if (!env?.DB) {
    return jsonResponse({ success: false, error: 'Database binding DB is missing.' }, 500);
  }

  if (request.method !== 'GET') {
    return jsonResponse({ success: false, error: 'Method not allowed' }, 405);
  }

  const url = new URL(request.url);
  const uid = String(
    url.searchParams.get('userId') ||
      url.searchParams.get('id') ||
      request.headers.get('X-User-Id') ||
      ''
  ).trim();

  if (!uid) {
    return jsonResponse({ success: false, error: 'userId is required.' }, 400);
  }

  const row = await env.DB
    .prepare('SELECT * FROM users WHERE id = ? OR uuid = ? LIMIT 1')
    .bind(uid, uid)
    .first();

  if (!row) {
    return jsonResponse({ success: false, error: 'User wallet not found.' }, 404);
  }

  const shouldSync = url.searchParams.get('sync') !== 'false';
  let activeRow = row;
  if (shouldSync && row.virtual_account_number && env?.PAYSTACK_SECRET_KEY) {
    try {
      const syncResult = await runWalletSync(env, {
        userId: row.uuid || row.id,
        email: row.email,
      });
      if (syncResult?.synced_new_deposits > 0 || Number.isFinite(Number(syncResult?.current_balance))) {
        const refreshed = await env.DB
          .prepare('SELECT * FROM users WHERE id = ? LIMIT 1')
          .bind(row.id)
          .first();
        if (refreshed) activeRow = refreshed;
      }
    } catch {}
  }

  return jsonResponse({
    success: true,
    userId: activeRow.uuid || activeRow.id,
    balance: Number(activeRow.balance) || 0,
    current_balance: Number(activeRow.balance) || 0,
    virtualAccount: buildVirtualAccountPayload(activeRow),
  });
}

async function handleWalletSpend(request, env) {
  if (!env?.DB) {
    return jsonResponse({ success: false, error: 'Database binding DB is missing.' }, 500);
  }

  if (request.method !== 'POST') {
    return jsonResponse({ success: false, error: 'Method not allowed' }, 405);
  }

  const body = await request.json().catch(() => ({}));
  const uid = String(
    body?.userId || body?.user_id || request.headers.get('X-User-Id') || ''
  ).trim();
  const amount = Number(body?.amount);
  const reference = String(body?.reference || `SPEND-${crypto.randomUUID()}`).trim();
  const description = String(body?.description || body?.reason || 'Fiat wallet spend').trim();

  if (!uid) {
    return jsonResponse({ success: false, error: 'userId is required.' }, 400);
  }

  if (!Number.isFinite(amount) || amount <= 0) {
    return jsonResponse({ success: false, error: 'Valid positive amount is required.' }, 400);
  }

  const existingLedger = await env.DB
    .prepare('SELECT id, balance_after FROM wallet_ledger WHERE reference = ? LIMIT 1')
    .bind(reference)
    .first();

  if (existingLedger) {
    const userRow = await env.DB
      .prepare('SELECT id, uuid, balance FROM users WHERE id = ? OR uuid = ? LIMIT 1')
      .bind(uid, uid)
      .first();
    const bal = Number(userRow?.balance ?? existingLedger.balance_after ?? 0);
    return jsonResponse({
      success: true,
      idempotent: true,
      reference,
      balance: bal,
      current_balance: bal,
    });
  }

  const userRow = await env.DB
    .prepare('SELECT id, uuid, balance FROM users WHERE id = ? OR uuid = ? LIMIT 1')
    .bind(uid, uid)
    .first();

  if (!userRow) {
    return jsonResponse({ success: false, error: 'User account not found.' }, 404);
  }

  const beforeBal = Number(userRow.balance) || 0;
  if (beforeBal < amount) {
    return jsonResponse(
      {
        success: false,
        error: 'Insufficient fiat wallet balance.',
        balance: beforeBal,
        current_balance: beforeBal,
      },
      400
    );
  }

  const afterBal = Number((beforeBal - amount).toFixed(2));
  const ledgerId = crypto.randomUUID();
  const ledgerUserId = userRow.uuid || userRow.id;

  const updateRes = await env.DB
    .prepare(
      `UPDATE users
       SET balance = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND balance >= ?`
    )
    .bind(afterBal, userRow.id, amount)
    .run();

  const changes = Number(updateRes?.meta?.changes ?? 0);
  if (changes === 0) {
    const latest = await env.DB
      .prepare('SELECT balance FROM users WHERE id = ? LIMIT 1')
      .bind(userRow.id)
      .first();
    const latestBal = Number(latest?.balance) || 0;
    return jsonResponse(
      {
        success: false,
        error: 'Insufficient fiat wallet balance.',
        balance: latestBal,
        current_balance: latestBal,
      },
      400
    );
  }

  await env.DB
    .prepare(
      `INSERT INTO wallet_ledger (
        id, user_id, entry_type, amount, balance_before, balance_after, reference, description
      ) VALUES (?, ?, 'debit', ?, ?, ?, ?, ?)`
    )
    .bind(ledgerId, ledgerUserId, amount, beforeBal, afterBal, reference, description)
    .run();

  return jsonResponse({
    success: true,
    reference,
    amount,
    balance_before: beforeBal,
    balance: afterBal,
    current_balance: afterBal,
  });
}

async function handleUserMe(request, env) {
  if (!env?.DB) {
    return jsonResponse({ success: false, error: 'Database binding DB is missing.' }, 500);
  }

  if (request.method !== 'GET') {
    return jsonResponse({ success: false, error: 'Method not allowed' }, 405);
  }

  const url = new URL(request.url);
  const idParam = String(
    url.searchParams.get('id') ||
      url.searchParams.get('uuid') ||
      request.headers.get('X-User-Id') ||
      ''
  ).trim();

  if (!idParam) {
    return jsonResponse({ success: false, error: 'User id or uuid is required.' }, 400);
  }

  const row = await env.DB
    .prepare('SELECT * FROM users WHERE id = ? OR uuid = ? LIMIT 1')
    .bind(idParam, idParam)
    .first();

  if (!row) {
    return jsonResponse({ success: false, error: 'User not found.' }, 404);
  }

  const publicUser = formatPublicUser(row);
  return jsonResponse({
    success: true,
    ...publicUser,
    user: publicUser,
    virtualAccount: buildVirtualAccountPayload(row),
  });
}

async function handleAuthGoogle(request, env) {
  if (!env?.DB) {
    return jsonResponse({ success: false, error: 'Database binding DB is missing.' }, 500);
  }

  if (request.method !== 'POST') {
    return jsonResponse({ success: false, error: 'Method not allowed' }, 405);
  }

  const body = await request.json().catch(() => ({}));
  const credential = String(body?.credential || body?.idToken || '').trim();
  if (!credential) {
    return jsonResponse({ success: false, error: 'Google credential token is required.' }, 400);
  }

  const verifyUrl = `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`;
  const googleRes = await fetch(verifyUrl);
  if (!googleRes.ok) {
    return jsonResponse({ success: false, error: 'Invalid Google token.' }, 401);
  }

  const googlePayload = await googleRes.json().catch(() => null);
  const email = String(googlePayload?.email || '').trim().toLowerCase();
  const emailVerified =
    googlePayload?.email_verified === true || googlePayload?.email_verified === 'true';

  if (!email || !emailVerified) {
    return jsonResponse({ success: false, error: 'Google email is not verified.' }, 401);
  }

  if (env?.GOOGLE_CLIENT_ID && googlePayload?.aud && googlePayload.aud !== env.GOOGLE_CLIENT_ID) {
    return jsonResponse({ success: false, error: 'Google token audience mismatch.' }, 401);
  }

  const googleSub = String(googlePayload?.sub || '').trim();
  const fullName = String(googlePayload?.name || '').trim();
  const firstName = String(googlePayload?.given_name || fullName.split(/\s+/)[0] || '').trim();
  const lastName = String(
    googlePayload?.family_name || fullName.split(/\s+/).slice(1).join(' ') || ''
  ).trim();

  let userRow = await env.DB
    .prepare('SELECT * FROM users WHERE lower(email) = lower(?) LIMIT 1')
    .bind(email)
    .first();

  if (userRow) {
    const existingAcct = String(userRow.virtual_account_number || '').trim() || null;
    let ensuredAcct = existingAcct;
    let ensuredBank = ensuredAcct
      ? String(userRow.virtual_bank_name || '').trim() || 'Paystack-Titan'
      : null;
    let ensuredAcctName =
      String(userRow.virtual_account_name || '').trim() ||
      userRow.full_name ||
      fullName ||
      email.split('@')[0] ||
      'Wiredan User';

    if (!ensuredAcct || ensuredBank === 'Wiredan-Vault') {
      const titanAcct = await provisionPaystackTitanAccount(env?.PAYSTACK_SECRET_KEY, {
        email,
        firstName: userRow.first_name || firstName,
        lastName: userRow.last_name || lastName,
        phone: userRow.phone || '',
        customerCode: userRow.paystack_customer_code || '',
      });
      if (titanAcct?.customerCode) {
        await savePaystackCustomerCode(env.DB, userRow.id, titanAcct.customerCode);
      }
      if (titanAcct?.accountNumber) {
        ensuredAcct = titanAcct.accountNumber;
        ensuredBank = titanAcct.bankName || 'Paystack-Titan';
        if (titanAcct.accountName) ensuredAcctName = titanAcct.accountName;
      } else if (ensuredBank === 'Wiredan-Vault') {
        ensuredAcct = null;
        ensuredBank = null;
      }
    }

    const nextKycVerified = ensuredAcct ? 1 : Number(userRow.kyc_verified) ? 1 : 0;
    const nextKycStatus = ensuredAcct
      ? 'verified'
      : String(userRow.kyc_status || '').trim() || 'unverified';

    await env.DB
      .prepare(
        `UPDATE users
         SET google_sub = COALESCE(google_sub, ?),
             full_name = CASE WHEN COALESCE(full_name, '') = '' THEN ? ELSE full_name END,
             first_name = CASE WHEN COALESCE(first_name, '') = '' THEN ? ELSE first_name END,
             last_name = CASE WHEN COALESCE(last_name, '') = '' THEN ? ELSE last_name END,
             kyc_verified = ?,
             kyc_status = ?,
             virtual_account_number = ?,
             virtual_bank_name = ?,
             virtual_account_name = ?,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`
      )
      .bind(
        googleSub,
        fullName,
        firstName,
        lastName,
        nextKycVerified,
        nextKycStatus,
        ensuredAcct,
        ensuredBank,
        ensuredAcctName,
        userRow.id
      )
      .run();

    userRow = await env.DB
      .prepare('SELECT * FROM users WHERE id = ? LIMIT 1')
      .bind(userRow.id)
      .first();
  } else {
    const userId = crypto.randomUUID();
    let acctName = fullName || email.split('@')[0] || 'Wiredan User';
    const titanAcct = await provisionPaystackTitanAccount(env?.PAYSTACK_SECRET_KEY, {
      email,
      firstName,
      lastName,
      phone: '',
    });
    const virtualAcct = titanAcct?.accountNumber || null;
    const bankName = virtualAcct ? (titanAcct?.bankName || 'Paystack-Titan') : null;
    if (titanAcct?.accountName) acctName = titanAcct.accountName;

    await env.DB
      .prepare(
        `INSERT INTO users (
          id, uuid, email, google_sub, full_name, first_name, last_name,
          role, is_admin, kyc_verified, kyc_status, balance, dan_balance, sda_balance,
          virtual_account_number, virtual_bank_name, virtual_account_name
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'user', 0, ?, ?, 0, 0, 0, ?, ?, ?)`
      )
      .bind(
        userId,
        userId,
        email,
        googleSub,
        fullName,
        firstName,
        lastName,
        virtualAcct ? 1 : 0,
        virtualAcct ? 'verified' : 'unverified',
        virtualAcct,
        bankName,
        acctName
      )
      .run();

    if (titanAcct?.customerCode) {
      await savePaystackCustomerCode(env.DB, userId, titanAcct.customerCode);
    }

    userRow = await env.DB
      .prepare('SELECT * FROM users WHERE id = ? LIMIT 1')
      .bind(userId)
      .first();
  }

  const publicUser = formatPublicUser(userRow);
  const virtualAccount = buildVirtualAccountPayload(userRow);
  const token = await signToken(
    { sub: publicUser.uuid, email: publicUser.email, role: publicUser.role },
    env
  );

  return jsonResponse({
    success: true,
    token,
    user: publicUser,
    virtualAccount,
  });
}

async function handleAuthRegister(request, env) {
  if (!env?.DB) {
    return jsonResponse({ success: false, error: 'Database binding DB is missing.' }, 500);
  }

  if (request.method !== 'POST') {
    return jsonResponse({ success: false, error: 'Method not allowed' }, 405);
  }

  const body = await request.json().catch(() => ({}));
  const rawPhone = String(body?.phone || body?.phoneNumber || body?.phone_number || '').trim();
  const phone = normalizePhone(rawPhone);
  const pin = String(body?.pin || body?.passcode || '').trim();
  const rawEmail = String(body?.email || '').trim().toLowerCase();
  const password = String(body?.password || '');
  const fullName = String(body?.full_name || body?.fullName || body?.name || '').trim();

  const usePhoneSignUp = Boolean(phone) && !rawEmail;

  if (usePhoneSignUp) {
    if (phone.length < 7) {
      return jsonResponse({ success: false, error: 'Valid phone number is required.' }, 400);
    }
    const candidatePin = /^\d{4}$/.test(pin) ? pin : /^\d{4}$/.test(password) ? password : '';
    if (!/^\d{4}$/.test(candidatePin)) {
      return jsonResponse({ success: false, error: 'Exactly 4-digit PIN is required.' }, 400);
    }
  } else {
    if (!rawEmail || !rawEmail.includes('@')) {
      return jsonResponse({ success: false, error: 'Valid email address is required.' }, 400);
    }
    if (password.length < 8) {
      return jsonResponse({ success: false, error: 'Password must be at least 8 characters.' }, 400);
    }
  }

  const userId = crypto.randomUUID();
  const resolvedEmail = isDeliverableEmail(rawEmail)
    ? rawEmail
    : phone
      ? `${phone}@datapurchase.uk`
      : `user-${userId}@datapurchase.uk`;

  const existing = phone
    ? await env.DB
        .prepare(
          'SELECT id, uuid, email, phone, password_hash FROM users WHERE phone = ? OR lower(email) = lower(?) LIMIT 1'
        )
        .bind(phone, resolvedEmail)
        .first()
    : await env.DB
        .prepare('SELECT id, uuid, email, password_hash FROM users WHERE lower(email) = lower(?) LIMIT 1')
        .bind(resolvedEmail)
        .first();

  if (existing) {
    return jsonResponse({ success: false, error: 'An account already exists.' }, 409);
  }

  const secretToHash = usePhoneSignUp
    ? (/^\d{4}$/.test(pin) ? pin : password)
    : password;
  const passwordHash = await hashPassword(secretToHash);
  const nameParts = fullName.split(/\s+/).filter(Boolean);
  const defaultLabel = phone
    ? `User ${phone.slice(-4)}`
    : rawEmail
      ? rawEmail.split('@')[0]
      : `User ${userId.slice(0, 6)}`;
  const firstName = nameParts[0] || defaultLabel;
  const lastName = nameParts.slice(1).join(' ') || '';

  let virtualAccountName = fullName || defaultLabel;
  const titanAcct = await provisionPaystackTitanAccount(env?.PAYSTACK_SECRET_KEY, {
    email: resolvedEmail,
    firstName,
    lastName,
    phone,
  });
  const virtualAccountNumber = titanAcct?.accountNumber || null;
  const virtualBankName = virtualAccountNumber
    ? (titanAcct?.bankName || 'Paystack-Titan')
    : null;
  if (titanAcct?.accountName) {
    virtualAccountName = titanAcct.accountName;
  }

  await env.DB
    .prepare(
      `INSERT INTO users (
        id, uuid, email, password_hash, full_name, first_name, last_name, phone,
        role, is_admin, kyc_verified, kyc_status, balance, dan_balance, sda_balance,
        virtual_account_number, virtual_bank_name, virtual_account_name
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'user', 0, ?, ?, 0, 0, 0, ?, ?, ?)`
    )
    .bind(
      userId,
      userId,
      resolvedEmail,
      passwordHash,
      virtualAccountName,
      firstName,
      lastName,
      phone,
      virtualAccountNumber ? 1 : 0,
      virtualAccountNumber ? 'verified' : 'unverified',
      virtualAccountNumber,
      virtualBankName,
      virtualAccountName
    )
    .run();

  if (titanAcct?.customerCode) {
    await savePaystackCustomerCode(env.DB, userId, titanAcct.customerCode);
  }

  const created = await env.DB
    .prepare('SELECT * FROM users WHERE id = ? LIMIT 1')
    .bind(userId)
    .first();

  const publicUser = formatPublicUser(created);
  const virtualAccount = buildVirtualAccountPayload(created);
  const token = await signToken(
    { sub: publicUser.uuid, email: publicUser.email, role: publicUser.role },
    env
  );

  return jsonResponse({
    success: true,
    token,
    user: publicUser,
    virtualAccount,
  });
}

async function handleAuthLogin(request, env) {
  if (!env?.DB) {
    return jsonResponse({ success: false, error: 'Database binding DB is missing.' }, 500);
  }

  if (request.method !== 'POST') {
    return jsonResponse({ success: false, error: 'Method not allowed' }, 405);
  }

  const body = await request.json().catch(() => ({}));
  const rawPhone = String(body?.phone || body?.phoneNumber || body?.phone_number || '').trim();
  const phone = normalizePhone(rawPhone);
  const pin = String(body?.pin || body?.passcode || '').trim();
  const email = String(body?.email || '').trim().toLowerCase();
  const password = String(body?.password || '');

  if (phone || pin) {
    if (!phone || !/^\d{4}$/.test(pin)) {
      return jsonResponse({ success: false, error: 'Phone number and 4-digit PIN are required.' }, 400);
    }

    const userRow = await env.DB
      .prepare('SELECT * FROM users WHERE phone = ? LIMIT 1')
      .bind(phone)
      .first();

    if (!userRow || !userRow.password_hash) {
      return jsonResponse({ success: false, error: 'Invalid phone number or PIN.' }, 401);
    }

    const valid = await verifyPassword(pin, userRow.password_hash);
    if (!valid) {
      return jsonResponse({ success: false, error: 'Invalid phone number or PIN.' }, 401);
    }

    const publicUser = formatPublicUser(userRow);
    const token = await signToken(
      { sub: publicUser.uuid, email: publicUser.email, role: publicUser.role },
      env
    );

    return jsonResponse({
      success: true,
      token,
      user: publicUser,
      virtualAccount: buildVirtualAccountPayload(userRow),
    });
  }

  if (!email || !password) {
    return jsonResponse({ success: false, error: 'Email and password are required.' }, 400);
  }

  const userRow = await env.DB
    .prepare('SELECT * FROM users WHERE lower(email) = lower(?) LIMIT 1')
    .bind(email)
    .first();

  if (!userRow || !userRow.password_hash) {
    return jsonResponse({ success: false, error: 'Invalid email or password.' }, 401);
  }

  const valid = await verifyPassword(password, userRow.password_hash);
  if (!valid) {
    return jsonResponse({ success: false, error: 'Invalid email or password.' }, 401);
  }

  const publicUser = formatPublicUser(userRow);
  const token = await signToken(
    { sub: publicUser.uuid, email: publicUser.email, role: publicUser.role },
    env
  );

  return jsonResponse({
    success: true,
    token,
    user: publicUser,
    virtualAccount: buildVirtualAccountPayload(userRow),
  });
}

async function handleWalletLedger(request, env) {
  if (!env?.DB) {
    return jsonResponse({ success: false, error: 'Database binding DB is missing.' }, 500);
  }

  if (request.method !== 'GET') {
    return jsonResponse({ success: false, error: 'Method not allowed' }, 405);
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

  const userRow = await env.DB
    .prepare('SELECT id, uuid, balance FROM users WHERE id = ? OR uuid = ? LIMIT 1')
    .bind(uid, uid)
    .first();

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
}

async function handleWalletSyncRequest(request, env) {
  const authHeader = request.headers.get('Authorization') || '';
  const hasCronSecret =
    Boolean(env?.CRON_SECRET) && authHeader === `Bearer ${env.CRON_SECRET}`;

  if (request.method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const userId = String(
      body?.userId || body?.user_id || request.headers.get('X-User-Id') || ''
    ).trim();
    const email = String(body?.email || '').trim().toLowerCase();

    if (!hasCronSecret && !userId && !email) {
      return new Response(JSON.stringify({ ok: false, success: false, error: 'Unauthorized' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const summary = await runWalletSync(env, { userId, email });
    return new Response(JSON.stringify(summary), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  if (!hasCronSecret) {
    return new Response(JSON.stringify({ ok: false, error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const summary = await runWalletSync(env);
  return new Response(JSON.stringify(summary), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function handlePackagesRequest(request, env) {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: VENDING_CORS_HEADERS });
  }

  if (request.method !== 'GET') {
    return withVendingCors(jsonResponse({ success: false, error: 'Method not allowed', packages: [] }, 405));
  }

  const url = new URL(request.url);
  const network = String(url.searchParams.get('network') || 'mtn').trim().toLowerCase();
  const type = String(url.searchParams.get('type') || 'all').trim().toLowerCase();

  const packages = await getCatalogPackages(network, type, env);
  return withVendingCors(
    jsonResponse({
      success: true,
      network,
      type,
      packages,
    })
  );
}

async function handleVendingPurchaseRequest(request, env, ctx) {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: VENDING_CORS_HEADERS });
  }

  const handler =
    typeof purchaseModule?.onRequestPost === 'function'
      ? purchaseModule.onRequestPost
      : typeof purchaseModule?.handlePurchase === 'function'
        ? purchaseModule.handlePurchase
        : typeof purchaseModule?.default === 'function'
          ? purchaseModule.default
          : null;

  if (!handler) {
    return withVendingCors(
      jsonResponse({ success: false, error: 'Purchase handler not exported in purchase.js.' }, 500)
    );
  }

  const res = await handler({ request, env, ctx });
  if (res instanceof Response) {
    return withVendingCors(res);
  }
  return withVendingCors(jsonResponse(res ?? { success: false, error: 'Invalid purchase response.' }));
}

export default {
  async scheduled(_event, env, ctx) {
    if (ctx && typeof ctx.waitUntil === 'function') {
      ctx.waitUntil(runWalletSync(env));
    } else {
      await runWalletSync(env);
    }
  },

  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname === '/api/packages') {
      try {
        return await handlePackagesRequest(request, env);
      } catch (err) {
        return withVendingCors(
          jsonResponse(
            { success: false, error: err?.message || 'Failed to load packages.', packages: [] },
            500
          )
        );
      }
    }

    if (url.pathname === '/api/vending/purchase') {
      try {
        return await handleVendingPurchaseRequest(request, env, ctx);
      } catch (err) {
        return withVendingCors(
          jsonResponse(
            { success: false, error: err?.message || 'Failed to process vending purchase.' },
            500
          )
        );
      }
    }

    if (
      url.pathname === '/api/wallet/create-virtual-account' ||
      url.pathname === '/api/virtual-account'
    ) {
      try {
        return await handleCreateVirtualAccount(request, env);
      } catch (err) {
        return jsonResponse(
          { success: false, error: err?.message || 'Failed to generate virtual account.' },
          500
        );
      }
    }

    if (url.pathname === '/api/wallet/balance' || url.pathname === '/api/wallet') {
      try {
        return await handleWalletBalance(request, env);
      } catch (err) {
        return jsonResponse(
          { success: false, error: err?.message || 'Failed to load wallet.' },
          500
        );
      }
    }

    if (url.pathname === '/api/wallet/spend' || url.pathname === '/api/wallet/debit') {
      try {
        return await handleWalletSpend(request, env);
      } catch (err) {
        return jsonResponse(
          { success: false, error: err?.message || 'Failed to debit wallet.' },
          500
        );
      }
    }

    if (url.pathname === '/api/user/me') {
      try {
        return await handleUserMe(request, env);
      } catch (err) {
        return jsonResponse(
          { success: false, error: err?.message || 'Failed to load user profile.' },
          500
        );
      }
    }

    if (url.pathname === '/api/auth/google') {
      try {
        return await handleAuthGoogle(request, env);
      } catch (err) {
        return jsonResponse(
          { success: false, error: err?.message || 'Google OAuth failed.' },
          500
        );
      }
    }

    if (url.pathname === '/api/auth/login') {
      try {
        return await handleAuthLogin(request, env);
      } catch (err) {
        return jsonResponse(
          { success: false, error: err?.message || 'Login failed.' },
          500
        );
      }
    }

    if (url.pathname === '/api/auth/register' || url.pathname === '/api/auth/signup') {
      try {
        return await handleAuthRegister(request, env);
      } catch (err) {
        return jsonResponse(
          { success: false, error: err?.message || 'Registration failed.' },
          500
        );
      }
    }

    if (url.pathname === '/api/wallet/ledger') {
      try {
        return await handleWalletLedger(request, env);
      } catch (err) {
        return jsonResponse(
          { success: false, error: err?.message || 'Failed to load wallet ledger.' },
          500
        );
      }
    }

    if (url.pathname === '/api/wallet/sync') {
      try {
        return await handleWalletSyncRequest(request, env);
      } catch (err) {
        return new Response(
          JSON.stringify({ ok: false, success: false, error: err?.message || 'Wallet sync failed.' }),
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