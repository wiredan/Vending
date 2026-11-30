import { jsonResponse } from './auth/_helpers.js';

function normalizePhone(rawPhone) {
  const digits = String(rawPhone || '').replace(/\D+/g, '');
  if (!digits) return '';
  if (digits.startsWith('234') && digits.length >= 13) {
    return `0${digits.slice(3, 13)}`;
  }
  return digits;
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

async function findUserRow(db, { uid, email, phone }) {
  if (uid) {
    const byId = await db
      .prepare('SELECT * FROM users WHERE id = ? OR uuid = ? LIMIT 1')
      .bind(uid, uid)
      .first();
    if (byId) return byId;
  }

  if (email) {
    const byEmail = await db
      .prepare('SELECT * FROM users WHERE lower(email) = lower(?) LIMIT 1')
      .bind(email)
      .first();
    if (byEmail) return byEmail;
  }

  if (phone) {
    const byPhone = await db
      .prepare('SELECT * FROM users WHERE phone = ? LIMIT 1')
      .bind(phone)
      .first();
    if (byPhone) return byPhone;
  }

  return null;
}

export async function onRequestPost(context) {
  const { request, env } = context;

  try {
    if (!env?.DB) {
      return jsonResponse({ success: false, error: 'Database binding DB is missing.' }, 500);
    }

    const body = await request.json().catch(() => ({}));
    const uid = String(
      body?.userId || body?.user_id || request.headers.get('X-User-Id') || ''
    ).trim();
    const email = String(body?.email || '').trim().toLowerCase();
    const phone = normalizePhone(String(body?.phone || body?.phoneNumber || '').trim());
    const firstName = String(body?.firstName || body?.first_name || '').trim();
    const lastName = String(body?.lastName || body?.last_name || '').trim();

    const userRow = await findUserRow(env.DB, { uid, email, phone });
    if (!userRow) {
      return jsonResponse({ success: false, error: 'User account not found.' }, 404);
    }

    const resolvedEmail = String(userRow.email || email || '').trim().toLowerCase();
    const resolvedPhone = phone || String(userRow.phone || '').trim();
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

    if (!accountNumber || String(userRow.virtual_bank_name || '').trim() === 'Wiredan-Vault') {
      const titanAcct = await provisionPaystackTitanAccount(env?.PAYSTACK_SECRET_KEY, {
        email: resolvedEmail,
        firstName: resolvedFirst,
        lastName: resolvedLast,
        phone: resolvedPhone,
      });

      if (titanAcct?.accountNumber) {
        accountNumber = titanAcct.accountNumber;
        bankName = titanAcct.bankName || 'Paystack-Titan';
        if (titanAcct.accountName) {
          accountName = titanAcct.accountName;
        }
      } else if (String(userRow.virtual_bank_name || '').trim() === 'Wiredan-Vault') {
        accountNumber = null;
        bankName = null;
      }
    }

    const combinedName = `${firstName} ${lastName}`.trim();

    await env.DB
      .prepare(
        `UPDATE users
         SET first_name = COALESCE(NULLIF(?, ''), first_name),
             last_name = COALESCE(NULLIF(?, ''), last_name),
             full_name = CASE WHEN COALESCE(full_name, '') = '' AND ? != '' THEN ? ELSE full_name END,
             phone = COALESCE(NULLIF(?, ''), phone),
             kyc_verified = CASE WHEN ? IS NOT NULL AND ? != '' THEN 1 ELSE 0 END,
             kyc_status = CASE WHEN ? IS NOT NULL AND ? != '' THEN 'verified' ELSE 'unverified' END,
             virtual_account_number = ?,
             virtual_bank_name = ?,
             virtual_account_name = ?,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`
      )
      .bind(
        firstName,
        lastName,
        combinedName,
        combinedName,
        resolvedPhone,
        accountNumber,
        accountNumber,
        accountNumber,
        accountNumber,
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
        error: 'Paystack-Titan virtual account is not yet assigned. Awaiting Paystack provisioning.',
      });
    }

    return jsonResponse({
      success: true,
      accountNumber,
      bankName,
      accountName,
      accountHolderName: accountName,
    });
  } catch (err) {
    return jsonResponse(
      { success: false, error: err?.message || 'Failed to generate virtual account.' },
      500
    );
  }
}
