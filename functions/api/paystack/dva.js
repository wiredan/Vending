// functions/api/paystack/dva.js
const PAYSTACK_BASE = "https://api.paystack.co";

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

async function paystackRequest(path, secretKey, method = "GET", body = null) {
  const res = await fetch(`${PAYSTACK_BASE}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

export async function onRequestPost(context) {
  const { request, env } = context;

  if (!env.PAYSTACK_SECRET_KEY) {
    return jsonResponse(
      { ok: false, error: "PAYSTACK_SECRET_KEY is not configured in Cloudflare" },
      500
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: "Invalid JSON request body" }, 400);
  }

  const userId = String(body.user_id || body.userId || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
  const firstName = String(body.first_name || body.firstName || "").trim();
  const lastName = String(body.last_name || body.lastName || "").trim();
  const phone = String(body.phone || "").trim();

  if (!email || !firstName || !lastName || !phone) {
    return jsonResponse(
      {
        ok: false,
        error: "email, first_name, last_name, and phone are required",
      },
      400
    );
  }

  try {
    // 1. Create or fetch Paystack customer
    let customerCode = String(body.customer_code || "").trim();

    if (!customerCode && env.DB && userId) {
      const existingUser = await env.DB
        .prepare("SELECT paystack_customer_code, dva_account_number, dva_bank_slug FROM users WHERE id = ?")
        .bind(userId)
        .first();

      if (existingUser?.paystack_customer_code) {
        customerCode = existingUser.paystack_customer_code;
      }

      if (existingUser?.dva_account_number) {
        return jsonResponse({
          ok: true,
          status: "assigned",
          customer_code: customerCode,
          account_number: existingUser.dva_account_number,
          bank_slug: existingUser.dva_bank_slug || "titan-paystack",
        });
      }
    }

    if (!customerCode) {
      const customerRes = await paystackRequest("/customer", env.PAYSTACK_SECRET_KEY, "POST", {
        email,
        first_name: firstName,
        last_name: lastName,
        phone,
        metadata: {
          site: "datapurchase.uk",
          user_id: userId || undefined,
        },
      });

      if (!customerRes.ok || !customerRes.data?.status || !customerRes.data?.data?.customer_code) {
        return jsonResponse(
          {
            ok: false,
            error: customerRes.data?.message || "Failed to create Paystack customer",
            details: customerRes.data,
          },
          502
        );
      }

      customerCode = customerRes.data.data.customer_code;
    }

    // 2. Request Titan Dedicated Virtual Account assignment
    const dvaRes = await paystackRequest(
      "/dedicated_account",
      env.PAYSTACK_SECRET_KEY,
      "POST",
      {
        customer: customerCode,
        preferred_bank: "titan-paystack",
      }
    );

    const dvaData = dvaRes.data?.data || {};
    const accountNumber = dvaData.account_number || null;
    const accountName = dvaData.account_name || null;
    const bankSlug = dvaData.bank?.slug || "titan-paystack";
    const assigned = Boolean(dvaData.assigned && accountNumber);

    if (env.DB && userId) {
      await env.DB
        .prepare(
          `UPDATE users
           SET paystack_customer_code = COALESCE(?, paystack_customer_code),
               dva_account_number = COALESCE(?, dva_account_number),
               dva_bank_slug = COALESCE(?, dva_bank_slug)
           WHERE id = ?`
        )
        .bind(customerCode, accountNumber, bankSlug, userId)
        .run();
    }

    if (!dvaRes.ok || dvaRes.data?.status === false) {
      return jsonResponse(
        {
          ok: false,
          status: "pending_or_failed",
          customer_code: customerCode,
          error: dvaRes.data?.message || "Paystack-Titan DVA assignment pending or rejected",
          details: dvaRes.data,
        },
        202
      );
    }

    return jsonResponse({
      ok: true,
      status: assigned ? "assigned" : "awaiting_webhook",
      customer_code: customerCode,
      account_number: accountNumber,
      account_name: accountName,
      bank_slug: bankSlug,
      message: assigned
        ? "Paystack-Titan virtual account assigned"
        : "Provisioning initiated; awaiting dedicatedaccount.assign.success webhook",
    });
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        error: "Unexpected error during DVA provisioning",
        message: err instanceof Error ? err.message : String(err),
      },
      500
    );
  }
}
