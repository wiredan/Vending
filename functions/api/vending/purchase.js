import { jsonResponse } from '../auth/_helpers.js';
import { getCatalogPackages, resolveMeleNetwork, MELEDATA_BASE_URL, DATA_PROFIT_MARGIN_RATE } from '../utils/meledataCatalog.js';

const AUTO_DUPLICATE_WINDOW_SECONDS = 35;

function maskGateway(val) {
  return String(val || '')
    .replace(/pey(?:flex)?|pevf(?:lex)?/gi, 'Gateway')
    .replace(/\s+/g, ' ')
    .trim();
}

function toMoneyNumber(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Number(num.toFixed(2));
}

function resolveProfitMarginRate(marginOrEnv) {
  const rawValue =
    marginOrEnv && typeof marginOrEnv === 'object'
      ? marginOrEnv.DATA_PROFIT_MARGIN_RATE
      : marginOrEnv;

  if (rawValue === undefined || rawValue === null || String(rawValue).trim() === '') {
    return DATA_PROFIT_MARGIN_RATE;
  }

  const parsed = Number(String(rawValue).replace('%', '').trim());
  if (!Number.isFinite(parsed) || parsed < 0) {
    return DATA_PROFIT_MARGIN_RATE;
  }

  return parsed > 1 ? parsed / 100 : parsed;
}

function buildVoucherSlip(network, amount, index, baseRef) {
  const netUpper = String(network || 'MTN').toUpperCase();
  const pinDigits = Array.from({ length: 16 }, () => Math.floor(Math.random() * 10)).join('');
  const serial = `SN-${netUpper}-${Date.now().toString().slice(-6)}-${index + 1}`;
  const dialMap = {
    MTN: `*555*${pinDigits}#`,
    GLO: `*123*${pinDigits}#`,
    AIRTEL: `*126*${pinDigits}#`,
    '9MOBILE': `*222*${pinDigits}#`,
  };
  return {
    network: netUpper,
    amount: `₦${toMoneyNumber(amount).toLocaleString()}`,
    pin: pinDigits,
    dialCode: dialMap[netUpper] || `*311*${pinDigits}#`,
    serial,
    reference: `${baseRef}-${index + 1}`,
    date: new Date().toISOString().replace('T', ' ').slice(0, 19),
  };
}

export async function onRequestPost(context) {
  const { request, env } = context;
  let userDebited = false;
  let debitedUserId = null;
  let debitedLedgerUserId = null;
  let debitedPlanName = '';
  let debitedAmount = 0;
  let debitedPostBalance = 0;
  let orderId = null;
  let orderInserted = false;

  try {
    if (!env?.DB) {
      return jsonResponse({ success: false, error: 'Database binding DB is missing.' }, 500);
    }

    const body = await request.json().catch(() => ({}));
    const uid = String(body?.userId || body?.user_id || request.headers.get('X-User-Id') || '').trim();
    const rawType = String(body?.type || 'data').trim().toLowerCase();
    const isVoucher = Boolean(body?.isVoucher) || rawType === 'voucher';
    const orderType = isVoucher ? 'voucher' : rawType === 'airtime' ? 'airtime' : 'data';
    const netInfo = resolveMeleNetwork(body?.network || body?.networkSlug || 'mtn');
    const network = netInfo.key;
    const networkSlug = netInfo.code;
    const dataType = String(body?.dataType || (orderType === 'airtime' || isVoucher ? 'airtime' : 'data')).trim().toLowerCase();
    const productCode = String(body?.productCode || '').trim();
    let planName = maskGateway(
      String(
        body?.planName ||
          (orderType === 'airtime' ? `${network.toUpperCase()} Airtime` : productCode || `${network.toUpperCase()} Bundle`)
      ).trim()
    );
    const phone = String(body?.phone || '').trim();
    const quantity = isVoucher ? Math.max(1, Math.min(50, Math.floor(Number(body?.quantity || 1) || 1))) : 1;
    const marginRate = resolveProfitMarginRate(env);

    let unitAmount = toMoneyNumber(body?.retailPrice ?? body?.amount ?? 0);
    let resolvedPlanId = Number(productCode);

    if (orderType === 'data' && productCode) {
      try {
        const catalog = await getCatalogPackages(network, dataType, env);
        const matchedPkg = Array.isArray(catalog)
          ? catalog.find((p) => p.productCode === productCode || p.id === productCode || p.name === productCode)
          : null;
        if (matchedPkg) {
          if (matchedPkg.name) planName = maskGateway(matchedPkg.name);
          if (Number(matchedPkg.planId) > 0) resolvedPlanId = Number(matchedPkg.planId);
          if (Number(matchedPkg.retailPrice) > 0) {
            unitAmount = toMoneyNumber(matchedPkg.retailPrice);
          } else if (Number(matchedPkg.basePrice) > 0) {
            unitAmount = toMoneyNumber(Number(matchedPkg.basePrice) * (1 + marginRate));
          }
        }
      } catch {}
    }

    if (!uid) {
      return jsonResponse({ success: false, error: 'Authenticated userId is required.' }, 400);
    }
    if (!Number.isFinite(unitAmount) || unitAmount <= 0) {
      return jsonResponse({ success: false, error: 'Valid positive amount is required.' }, 400);
    }
    if (!isVoucher && !phone) {
      return jsonResponse({ success: false, error: 'Recipient phone number is required.' }, 400);
    }

    const meleApiKey = String(env?.MELEDATA_API_KEY || '').trim();
    if (!meleApiKey) {
      return jsonResponse(
        { success: false, error: 'Vending gateway is not configured. Please try again later.' },
        503
      );
    }

    const userRow = await env.DB
      .prepare('SELECT * FROM users WHERE id = ? OR uuid = ? LIMIT 1')
      .bind(uid, uid)
      .first();

    if (!userRow) {
      return jsonResponse({ success: false, error: 'User account not found.' }, 404);
    }

    const totalCharge = toMoneyNumber(orderType === 'data' ? unitAmount : unitAmount * quantity);
    const currentBalance = toMoneyNumber(userRow.balance);
    if (currentBalance < totalCharge) {
      return jsonResponse(
        { success: false, error: `Insufficient wallet balance (₦${currentBalance.toLocaleString()} available).` },
        400
      );
    }

    const ledgerUserId = userRow.uuid || userRow.id;
    const recentDuplicate = await env.DB
      .prepare(
        `SELECT id, status, gateway_ref
         FROM vending_orders
         WHERE (user_id = ? OR user_uuid = ?)
           AND type = ?
           AND network = ?
           AND data_type = ?
           AND product_code = ?
           AND recipient_phone = ?
           AND ROUND(CAST(amount AS REAL), 2) = ?
           AND status IN ('pending', 'completed')
           AND datetime(created_at) >= datetime('now', ?)
         ORDER BY created_at DESC
         LIMIT 1`
      )
      .bind(
        ledgerUserId,
        ledgerUserId,
        orderType,
        network,
        dataType,
        productCode,
        phone,
        totalCharge,
        `-${AUTO_DUPLICATE_WINDOW_SECONDS} seconds`
      )
      .first();

    if (recentDuplicate) {
      return jsonResponse(
        {
          success: false,
          error: `Duplicate purchase error: an identical ${orderType} order (${recentDuplicate.gateway_ref || recentDuplicate.id}) is already ${recentDuplicate.status}.`,
          orderId: recentDuplicate.id,
          reference: recentDuplicate.gateway_ref || recentDuplicate.id,
        },
        409
      );
    }

    // 1. Atomically debit/hold buyer balance BEFORE calling upstream gateway
    const debitRes = await env.DB
      .prepare(
        `UPDATE users
         SET balance = ROUND(CAST(COALESCE(balance, 0) AS REAL) - ?, 2),
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND CAST(COALESCE(balance, 0) AS REAL) >= ?`
      )
      .bind(totalCharge, userRow.id, totalCharge)
      .run();

    const debitChanges = Number(debitRes?.meta?.changes ?? 0);
    if (debitChanges === 0) {
      const latestUser = await env.DB
        .prepare('SELECT balance FROM users WHERE id = ? LIMIT 1')
        .bind(userRow.id)
        .first();
      const latestBal = toMoneyNumber(latestUser?.balance);
      return jsonResponse(
        { success: false, error: `Insufficient wallet balance (₦${latestBal.toLocaleString()} available).` },
        400
      );
    }

    userDebited = true;
    debitedUserId = userRow.id;
    debitedLedgerUserId = ledgerUserId;
    debitedPlanName = planName;
    debitedAmount = totalCharge;

    const debitedUser = await env.DB
      .prepare('SELECT balance FROM users WHERE id = ? LIMIT 1')
      .bind(userRow.id)
      .first();
    const postDebitBalance = debitedUser
      ? toMoneyNumber(debitedUser.balance)
      : toMoneyNumber(currentBalance - totalCharge);
    debitedPostBalance = postDebitBalance;

    const marginPercent = orderType === 'data' ? Math.round(marginRate * 100) : 0;
    const requestRef = `ORD-${Date.now()}-${Math.floor(Math.random() * 9000 + 1000)}`;
    orderId = crypto.randomUUID();
    let gatewayRef = requestRef;
    let fulfilled = false;
    let explicitFailure = false;
    let uncertainOutcome = false;

    // 2. Insert a pending order BEFORE sending the gateway request so every attempt is tracked
    await env.DB
      .prepare(
        `INSERT INTO vending_orders (
          id, user_id, user_uuid, user_name, type, network, network_slug, data_type,
          product_code, product_name, recipient_phone, amount, retail_price, margin_percent,
          is_voucher, quantity, status, gateway_ref, vouchers_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, NULL)`
      )
      .bind(
        orderId,
        ledgerUserId,
        ledgerUserId,
        userRow.full_name || userRow.email,
        orderType,
        network,
        networkSlug,
        dataType,
        productCode,
        planName,
        phone,
        totalCharge,
        unitAmount,
        marginPercent,
        isVoucher ? 1 : 0,
        quantity,
        gatewayRef
      )
      .run();
    orderInserted = true;

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 20000) : null;
    try {
      const endpoint =
        orderType === 'data'
          ? `${MELEDATA_BASE_URL}/data`
          : `${MELEDATA_BASE_URL}/topup`;
      const payload =
        orderType === 'data'
          ? {
              network: netInfo.code,
              phone,
              plan: Number.isFinite(resolvedPlanId) && resolvedPlanId > 0 ? resolvedPlanId : productCode,
              'request-id': requestRef,
            }
          : {
              network: netInfo.code,
              phone: phone || userRow.phone || '08030000000',
              amount: totalCharge,
              reference: requestRef,
            };

      const gwRes = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Token ${meleApiKey}`,
          'X-API-Key': meleApiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        ...(controller ? { signal: controller.signal } : {}),
      });
      const gwJson = await gwRes.json().catch(() => null);

      if (!gwJson) {
        uncertainOutcome = true;
      } else {
        const statusStr = String(gwJson.status || '').trim().toLowerCase();
        const isPendingResp = /^(pending|processing|queued|in_progress)$/i.test(statusStr);
        const isExplicitReject =
          Boolean(gwJson.error) ||
          gwJson.status === false ||
          /^(fail|failed|error|invalid|insufficient|declined|rejected)$/i.test(statusStr) ||
          (!gwRes.ok && gwRes.status >= 400 && gwRes.status < 500 && gwRes.status !== 408 && gwRes.status !== 429);

        const refFromResp =
          gwJson?.data?.reference ||
          gwJson?.reference ||
          gwJson?.id ||
          gwJson?.data?.id;
        if (refFromResp) {
          gatewayRef = String(refFromResp);
        }

        if (isExplicitReject) {
          explicitFailure = true;
        } else if (isPendingResp) {
          uncertainOutcome = true;
        } else if (gwRes.ok) {
          fulfilled = true;
        } else {
          uncertainOutcome = true;
        }
      }
    } catch {
      uncertainOutcome = true;
    } finally {
      if (timer) clearTimeout(timer);
    }

    if (fulfilled) {
      const ledgerId = crypto.randomUUID();
      const vouchers = isVoucher
        ? Array.from({ length: quantity }, (_, idx) => buildVoucherSlip(network, unitAmount, idx, gatewayRef))
        : [];

      await env.DB.batch([
        env.DB
          .prepare(
            `INSERT INTO wallet_ledger (id, user_id, entry_type, amount, balance_before, balance_after, reference, description)
             VALUES (?, ?, 'debit', ?, ?, ?, ?, ?)`
          )
          .bind(
            ledgerId,
            ledgerUserId,
            totalCharge,
            currentBalance,
            postDebitBalance,
            orderId,
            `${orderType.toUpperCase()} - ${planName}`
          ),
        env.DB
          .prepare(
            `UPDATE vending_orders
             SET status = 'completed',
                 gateway_ref = ?,
                 vouchers_json = ?
             WHERE id = ? AND status = 'pending'`
          )
          .bind(
            gatewayRef,
            vouchers.length > 0 ? JSON.stringify(vouchers) : null,
            orderId
          ),
      ]);

      return jsonResponse({
        success: true,
        message: isVoucher
          ? `Successfully generated ${quantity} Airtime E-PIN Voucher Slip(s) via Gateway.`
          : `${planName} delivered successfully via Gateway.`,
        newBalance: postDebitBalance,
        balance: postDebitBalance,
        current_balance: postDebitBalance,
        amountDebited: totalCharge,
        reference: gatewayRef,
        ...(vouchers.length > 0 ? { vouchers, voucher: vouchers[0] } : {}),
      });
    }

    if (explicitFailure) {
      // Atomically transition order from pending -> failed before refunding
      const failUpdate = await env.DB
        .prepare(
          `UPDATE vending_orders
           SET status = 'failed',
               gateway_ref = ?
           WHERE id = ? AND status = 'pending'`
        )
        .bind(gatewayRef, orderId)
        .run();

      if (Number(failUpdate?.meta?.changes ?? 0) > 0) {
        const refundLedgerId = crypto.randomUUID();
        const restoredBalance = toMoneyNumber(postDebitBalance + totalCharge);
        await env.DB.batch([
          env.DB
            .prepare(
              `UPDATE users
               SET balance = ROUND(CAST(COALESCE(balance, 0) AS REAL) + ?, 2),
                   updated_at = CURRENT_TIMESTAMP
               WHERE id = ?`
            )
            .bind(totalCharge, userRow.id),
          env.DB
            .prepare(
              `INSERT INTO wallet_ledger (id, user_id, entry_type, amount, balance_before, balance_after, reference, description)
               VALUES (?, ?, 'credit', ?, ?, ?, ?, ?)`
            )
            .bind(
              refundLedgerId,
              ledgerUserId,
              totalCharge,
              postDebitBalance,
              restoredBalance,
              `REFUND-${orderId}`,
              `Refund (Failed) - ${planName}`
            ),
        ]);
      }

      const refundedUser = await env.DB
        .prepare('SELECT balance FROM users WHERE id = ? LIMIT 1')
        .bind(userRow.id)
        .first();
      const restoredBalance = refundedUser
        ? toMoneyNumber(refundedUser.balance)
        : toMoneyNumber(postDebitBalance + totalCharge);

      return jsonResponse(
        {
          success: false,
          error: 'Fulfillment gateway could not complete the request. Balance refunded.',
          newBalance: restoredBalance,
          balance: restoredBalance,
          current_balance: restoredBalance,
          reference: gatewayRef,
        },
        502
      );
    }

    // Uncertain / timed-out / pending outcome: balance remains held and order stays 'pending'
    return jsonResponse(
      {
        success: false,
        pending: true,
        error: uncertainOutcome
          ? 'Fulfillment gateway is processing or timed out; order is pending verification.'
          : 'Fulfillment gateway is processing; order is pending verification.',
        newBalance: postDebitBalance,
        balance: postDebitBalance,
        current_balance: postDebitBalance,
        amountHeld: totalCharge,
        reference: gatewayRef,
        orderId,
      },
      202
    );
  } catch (err) {
    // Safety net: if user was debited before an unexpected crash, mark failed and refund automatically
    if (userDebited && debitedUserId && debitedAmount > 0 && env?.DB) {
      try {
        let shouldRefund = !orderInserted || !orderId;
        if (orderInserted && orderId) {
          const failUpdate = await env.DB
            .prepare(`UPDATE vending_orders SET status = 'failed' WHERE id = ? AND status = 'pending'`)
            .bind(orderId)
            .run();
          shouldRefund = Number(failUpdate?.meta?.changes ?? 0) > 0;
        }
        if (shouldRefund) {
          const refundRes = await env.DB
            .prepare(
              `UPDATE users
               SET balance = ROUND(CAST(COALESCE(balance, 0) AS REAL) + ?, 2),
                   updated_at = CURRENT_TIMESTAMP
               WHERE id = ?`
            )
            .bind(debitedAmount, debitedUserId)
            .run();
          if (Number(refundRes?.meta?.changes ?? 0) > 0 && debitedLedgerUserId) {
            const refundLedgerId = crypto.randomUUID();
            const refundedUser = await env.DB
              .prepare('SELECT balance FROM users WHERE id = ? LIMIT 1')
              .bind(debitedUserId)
              .first();
            const restoredBalance = refundedUser
              ? toMoneyNumber(refundedUser.balance)
              : toMoneyNumber(debitedPostBalance + debitedAmount);
            await env.DB
              .prepare(
                `INSERT INTO wallet_ledger (id, user_id, entry_type, amount, balance_before, balance_after, reference, description)
                 VALUES (?, ?, 'credit', ?, ?, ?, ?, ?)`
              )
              .bind(
                refundLedgerId,
                debitedLedgerUserId,
                debitedAmount,
                debitedPostBalance,
                restoredBalance,
                orderId ? `REFUND-${orderId}` : `REFUND-${Date.now()}`,
                `Refund (Error) - ${debitedPlanName || 'Vending Order'}`
              )
              .run();
          }
        }
      } catch {}
    }
    return jsonResponse({ success: false, error: err?.message || 'Vending purchase failed.' }, 500);
  }
}

export const handlePurchase = onRequestPost;
export default onRequestPost;
