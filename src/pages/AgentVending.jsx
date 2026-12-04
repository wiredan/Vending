/* ============================================================
   Wiredan Vending Hub - AgentVending.jsx (Agent Data Vending)
   Path: src/pages/AgentVending.jsx
   ============================================================ */

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FiArrowLeft,
  FiSmartphone,
  FiShield,
  FiLayers,
  FiCheckCircle,
  FiAward,
  FiZap,
} from 'react-icons/fi';
import { useAuth } from '../context/AuthContext';
import VendingWalletCard from '../components/vending/VendingWalletCard';
import { vendingCache } from '../utils/vendingCache';
import { THEME_CHANGE_EVENT, normalizeTheme, readSavedTheme } from '../components/Navbar';

export const AGENT_DATA_PROFIT_MARGIN_RATE = 0.45;

const AGENT_NETWORKS = [
  { id: 'mtn', name: 'MTN', types: ['gifting', 'share', 'sme'] },
  { id: 'glo', name: 'GLO', types: ['cg', 'data'] },
  { id: 'airtel', name: 'Airtel', types: ['gifting', 'cg'] },
  { id: '9mobile', name: '9mobile', types: ['cg', 'data'] },
];

function toMoney(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Number(num.toFixed(2));
}

function readStoredField(key) {
  try {
    return JSON.parse(localStorage.getItem('agritrade_user'))?.[key] || '';
  } catch {
    return '';
  }
}

function resolveUid(u) {
  return String(
    u?.uuid ||
      u?.id ||
      readStoredField('uuid') ||
      readStoredField('id') ||
      localStorage.getItem('userId') ||
      ''
  ).trim();
}

function computeAgentDataPrice(pkg) {
  const serverRetail = toMoney(pkg?.retailPrice ?? pkg?.price ?? pkg?.amount ?? 0);
  if (serverRetail > 0) {
    return serverRetail;
  }
  const basePrice = toMoney(pkg?.basePrice ?? pkg?.reseller_price ?? pkg?.cost ?? 0);
  if (basePrice > 0) {
    return toMoney(basePrice * (1 + AGENT_DATA_PROFIT_MARGIN_RATE));
  }
  return 0;
}

function extractVirtualAccount(u) {
  if (!u || typeof u !== 'object') return null;
  const va = u.virtualAccount;
  if (va && (va.accountNumber || va.account_number)) {
    const acct = String(va.accountNumber || va.account_number).trim();
    const name = va.accountName || va.accountHolderName || u.full_name || '';
    return {
      ...va,
      accountNumber: acct,
      bankName: va.bankName || u.virtual_bank_name || 'Paystack-Titan',
      accountName: name,
      accountHolderName: va.accountHolderName || name,
    };
  }
  if (u.virtual_account_number) {
    const name = u.virtual_account_name || u.full_name || '';
    return {
      accountNumber: String(u.virtual_account_number).trim(),
      bankName: u.virtual_bank_name || 'Paystack-Titan',
      accountName: name,
      accountHolderName: name,
    };
  }
  return null;
}

function formatPricedPackages(rawList) {
  return (Array.isArray(rawList) ? rawList : []).map((item, idx) => {
    const code = String(
      item?.productCode || item?.product_code || item?.id || `agent-pkg-${idx}`
    ).trim();
    return {
      ...item,
      productCode: code,
      agentRetailPrice: computeAgentDataPrice(item),
    };
  });
}

export default function AgentVending() {
  const { user, token: authToken } = useAuth();
  const navigate = useNavigate();
  const uid = useMemo(() => resolveUid(user), [user]);
  const agentCatalogCacheRef = useRef(new Map());

  const [theme, setTheme] = useState(() => normalizeTheme(readSavedTheme()));
  const [selectedNetwork, setSelectedNetwork] = useState('mtn');
  const [selectedDataType, setSelectedDataType] = useState('gifting');
  const [packages, setPackages] = useState([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [selectedProductCode, setSelectedProductCode] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [walletBalance, setWalletBalance] = useState(() => {
    if (user?.balance !== undefined && Number.isFinite(Number(user.balance))) {
      return Number(user.balance);
    }
    const cached = Number(vendingCache.get('balance', 0, uid || 'guest'));
    return Number.isFinite(cached) ? cached : 0;
  });
  const [virtualAccount, setVirtualAccount] = useState(
    () => extractVirtualAccount(user) || vendingCache.get('va', null, uid || 'guest')
  );

  useEffect(() => {
    const onThemeChange = (event) => {
      setTheme(normalizeTheme(event?.detail?.theme ?? readSavedTheme()));
    };
    window.addEventListener(THEME_CHANGE_EVENT, onThemeChange);
    return () => window.removeEventListener(THEME_CHANGE_EVENT, onThemeChange);
  }, []);

  const apiHeaders = useCallback(
    (withJson = false) => {
      const tk =
        authToken ||
        localStorage.getItem('agritrade_token') ||
        localStorage.getItem('token') ||
        '';
      return {
        ...(withJson ? { 'Content-Type': 'application/json' } : {}),
        ...(uid ? { 'X-User-Id': uid } : {}),
        ...(tk ? { Authorization: `Bearer ${tk}` } : {}),
      };
    },
    [authToken, uid]
  );

  const refreshWallet = useCallback(async () => {
    if (!uid) return;
    try {
      const res = await fetch(`/api/wallet/balance?userId=${encodeURIComponent(uid)}`, {
        headers: apiHeaders(false),
      });
      const data = await res.json().catch(() => null);
      if (!data?.success) return;
      const nextBal = Number(data.balance);
      if (Number.isFinite(nextBal)) {
        setWalletBalance(nextBal);
        vendingCache.set('balance', nextBal, uid);
      }
      if (data.virtualAccount) {
        setVirtualAccount(data.virtualAccount);
        vendingCache.set('va', data.virtualAccount, uid);
      }
    } catch {}
  }, [uid, apiHeaders]);

  useEffect(() => {
    refreshWallet();
  }, [refreshWallet]);

  useEffect(() => {
    const netObj = AGENT_NETWORKS.find((n) => n.id === selectedNetwork) || AGENT_NETWORKS[0];
    if (!netObj.types.includes(selectedDataType)) {
      setSelectedDataType(netObj.types[0]);
    }
  }, [selectedNetwork, selectedDataType]);

  const queryAgentCatalog = useCallback(
    async (network, type) => {
      const query = new URLSearchParams({
        network,
        type,
        ...(uid ? { userId: uid } : {}),
      });
      const res = await fetch(`/api/agent-packages?${query.toString()}`, {
        cache: 'no-store',
        headers: apiHeaders(false),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) return [];
      const rawList = Array.isArray(payload)
        ? payload
        : Array.isArray(payload?.packages)
        ? payload.packages
        : [];
      return formatPricedPackages(rawList);
    },
    [uid, apiHeaders]
  );

  useEffect(() => {
    let active = true;
    setLoadingCatalog(true);
    setSelectedProductCode('');

    const cacheKey = `${selectedNetwork}::${selectedDataType}`;
    const cached = agentCatalogCacheRef.current.get(cacheKey);
    if (Array.isArray(cached) && cached.length > 0) {
      setPackages(cached);
      setLoadingCatalog(false);
    }

    (async () => {
      try {
        let priced = await queryAgentCatalog(selectedNetwork, selectedDataType);
        if (priced.length === 0 && selectedDataType !== 'all') {
          priced = await queryAgentCatalog(selectedNetwork, 'all');
        }
        if (priced.length === 0) {
          const sharedCached = vendingCache.get(
            `pkgs_${selectedNetwork}_${selectedDataType}`,
            null,
            'shared_catalog'
          );
          if (Array.isArray(sharedCached) && sharedCached.length > 0) {
            priced = formatPricedPackages(sharedCached);
          }
        }
        if (active) {
          if (priced.length > 0) {
            agentCatalogCacheRef.current.set(cacheKey, priced);
          }
          setPackages(priced);
        }
      } catch {
        if (active && (!Array.isArray(cached) || cached.length === 0)) {
          setPackages([]);
        }
      } finally {
        if (active) setLoadingCatalog(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [selectedNetwork, selectedDataType, queryAgentCatalog]);

  const activePackage = useMemo(
    () => packages.find((p) => p.productCode === selectedProductCode) || null,
    [packages, selectedProductCode]
  );

  const handleAgentPurchase = async (e) => {
    e.preventDefault();
    if (!uid) {
      setStatusMessage('❌ Please sign in to complete an Agent data purchase.');
      return;
    }
    if (!activePackage) {
      setStatusMessage('❌ Please choose an Agent data plan first.');
      return;
    }
    const cleanPhone = String(recipientPhone || '').trim();
    if (!cleanPhone) {
      setStatusMessage('❌ Please enter a recipient phone number.');
      return;
    }

    setSubmitting(true);
    setStatusMessage('Processing Agent order...');
    try {
      const res = await fetch('/api/agent-purchase', {
        method: 'POST',
        headers: apiHeaders(true),
        body: JSON.stringify({
          type: 'data',
          network: selectedNetwork,
          dataType: activePackage.dataType || selectedDataType,
          productCode: activePackage.productCode,
          planName: activePackage.name,
          amount: activePackage.agentRetailPrice,
          retailPrice: activePackage.agentRetailPrice,
          phone: cleanPhone,
          userId: uid,
          isVoucher: false,
          quantity: 1,
        }),
      });
      const result = await res.json().catch(() => ({}));
      if (result.success) {
        setStatusMessage(
          `✅ Success: ${result.message || `${activePackage.name} delivered.`}`
        );
        if (result.newBalance !== undefined && Number.isFinite(Number(result.newBalance))) {
          const nextBal = Number(result.newBalance);
          setWalletBalance(nextBal);
          vendingCache.set('balance', nextBal, uid);
        }
        refreshWallet();
      } else {
        setStatusMessage(`❌ Failed: ${result.error || result.message || 'Purchase could not be completed.'}`);
      }
    } catch {
      setStatusMessage('❌ Network error while submitting Agent purchase.');
    } finally {
      setSubmitting(false);
    }
  };

  const isBrown = theme === 'brown';
  const isOk = statusMessage.startsWith('✅');

  const shellClass = isBrown
    ? 'bg-gradient-to-br from-[#f8f2ea] via-[#f3e9dc] to-[#eadbc8] text-[#3b2818] border-[#d6c3ad]'
    : 'bg-gradient-to-br from-slate-100/80 via-white to-emerald-50/40 text-slate-900 border-slate-200/85';
  const cardClass = isBrown
    ? 'bg-[#fffaf4]/95 border-[#d8c4ac] shadow-sm'
    : 'bg-white/95 border-slate-200/85 shadow-sm';
  const innerClass = isBrown
    ? 'bg-[#f4ebe0]/95 border-[#dac6ad]'
    : 'bg-slate-50/90 border-slate-200/85';
  const subClass = isBrown ? 'text-[#6e5037]' : 'text-slate-600';
  const inputClass = isBrown
    ? 'bg-[#fffdf9] border-[#c8ae8e] text-[#3b2818]'
    : 'bg-white border-slate-300 text-slate-900';

  return (
    <div className={`max-w-5xl mx-auto p-4 sm:p-6 lg:p-8 font-sans rounded-3xl border ${shellClass}`}>
      <header className="mb-6 pb-5 border-b border-current/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/vending')}
            className={`p-2.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${cardClass}`}
          >
            <FiArrowLeft size={15} />
            <span>Back</span>
          </button>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-2xl font-black tracking-tight flex items-center gap-2 text-emerald-600">
                <FiSmartphone size={18} /> Agent Data Vending
              </h1>
              <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 border border-emerald-500/30">
                <FiShield size={11} /> Agent Tier
              </span>
            </div>
            <p className={`text-xs sm:text-sm mt-1 ${subClass}`}>
              Dedicated Agent data bundle pricing with instant D1 wallet settlement.
            </p>
          </div>
        </div>
      </header>

      {statusMessage && (
        <div
          className={`mb-5 p-4 rounded-2xl border flex items-start gap-3 ${
            isOk
              ? 'bg-emerald-50/95 border-emerald-300 text-emerald-950'
              : 'bg-amber-50/95 border-amber-300 text-amber-950'
          }`}
        >
          <div className={`p-2 rounded-xl ${isOk ? 'bg-emerald-500 text-slate-950' : 'bg-amber-500 text-slate-950'}`}>
            {isOk ? <FiAward size={16} /> : <FiZap size={16} />}
          </div>
          <p className="text-xs font-bold flex-1 pt-1">
            {statusMessage.replace(/^[✅❌]\s*/, '')}
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-4 space-y-4">
          <VendingWalletCard
            cardBg={cardClass}
            innerCardBg={innerClass}
            textSub={subClass}
            isWhite={!isBrown}
            walletBalance={walletBalance}
            virtualAccount={virtualAccount}
            onOpenModal={() => navigate('/vending')}
          />

          <div className={`p-4 rounded-2xl border space-y-2 text-xs ${cardClass}`}>
            <div className="flex items-center gap-2 font-black uppercase text-[11px] text-emerald-600">
              <FiCheckCircle size={14} /> Agent Pricing Active
            </div>
            <p className={subClass}>
              Data bundles on this page use your dedicated Agent rate.
            </p>
          </div>
        </div>

        <div className={`lg:col-span-8 p-5 sm:p-6 rounded-3xl border space-y-4 ${cardClass}`}>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {AGENT_NETWORKS.map((net) => {
              const active = selectedNetwork === net.id;
              return (
                <button
                  key={net.id}
                  type="button"
                  onClick={() => setSelectedNetwork(net.id)}
                  className={`py-2.5 px-3 rounded-xl text-xs font-black uppercase tracking-wider border cursor-pointer transition-all ${
                    active
                      ? 'bg-emerald-500 text-slate-950 border-emerald-400 shadow-sm'
                      : `${innerClass} hover:border-emerald-500/60`
                  }`}
                >
                  {net.name}
                </button>
              );
            })}
          </div>

          <div className={`p-3 rounded-2xl border flex items-center gap-2 overflow-x-auto ${innerClass}`}>
            <span className="text-[11px] font-black uppercase tracking-wider text-emerald-600 flex items-center gap-1 shrink-0">
              <FiLayers size={13} /> Channel:
            </span>
            {(
              AGENT_NETWORKS.find((n) => n.id === selectedNetwork)?.types || ['gifting']
            ).map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => setSelectedDataType(ch)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold uppercase border cursor-pointer shrink-0 ${
                  selectedDataType === ch
                    ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                    : `${cardClass}`
                }`}
              >
                {ch}
              </button>
            ))}
          </div>

          <form onSubmit={handleAgentPurchase} className="space-y-4">
            <div>
              <label className={`block text-[10px] font-bold uppercase mb-1 ${subClass}`}>
                Select {selectedNetwork.toUpperCase()} Data Bundle
              </label>
              <select
                value={selectedProductCode}
                onChange={(e) => setSelectedProductCode(e.target.value)}
                className={`w-full border rounded-xl px-4 py-3 text-xs outline-none cursor-pointer ${inputClass}`}
              >
                <option value="">
                  {loadingCatalog
                    ? 'Loading Agent bundles...'
                    : packages.length > 0
                    ? '-- Choose Agent Data Plan --'
                    : '-- No plans available for this route --'}
                </option>
                {packages.map((pkg, idx) => (
                  <option key={`${pkg.productCode}-${idx}`} value={pkg.productCode}>
                    {pkg.name} — ₦{Number(pkg.agentRetailPrice || 0).toLocaleString()}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={`block text-[10px] font-bold uppercase mb-1 ${subClass}`}>
                Recipient Phone Number
              </label>
              <input
                type="tel"
                placeholder="08012345678"
                value={recipientPhone}
                onChange={(e) => setRecipientPhone(e.target.value)}
                className={`w-full border rounded-xl px-4 py-3 text-xs outline-none ${inputClass}`}
              />
            </div>

            {activePackage && (
              <div className={`p-3.5 rounded-2xl border flex items-center justify-between text-xs font-mono ${innerClass}`}>
                <span className="font-bold truncate pr-3">{activePackage.name}</span>
                <span className="font-black text-emerald-600 shrink-0">
                  ₦{Number(activePackage.agentRetailPrice || 0).toLocaleString()}
                </span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-black text-xs uppercase tracking-wider cursor-pointer shadow-lg transition-all"
            >
              {submitting ? 'Processing Agent Order...' : 'Buy Agent Data Bundle'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
