import { signToken, formatPublicUser, jsonResponse } from './_helpers.js';

async function generateUniqueVirtualAccountNumber(db, phoneDigits = '') {
  const cleanPhone = String(phoneDigits || '').replace(/\D+/g, '');
  for (let attempt = 0; attempt < 15; attempt += 1) {
    let candidate = '';
    if (attempt === 0 && cleanPhone.length >= 10) {
      candidate = cleanPhone.slice(-10);
    } else {
      const randomBytes = crypto.getRandomValues(new Uint8Array(5));
      let numStr = '70';
      for (let i = 0; i < randomBytes.length; i += 1) {
        numStr += String(randomBytes[i] % 10);
      }
      candidate = numStr.slice(0, 10);
    }

    const exists = await db
      .prepare('SELECT id FROM users WHERE virtual_account_number = ? LIMIT 1')
      .bind(candidate)
      .first();
    if (!exists) {
      return candidate;
    }
  }

  return String(Date.now()).slice(-10);
}

async function provisionPaystackTitanAccount(secretKey, { email, firstName, lastName, phone }) {
  const cleanKey = String(secretKey || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanKey || !cleanEmail) return null;

  const headers = {
    Authorization: `Bearer ${cleanKey}`,
    'Content-Type': 'application/json',
  };

  try {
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
    const customerCode = String(
      customerJson?.data?.customer_code || customerJson?.data?.id || ''
    ).trim();

    if (!customerCode) return null;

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

    if (!dvaRes.ok || !dvaJson?.status || !accountNumber) return null;

    return {
      accountNumber,
      bankName: String(dvaData?.bank?.name || 'Paystack-Titan').trim() || 'Paystack-Titan',
      accountName: String(dvaData?.account_name || '').trim() || '',
    };
  } catch {
    return null;
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;

  try {
    if (!env?.DB) {
      return jsonResponse({ success: false, error: 'Database binding DB is missing.' }, 500);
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
    const emailVerified = googlePayload?.email_verified === true || googlePayload?.email_verified === 'true';

    if (!email || !emailVerified) {
      return jsonResponse({ success: false, error: 'Google email is not verified.' }, 401);
    }

    if (env?.GOOGLE_CLIENT_ID && googlePayload?.aud && googlePayload.aud !== env.GOOGLE_CLIENT_ID) {
      return jsonResponse({ success: false, error: 'Google token audience mismatch.' }, 401);
    }

    const googleSub = String(googlePayload?.sub || '').trim();
    const fullName = String(googlePayload?.name || '').trim();
    const firstName = String(googlePayload?.given_name || fullName.split(/\s+/)[0] || '').trim();
    const lastName = String(googlePayload?.family_name || fullName.split(/\s+/).slice(1).join(' ') || '').trim();

    let userRow = await env.DB
      .prepare('SELECT * FROM users WHERE lower(email) = lower(?) LIMIT 1')
      .bind(email)
      .first();

    if (userRow) {
      const existingAcct = String(userRow.virtual_account_number || '').trim();
      let ensuredAcct = existingAcct;
      let ensuredBank = String(userRow.virtual_bank_name || '').trim() || 'Paystack-Titan';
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
        });
        if (titanAcct?.accountNumber) {
          ensuredAcct = titanAcct.accountNumber;
          ensuredBank = titanAcct.bankName || 'Paystack-Titan';
          if (titanAcct.accountName) ensuredAcctName = titanAcct.accountName;
        } else if (!ensuredAcct) {
          ensuredAcct = await generateUniqueVirtualAccountNumber(env.DB, userRow.phone || '');
          ensuredBank = 'Paystack-Titan';
        }
      }

      await env.DB
        .prepare(
          `UPDATE users
           SET google_sub = COALESCE(google_sub, ?),
               full_name = CASE WHEN COALESCE(full_name, '') = '' THEN ? ELSE full_name END,
               first_name = CASE WHEN COALESCE(first_name, '') = '' THEN ? ELSE first_name END,
               last_name = CASE WHEN COALESCE(last_name, '') = '' THEN ? ELSE last_name END,
               kyc_verified = 1,
               kyc_status = 'verified',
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
      let bankName = 'Paystack-Titan';
      const titanAcct = await provisionPaystackTitanAccount(env?.PAYSTACK_SECRET_KEY, {
        email,
        firstName,
        lastName,
        phone: '',
      });
      const virtualAcct =
        titanAcct?.accountNumber || (await generateUniqueVirtualAccountNumber(env.DB, ''));
      if (titanAcct?.bankName) bankName = titanAcct.bankName;
      if (titanAcct?.accountName) acctName = titanAcct.accountName;

      await env.DB
        .prepare(
          `INSERT INTO users (
            id, uuid, email, google_sub, full_name, first_name, last_name,
            role, is_admin, kyc_verified, kyc_status, balance, dan_balance, sda_balance,
            virtual_account_number, virtual_bank_name, virtual_account_name
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 'user', 0, 1, 'verified', 0, 0, 0, ?, ?, ?)`
        )
        .bind(userId, userId, email, googleSub, fullName, firstName, lastName, virtualAcct, bankName, acctName)
        .run();

      userRow = await env.DB
        .prepare('SELECT * FROM users WHERE id = ? LIMIT 1')
        .bind(userId)
        .first();
    }

    const publicUser = formatPublicUser(userRow);
    const virtualAccount = publicUser?.virtualAccount || null;
    const token = await signToken({ sub: publicUser.uuid, email: publicUser.email, role: publicUser.role }, env);

    return jsonResponse({
      success: true,
      token,
      user: publicUser,
      virtualAccount,
    });
  } catch (err) {
    return jsonResponse({ success: false, error: err?.message || 'Google OAuth failed.' }, 500);
  }
}
