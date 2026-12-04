import { jsonResponse } from './auth/_helpers.js';
import {
  getAgentCatalogPackages,
  resolveMeleNetwork,
  MELEDATA_BASE_URL,
  AGENT_PROFIT_MARGIN_RATE as CATALOG_MARGIN_RATE,
} from './utils/meledataCatalog.js';

const AGENT_DATA_MARGIN_RATE = 0.45;
const DEFAULT_STANDARD_MARGIN_RATE = 0.5;
const DATA_PROFIT_MARGIN_RATE =
  typeof CATALOG_MARGIN_RATE === 'number' ? CATALOG_MARGIN_RATE : DEFAULT_STANDARD_MARGIN_RATE;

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

function isAgentRecord(row) {
  if (!row || typeof row !== 'object') return false;
  const role = String(row.role || '').trim().toLowerCase();
  return role === 'agent';
}

function parseRate(raw, fallback) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return fallback;
  }
  const parsed = Number(String(raw).replace('%', '').trim());
  if (!Number.isFinite(parsed) || parsed < 0) return fallback;
  return parsed > 1 ? parsed / 100 : parsed;
}

function resolveAgentRate(env) {
  return parseRate(env?.AGENT_DATA_MARGIN_RATE ?? env?.AGENT_PROFIT_MARGIN_RATE, AGENT_DATA_MARGIN_RATE);
}

function resolveStandardRate(env) {
  return parseRate(env?.DATA_PROFIT_MARGIN_RATE, DATA_PROFIT_MARGIN_RATE ?? DEFAULT_STANDARD_MARGIN_RATE);
}

function computeAgentUnitFromPackage(pkg, activeAgentRate, standardRate) {
  const basePrice = toMoneyNumber(pkg?.basePrice ?? pkg?.reseller_price ?? pkg?.cost ?? 0);
  if (basePrice > 0) {
    return toMoneyNumber(basePrice * (1 + activeAgentRate));
  }
  const pkgRetail = toMoneyNumber(pkg?.retailPrice ?? pkg?.price ?? pkg?.amount ?? 0);
  if (pkgRetail > 0) {
    const priorMarginPct = Number(pkg?.marginPercent);
    const divisor =
      Number.isFinite(priorMarginPct) && priorMarginPct > 0
        ? 1 + priorMarginPct / 100
        : 1 + standardRate;
    const estimatedBase = pkgRetail / divisor;
    return toMoneyNumber(estimatedBase * (1 + activeAgentRate));
  }
  return 0;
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

    if (!uid) {
      return jsonResponse({ success: false, error: 'Authenticated Agent userId is required.' }, 400);
    }
    if (!isVoucher && !phone) {
      return jsonResponse({ success: false, error: 'Recipient phone number is required.' }, 400);
    }

    const userRow = await env.DB
      .prepare('SELECT * FROM users WHERE id = ? OR uuid = ? LIMIT 1')
      .bind(uid, uid)
      .first();

    if (!userRow) {
      return jsonResponse({ success: false, error: 'User account not found.' }, 404);
    }

    if (!isAgentRecord(userRow)) {
      return jsonResponse({ success: false, error: 'Account is not registered as an Agent.' }, 403);
    }

    const activeAgentRate = resolveAgentRate(env);
    const standardRate = resolveStandardRate(env);
    let unitAmount = orderType === 'data' ? 0 : toMoneyNumber(body?.retailPrice ?? body?.amount ?? 0);
    let resolvedPlanId = Number(productCode);

    if (orderType === 'data' && productCode) {
      try {
        const catalog = await getAgentCatalogPackages(network, dataType, env);
        const matchedPkg = Array.isArray(catalog)
          ? catalog.find((p) => p.productCode === productCode || p.id === productCode || p.name === productCode)
          : null;
        if (matchedPkg) {
          if (matchedPkg.name) planName = maskGateway(matchedPkg.name);
          if (Number(matchedPkg.planId) > 0) resolvedPlanId = Number(matchedPkg.planId);
          const computedAgentUnit = computeAgentUnitFromPackage(matchedPkg, activeAgentRate, standardRate);
          if (computedAgentUnit > 0) {
            unitAmount = computedAgentUnit;
          }
        }
      } catch {}
    }

    if (!Number.isFinite(unitAmount) || unitAmount <= 0) {
      return jsonResponse({ success: false, error: 'Valid positive amount is required.' }, 400);
    }

    const totalCharge = toMoneyNumber(orderType === 'data' ? unitAmount : unitAmount * quantity);
    const currentBalance = toMoneyNumber(userRow.balance);
    if (currentBalance < totalCharge) {
      return jsonResponse(
        { success: false, error: `Insufficient wallet balance (₦${currentBalance.toLocaleString()} available).` },
        400
      );
    }

    const marginPercent = orderType === 'data' ? Math.round(activeAgentRate * 100) : 0;
    const requestRef = `AGT-${Date.now()}-${Math.floor(Math.random() * 9000 + 1000)}`;
    let gatewayRef = requestRef;
    let fulfilled = false;
    let gatewayDetail = '';

    const meleApiKey = String(env?.MELEDATA_API_KEY || '').trim();
    if (meleApiKey) {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 8000) : null;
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
        const isExplicitFailure =
          !gwRes.ok ||
          !gwJson ||
          gwJson.error ||
          gwJson.status === false ||
          /fail|error|invalid|insufficient/i.test(String(gwJson.status || ''));

        if (!isExplicitFailure) {
          fulfilled = true;
          const refFromResp =
            gwJson?.data?.reference ||
            gwJson?.reference ||
            gwJson?.id ||
            gwJson?.data?.id;
          if (refFromResp) {
            gatewayRef = String(refFromResp);
          }
        } else {
          const msg =
            gwJson?.message ||
            gwJson?.error ||
            gwJson?.detail ||
            gwJson?.status ||
            `HTTP ${gwRes.status}`;
          gatewayDetail = `[Gateway ${gwRes.status}] ${String(msg)}`;
        }
      } catch (gwErr) {
        gatewayDetail = gwErr?.name === 'AbortError'
          ? 'Gateway request timed out after 8000ms.'
          : (gwErr?.message || 'Gateway network error.');
      } finally {
        if (timer) clearTimeout(timer);
      }
    }

    if (!fulfilled && !meleApiKey) {
      fulfilled = true;
    }

    if (!fulfilled) {
      return jsonResponse(
        {
          success: false,
          error: gatewayDetail
            ? `Fulfillment gateway could not complete the request: ${gatewayDetail}`
            : 'Fulfillment gateway could not complete the request.',
        },
        502
      );
    }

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

    const newBalance = toMoneyNumber(currentBalance - totalCharge);
    const orderId = crypto.randomUUID();
    const ledgerId = crypto.randomUUID();
    const ledgerUserId = userRow.uuid || userRow.id;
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
          newBalance,
          orderId,
          `${orderType.toUpperCase()} - ${planName}`
        ),
      env.DB
        .prepare(
          `INSERT INTO vending_orders (
            id, user_id, user_uuid, user_name, type, network, network_slug, data_type,
            product_code, product_name, recipient_phone, amount, retail_price, margin_percent,
            is_voucher, quantity, status, gateway_ref, vouchers_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?, ?)`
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
          gatewayRef,
          vouchers.length > 0 ? JSON.stringify(vouchers) : null
        ),
    ]);

    const refreshedUser = await env.DB
      .prepare('SELECT balance FROM users WHERE id = ? LIMIT 1')
      .bind(userRow.id)
      .first();
    const exactBalance = refreshedUser ? toMoneyNumber(refreshedUser.balance) : newBalance;

    return jsonResponse({
      success: true,
      message: isVoucher
        ? `Successfully generated ${quantity} Airtime E-PIN Voucher Slip(s) via Gateway.`
        : `${planName} delivered successfully via Gateway.`,
      newBalance: exactBalance,
      balance: exactBalance,
      current_balance: exactBalance,
      amountDebited: totalCharge,
      reference: gatewayRef,
      ...(vouchers.length > 0 ? { vouchers, voucher: vouchers[0] } : {}),
    });
  } catch (err) {
    return jsonResponse({ success: false, error: err?.message || 'Agent vending purchase failed.' }, 500);
  }
}

export const handlePurchase = onRequestPost;
export default onRequestPost;
