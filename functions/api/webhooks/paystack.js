// Replace isValidPaystackSignature and handleChargeSuccess in functions/api/webhooks/paystack.js:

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
