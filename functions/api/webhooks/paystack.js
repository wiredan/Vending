function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function timingSafeEqualHex(a, b) {
  const strA = String(a || '').trim().toLowerCase();
  const strB = String(b || '').trim().toLowerCase();
  if (!strA || strA.length !== strB.length) return false;
  let mismatch = 0;
  for (let i = 0; i < strA.length; i += 1) {
    mismatch |= strA.charCodeAt(i) ^ strB.charCodeAt(i);
  }
  return mismatch === 0;
}

async function computeHmacSha512Hex(secret, rawBody) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(String(secret)),
    { name: 'HMAC', hash: 'SHA-512' },
    false,
    ['sign']
  );
  const sigBuf = await crypto.subtle.sign('HMAC', key, enc.encode(rawBody));
  const bytes = new Uint8Array(sigBuf);
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

async function isValidPaystackSignature(request, rawBody, env) {
  const sigHeader =
    request.headers.get('x-paystack-signature') ||
    request.headers.get('paystack-signature') ||
    '';

  const secrets = [
    String(env?.PAYSTACK_WEBHOOK_SECRET || '').trim(),
    String(env?.PAYSTACK_SECRET_KEY || '').trim(),
  ].filter(Boolean);

  if (!secrets.length || !sigHeader) {
    return false;
  }

  for (const secret of secrets) {
    const expectedHex = await computeHmacSha512Hex(secret, rawBody);
    if (timingSafeEqualHex(sigHeader, expectedHex)) {
      return true;
    }
  }

  return false;
}

async function findMatchingUser(db, { accountNumber = '', email = '', customerCode = '' }) {
  const cleanAcct = String(accountNumber || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanCustomerCode = String(customerCode || '').trim();

  if (cleanAcct) {
    const byAcct = await db
      .prepare('SELECT * FROM users WHERE TRIM(virtual_account_number) = ? LIMIT 1')
      .bind(cleanAcct)
      .first();
    if (byAcct) return byAcct;
  }

  if (cleanEmail) {
    const byEmail = await db
      .prepare('SELECT * FROM users WHERE lower(TRIM(email)) = ? LIMIT 1')
      .bind(cleanEmail)
      .first();
    if (byEmail) return byEmail;
  }

  if (cleanCustomerCode) {
    try {
      const byCustomer = await db
        .prepare('SELECT * FROM users WHERE paystack_customer_code = ? LIMIT 1')
        .bind(cleanCustomerCode)
        .first();
      if (byCustomer) return byCustomer;
    } catch {}
  }

  return null;
}

async function handleDedicatedAccountAssigned(db, data) {
  const accountNumber = String(
    data?.dedicated_account?.account_number || data?.account_number || ''
  ).trim();
  const bankName = String(
    data?.dedicated_account?.bank?.name ||
      data?.bank?.name ||
      'Paystack-Titan'
  ).trim() || 'Paystack-Titan';
  const accountName = String(
    data?.dedicated_account?.account_name ||
      data?.account_name ||
      ''
  ).trim();
  const email = String(
    data?.customer?.email || data?.dedicated_account?.customer?.email || ''
  ).trim().toLowerCase();
  const customerCode = String(
    data?.customer?.customer_code || data?.dedicated_account?.customer?.customer_code || ''
  ).trim();

  if (!accountNumber) {
    return { handled: false, reason: 'missing_account_number' };
  }

  const userRow = await findMatchingUser(db, { email, customerCode });
  if (!userRow) {
    return { handled: false, reason: 'user_not_found' };
  }

  const resolvedAccountName =
    accountName ||
    String(userRow.virtual_account_name || '').trim() ||
    String(userRow.full_name || '').trim() ||
    String(userRow.email || '').trim() ||
    'Wiredan User';

  await db
    .prepare(
      `UPDATE users
       SET virtual_account_number = ?,
           virtual_bank_name = ?,
           virtual_account_name = ?,
           kyc_verified = 1,
           kyc_status = 'verified',
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`
    )
    .bind(accountNumber, bankName, resolvedAccountName, userRow.id)
    .run();

  return {
    handled: true,
    userId: userRow.id,
    accountNumber,
    bankName,
  };
}

async function handleChargeSuccess(db, data) {
  const status = String(data?.status || '').trim().toLowerCase();
  if (status && status !== 'success') {
    return { handled: false, reason: 'non_success_status' };
  }

  const reference = String(data?.reference || '').trim();
  const amountKobo = Number(data?.amount || 0);
  const amountNaira = Number((amountKobo / 100).toFixed(2));

  if (!reference || !Number.isFinite(amountNaira) || amountNaira <= 0) {
    return { handled: false, reason: 'invalid_amount_or_reference' };
  }

  const existingLedger = await db
    .prepare('SELECT id FROM wallet_ledger WHERE reference = ? LIMIT 1')
    .bind(reference)
    .first();

  if (existingLedger) {
    return { handled: true, duplicate: true, reference };
  }

  const receiverAcct = String(
    data?.authorization?.receiver_bank_account_number ||
      data?.metadata?.receiver_account_number ||
      data?.metadata?.virtual_account_number ||
      data?.metadata?.account_number ||
      data?.dedicated_account?.account_number ||
      ''
  ).trim();
  const customerEmail = String(data?.customer?.email || '').trim().toLowerCase();
  const customerCode = String(data?.customer?.customer_code || '').trim();

  const userRow = await findMatchingUser(db, {
    accountNumber: receiverAcct,
    email: customerEmail,
    customerCode,
  });

  if (!userRow) {
    return { handled: false, reason: 'user_not_found' };
  }

  const freshUser = await db
    .prepare('SELECT id, uuid, balance, virtual_account_number FROM users WHERE id = ? LIMIT 1')
    .bind(userRow.id)
    .first();

  const beforeBalance = Number(freshUser?.balance) || 0;
  const afterBalance = Number((beforeBalance + amountNaira).toFixed(2));
  const ledgerId = crypto.randomUUID();
  const ledgerUserId = freshUser?.uuid || freshUser?.id || userRow.id;
  const resolvedAcct = receiverAcct || String(freshUser?.virtual_account_number || '').trim();
  const description = resolvedAcct
    ? `Paystack transfer deposit (${resolvedAcct})`
    : `Paystack deposit (${reference})`;

  try {
    await db.batch([
      db
        .prepare(
          `INSERT INTO wallet_ledger (
            id, user_id, entry_type, amount, balance_before, balance_after, reference, description
          ) VALUES (?, ?, 'credit', ?, ?, ?, ?, ?)`
        )
        .bind(
          ledgerId,
          ledgerUserId,
          amountNaira,
          beforeBalance,
          afterBalance,
          reference,
          description
        ),
      db
        .prepare(
          `UPDATE users
           SET balance = ROUND(CAST(COALESCE(balance, 0) AS REAL) + ?, 2),
               updated_at = CURRENT_TIMESTAMP
           WHERE id = ?`
        )
        .bind(amountNaira, userRow.id),
    ]);
  } catch {
    const recheck = await db
      .prepare('SELECT id FROM wallet_ledger WHERE reference = ? LIMIT 1')
      .bind(reference)
      .first();
    if (recheck) {
      return { handled: true, duplicate: true, reference };
    }
    throw new Error('Failed to record wallet ledger credit.');
  }

  return {
    handled: true,
    duplicate: false,
    reference,
    amountNaira,
    balanceBefore: beforeBalance,
    balanceAfter: afterBalance,
  };
}

export async function onRequestPost(context) {
  const { request, env } = context;

  try {
    if (!env?.DB) {
      return jsonResponse({ received: false, error: 'Database binding DB is missing.' }, 500);
    }

    const rawBody = await request.text();
    const signatureOk = await isValidPaystackSignature(request, rawBody, env);
    if (!signatureOk) {
      return jsonResponse({ received: false, error: 'Invalid Paystack signature.' }, 401);
    }

    let payload = null;
    try {
      payload = JSON.parse(rawBody || '{}');
    } catch {
      return jsonResponse({ received: false, error: 'Invalid JSON payload.' }, 400);
    }

    const eventName = String(payload?.event || '').trim().toLowerCase();
    const eventData = payload?.data && typeof payload.data === 'object' ? payload.data : {};

    if (eventName === 'dedicatedaccount.assign.success') {
      const result = await handleDedicatedAccountAssigned(env.DB, eventData);
      return jsonResponse({ received: true, event: eventName, ...result }, 200);
    }

    if (eventName === 'dedicatedaccount.assign.failed') {
      return jsonResponse(
        {
          received: true,
          event: eventName,
          handled: true,
          reason: eventData?.reason || eventData?.message || 'assignment_failed',
        },
        200
      );
    }

    if (eventName === 'charge.success') {
      const result = await handleChargeSuccess(env.DB, eventData);
      return jsonResponse({ received: true, event: eventName, ...result }, 200);
    }

    return jsonResponse({ received: true, event: eventName || 'ignored', ignored: true }, 200);
  } catch (err) {
    return jsonResponse(
      { received: false, error: err?.message || 'Webhook processing error.' },
      500
    );
  }
}

export async function onRequestGet() {
  return jsonResponse({ ok: true, service: 'paystack-webhook' }, 200);
}
