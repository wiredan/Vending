export const AGENT_DATA_PROFIT_MARGIN_RATE = 0.45; // 45% profit margin for Agents
export const CURRENT_STANDARD_MARGIN_RATE = 0.50; // Unchanged for other users for now
export const FUTURE_NON_AGENT_MARGIN_RATE = 0.65; // Ready for later when enabling 65% for non-agents

export function toMoney(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Number(num.toFixed(2));
}

export function normalizeMarginRate(raw, fallback = CURRENT_STANDARD_MARGIN_RATE) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return fallback;
  }
  const parsed = Number(String(raw).replace('%', '').trim());
  if (!Number.isFinite(parsed) || parsed < 0) {
    return fallback;
  }
  return parsed > 1 ? parsed / 100 : parsed;
}

export function isAgentUser(userRow) {
  if (!userRow || typeof userRow !== 'object') return false;
  const role = String(userRow.role || '').trim().toLowerCase();
  const isAgentFlag = Number(userRow.is_agent ?? userRow.isAgent ?? 0) === 1;
  return role === 'agent' || isAgentFlag;
}

export function resolveTierMarginRate(userRow, env = {}, isData = true) {
  if (!isData) return 0;

  if (isAgentUser(userRow)) {
    const customAgent = env?.AGENT_DATA_PROFIT_MARGIN_RATE ?? env?.AGENT_DATA_MARGIN_RATE;
    return normalizeMarginRate(customAgent, AGENT_DATA_PROFIT_MARGIN_RATE);
  }

  // Keep other users unchanged for now; opt-in to 65% via APPLY_NON_AGENT_65_MARGIN="true" when ready
  const apply65ForOthers =
    String(env?.APPLY_NON_AGENT_65_MARGIN || '').trim().toLowerCase() === 'true' ||
    Number(env?.APPLY_NON_AGENT_65_MARGIN) === 1;

  if (apply65ForOthers) {
    return normalizeMarginRate(env?.NON_AGENT_DATA_PROFIT_MARGIN_RATE, FUTURE_NON_AGENT_MARGIN_RATE);
  }

  return normalizeMarginRate(env?.DATA_PROFIT_MARGIN_RATE, CURRENT_STANDARD_MARGIN_RATE);
}

export function computeTierRetailPrice(basePrice, userRow = null, env = {}, isData = true) {
  const cleanBase = toMoney(basePrice);
  if (cleanBase <= 0) return 0;
  if (!isData) return cleanBase;
  const rate = resolveTierMarginRate(userRow, env, true);
  return toMoney(cleanBase * (1 + rate));
}

export async function lookupUserByIdOrUuid(db, identifier) {
  const cleanId = String(identifier || '').trim();
  if (!db || !cleanId || cleanId.toLowerCase() === 'guest') return null;

  try {
    return await db
      .prepare('SELECT * FROM users WHERE id = ? OR uuid = ? LIMIT 1')
      .bind(cleanId, cleanId)
      .first();
  } catch {
    return null;
  }
}
