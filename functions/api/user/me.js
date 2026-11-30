import { formatPublicUser, jsonResponse } from '../auth/_helpers.js';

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

export async function onRequestGet(context) {
  const { request, env } = context;

  try {
    if (!env?.DB) {
      return jsonResponse({ success: false, error: 'Database binding DB is missing.' }, 500);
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
    const virtualAccount = publicUser?.virtualAccount || buildVirtualAccountPayload(row);

    return jsonResponse({
      success: true,
      ...publicUser,
      user: publicUser,
      virtualAccount,
    });
  } catch (err) {
    return jsonResponse({ success: false, error: err?.message || 'Failed to load user profile.' }, 500);
  }
}
