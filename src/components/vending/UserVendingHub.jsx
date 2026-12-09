import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { FiZap, FiLayers, FiCheckCircle, FiGift, FiSmartphone, FiCopy, FiCheck, FiCreditCard, FiShield, FiList, FiRefreshCw } from 'react-icons/fi';
import VendingWalletCard from './VendingWalletCard';
import VendingFormTab from './VendingFormTab';
import VendingModalKYC from './VendingModalKYC';
import { vendingCache } from '../../utils/vendingCache';
import { THEME_CHANGE_EVENT, normalizeTheme, readSavedTheme } from '../Navbar';

const NETWORKS = [
    {
        id: 'mtn',
        name: 'MTN',
        color: 'bg-sky-700 text-white border-sky-700',
        border: 'border-sky-700',
        types: [
            { id: 'gifting', label: 'Gifting', available: true, activeClass: 'bg-sky-700 text-white border-sky-700' },
            { id: 'share', label: 'Data Share', available: true, activeClass: 'bg-sky-700 text-white border-sky-700' },
            { id: 'sme', label: 'SME', available: true, activeClass: 'bg-sky-700 text-white border-sky-700' }
        ]
    },
    {
        id: 'glo',
        name: 'GLO',
        color: 'bg-sky-700 text-white border-sky-700',
        border: 'border-sky-700',
        types: [
            { id: 'cg', label: 'Corporate CG', available: true, activeClass: 'bg-sky-700 text-white border-sky-700' },
            { id: 'data', label: 'Standard Data', available: true, activeClass: 'bg-sky-700 text-white border-sky-700' }
        ]
    },
    {
        id: 'airtel',
        name: 'Airtel',
        color: 'bg-sky-700 text-white border-sky-700',
        border: 'border-sky-700',
        types: [
            { id: 'gifting', label: 'Gifting', available: true, activeClass: 'bg-sky-700 text-white border-sky-700' },
            { id: 'cg', label: 'Corporate CG', available: true, activeClass: 'bg-sky-700 text-white border-sky-700' }
        ]
    },
    {
        id: '9mobile',
        name: '9mobile',
        color: 'bg-sky-700 text-white border-sky-700',
        border: 'border-sky-700',
        types: [
            { id: 'cg', label: 'Corporate CG', available: true, activeClass: 'bg-sky-700 text-white border-sky-700' },
            { id: 'data', label: 'Standard Data', available: true, activeClass: 'bg-sky-700 text-white border-sky-700' }
        ]
    }
];

const FAST_REQUEST_TIMEOUT_MS = 3500;
const CATALOG_REQUEST_TIMEOUT_MS = 10_000;
const CATALOG_CACHE_TTL_MS = 60_000;
const WALLET_SYNC_COOLDOWN_MS = 15_000;

const hideVendor = (m) =>
    String(m || '').replace(/pey(?:flex)?|pevf(?:lex)?/gi, 'Gateway').replace(/\s+/g, ' ').trim();

const readStored = (k) => {
    try { return JSON.parse(localStorage.getItem('agritrade_user'))?.[k] || ''; } catch { return ''; }
};

const resolveUserId = (u) =>
    String(u?.uuid || u?.id || readStored('uuid') || readStored('id') || localStorage.getItem('userId') || 'guest').trim();

const resolveUserEmail = (u) =>
    String(u?.email || readStored('email') || localStorage.getItem('userEmail') || '').trim();

const isAgentAccount = (u) =>
    String(u?.role || '').trim().toLowerCase() === 'agent' || Number(u?.is_agent ?? u?.isAgent ?? 0) === 1;

function splitName(u) {
    const p = String(u?.full_name || u?.name || '').trim().split(/\s+/).filter(Boolean);
    return {
        first: String(u?.first_name || p[0] || '').trim(),
        last: String(u?.last_name || p.slice(1).join(' ') || '').trim()
    };
}

function getNetworkRouteStatus(networkId, dataType) {
    const net = NETWORKS.find(n => n.id === networkId) || NETWORKS[0];
    const match = (net.types || []).find(t => t.id === dataType);
    if (!match) return { available: true, reason: '' };
    const available = match.available !== false;
    return { available, reason: available ? '' : (match.reason || 'Not available') };
}

async function fetchWithTimeout(url, options = {}, timeoutMs = FAST_REQUEST_TIMEOUT_MS) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
        return await fetch(url, { ...options, ...(controller ? { signal: controller.signal } : {}) });
    } finally {
        if (timer) clearTimeout(timer);
    }
}

function extractUserVirtualAccount(u) {
    if (!u || typeof u !== 'object') return null;
    const va = u.virtualAccount;
    if (va && (va.accountNumber || va.account_number)) {
        const acct = String(va.accountNumber || va.account_number).trim();
        const name = va.accountName || va.accountHolderName || u.full_name || '';
        return { ...va, accountNumber: acct, bankName: va.bankName || u.virtual_bank_name || 'Paystack-Titan', accountName: name, accountHolderName: name };
    }
    if (u.virtual_account_number) {
        const name = u.virtual_account_name || u.full_name || '';
        return { accountNumber: String(u.virtual_account_number).trim(), bankName: u.virtual_bank_name || 'Paystack-Titan', accountName: name, accountHolderName: name };
    }
    return null;
}

function isHidden110MbOneDayPlan(pkg) {
    const text = `${pkg?.name || ''} ${pkg?.plan_name || ''} ${pkg?.title || ''} ${pkg?.size || ''} ${pkg?.validity || ''}`
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
    return /\b110\s*mb\b/.test(text) && /\b1\s*day\b/.test(text);
}

function normPkg(pkg, i) {
    const name = hideVendor(String(pkg?.name || pkg?.plan_name || pkg?.title || '').replace(/=\s*₦?\d[\d,]*(?:\.\d+)?/gi, '').trim());
    const productCode = String(pkg?.productCode || pkg?.product_code || pkg?.plan_code || pkg?.variation_code || pkg?.code || pkg?.id || name || `pkg-${i}`).trim();
    const rawPrice = Number(pkg?.retailPrice ?? pkg?.price ?? pkg?.amount ?? NaN);
    return {
        ...pkg,
        productCode,
        name: name || productCode,
        ...(Number.isFinite(rawPrice) && rawPrice > 0 ? { retailPrice: rawPrice } : {})
    };
}

function sanitizePackageList(list) {
    if (!Array.isArray(list)) return [];
    return list.filter(item => !isHidden110MbOneDayPlan(item)).map(normPkg);
}

function readPersistedRoutePackages(network, dataType) {
    const stored = vendingCache.get(`pkgs_${network}_${dataType}`, null, 'shared_catalog');
    return Array.isArray(stored) && stored.length > 0 ? sanitizePackageList(stored) : [];
}

function writePersistedRoutePackages(network, dataType, items) {
    const clean = sanitizePackageList(items);
    if (clean.length > 0) {
        vendingCache.set(`pkgs_${network}_${dataType}`, clean, 'shared_catalog');
    }
}

function findAnyCachedNetworkPackages(network, memoryCache) {
    const net = NETWORKS.find(n => n.id === network);
    const candidateTypes = [
        'all',
        ...((net?.types || []).filter(t => t.available !== false).map(t => t.id)),
        'data', 'gifting', 'cg', 'share', 'sme'
    ];
    for (const typeId of candidateTypes) {
        const mem = memoryCache?.current?.get(`${network}::${typeId}`)?.items;
        if (Array.isArray(mem) && mem.length > 0) return sanitizePackageList(mem);
        const persisted = readPersistedRoutePackages(network, typeId);
        if (persisted.length > 0) return persisted;
    }
    return [];
}

async function requestPackagesEndpoint(network, dataType) {
    try {
        const res = await fetchWithTimeout(
            `/api/packages?network=${encodeURIComponent(network)}&type=${encodeURIComponent(dataType)}`,
            {},
            CATALOG_REQUEST_TIMEOUT_MS
        );
        const payload = await res.json().catch(() => []);
        if (!res.ok) return null;
        const list = Array.isArray(payload) ? payload : (Array.isArray(payload?.packages) ? payload.packages : []);
        return sanitizePackageList(list);
    } catch {
        return null;
    }
}

async function fetchNetworkPackages(network, dataType, memoryCache) {
    if (!getNetworkRouteStatus(network, dataType).available) return [];
    const primary = await requestPackagesEndpoint(network, dataType);
    if (Array.isArray(primary) && primary.length > 0) return primary;
    if (String(dataType || '').toLowerCase() !== 'all') {
        const fallbackAll = await requestPackagesEndpoint(network, 'all');
        if (Array.isArray(fallbackAll) && fallbackAll.length > 0) return fallbackAll;
    }
    const sameNetCached = findAnyCachedNetworkPackages(network, memoryCache);
    return sameNetCached.length > 0 ? sameNetCached : (Array.isArray(primary) ? primary : []);
}

function buildUiTheme(isBrown) {
    return {
        bg: isBrown
            ? 'bg-sky-50 text-slate-900 border border-sky-200'
            : 'bg-sky-50/95 text-slate-900 border border-sky-200',
        border: isBrown ? 'border-sky-200' : 'border-sky-200',
        card: isBrown
            ? 'bg-white border-sky-200 shadow-2xs'
            : 'bg-white border-sky-200 shadow-2xs',
        inner: isBrown ? 'bg-sky-100/75 border-sky-200' : 'bg-sky-100/70 border-sky-200',
        sub: isBrown ? 'text-slate-700' : 'text-slate-600',
        input: isBrown
            ? 'bg-white border-sky-300 text-slate-900 focus:border-sky-600 focus:ring-2 focus:ring-sky-500/20'
            : 'bg-white border-sky-300 text-slate-900 focus:border-sky-600 focus:ring-2 focus:ring-sky-500/20',
        tab: isBrown ? 'bg-sky-100/80 border-sky-200' : 'bg-sky-100/80 border-sky-200'
    };
}

function resolveInitialHubTheme(uid) {
    const globalTheme = readSavedTheme();
    if (globalTheme === 'brown') return 'brown';
    const cached = vendingCache.get('theme', null, uid);
    return cached === 'brown' ? 'brown' : 'white';
}

function normalizeTransactionItem(tx, idx = 0) {
    const id = String(tx?.id || tx?.reference || tx?.txRef || tx?.tx_ref || `tx-${idx}`).trim();
    const title = hideVendor(
        String(tx?.planName || tx?.plan_name || tx?.description || tx?.title || tx?.type || 'Data Order').trim()
    );
    const network = String(tx?.network || '').toUpperCase();
    const phone = String(tx?.phone || tx?.recipient || tx?.recipient_phone || '').trim();
    const amountNum = Number(tx?.amount ?? tx?.retailPrice ?? tx?.price ?? 0);
    const amountText = Number.isFinite(amountNum) && amountNum > 0
        ? `₦${amountNum.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
        : '—';
    const status = String(tx?.status || 'Completed').trim();
    const timeText = String(tx?.createdAt || tx?.created_at || tx?.timestamp || tx?.date || '').trim();
    return { id, title, network, phone, amountText, status, timeText };
}

export default function UserVendingHub() {
    const { user, token: authToken, loading: authLoading, updateUser } = useAuth();
    const navigate = useNavigate();
    const rawUserId = useMemo(() => resolveUserId(user), [user]);
    const names = useMemo(() => splitName(user), [user]);
    const routeCatalogCacheRef = useRef(new Map());
    const syncInFlightRef = useRef(null);
    const lastSyncAtRef = useRef(0);

    const [packages, setPackages] = useState([]);
    const [loadingCatalog, setLoadingCatalog] = useState(true);
    const [isBooting, setIsBooting] = useState(false);
    const [activeTab, setActiveTab] = useState('data');
    const [selectedNetwork, setSelectedNetwork] = useState(() => vendingCache.get('network', 'mtn', rawUserId));
    const [selectedDataType, setSelectedDataType] = useState(() => vendingCache.get('datatype', 'gifting', rawUserId));
    const [theme, setTheme] = useState(() => resolveInitialHubTheme(rawUserId));
    const [walletBalance, setWalletBalance] = useState(() => {
        if (user?.balance !== undefined && Number.isFinite(Number(user.balance))) return Number(user.balance);
        const cached = Number(vendingCache.get('balance', 0, rawUserId));
        return Number.isFinite(cached) ? cached : 0;
    });
    const [virtualAccount, setVirtualAccount] = useState(() => extractUserVirtualAccount(user) || vendingCache.get('va', null, rawUserId));
    const [copiedAccount, setCopiedAccount] = useState(false);
    const [showModal, setShowModal] = useState(false);
    const [idType, setIdType] = useState('standard');
    const [selectedPackage, setSelectedPackage] = useState('');
    const [recipientPhone, setRecipientPhone] = useState('');
    const [pendingPurchaseEvent, setPendingPurchaseEvent] = useState(null);
    const [confirmPhoneValue, setConfirmPhoneValue] = useState('');
    const [isEditingConfirmPhone, setIsEditingConfirmPhone] = useState(false);
    const [vendingStatus, setVendingStatus] = useState('');
    const [transactions, setTransactions] = useState(() => {
        const cached = vendingCache.get('tx_details', [], rawUserId);
        return Array.isArray(cached) ? cached : [];
    });
    const [loadingTransactions, setLoadingTransactions] = useState(false);
    const [bonusInfo, setBonusInfo] = useState({
        bonusRatePercent: 10,
        totalCompletedSales: 0,
        totalBonusEarned: 0,
        totalBonusClaimed: 0,
        claimableBonus: 0,
    });
    const [claimingBonus, setClaimingBonus] = useState(false);

    const normalizedEmail = String(user?.email || '').trim().toLowerCase();
    const normalizedRole = String(user?.role || '').trim().toLowerCase();
    const isAdminUser =
        normalizedEmail === 'mtlhumaid@gmail.com' ||
        normalizedRole === 'admin' ||
        normalizedRole === 'super_admin' ||
        Number(user?.is_admin) === 1;
    const isAgent = isAgentAccount(user);
    const canSeeTeamLink = isAdminUser || isAgent;

    useEffect(() => {
        setActiveTab('data');
    }, [activeTab]);

    useEffect(() => {
        const onThemeSync = (event) => {
            setTheme(normalizeTheme(event?.detail?.theme ?? readSavedTheme()));
        };
        window.addEventListener(THEME_CHANGE_EVENT, onThemeSync);
        return () => window.removeEventListener(THEME_CHANGE_EVENT, onThemeSync);
    }, []);

    useEffect(() => {
        if (!rawUserId || rawUserId === 'guest') {
            setWalletBalance(0);
            setVirtualAccount(null);
            return;
        }
        const userVa = extractUserVirtualAccount(user);
        const hasExplicitNullVa = user && typeof user === 'object' && ('virtualAccount' in user || 'virtual_account_number' in user) && !userVa;
        const resolvedVa = userVa || (hasExplicitNullVa ? null : vendingCache.get('va', null, rawUserId)) || null;
        setVirtualAccount(resolvedVa);
        vendingCache.set('va', resolvedVa, rawUserId);

        const cachedBal = Number(vendingCache.get('balance', 0, rawUserId));
        const userBal = user?.balance !== undefined ? Number(user.balance) : NaN;
        if (Number.isFinite(userBal) && userBal >= 0) setWalletBalance(userBal);
        else if (Number.isFinite(cachedBal)) setWalletBalance(cachedBal);
    }, [rawUserId, user]);

    const apiHeaders = useCallback((withJson = false) => {
        const token = authToken || localStorage.getItem('agritrade_token') || localStorage.getItem('token') || '';
        const uid = resolveUserId(user) === 'guest' ? '' : resolveUserId(user);
        return {
            ...(withJson ? { 'Content-Type': 'application/json' } : {}),
            ...(uid ? { 'X-User-Id': uid } : {}),
            ...(token ? { Authorization: `Bearer ${token}` } : {})
        };
    }, [authToken, user]);

    const fetchTransactionDetails = useCallback(async () => {
        const uid = resolveUserId(user) === 'guest' ? '' : resolveUserId(user);
        if (!uid) return;
        setLoadingTransactions(true);
        try {
            const res = await fetchWithTimeout(
                `/api/vending/transactions?userId=${encodeURIComponent(uid)}`,
                { headers: apiHeaders(false) },
                FAST_REQUEST_TIMEOUT_MS
            );
            const data = await res.json().catch(() => null);
            if (res.ok && data) {
                const rawList = Array.isArray(data)
                    ? data
                    : (Array.isArray(data?.transactions) ? data.transactions : (Array.isArray(data?.data) ? data.data : []));
                if (rawList.length > 0) {
                    const normalized = rawList.slice(0, 5).map(normalizeTransactionItem);
                    setTransactions(normalized);
                    vendingCache.set('tx_details', normalized, rawUserId);
                }
            }
        } catch {
            // Keep cached/local transaction details if endpoint is unavailable
        } finally {
            setLoadingTransactions(false);
        }
    }, [user, apiHeaders, rawUserId]);

    const fetchAgentBonus = useCallback(async () => {
        const uid = resolveUserId(user) === 'guest' ? '' : resolveUserId(user);
        if (!uid || !isAgent) return;
        try {
            const res = await fetchWithTimeout(
                `/api/agent-bonus?userId=${encodeURIComponent(uid)}`,
                { headers: apiHeaders(false) },
                FAST_REQUEST_TIMEOUT_MS
            );
            const data = await res.json().catch(() => null);
            if (res.ok && data?.success) {
                setBonusInfo({
                    bonusRatePercent: Number(data.bonusRatePercent ?? 10),
                    totalCompletedSales: Number(data.totalCompletedSales ?? 0),
                    totalBonusEarned: Number(data.totalBonusEarned ?? 0),
                    totalBonusClaimed: Number(data.totalBonusClaimed ?? 0),
                    claimableBonus: Number(data.claimableBonus ?? 0),
                });
            }
        } catch (err) {
            console.error('fetchAgentBonus error:', err);
        }
    }, [user, isAgent, apiHeaders]);

    const handleClaimAgentBonus = async () => {
        const uid = resolveUserId(user) === 'guest' ? '' : resolveUserId(user);
        if (!uid || !isAgent || claimingBonus) return;
        setClaimingBonus(true);
        try {
            const res = await fetch('/api/agent-bonus', {
                method: 'POST',
                headers: apiHeaders(true),
                body: JSON.stringify({ userId: uid }),
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data?.success) {
                const nextBal = Number(data.newBalance ?? data.balance ?? data.current_balance);
                if (Number.isFinite(nextBal)) {
                    setWalletBalance(nextBal);
                    vendingCache.set('balance', nextBal, rawUserId);
                    if (typeof updateUser === 'function') {
                        updateUser({ balance: nextBal });
                    }
                }
                setBonusInfo({
                    bonusRatePercent: Number(data.bonusRatePercent ?? 10),
                    totalCompletedSales: Number(data.totalCompletedSales ?? bonusInfo.totalCompletedSales),
                    totalBonusEarned: Number(data.totalBonusEarned ?? bonusInfo.totalBonusEarned),
                    totalBonusClaimed: Number(data.totalBonusClaimed ?? bonusInfo.totalBonusClaimed),
                    claimableBonus: Number(data.claimableBonus ?? 0),
                });
                const claimedAmt = Number(data.claimedAmount ?? data.bonusAmount ?? bonusInfo.claimableBonus ?? 0);
                setTransactions(prev => {
                    const next = [
                        normalizeTransactionItem({
                            id: `bonus-${Date.now()}`,
                            title: '10% Agent Sales Bonus Claim',
                            network: 'WALLET',
                            phone: '',
                            amount: claimedAmt,
                            status: 'Completed',
                            timeText: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                        }),
                        ...prev
                    ].slice(0, 5);
                    vendingCache.set('tx_details', next, rawUserId);
                    return next;
                });
                setVendingStatus('SUCCESS_BANNER');
                fetchWalletAndAccount();
                fetchTransactionDetails();
            } else {
                setVendingStatus(`❌ ${hideVendor(data?.error) || 'Could not claim bonus.'}`);
            }
        } catch {
            setVendingStatus('❌ Network error claiming bonus.');
        } finally {
            setClaimingBonus(false);
        }
    };

    const fetchWalletAndAccount = useCallback(async () => {
        const uid = resolveUserId(user) === 'guest' ? '' : resolveUserId(user);
        if (!uid) return;
        try {
            const res = await fetchWithTimeout(`/api/wallet/balance?userId=${encodeURIComponent(uid)}`, { headers: apiHeaders(false) }, FAST_REQUEST_TIMEOUT_MS);
            const data = await res.json().catch(() => null);
            if (!data?.success) return;
            const next = Number(data.balance);
            if (Number.isFinite(next)) {
                setWalletBalance(next);
                vendingCache.set('balance', next, rawUserId);
            }
            const nextVa = data.virtualAccount || null;
            setVirtualAccount(nextVa);
            vendingCache.set('va', nextVa, rawUserId);
        } catch (err) {
            console.error('fetchWalletAndAccount error:', err);
        }
    }, [user, apiHeaders, rawUserId]);

    const runLiveWalletSync = useCallback(async (force = false) => {
        const uid = resolveUserId(user) === 'guest' ? '' : resolveUserId(user);
        if (!uid) return;
        if (syncInFlightRef.current) return syncInFlightRef.current;

        const now = Date.now();
        if (!force && now - lastSyncAtRef.current < WALLET_SYNC_COOLDOWN_MS) {
            await fetchWalletAndAccount();
            return;
        }
        lastSyncAtRef.current = now;

        const email = resolveUserEmail(user);
        const task = (async () => {
            try {
                const res = await fetchWithTimeout('/api/wallet/sync', {
                    method: 'POST',
                    headers: apiHeaders(true),
                    body: JSON.stringify({ user_id: uid, userId: uid, email: email || undefined })
                }, CATALOG_REQUEST_TIMEOUT_MS);
                const syncData = await res.json().catch(() => null);
                if (syncData?.success) {
                    const updated = Number(syncData.current_balance ?? syncData.balance);
                    if (Number.isFinite(updated)) {
                        setWalletBalance(updated);
                        vendingCache.set('balance', updated, rawUserId);
                    }
                }
            } catch (err) {
                console.error('Wallet sync error:', err);
            } finally {
                await fetchWalletAndAccount();
                syncInFlightRef.current = null;
            }
        })();

        syncInFlightRef.current = task;
        return task;
    }, [user, rawUserId, apiHeaders, fetchWalletAndAccount]);

    useEffect(() => {
        if (authLoading) return;
        fetchAgentBonus();
        fetchTransactionDetails();
    }, [authLoading, fetchAgentBonus, fetchTransactionDetails]);

    useEffect(() => {
        if (authLoading) return;
        let cancelled = false;
        const cacheKey = `${selectedNetwork}::${selectedDataType}`;
        const cachedEntry = routeCatalogCacheRef.current.get(cacheKey);
        const persistedItems = !Array.isArray(cachedEntry?.items) || cachedEntry.items.length === 0
            ? readPersistedRoutePackages(selectedNetwork, selectedDataType)
            : [];
        const sameNetFallbackItems = (!Array.isArray(cachedEntry?.items) || cachedEntry.items.length === 0) && persistedItems.length === 0
            ? findAnyCachedNetworkPackages(selectedNetwork, routeCatalogCacheRef)
            : [];
        const initialItems = sanitizePackageList(
            Array.isArray(cachedEntry?.items) && cachedEntry.items.length > 0
                ? cachedEntry.items
                : (persistedItems.length > 0 ? persistedItems : sameNetFallbackItems)
        );
        const hasCachedItems = initialItems.length > 0;
        const hasFreshCache = cachedEntry && (Date.now() - cachedEntry.ts) < CATALOG_CACHE_TTL_MS;

        if (hasCachedItems) {
            if (!cachedEntry?.items?.length && persistedItems.length > 0) {
                routeCatalogCacheRef.current.set(cacheKey, { items: persistedItems, ts: 0 });
            }
            setPackages(initialItems);
            setSelectedPackage(prev => (prev && initialItems.some(p => p.productCode === prev || p.name === prev) ? prev : ''));
            setLoadingCatalog(false);
        } else if (!getNetworkRouteStatus(selectedNetwork, selectedDataType).available) {
            setPackages([]);
            setSelectedPackage('');
            setLoadingCatalog(false);
        } else {
            setLoadingCatalog(true);
        }

        if (hasFreshCache) {
            setLoadingCatalog(false);
            setIsBooting(false);
            return () => { cancelled = true; };
        }

        (async () => {
            try {
                const resolvedPkgs = await fetchNetworkPackages(selectedNetwork, selectedDataType, routeCatalogCacheRef);
                if (!cancelled && Array.isArray(resolvedPkgs)) {
                    const cleanResolved = sanitizePackageList(resolvedPkgs);
                    const nextList = cleanResolved.length > 0 || !hasCachedItems ? cleanResolved : initialItems;
                    if (cleanResolved.length > 0) {
                        routeCatalogCacheRef.current.set(cacheKey, { items: cleanResolved, ts: Date.now() });
                        writePersistedRoutePackages(selectedNetwork, selectedDataType, cleanResolved);
                    }
                    setPackages(nextList);
                    setSelectedPackage(prev => (prev && nextList.some(p => p.productCode === prev || p.name === prev) ? prev : ''));
                }
            } catch (err) {
                console.error('Catalog load error:', err);
            } finally {
                if (!cancelled) {
                    setLoadingCatalog(false);
                    setIsBooting(false);
                }
            }
        })();

        return () => { cancelled = true; };
    }, [authLoading, selectedNetwork, selectedDataType]);

    useEffect(() => {
        if (authLoading) return;
        const uid = resolveUserId(user) === 'guest' ? '' : resolveUserId(user);
        if (!uid) return;

        let active = true;
        const triggerSync = (force = false) => {
            if (!active) return;
            runLiveWalletSync(force);
        };

        triggerSync(false);

        const onVisibilityChange = () => {
            if (document.visibilityState === 'visible') {
                triggerSync(true);
            }
        };

        const onWindowFocus = () => {
            triggerSync(true);
        };

        document.addEventListener('visibilitychange', onVisibilityChange);
        window.addEventListener('focus', onWindowFocus);

        return () => {
            active = false;
            document.removeEventListener('visibilitychange', onVisibilityChange);
            window.removeEventListener('focus', onWindowFocus);
        };
    }, [authLoading, user, runLiveWalletSync]);

    useEffect(() => {
        vendingCache.set('tab', 'data', rawUserId);
        vendingCache.set('network', selectedNetwork, rawUserId);
        vendingCache.set('datatype', selectedDataType, rawUserId);
        vendingCache.set('theme', theme, rawUserId);
    }, [selectedNetwork, selectedDataType, theme, rawUserId]);

    useEffect(() => {
        const net = NETWORKS.find(n => n.id === selectedNetwork);
        if (net?.types && !net.types.some(t => t.id === selectedDataType)) setSelectedDataType(net.types[0].id);
    }, [selectedNetwork, selectedDataType]);

    const handleCopyAccountNumber = useCallback(() => {
        const acct = String(virtualAccount?.accountNumber || '').trim();
        if (!acct) return;
        if (navigator?.clipboard?.writeText) {
            navigator.clipboard.writeText(acct).catch(() => {});
        }
        setCopiedAccount(true);
        setTimeout(() => setCopiedAccount(false), 1800);
    }, [virtualAccount]);

    const handleGenerateVirtualAccount = async (e) => {
        e.preventDefault();
        const uid = resolveUserId(user) === 'guest' ? '' : resolveUserId(user);
        const email = resolveUserEmail(user);
        try {
            const fullName = `${names.first} ${names.last}`.trim();
            const res = await fetch('/api/virtual-account', {
                method: 'POST',
                headers: apiHeaders(true),
                body: JSON.stringify({
                    userId: uid || email || undefined,
                    email: email || undefined,
                    firstName: names.first || undefined,
                    lastName: names.last || undefined,
                    phone: user?.phone || undefined,
                    accountType: idType
                })
            });
            const data = await res.json().catch(() => ({}));
            if (data.success && data.accountNumber) {
                const va = {
                    accountNumber: data.accountNumber,
                    bankName: data.bankName || 'Paystack-Titan',
                    accountName: data.accountName || fullName,
                    accountHolderName: data.accountHolderName || fullName
                };
                setVirtualAccount(va);
                vendingCache.set('va', va, rawUserId);
                if (typeof updateUser === 'function') {
                    updateUser({ virtualAccount: va, virtual_account_number: va.accountNumber, virtual_bank_name: va.bankName, virtual_account_name: va.accountName });
                }
                setShowModal(false);
                fetchWalletAndAccount();
            } else if (data.pending) {
                setShowModal(false);
                setVendingStatus('PENDING');
                fetchWalletAndAccount();
            } else {
                alert(hideVendor(data.error) || 'Failed');
            }
        } catch {
            alert('Network error');
        }
    };

    const buildPurchasePayload = (effectivePhone, uid) => {
        const pkg = packages.find(p => p.productCode === selectedPackage || p.name === selectedPackage);
        const retail = Number.isFinite(Number(pkg?.retailPrice)) && Number(pkg?.retailPrice) > 0 ? Number(pkg.retailPrice) : undefined;
        return {
            isVoucherTab: false,
            payload: {
                type: 'data',
                network: selectedNetwork,
                productCode: pkg?.productCode || selectedPackage,
                planName: pkg?.name || '',
                amount: Number(pkg?.retailPrice ?? 0),
                retailPrice: retail,
                phone: effectivePhone || user?.phone || '08030000000',
                userId: uid,
                isVoucher: false,
                quantity: 1,
                dataType: pkg?.dataType || selectedDataType
            }
        };
    };

    const executePurchaseFlow = async (e, overridePhone) => {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        const effectivePhone = overridePhone !== undefined ? String(overridePhone || '').trim() : String(recipientPhone || '').trim();
        const routeStatus = getNetworkRouteStatus(selectedNetwork, selectedDataType);

        if (!routeStatus.available) return alert(routeStatus.reason || 'Not available');
        if (!selectedPackage) return alert('Select data package.');
        if (!effectivePhone) return alert('Enter recipient phone.');

        const uid = resolveUserId(user) === 'guest' ? '' : resolveUserId(user);
        setVendingStatus('PROCESSING');

        const { payload } = buildPurchasePayload(effectivePhone, uid);

        try {
            const res = await fetch('/api/vending/purchase', {
                method: 'POST',
                headers: apiHeaders(true),
                body: JSON.stringify(payload)
            });
            const result = await res.json().catch(() => ({}));

            if (Boolean(result.success || (result.message && /success|generated|vended/i.test(result.message)))) {
                setVendingStatus('SUCCESS_BANNER');
                setTransactions(prev => {
                    const next = [
                        normalizeTransactionItem({
                            id: result.reference || result.txRef || result.id || `tx-${Date.now()}`,
                            title: payload.planName || payload.productCode || 'Data Bundle',
                            network: payload.network,
                            phone: payload.phone,
                            amount: payload.amount,
                            status: 'Completed',
                            timeText: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                        }),
                        ...prev
                    ].slice(0, 5);
                    vendingCache.set('tx_details', next, rawUserId);
                    return next;
                });

                if (result.newBalance !== undefined && Number.isFinite(Number(result.newBalance))) {
                    const nextBal = Number(result.newBalance);
                    setWalletBalance(nextBal);
                    vendingCache.set('balance', nextBal, rawUserId);
                }
                fetchWalletAndAccount();
                fetchAgentBonus();
                fetchTransactionDetails();
            } else {
                setVendingStatus(`❌ ${hideVendor(result.error || result.message) || 'Could not complete.'}`);
            }
        } catch {
            setVendingStatus('❌ Network error.');
        }
    };

    const handlePurchase = async (e) => {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        const previewPhone = String(recipientPhone || user?.phone || '').trim();
        if (!previewPhone) return alert('Enter recipient phone.');
        setConfirmPhoneValue(previewPhone);
        setIsEditingConfirmPhone(false);
        setPendingPurchaseEvent(e || { preventDefault: () => {} });
    };

    const handleConfirmPhoneAndProceed = async () => {
        const cleanedPhone = String(confirmPhoneValue || '').trim();
        if (!cleanedPhone) return alert('Enter recipient phone.');
        setRecipientPhone(cleanedPhone);
        const ev = pendingPurchaseEvent;
        setPendingPurchaseEvent(null);
        setIsEditingConfirmPhone(false);
        await executePurchaseFlow(ev, cleanedPhone);
    };

    const handleCancelPhoneConfirm = () => {
        setPendingPurchaseEvent(null);
        setIsEditingConfirmPhone(false);
    };

    const filteredPackages = useMemo(() => sanitizePackageList(packages), [packages]);
    const currentNet = useMemo(() => NETWORKS.find(n => n.id === selectedNetwork) || NETWORKS[0], [selectedNetwork]);
    const currentRouteStatus = useMemo(() => getNetworkRouteStatus(selectedNetwork, selectedDataType), [selectedNetwork, selectedDataType]);
    const isBrown = theme === 'brown';
    const isW = !isBrown;
    const ui = useMemo(() => buildUiTheme(isBrown), [isBrown]);

    const accountHolderDisplay = useMemo(() => {
        const rawName = String(virtualAccount?.accountName || virtualAccount?.accountHolderName || `${names.first} ${names.last}` || '').trim().toUpperCase();
        if (!rawName) return 'SELLERACOUNT/USER';
        return rawName.startsWith('SELLERACOUNT/USER') ? rawName : `SELLERACOUNT/USER ${rawName}`;
    }, [virtualAccount, names]);

    if (isBooting) {
        return (
            <div className={`max-w-5xl mx-auto p-6 font-sans min-h-[450px] flex items-center justify-center rounded-2xl ${ui.bg}`}>
                <div className="text-center space-y-3">
                    <div className="w-9 h-9 border-3 border-sky-600 border-t-transparent rounded-full animate-spin mx-auto" />
                    <p className={`text-xs font-bold uppercase tracking-wider ${ui.sub}`}>Syncing Data Node...</p>
                </div>
            </div>
        );
    }

    const isSuccessBanner = vendingStatus === 'SUCCESS_BANNER';
    const isErrorBanner = vendingStatus.startsWith('❌');

    return (
        <div className={`max-w-5xl mx-auto p-4 sm:p-6 lg:p-8 font-sans transition-colors duration-200 rounded-2xl ${ui.bg}`}>
            {/* Transactions Details Section on Top */}
            <section className="mb-5 rounded-2xl bg-white border border-sky-200 shadow-sm overflow-hidden">
                <div className="px-4 sm:px-6 py-3.5 bg-sky-100/75 border-b border-sky-200 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                        <span className="p-2 rounded-lg bg-sky-700 text-white shrink-0">
                            <FiList size={15} />
                        </span>
                        <div>
                            <h2 className="text-sm font-black uppercase tracking-wider text-sky-950">
                                Transactions Details
                            </h2>
                            <p className="text-[11px] font-medium text-slate-600">
                                Recent data bundle and wallet activity
                            </p>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={fetchTransactionDetails}
                        disabled={loadingTransactions}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-sky-200 hover:border-sky-400 text-xs font-bold text-sky-800 cursor-pointer transition-colors"
                    >
                        <FiRefreshCw size={12} className={loadingTransactions ? 'animate-spin' : ''} />
                        Refresh
                    </button>
                </div>

                <div className="p-4 sm:p-5">
                    {transactions.length > 0 ? (
                        <div className="divide-y divide-sky-100">
                            {transactions.map((tx) => (
                                <div key={tx.id} className="py-2.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <span className="font-bold text-slate-900 truncate">{tx.title}</span>
                                            {tx.network && (
                                                <span className="px-2 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200 text-[10px] font-extrabold uppercase">
                                                    {tx.network}
                                                </span>
                                            )}
                                        </div>
                                        <div className="text-[11px] text-slate-600 font-mono mt-0.5 flex items-center gap-2 flex-wrap">
                                            {tx.phone && <span>Recipient: {tx.phone}</span>}
                                            {tx.timeText && <span>• {tx.timeText}</span>}
                                            <span>• Ref: {tx.id}</span>
                                        </div>
                                    </div>
                                    <div className="flex items-center sm:flex-col sm:items-end justify-between gap-1 shrink-0">
                                        <span className="font-mono font-black text-slate-950">{tx.amountText}</span>
                                        <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                                            {tx.status}
                                        </span>
                                    </div>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <div className="py-2 text-xs font-medium text-slate-600 flex items-center justify-between gap-2 flex-wrap">
                            <span>No recent transactions recorded yet.</span>
                            <span className="text-[11px] text-slate-500">Completed orders appear here automatically.</span>
                        </div>
                    )}
                </div>
            </section>

            {/* Top HD Fiat Wallet & Funding Account Strip */}
            <section className="mb-5 rounded-2xl bg-white border border-sky-200 shadow-sm overflow-hidden">
                <div className="px-4 sm:px-6 py-4 bg-gradient-to-r from-sky-900 via-sky-800 to-slate-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <span className="p-2.5 rounded-xl bg-amber-400/15 border border-amber-300/40 text-amber-300 shrink-0">
                            <FiCreditCard size={20} />
                        </span>
                        <div>
                            <div className="flex items-center gap-2">
                                <span className="text-[11px] font-black uppercase tracking-widest text-amber-300">
                                    Fiat Wallet
                                </span>
                                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-400/15 text-emerald-300 border border-emerald-300/30">
                                    Live Balance
                                </span>
                            </div>
                            <div className="text-2xl sm:text-3xl font-black tracking-tight font-mono mt-0.5 text-white">
                                ₦{Number(walletBalance || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center gap-2.5 self-start sm:self-center">
                        {canSeeTeamLink && (
                            <button
                                type="button"
                                onClick={() => navigate('/vending-team')}
                                className="px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider bg-amber-400 text-slate-950 hover:bg-amber-300 transition-colors cursor-pointer"
                            >
                                Team Portal
                            </button>
                        )}
                        {!virtualAccount?.accountNumber && (
                            <button
                                type="button"
                                onClick={() => setShowModal(true)}
                                className="px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider bg-white text-sky-950 hover:bg-sky-50 transition-colors cursor-pointer"
                            >
                                Generate Account
                            </button>
                        )}
                    </div>
                </div>

                <div className="p-4 sm:p-5 bg-sky-50/70 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="space-y-1">
                        <div className="text-[11px] font-black uppercase tracking-widest text-sky-800">
                            Funding Account
                        </div>
                        <div className="flex items-center gap-2.5 flex-wrap">
                            <span className="text-lg sm:text-xl font-black font-mono tracking-wider text-slate-950">
                                {virtualAccount?.accountNumber || 'Awaiting Account'}
                            </span>
                            {virtualAccount?.accountNumber && (
                                <button
                                    type="button"
                                    onClick={handleCopyAccountNumber}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-sky-200 hover:border-sky-400 text-xs font-bold text-sky-800 cursor-pointer transition-colors"
                                >
                                    {copiedAccount ? <FiCheck size={13} className="text-emerald-600" /> : <FiCopy size={13} />}
                                    {copiedAccount ? 'Copied' : 'Copy'}
                                </button>
                            )}
                        </div>
                        <div className="flex items-center gap-2 flex-wrap text-xs font-bold text-slate-700 pt-0.5">
                            <span className="px-2 py-0.5 rounded bg-sky-100 text-sky-900 border border-sky-200">
                                {virtualAccount?.bankName || 'Paystack-Titan'}
                            </span>
                            <span className="font-mono text-slate-900">
                                {accountHolderDisplay}
                            </span>
                        </div>
                    </div>

                    <div className="md:text-right border-t md:border-t-0 pt-3 md:pt-0 border-sky-200/80">
                        <p className="text-xs sm:text-sm font-semibold text-slate-800">
                            Transfer to your account to auto-credit wallet.
                        </p>
                        <p className="text-[11px] text-slate-600 mt-0.5">
                            Instant automated settlement for mobile data orders
                        </p>
                    </div>
                </div>
            </section>

            {isAgent && (
                <div className={`mb-5 px-4 py-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${ui.card}`}>
                    <div className="flex items-start sm:items-center gap-3">
                        <span className="p-2 rounded-lg bg-sky-100 text-sky-700 border border-sky-200 shrink-0">
                            <FiGift size={16} />
                        </span>
                        <div className="text-xs">
                            <div className="font-extrabold uppercase tracking-wider text-sky-800">
                                10% Agent Sales Bonus
                            </div>
                            <p className={`${ui.sub} mt-0.5 font-mono text-[11px]`}>
                                Claimable: <strong className="text-slate-900">₦{Number(bonusInfo.claimableBonus || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                                {' • '}Earned: ₦{Number(bonusInfo.totalBonusEarned || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                {' • '}Claimed: ₦{Number(bonusInfo.totalBonusClaimed || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={handleClaimAgentBonus}
                        disabled={claimingBonus || Number(bonusInfo.claimableBonus || 0) <= 0}
                        className={`px-4 py-2 rounded-xl text-xs font-extrabold uppercase tracking-wider transition-colors shrink-0 ${
                            Number(bonusInfo.claimableBonus || 0) > 0 && !claimingBonus
                                ? 'bg-sky-700 hover:bg-sky-800 text-white cursor-pointer'
                                : 'bg-sky-100 text-slate-400 cursor-not-allowed border border-sky-200'
                        }`}
                    >
                        {claimingBonus
                            ? 'Claiming...'
                            : Number(bonusInfo.claimableBonus || 0) > 0
                                ? `Claim ₦${Number(bonusInfo.claimableBonus).toLocaleString()} Bonus`
                                : 'No Bonus to Claim'}
                    </button>
                </div>
            )}

            <div className="space-y-3 mb-5">
                <div className={`p-1.5 rounded-xl border flex items-center gap-1.5 overflow-x-auto no-scrollbar ${ui.tab}`}>
                    {NETWORKS.map((n) => {
                        const isSelected = selectedNetwork === n.id;
                        return (
                            <button
                                key={n.id}
                                type="button"
                                onClick={() => setSelectedNetwork(n.id)}
                                className={`flex-1 min-w-[84px] px-4 py-2.5 rounded-lg text-xs font-extrabold uppercase tracking-wider cursor-pointer flex items-center justify-center gap-2 border transition-colors whitespace-nowrap shrink-0 ${
                                    isSelected
                                        ? `${n.color} ${n.border}`
                                        : 'bg-white text-slate-800 border-sky-200 hover:bg-sky-50'
                                }`}
                            >
                                <span className={`w-2 h-2 rounded-full ${isSelected ? 'bg-white' : 'bg-sky-600'}`} />
                                {n.name}
                            </button>
                        );
                    })}
                </div>

                {currentNet.types && (
                    <div className={`flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 py-2 px-3.5 rounded-xl border ${ui.card}`}>
                        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5 w-full">
                            <span className="text-[11px] font-extrabold uppercase tracking-widest text-sky-800 flex items-center gap-1.5 shrink-0 pr-1">
                                <FiLayers size={13} /> Channel:
                            </span>
                            {currentNet.types.map((t) => {
                                const isRouteAvail = t.available !== false;
                                const isActive = selectedDataType === t.id;
                                return (
                                    <button
                                        key={t.id}
                                        type="button"
                                        onClick={() => setSelectedDataType(t.id)}
                                        className={`px-3.5 py-1.5 rounded-lg text-[11px] font-extrabold uppercase tracking-wider cursor-pointer border transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                                            isActive
                                                ? (t.activeClass || 'bg-sky-700 text-white border-sky-700')
                                                : isRouteAvail
                                                    ? 'bg-sky-50 text-slate-800 border-sky-200 hover:bg-sky-100'
                                                    : 'bg-slate-100 text-slate-400 border-slate-200'
                                        }`}
                                    >
                                        <span>{t.label}</span>
                                        {!isRouteAvail && (
                                            <span className="text-[9px] font-bold normal-case px-1.5 py-0.5 rounded bg-slate-200 text-slate-600">
                                                {t.reason || 'Not available'}
                                            </span>
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                )}
            </div>

            {!currentRouteStatus.available && (
                <div className="mb-5 px-4 py-3 rounded-xl border border-amber-300 bg-amber-50 text-xs font-semibold text-amber-950 flex items-center gap-2.5">
                    <FiShield className="text-amber-700 shrink-0" size={15} />
                    <span>
                        <strong className="font-bold">{currentNet.name} {currentNet.types.find(t => t.id === selectedDataType)?.label || selectedDataType.toUpperCase()}:</strong>{' '}
                        {currentRouteStatus.reason || 'Not available'}
                    </span>
                </div>
            )}

            {/* Golden Successful Banner (Only Icon + Successful) */}
            {isSuccessBanner && (
                <div className="mb-5 px-5 py-4 rounded-xl bg-slate-950 border border-amber-400/70 shadow-md flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                        <span className="p-2 rounded-lg bg-amber-400/15 text-amber-400 border border-amber-400/40 shrink-0">
                            <FiCheckCircle size={20} />
                        </span>
                        <span className="text-base sm:text-lg font-black tracking-wide text-amber-400">
                            Successful
                        </span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setVendingStatus('')}
                        className="text-xs font-bold px-2.5 py-1 rounded-lg text-amber-300/80 hover:bg-amber-400/10 hover:text-amber-300 cursor-pointer transition-colors"
                        title="Dismiss"
                    >
                        ✕
                    </button>
                </div>
            )}

            {isErrorBanner && (
                <div className="mb-5 px-4 py-3 rounded-xl border border-rose-300 bg-rose-50 text-xs font-bold text-rose-900 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                        <FiZap size={15} className="text-rose-600 shrink-0" />
                        <span>{vendingStatus.replace(/^❌\s*/, '')}</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setVendingStatus('')}
                        className="text-xs font-bold px-2.5 py-1 rounded hover:bg-rose-100 cursor-pointer"
                    >
                        ✕
                    </button>
                </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <div className="lg:col-span-4">
                    <VendingWalletCard
                        cardBg={ui.card}
                        innerCardBg={ui.inner}
                        textSub={ui.sub}
                        isWhite={isW}
                        walletBalance={walletBalance}
                        virtualAccount={virtualAccount}
                        onOpenModal={() => setShowModal(true)}
                    />
                </div>
                <div className="lg:col-span-8">
                    <VendingFormTab
                        cardBg={ui.card}
                        innerCardBg={ui.inner}
                        textSub={ui.sub}
                        inputBg={ui.input}
                        tabContainerBg={ui.tab}
                        activeTab="data"
                        setActiveTab={() => setActiveTab('data')}
                        canPrintVouchers={false}
                        selectedNetwork={selectedNetwork}
                        selectedPackage={selectedPackage}
                        setSelectedPackage={setSelectedPackage}
                        loadingCatalog={loadingCatalog}
                        filteredPackages={filteredPackages}
                        airtimeAmount=""
                        setAirtimeAmount={() => {}}
                        voucherType="data"
                        setVoucherType={() => {}}
                        setSelectedVoucherPackage={() => {}}
                        selectedVoucherPackage=""
                        voucherDenominations={[]}
                        voucherQuantity={1}
                        setVoucherQuantity={() => {}}
                        recipientPhone={recipientPhone}
                        setRecipientPhone={setRecipientPhone}
                        handlePurchase={handlePurchase}
                        vendingStatus={vendingStatus}
                        voucherListReceipts={[]}
                        voucherReceipt={null}
                    />
                </div>
            </div>

            {/* Upgraded Recipient Confirmation Modal */}
            {pendingPurchaseEvent && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
                    <div className="w-full max-w-md rounded-2xl bg-white border border-sky-200 shadow-2xl overflow-hidden">
                        <div className="px-6 py-4 bg-gradient-to-r from-sky-900 to-sky-800 text-white flex items-start justify-between gap-3">
                            <div>
                                <div className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest px-2.5 py-0.5 rounded-full bg-amber-400/20 text-amber-300 border border-amber-300/40">
                                    <FiSmartphone size={11} /> Confirm Recipient Number
                                </div>
                                <h3 className="text-lg font-black tracking-tight mt-1.5 text-white">
                                    Verify Number Before Delivery
                                </h3>
                            </div>
                            <button
                                type="button"
                                onClick={handleCancelPhoneConfirm}
                                className="text-xs font-bold px-2.5 py-1.5 rounded-lg cursor-pointer transition-colors text-sky-100 hover:bg-white/15 hover:text-white"
                                title="Cancel"
                            >
                                ✕
                            </button>
                        </div>

                        <div className="p-6 space-y-5">
                            <p className="text-xs text-slate-600 leading-relaxed">
                                Check that the recipient phone number below is accurate or edit it before proceeding.
                            </p>

                            <div className="rounded-xl border border-sky-200 bg-sky-50/80 p-4 sm:p-5 space-y-3">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-[11px] font-black uppercase tracking-widest text-sky-900">
                                        Recipient Phone ({currentNet.name})
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => setIsEditingConfirmPhone(prev => !prev)}
                                        className="text-xs font-extrabold text-sky-700 hover:text-sky-950 underline underline-offset-4 cursor-pointer"
                                    >
                                        {isEditingConfirmPhone ? 'Done Editing' : 'Edit Number'}
                                    </button>
                                </div>

                                {isEditingConfirmPhone ? (
                                    <input
                                        type="tel"
                                        value={confirmPhoneValue}
                                        onChange={(e) => setConfirmPhoneValue(e.target.value)}
                                        placeholder="08012345678"
                                        autoFocus
                                        className="w-full rounded-xl border border-sky-300 bg-white px-4 py-3 text-2xl sm:text-3xl font-black font-mono tracking-wider text-slate-950 outline-none focus:border-sky-600 focus:ring-2 focus:ring-sky-500/20"
                                    />
                                ) : (
                                    <div className="text-2xl sm:text-3xl font-black font-mono tracking-wider break-all py-1 text-slate-950">
                                        {confirmPhoneValue || '—'}
                                    </div>
                                )}
                            </div>

                            <div className="grid grid-cols-2 gap-3 pt-1">
                                <button
                                    type="button"
                                    onClick={handleCancelPhoneConfirm}
                                    className="w-full py-3 px-4 rounded-xl border border-sky-300 bg-white hover:bg-sky-50 text-slate-800 text-xs font-black uppercase tracking-wider cursor-pointer transition-colors"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={handleConfirmPhoneAndProceed}
                                    className="w-full py-3 px-4 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-black uppercase tracking-wider shadow-xs cursor-pointer transition-colors"
                                >
                                    Proceed
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            <VendingModalKYC
                showModal={showModal}
                onClose={() => setShowModal(false)}
                isWhite={isW}
                textSub={ui.sub}
                tabContainerBg={ui.tab}
                idType={idType}
                setIdType={setIdType}
                handleGenerateVirtualAccount={handleGenerateVirtualAccount}
            />
        </div>
    );
}
