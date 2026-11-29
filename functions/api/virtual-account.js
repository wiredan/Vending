import { jsonResponse } from './auth/_helpers.js';

function normalizePhone(rawPhone) {
  const digits = String(rawPhone || '').replace(/\D+/g, '');
  if (!digits) return '';
  if (digits.startsWith('234') && digits.length >= 13) {
    return `0${digits.slice(3, 13)}`;
  }
  return digits;
}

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

    let accountNumber = String(userRow.virtual_account_number || '').trim();
    let bankName = String(userRow.virtual_bank_name || '').trim() || 'Wiredan-Vault';
    let accountName =
      String(userRow.virtual_account_name || '').trim() ||
      `${firstName} ${lastName}`.trim() ||
      userRow.full_name ||
      userRow.phone ||
      userRow.email ||
      'Wiredan User';

    if (!accountNumber) {
      accountNumber = await generateUniqueVirtualAccountNumber(
        env.DB,
        phone || userRow.phone || ''
      );
      bankName = 'Wiredan-Vault';
    }

    const combinedName = `${firstName} ${lastName}`.trim();
    const resolvedPhone = phone || String(userRow.phone || '').trim();

    await env.DB
      .prepare(
        `UPDATE users
         SET first_name = COALESCE(NULLIF(?, ''), first_name),
             last_name = COALESCE(NULLIF(?, ''), last_name),
             full_name = CASE WHEN COALESCE(full_name, '') = '' AND ? != '' THEN ? ELSE full_name END,
             phone = COALESCE(NULLIF(?, ''), phone),
             kyc_verified = 1,
             kyc_status = 'verified',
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
        bankName,
        accountName,
        userRow.id
      )
      .run();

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
