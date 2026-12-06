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
  FiGlobe,
  FiPhoneCall,
  FiPackage,
  FiSend,
  FiSearch,
  FiUsers,
} from 'react-icons/fi';
import { useAuth } from '../context/AuthContext';
import VendingWalletCard from '../components/vending/VendingWalletCard';
import { vendingCache } from '../utils/vendingCache';
import { THEME_CHANGE_EVENT, normalizeTheme, readSavedTheme } from '../components/Navbar';

export const AGENT_DATA_PROFIT_MARGIN_RATE = 0.45;
export const MELEDATA_API_BASE = 'https://api.meledata.ng/api/v1/developer';

const ALL_DATA_TYPES = ['all', 'data', 'sme', 'sme2', 'cg', 'gifting', 'share', 'hot', 'social'];

const DATA_TYPE_ROUTE_MAP = {
  all: '/developer/data/plans',
  data: '/developer/data',
  sme: '/developer/data',
  sme2: '/developer/data',
  cg: '/developer/data',
  gifting: '/developer/data',
  share: '/developer/data',
  hot: '/developer/data',
  social: '/developer/data',
};

const AGENT_NETWORKS = [
  { id: 'mtn', name: 'MTN', types: ALL_DATA_TYPES },
  { id: 'glo', name: 'GLO', types: ALL_DATA_TYPES },
  { id: 'airtel', name: 'Airtel', types: ALL_DATA_TYPES },
  { id: '9mobile', name: '9mobile', types: ALL_DATA_TYPES },
];

function resolveBundleRoute(item, fallbackNetwork = 'mtn', fallbackDataType = 'data') {
  if (item?.route && String(item.route).trim()) {
    return String(item.route).trim();
  }
  const netCode = String(item?.networkCode || item?.network || fallbackNetwork).trim().toUpperCase();
  const dt = String(item?.dataType || item?.data_type || fallbackDataType).trim().toLowerCase();
  const relPath = DATA_TYPE_ROUTE_MAP[dt] || DATA_TYPE_ROUTE_MAP.data;
  return `${MELEDATA_API_BASE}${relPath.replace('/developer', '')}?network=${encodeURIComponent(netCode)}&channel=${encodeURIComponent(dt)}`;
}

function toMoney(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Number(num.toFixed(2));
}

function formatNaira(val) {
  const clean = toMoney(val);
  return `₦${clean.toLocaleString(undefined, {
    minimumFractionDigits: Number.isInteger(clean) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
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
  const basePrice = toMoney(pkg?.basePrice ?? pkg?.reseller_price ?? pkg?.cost ?? 0);
  if (basePrice > 0) {
    return toMoney(basePrice * (1 + AGENT_DATA_PROFIT_MARGIN_RATE));
  }
  const serverRetail = toMoney(pkg?.retailPrice ?? pkg?.price ?? pkg?.amount ?? 0);
  if (serverRetail > 0) {
    return serverRetail;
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

function buildBundleKey(item, idx = 0) {
  const net = String(item?.network || item?.networkSlug || 'net').trim().toLowerCase();
  const dt = String(item?.dataType || item?.data_type || 'data').trim().toLowerCase();
  const code = String(item?.productCode || item?.product_code || item?.id || idx).trim();
  const name = String(item?.name || '').trim();
  return `${net}::${dt}::${code}::${name}`;
}

function formatPricedPackages(rawList, fallbackNetwork = 'mtn', fallbackDataType = 'data') {
  return (Array.isArray(rawList) ? rawList : []).map((item, idx) => {
    const net = String(item?.network || item?.networkSlug || fallbackNetwork)
      .trim()
      .toLowerCase();
    const dt = String(item?.dataType || item?.data_type || fallbackDataType)
      .trim()
      .toLowerCase();
    const code = String(
      item?.productCode || item?.product_code || item?.id || `${net}-${idx}`
    ).trim();
    const route = resolveBundleRoute(item, net, dt);
    const formatted = {
      ...item,
      network: net,
      dataType: dt,
      productCode: code,
      route,
      agentRetailPrice: computeAgentDataPrice(item),
    };
    return {
      ...formatted,
      _bundleKey: buildBundleKey(formatted, idx),
    };
  });
}

function mergeBundlesSorted(lists) {
  const deduped = new Map();
  for (const group of lists) {
    for (let i = 0; i < (Array.isArray(group) ? group.length : 0); i += 1) {
      const item = group[i];
      const key = item?._bundleKey || buildBundleKey(item, i);
      if (!deduped.has(key)) {
        deduped.set(key, {
          ...item,
          route: resolveBundleRoute(item, item?.network || 'mtn', item?.dataType || 'data'),
          _bundleKey: key,
        });
      }
    }
  }
  return Array.from(deduped.values()).sort(
    (a, b) => Number(a.agentRetailPrice || 0) - Number(b.agentRetailPrice || 0)
  );
}

export default function AgentVending() {
  const { user, token: authToken } = useAuth();
  const navigate = useNavigate();
  const uid = useMemo(() => resolveUid(user), [user]);
  const agentCatalogCacheRef = useRef(new Map());

  const [theme, setTheme] = useState(() => normalizeTheme(readSavedTheme()));
  const [selectedNetwork, setSelectedNetwork] = useState('mtn');
  const [selectedDataType, setSelectedDataType] = useState('all');
  const [packages, setPackages] = useState([]);
  const [allNetworkBundles, setAllNetworkBundles] = useState([]);
  const [catalogViewMode, setCatalogViewMode] = useState('all'); // 'all' | 'selected'
  const [bundleSearch, setBundleSearch] = useState('');
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [loadingAllNetworks, setLoadingAllNetworks] = useState(false);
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
      try {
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
        return formatPricedPackages(rawList, network, type);
      } catch {
        return [];
      }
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
            priced = formatPricedPackages(sharedCached, selectedNetwork, selectedDataType);
          }
        }
        if (active) {
          if (priced.length > 0) {
            agentCatalogCacheRef.current.set(cacheKey, priced);
            setAllNetworkBundles((prev) => mergeBundlesSorted([prev, priced]));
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

  useEffect(() => {
    let active = true;
    setLoadingAllNetworks(true);

    (async () => {
      const results = await Promise.all(
        AGENT_NETWORKS.map(async (net) => {
          try {
            const cacheKey = `${net.id}::all`;
            const memHit = agentCatalogCacheRef.current.get(cacheKey);
            if (Array.isArray(memHit) && memHit.length > 0) {
              return memHit;
            }
            let list = await queryAgentCatalog(net.id, 'all');
            if (list.length === 0) {
              const channelLists = await Promise.all(
                net.types
                  .filter((ch) => ch !== 'all')
                  .map((ch) => queryAgentCatalog(net.id, ch))
              );
              list = mergeBundlesSorted(channelLists);
            }
            if (list.length === 0) {
              const sharedAll = vendingCache.get(`pkgs_${net.id}_all`, null, 'shared_catalog');
              if (Array.isArray(sharedAll) && sharedAll.length > 0) {
                list = formatPricedPackages(sharedAll, net.id, 'all');
              }
            }
            if (list.length > 0) {
              agentCatalogCacheRef.current.set(cacheKey, list);
            }
            return list;
          } catch {
            return [];
          }
        })
      );

      if (active) {
        setAllNetworkBundles((prev) => mergeBundlesSorted([prev, ...results]));
        setLoadingAllNetworks(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [queryAgentCatalog]);

  const activePackage = useMemo(
    () =>
      packages.find((p) => (p._bundleKey || p.productCode) === selectedProductCode) ||
      allNetworkBundles.find((p) => (p._bundleKey || p.productCode) === selectedProductCode) ||
      null,
    [packages, allNetworkBundles, selectedProductCode]
  );

  const activeRouteUrl = useMemo(() => {
    if (activePackage) {
      return resolveBundleRoute(
        activePackage,
        activePackage.network || selectedNetwork,
        activePackage.dataType || selectedDataType
      );
    }
    return resolveBundleRoute(null, selectedNetwork, selectedDataType);
  }, [activePackage, selectedNetwork, selectedDataType]);

  const visibleCatalogBundles = useMemo(() => {
    const sourceList = catalogViewMode === 'all' ? allNetworkBundles : packages;
    const term = String(bundleSearch || '').trim().toLowerCase();
    if (!term) return sourceList;
    return sourceList.filter((item) => {
      const resolvedRoute = resolveBundleRoute(item, item.network, item.dataType);
      const hay = `${item.name || ''} ${item.network || ''} ${item.dataType || ''} ${item.productCode || ''} ${resolvedRoute}`.toLowerCase();
      return hay.includes(term);
    });
  }, [catalogViewMode, allNetworkBundles, packages, bundleSearch]);

  const handleSelectBundleCard = useCallback(
    (pkg) => {
      if (!pkg) return;
      if (pkg.network && AGENT_NETWORKS.some((n) => n.id === pkg.network)) {
        setSelectedNetwork(pkg.network);
      }
      if (pkg.dataType) {
        const netObj = AGENT_NETWORKS.find((n) => n.id === (pkg.network || selectedNetwork));
        if (netObj?.types?.includes(pkg.dataType)) {
          setSelectedDataType(pkg.dataType);
        }
      }
      setSelectedProductCode(pkg._bundleKey || pkg.productCode);
    },
    [selectedNetwork]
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
          network: activePackage.network || selectedNetwork,
          dataType: activePackage.dataType || (selectedDataType === 'all' ? 'data' : selectedDataType),
          productCode: activePackage.productCode,
          planName: activePackage.name,
          route: activeRouteUrl,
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
    ? 'bg-gradient-to-br from-[#f8f2ea] via-[#f3e9dc] to-[#eadbc8] text-[#3b2818] border-[#d6c3ad] shadow-[0_24px_60px_-18px_rgba(92,61,36,0.16)]'
    : 'bg-gradient-to-br from-slate-100/90 via-white to-emerald-50/50 text-slate-900 border-slate-200/90 shadow-[0_24px_60px_-18px_rgba(15,23,42,0.12)]';
  const cardClass = isBrown
    ? 'bg-[#fffaf4]/95 border-[#d8c4ac] shadow-[0_12px_32px_-12px_rgba(92,61,36,0.10)]'
    : 'bg-white/95 border-slate-200/85 shadow-[0_12px_32px_-12px_rgba(15,23,42,0.08)]';
  const innerClass = isBrown
    ? 'bg-[#f4ebe0]/95 border-[#dac6ad]'
    : 'bg-slate-50/90 border-slate-200/85';
  const subClass = isBrown ? 'text-[#6e5037]' : 'text-slate-600';
  const inputClass = isBrown
    ? 'bg-[#fffdf9] border-[#c8ae8e] text-[#3b2818] focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20'
    : 'bg-white border-slate-300 text-slate-900 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20';

  return (
    <div className={`max-w-6xl mx-auto p-4 sm:p-6 lg:p-8 font-sans rounded-3xl border transition-colors duration-200 ${shellClass}`}>
      <header className="mb-6 pb-5 border-b border-current/10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <button
            type="button"
            onClick={() => navigate('/vending')}
            className={`p-2.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 transition-all hover:border-emerald-500/70 ${cardClass}`}
          >
            <FiArrowLeft size={15} />
            <span>Back</span>
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="p-2 rounded-xl bg-emerald-500/15 text-emerald-600 border border-emerald-500/30">
                <FiSmartphone size={18} />
              </span>
              <h1 className="text-lg sm:text-2xl font-black tracking-tight text-emerald-600">
                Agent Data Vending Hub
              </h1>
              <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 border border-emerald-500/30">
                <FiShield size={11} /> Verified Agent Tier
              </span>
            </div>
            <p className={`text-xs sm:text-sm mt-1 ${subClass}`}>
              Preferential multi-network data bundle pricing with instant D1 wallet settlement.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap text-xs">
          <button
            type="button"
            onClick={() => navigate('/vending-team')}
            className={`px-3.5 py-2 rounded-xl border flex items-center gap-1.5 font-extrabold uppercase tracking-wider cursor-pointer transition-all hover:border-emerald-500/70 ${cardClass}`}
          >
            <FiUsers size={14} className="text-emerald-600" />
            <span>Vending Team</span>
          </button>
          <div className={`px-3.5 py-2 rounded-xl border flex items-center gap-2 font-bold ${innerClass}`}>
            <FiGlobe size={14} className="text-emerald-600" />
            <span>{allNetworkBundles.length} All-Network Plans</span>
          </div>
          <div className={`px-3.5 py-2 rounded-xl border flex items-center gap-2 font-bold ${innerClass}`}>
            <FiPackage size={14} className="text-amber-600" />
            <span>{packages.length} Route Plans</span>
          </div>
        </div>
      </header>

      {statusMessage && (
        <div
          className={`mb-5 p-4 rounded-2xl border flex items-start gap-3 transition-all ${
            isOk
              ? 'bg-emerald-50/95 border-emerald-300 text-emerald-950'
              : 'bg-amber-50/95 border-amber-300 text-amber-950'
          }`}
        >
          <div className={`p-2 rounded-xl shrink-0 ${isOk ? 'bg-emerald-500 text-slate-950' : 'bg-amber-500 text-slate-950'}`}>
            {isOk ? <FiAward size={16} /> : <FiZap size={16} />}
          </div>
          <div className="flex-1 min-w-0">
            <span className="text-[10px] font-black uppercase tracking-widest opacity-80">
              {isOk ? 'Fulfillment Confirmed' : 'Order Notice'}
            </span>
            <p className="text-xs font-bold mt-0.5 break-words">
              {statusMessage.replace(/^[✅❌]\s*/, '')}
            </p>
          </div>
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

          <div className={`p-4 rounded-2xl border space-y-2.5 text-xs ${cardClass}`}>
            <div className="flex items-center gap-2 font-black uppercase text-[11px] text-emerald-600">
              <FiCheckCircle size={14} /> Agent Pricing Advantage
            </div>
            <p className={subClass}>
              Bundles on this desk apply dedicated Agent rates rather than standard user rates, and settle directly from your D1 balance.
            </p>
            <p className={`font-mono text-[10px] break-all ${subClass}`}>
              Route: {activeRouteUrl}
            </p>
          </div>
        </div>

        <div className="lg:col-span-8 space-y-5">
          <div className={`p-5 sm:p-6 rounded-3xl border space-y-4 ${cardClass}`}>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {AGENT_NETWORKS.map((net) => {
                const active = selectedNetwork === net.id;
                return (
                  <button
                    key={net.id}
                    type="button"
                    onClick={() => setSelectedNetwork(net.id)}
                    className={`py-2.5 px-3 rounded-xl text-xs font-black uppercase tracking-wider border cursor-pointer transition-all flex items-center justify-center gap-1.5 ${
                      active
                        ? 'bg-emerald-500 text-slate-950 border-emerald-400 shadow-sm'
                        : `${innerClass} hover:border-emerald-500/60`
                    }`}
                  >
                    <FiGlobe size={13} />
                    <span>{net.name}</span>
                  </button>
                );
              })}
            </div>

            <div className={`p-3 rounded-2xl border flex items-center gap-2 overflow-x-auto ${innerClass}`}>
              <span className="text-[11px] font-black uppercase tracking-wider text-emerald-600 flex items-center gap-1 shrink-0">
                <FiLayers size={13} /> Channel:
              </span>
              {(
                AGENT_NETWORKS.find((n) => n.id === selectedNetwork)?.types || ALL_DATA_TYPES
              ).map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setSelectedDataType(ch)}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold uppercase border cursor-pointer shrink-0 transition-all ${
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
                <label className={`flex items-center gap-1.5 text-[10px] font-bold uppercase mb-1.5 ${subClass}`}>
                  <FiPackage size={12} className="text-emerald-600" />
                  <span>Select {selectedNetwork.toUpperCase()} Data Bundle</span>
                </label>
                <select
                  value={selectedProductCode}
                  onChange={(e) => setSelectedProductCode(e.target.value)}
                  className={`w-full border rounded-xl px-4 py-3 text-xs font-semibold outline-none cursor-pointer transition-all ${inputClass}`}
                >
                  <option value="">
                    {loadingCatalog
                      ? 'Loading Agent bundles...'
                      : packages.length > 0
                      ? '-- Choose Agent Data Plan --'
                      : '-- No plans available for this route --'}
                  </option>
                  {packages.map((pkg, idx) => (
                    <option key={pkg._bundleKey || `${pkg.productCode}-${idx}`} value={pkg._bundleKey || pkg.productCode}>
                      {pkg.name} — {formatNaira(pkg.agentRetailPrice || 0)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className={`flex items-center gap-1.5 text-[10px] font-bold uppercase mb-1.5 ${subClass}`}>
                  <FiPhoneCall size={12} className="text-emerald-600" />
                  <span>Recipient Phone Number</span>
                </label>
                <input
                  type="tel"
                  placeholder="08012345678"
                  value={recipientPhone}
                  onChange={(e) => setRecipientPhone(e.target.value)}
                  className={`w-full border rounded-xl px-4 py-3 text-xs font-semibold outline-none transition-all ${inputClass}`}
                />
              </div>

              {activePackage && (
                <div className={`p-4 rounded-2xl border flex items-center justify-between gap-3 text-xs ${innerClass}`}>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-emerald-500/15 text-emerald-700">
                        {String(activePackage.network || selectedNetwork).toUpperCase()}
                      </span>
                      <span className={`text-[10px] font-bold uppercase ${subClass}`}>
                        {activePackage.dataType || selectedDataType}
                      </span>
                    </div>
                    <p className="font-bold truncate mt-1">{activePackage.name}</p>
                    <p className={`font-mono text-[10px] truncate mt-0.5 ${subClass}`}>
                      {activeRouteUrl}
                    </p>
                  </div>
                  <span className="font-mono font-black text-sm text-emerald-600 shrink-0">
                    {formatNaira(activePackage.agentRetailPrice || 0)}
                  </span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 disabled:opacity-60 text-slate-950 font-black text-xs uppercase tracking-wider cursor-pointer shadow-lg transition-all flex items-center justify-center gap-2"
              >
                <FiSend size={14} />
                <span>{submitting ? 'Processing Agent Order...' : 'Buy Agent Data Bundle'}</span>
              </button>
            </form>
          </div>

          <div className={`p-5 sm:p-6 rounded-3xl border space-y-4 ${cardClass}`}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm sm:text-base font-black tracking-tight flex items-center gap-2">
                  <FiGlobe size={16} className="text-emerald-600" />
                  <span>
                    {catalogViewMode === 'all'
                      ? 'All Available Data Bundles (All Networks)'
                      : `${selectedNetwork.toUpperCase()} ${selectedDataType.toUpperCase()} Bundles`}
                  </span>
                </h2>
                <p className={`text-xs mt-0.5 ${subClass}`}>
                  Tap any bundle below to select it for instant Agent fulfillment.
                </p>
              </div>

              <div className={`p-1 rounded-xl border inline-flex self-start sm:self-auto ${innerClass}`}>
                <button
                  type="button"
                  onClick={() => setCatalogViewMode('all')}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-extrabold uppercase cursor-pointer transition-all ${
                    catalogViewMode === 'all'
                      ? 'bg-emerald-500 text-slate-950 shadow-2xs'
                      : subClass
                  }`}
                >
                  All Networks ({allNetworkBundles.length})
                </button>
                <button
                  type="button"
                  onClick={() => setCatalogViewMode('selected')}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-extrabold uppercase cursor-pointer transition-all ${
                    catalogViewMode === 'selected'
                      ? 'bg-emerald-500 text-slate-950 shadow-2xs'
                      : subClass
                  }`}
                >
                  Active Route ({packages.length})
                </button>
              </div>
            </div>

            <div className="relative">
              <FiSearch
                size={14}
                className={`absolute left-3.5 top-1/2 -translate-y-1/2 ${subClass}`}
              />
              <input
                type="text"
                value={bundleSearch}
                onChange={(e) => setBundleSearch(e.target.value)}
                placeholder="Filter by plan size, validity, network (MTN, GLO, Airtel, 9mobile), or channel..."
                className={`w-full border rounded-xl pl-9 pr-4 py-2.5 text-xs outline-none transition-all ${inputClass}`}
              />
            </div>

            {(catalogViewMode === 'all' ? loadingAllNetworks : loadingCatalog) ? (
              <div className="py-10 text-center space-y-2">
                <div className="w-7 h-7 border-3 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto" />
                <p className={`text-xs font-semibold ${subClass}`}>Loading Agent data catalog...</p>
              </div>
            ) : visibleCatalogBundles.length === 0 ? (
              <div className={`p-6 rounded-2xl border text-center text-xs ${innerClass} ${subClass}`}>
                No matching Agent data bundles found.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[420px] overflow-y-auto pr-1">
                {visibleCatalogBundles.map((pkg, idx) => {
                  const key = pkg._bundleKey || buildBundleKey(pkg, idx);
                  const isChosen = selectedProductCode === key;
                  const itemRoute = resolveBundleRoute(
                    pkg,
                    pkg.network || selectedNetwork,
                    pkg.dataType || selectedDataType
                  );
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => handleSelectBundleCard(pkg)}
                      className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${
                        isChosen
                          ? 'border-emerald-500 bg-emerald-500/10 ring-2 ring-emerald-500/25'
                          : `${innerClass} hover:border-emerald-500/50`
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-emerald-500/15 text-emerald-700">
                            {String(pkg.network || selectedNetwork).toUpperCase()}
                          </span>
                          <span className={`text-[10px] font-bold uppercase ${subClass}`}>
                            {pkg.dataType || selectedDataType}
                          </span>
                        </div>
                        <p className="text-xs font-extrabold truncate mt-1">{pkg.name}</p>
                        <p className={`font-mono text-[10px] truncate mt-0.5 ${subClass}`}>
                          {itemRoute}
                        </p>
                      </div>
                      <span className="font-mono text-xs font-black text-emerald-600 shrink-0">
                        {formatNaira(pkg.agentRetailPrice || 0)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
