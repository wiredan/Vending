// functions/api/paystack/dva.js
const PAYSTACK_BASE = 'https://api.paystack.co';

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function paystackFetch(path, secretKey, method = 'GET', body = null) {
  const res = await fetch(`${PAYSTACK_BASE}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

export async function onRequestPost(context) {
  const { request, env } = context;

  try {
    if (!env?.DB) {
      return jsonResponse({ ok: false, error: 'Database binding DB is missing.' }, 500);
    }

    const secretKey = String(env?.PAYSTACK_SECRET_KEY || '').trim();
    if (!secretKey) {
      return jsonResponse({ ok: false, error: 'PAYSTACK_SECRET_KEY is missing.' }, 500);
    }

    let body = {};
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ ok: false, error: 'Invalid JSON request body.' }, 400);
    }

    const userId = String(body?.user_id || body?.userId || '').trim();
    const email = String(body?.email || '').trim().toLowerCase();
    const firstName = String(body?.first_name || body?.firstName || '').trim();
    const lastName = String(body?.last_name || body?.lastName || '').trim();
    const phone = String(body?.phone || '').trim();

    if (!userId && !email) {
      return jsonResponse({ ok: false, error: 'user_id or email is required.' }, 400);
    }

    const userRow = userId
      ? await env.DB.prepare('SELECT * FROM users WHERE id = ? OR uuid = ? LIMIT 1').bind(userId, userId).first()
      : await env.DB.prepare('SELECT * FROM users WHERE lower(TRIM(email)) = ? LIMIT 1').bind(email).first();

    if (!userRow) {
      return jsonResponse({ ok: false, error: 'User not found.' }, 404);
    }

    const resolvedEmail = email || String(userRow.email || '').trim().toLowerCase();
    const resolvedFirstName = firstName || String(userRow.first_name || userRow.full_name || 'Customer').trim().split(/\s+/)[0];
    const resolvedLastName =
      lastName ||
      String(userRow.last_name || '').trim() ||
      String(userRow.full_name || '').trim().split(/\s+/).slice(1).join(' ') ||
      'Account';
    const resolvedPhone = phone || String(userRow.phone || '').trim();

    if (!resolvedEmail || !resolvedPhone) {
      return jsonResponse({ ok: false, error: 'email and phone are required for DVA assignment.' }, 400);
    }

    if (String(userRow.virtual_account_number || '').trim()) {
      return jsonResponse({
        ok: true,
        status: 'assigned',
        customer_code: userRow.paystack_customer_code || null,
        account_number: userRow.virtual_account_number,
        bank_name: userRow.virtual_bank_name || 'Paystack-Titan',
        account_name: userRow.virtual_account_name || null,
      });
    }

    // 1. Ensure Paystack customer exists and save paystack_customer_code
    let customerCode = String(userRow.paystack_customer_code || '').trim();
    if (!customerCode) {
      const customerRes = await paystackFetch('/customer', secretKey, 'POST', {
        email: resolvedEmail,
        first_name: resolvedFirstName,
        last_name: resolvedLastName,
        phone: resolvedPhone,
        metadata: {
          site: 'datapurchase.uk',
          user_id: userRow.id,
        },
      });

      customerCode = String(customerRes.data?.data?.customer_code || '').trim();
      if (!customerRes.ok || !customerRes.data?.status || !customerCode) {
        return jsonResponse(
          {
            ok: false,
            error: customerRes.data?.message || 'Unable to create Paystack customer.',
            details: customerRes.data,
          },
          502
        );
      }

      await env.DB
        .prepare(
          `UPDATE users
           SET paystack_customer_code = ?,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = ?`
        )
        .bind(customerCode, userRow.id)
        .run();
    }

    // 2. Request Paystack-Titan Dedicated Virtual Account (fires dedicatedaccount.assign.success asynchronously)
    const dvaRes = await paystackFetch('/dedicated_account', secretKey, 'POST', {
      customer: customerCode,
      preferred_bank: 'titan-paystack',
    });

    const dvaData = dvaRes.data?.data || {};
    const accountNumber = String(dvaData?.account_number || '').trim();
    const bankName = String(dvaData?.bank?.name || 'Paystack-Titan').trim() || 'Paystack-Titan';
    const accountName = String(
      dvaData?.account_name ||
        userRow.virtual_account_name ||
        userRow.full_name ||
        resolvedEmail
    ).trim();
    const assigned = Boolean(dvaData?.assigned && accountNumber);

    if (assigned) {
      await env.DB
        .prepare(
          `UPDATE users
           SET paystack_customer_code = ?,
               virtual_account_number = ?,
               virtual_bank_name = ?,
               virtual_account_name = ?,
               kyc_verified = 1,
               kyc_status = 'verified',
               updated_at = CURRENT_TIMESTAMP
           WHERE id = ?`
        )
        .bind(customerCode, accountNumber, bankName, accountName, userRow.id)
        .run();

      return jsonResponse({
        ok: true,
        status: 'assigned',
        customer_code: customerCode,
        account_number: accountNumber,
        bank_name: bankName,
        account_name: accountName,
      });
    }

    return jsonResponse(
      {
        ok: true,
        status: 'awaiting_provisioning',
        customer_code: customerCode,
        message:
          dvaRes.data?.message ||
          'Paystack-Titan virtual account is not yet assigned. Awaiting Paystack provisioning.',
        details: dvaRes.data,
      },
      dvaRes.ok ? 202 : 202
    );
  } catch (err) {
    return jsonResponse(
      { ok: false, error: err?.message || 'Failed to provision virtual account.' },
      500
    );
  }
}
