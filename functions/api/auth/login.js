import { verifyPassword, signToken, formatPublicUser, jsonResponse } from './_helpers.js';

function normalizePhone(rawPhone) {
  const digits = String(rawPhone || '').replace(/\D+/g, '');
  if (!digits) return '';
  if (digits.startsWith('234') && digits.length >= 13) {
    return `0${digits.slice(3, 13)}`;
  }
  return digits;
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

export async function onRequestPost(context) {
  const { request, env } = context;

  try {
    if (!env?.DB) {
      return jsonResponse({ success: false, error: 'Database binding DB is missing.' }, 500);
    }

    const body = await request.json().catch(() => ({}));
    const rawPhone = String(body?.phone || body?.phoneNumber || body?.phone_number || '').trim();
    const phone = normalizePhone(rawPhone);
    const pin = String(body?.pin || body?.passcode || '').trim();
    const email = String(body?.email || '').trim().toLowerCase();
    const password = String(body?.password || '');

    if (phone || pin) {
      const secret = pin || password;
      if (!phone || !/^\d{4}$/.test(secret)) {
        return jsonResponse({ success: false, error: 'Phone number and 4-digit PIN are required.' }, 400);
      }

      const userRow = await env.DB
        .prepare('SELECT * FROM users WHERE phone = ? LIMIT 1')
        .bind(phone)
        .first();

      if (!userRow || !userRow.password_hash) {
        return jsonResponse({ success: false, error: 'Invalid phone number or PIN.' }, 401);
      }

      const valid = await verifyPassword(secret, userRow.password_hash);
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
    const token = await signToken({ sub: publicUser.uuid, email: publicUser.email, role: publicUser.role }, env);

    return jsonResponse({
      success: true,
      token,
      user: publicUser,
      virtualAccount: buildVirtualAccountPayload(userRow),
    });
  } catch (err) {
    return jsonResponse({ success: false, error: err?.message || 'Login failed.' }, 500);
  }
}
