import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
    FiZap,
    FiLayers,
    FiCheckCircle,
    FiGift,
    FiSmartphone,
    FiCopy,
    FiCheck,
    FiCreditCard,
    FiShield,
    FiList,
    FiRefreshCw,
    FiChevronDown,
    FiChevronUp,
    FiArrowDown,
    FiArrowUp,
    FiMoreVertical,
    FiSliders
} from 'react-icons/fi';
import VendingFormTab from './VendingFormTab';
import VendingModalKYC from './VendingModalKYC';
import { vendingCache } from '../../utils/vendingCache';
import { THEME_CHANGE_EVENT, normalizeTheme, readSavedTheme } from '../Navbar';

const NETWORKS = [
    {
        id: 'mtn',
        name: 'MTN',
        color: 'bg-[#F0B90B] text-[#0B0E11] border-[#F0B90B]',
        border: 'border-[#F0B90B]',
        types: [
            { id: 'gifting', label: 'Gifting', available: true, activeClass: 'bg-[#F0B90B] text-[#0B0E11] border-[#F0B90B]' },
            { id: 'share', label: 'Data Share', available: true, activeClass: 'bg-[#F0B90B] text-[#0B0E11] border-[#F0B90B]' },
            { id: 'sme', label: 'SME', available: true, activeClass: 'bg-[#F0B90B] text-[#0B0E11] border-[#F0B90B]' }
        ]
    },
    {
        id: 'glo',
        name: 'GLO',
        color: 'bg-[#F0B90B] text-[#0B0E11] border-[#F0B90B]',
        border: 'border-[#F0B90B]',
        types: [
            { id: 'cg', label: 'Corporate CG', available: true, activeClass: 'bg-[#F0B90B] text-[#0B0E11] border-[#F0B90B]' },
            { id: 'data', label: 'Standard Data', available: true, activeClass: 'bg-[#F0B90B] text-[#0B0E11] border-[#F0B90B]' }
        ]
    },
    {
        id: 'airtel',
        name: 'Airtel',
        color: 'bg-[#F0B90B] text-[#0B0E11] border-[#F0B90B]',
        border: 'border-[#F0B90B]',
        types: [
            { id: 'gifting', label: 'Gifting', available: true, activeClass: 'bg-[#F0B90B] text-[#0B0E11] border-[#F0B90B]' },
            { id: 'cg', label: 'Corporate CG', available: true, activeClass: 'bg-[#F0B90B] text-[#0B0E11] border-[#F0B90B]' }
        ]
    },
    {
        id: '9mobile',
        name: '9mobile',
        color: 'bg-[#F0B90B] text-[#0B0E11] border-[#F0B90B]',
        border: 'border-[#F0B90B]',
        types: [
            { id: 'cg', label: 'Corporate CG', available: true, activeClass: 'bg-[#F0B90B] text-[#0B0E11] border-[#F0B90B]' },
            { id: 'data', label: 'Standard Data', available: true, activeClass: 'bg-[#F0B90B] text-[#0B0E11] border-[#F0B90B]' }
        ]
    }
];

const FAST_REQUEST_TIMEOUT_MS = 3500;
const CATALOG_REQUEST_TIMEOUT_MS = 10_000;
const CATALOG_CACHE_TTL_MS = 60_000;
const WALLET_SYNC_COOLDOWN_MS = 15_000;
const DUPLICATE_PURCHASE_WINDOW_MS = 10_000;
const COMPACT_PREVIEW_LIMIT = 3;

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
    const externalSignal = options?.signal;
    const onExternalAbort = () => controller?.abort();
    if (externalSignal && controller) {
        if (externalSignal.aborted) controller.abort();
        else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
        return await fetch(url, { ...options, ...(controller ? { signal: controller.signal } : {}) });
    } finally {
        if (timer) clearTimeout(timer);
        if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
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

async function requestPackagesEndpoint(network, dataType, signal) {
    try {
        const res = await fetchWithTimeout(
            `/api/packages?network=${encodeURIComponent(network)}&type=${encodeURIComponent(dataType)}`,
            { signal },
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

async function fetchNetworkPackages(network, dataType, memoryCache, signal) {
    if (!getNetworkRouteStatus(network, dataType).available) return [];
    const primary = await requestPackagesEndpoint(network, dataType, signal);
    if (Array.isArray(primary) && primary.length > 0) return primary;
    if (String(dataType || '').toLowerCase() !== 'all') {
        const fallbackAll = await requestPackagesEndpoint(network, 'all', signal);
        if (Array.isArray(fallbackAll) && fallbackAll.length > 0) return fallbackAll;
    }
    const sameNetCached = findAnyCachedNetworkPackages(network, memoryCache);
    return sameNetCached.length > 0 ? sameNetCached : (Array.isArray(primary) ? primary : []);
}

function buildUiTheme() {
    return {
        bg: 'bg-sky-100 text-slate-900 border border-sky-200',
        border: 'border-[#2B3139]',
        card: 'bg-[#181A20] border-[#2B3139] shadow-sm',
        inner: 'bg-[#1E2329] border-[#2B3139]',
        sub: 'text-[#848E9C]',
        input: 'bg-[#1E2329] border-[#2B3139] text-[#EAECEF] focus:border-[#F0B90B] focus:ring-2 focus:ring-[#F0B90B]/20',
        tab: 'bg-[#1E2329] border-[#2B3139]'
    };
}

function resolveInitialHubTheme(uid) {
    const globalTheme = readSavedTheme();
    if (globalTheme === 'brown') return 'brown';
    const cached = vendingCache.get('theme', null, uid);
    return cached === 'brown' ? 'brown' : 'white';
}

function parseTimestampMs(raw) {
    if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
    if (!raw) return 0;
    const parsed = Date.parse(String(raw));
    return Number.isFinite(parsed) ? parsed : 0;
}

function normalizeTransactionItem(tx, idx = 0) {
    const id = String(tx?.id || tx?.reference || tx?.txRef || tx?.tx_ref || `tx-${Date.now()}-${idx}`).trim();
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
    const rawDate = tx?.createdAt || tx?.created_at || tx?.timestamp || tx?.date || tx?.sortTs || Date.now() - idx;
    const sortTs = parseTimestampMs(rawDate) || (Date.now() - idx);
    const timeText = typeof rawDate === 'string' && rawDate.trim()
        ? rawDate.trim()
        : new Date(sortTs).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    return { id, title, network, phone, amountText, status, timeText, sortTs };
}

export default function UserVendingHub() {
    const { user, token: authToken, loading: authLoading, updateUser } = useAuth();
    const navigate = useNavigate();
    const rawUserId = useMemo(() => resolveUserId(user), [user]);
    const names = useMemo(() => splitName(user), [user]);
    const routeCatalogCacheRef = useRef(new Map());
    const syncInFlightRef = useRef(null);
    const lastSyncAtRef = useRef(0);
    const walletBalanceRef = useRef(0);
    const purchaseInFlightRef = useRef(false);
    const recentPurchaseRef = useRef({ key: '', ts: 0 });
    const headerMenuRef = useRef(null);

    const [packages, setPackages] = useState([]);
    const [loadingCatalog, setLoadingCatalog] = useState(true);
    const [isBooting, setIsBooting] = useState(false);
    const [activeTab] = useState('data');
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
    const [copiedTxId, setCopiedTxId] = useState('');
    const [txDetailsEnabled, setTxDetailsEnabled] = useState(() => Boolean(vendingCache.get('tx_details_enabled', true, rawUserId)));
    const [expandedTxIds, setExpandedTxIds] = useState(() => new Set());
    const [selectedTxIds, setSelectedTxIds] = useState(() => new Set());
    const [showAllTransactions, setShowAllTransactions] = useState(false);
    const [openRowMenuId, setOpenRowMenuId] = useState('');
    const [showHeaderMenu, setShowHeaderMenu] = useState(false);
    const [sortOrder, setSortOrder] = useState('newest');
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
        walletBalanceRef.current = Number(walletBalance || 0);
    }, [walletBalance]);

    useEffect(() => {
        vendingCache.set('tx_details_enabled', txDetailsEnabled, rawUserId);
        if (!txDetailsEnabled) {
            setShowHeaderMenu(false);
            setOpenRowMenuId('');
        }
    }, [txDetailsEnabled, rawUserId]);

    useEffect(() => {
        const handleOutsideClick = (event) => {
            if (headerMenuRef.current && !headerMenuRef.current.contains(event.target)) {
                setShowHeaderMenu(false);
            }
            if (openRowMenuId && !event.target.closest?.(`[data-tx-menu="${openRowMenuId}"]`)) {
                setOpenRowMenuId('');
            }
        };
        document.addEventListener('mousedown', handleOutsideClick);
        return () => document.removeEventListener('mousedown', handleOutsideClick);
    }, [openRowMenuId]);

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

    const fetchTransactionDetails = useCallback(async (signal) => {
        const uid = resolveUserId(user) === 'guest' ? '' : resolveUserId(user);
        if (!uid) return;
        setLoadingTransactions(true);
        try {
            const res = await fetchWithTimeout(
                `/api/vending/transactions?userId=${encodeURIComponent(uid)}`,
                { headers: apiHeaders(false), signal },
                FAST_REQUEST_TIMEOUT_MS
            );
            const data = await res.json().catch(() => null);
            if (signal?.aborted) return;
            if (res.ok && data) {
                const rawList = Array.isArray(data)
                    ? data
                    : (Array.isArray(data?.transactions) ? data.transactions : (Array.isArray(data?.data) ? data.data : []));
                if (rawList.length > 0) {
                    const normalized = rawList.map(normalizeTransactionItem);
                    setTransactions(normalized);
                    vendingCache.set('tx_details', normalized, rawUserId);
                }
            }
        } catch {
            // Keep cached/local transaction details if endpoint is unavailable
        } finally {
            if (!signal?.aborted) {
                setLoadingTransactions(false);
            }
        }
    }, [user, apiHeaders, rawUserId]);

    const fetchAgentBonus = useCallback(async (signal) => {
        const uid = resolveUserId(user) === 'guest' ? '' : resolveUserId(user);
        if (!uid || !isAgent) return;
        try {
            const res = await fetchWithTimeout(
                `/api/agent-bonus?userId=${encodeURIComponent(uid)}`,
                { headers: apiHeaders(false), signal },
                FAST_REQUEST_TIMEOUT_MS
            );
            const data = await res.json().catch(() => null);
            if (signal?.aborted) return;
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
            if (!signal?.aborted) {
                console.error('fetchAgentBonus error:', err);
            }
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
                    const nowTs = Date.now();
                    const next = [
                        normalizeTransactionItem({
                            id: `bonus-${nowTs}`,
                            title: '10% Agent Sales Bonus Claim',
                            network: 'WALLET',
                            phone: '',
                            amount: claimedAmt,
                            status: 'Completed',
                            createdAt: nowTs,
                            timeText: new Date(nowTs).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
                        }),
                        ...prev
                    ];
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

    const fetchWalletAndAccount = useCallback(async (signal) => {
        const uid = resolveUserId(user) === 'guest' ? '' : resolveUserId(user);
        if (!uid) return;
        try {
            const res = await fetchWithTimeout(
                `/api/wallet/balance?userId=${encodeURIComponent(uid)}`,
                { headers: apiHeaders(false), signal },
                FAST_REQUEST_TIMEOUT_MS
            );
            const data = await res.json().catch(() => null);
            if (signal?.aborted || !data?.success) return;
            const next = Number(data.balance);
            if (Number.isFinite(next)) {
                setWalletBalance(next);
                vendingCache.set('balance', next, rawUserId);
            }
            const nextVa = data.virtualAccount || null;
            setVirtualAccount(nextVa);
            vendingCache.set('va', nextVa, rawUserId);
        } catch (err) {
            if (!signal?.aborted) {
                console.error('fetchWalletAndAccount error:', err);
            }
        }
    }, [user, apiHeaders, rawUserId]);

    const runLiveWalletSync = useCallback(async (force = false, signal) => {
        const uid = resolveUserId(user) === 'guest' ? '' : resolveUserId(user);
        if (!uid) return;
        if (syncInFlightRef.current) return syncInFlightRef.current;

        const now = Date.now();
        if (!force && now - lastSyncAtRef.current < WALLET_SYNC_COOLDOWN_MS) {
            await fetchWalletAndAccount(signal);
            return;
        }
        lastSyncAtRef.current = now;

        const email = resolveUserEmail(user);
        const task = (async () => {
            try {
                const res = await fetchWithTimeout('/api/wallet/sync', {
                    method: 'POST',
                    headers: apiHeaders(true),
                    signal,
                    body: JSON.stringify({ user_id: uid, userId: uid, email: email || undefined })
                }, CATALOG_REQUEST_TIMEOUT_MS);
                const syncData = await res.json().catch(() => null);
                if (signal?.aborted) return;
                if (syncData?.success) {
                    const updated = Number(syncData.current_balance ?? syncData.balance);
                    if (Number.isFinite(updated)) {
                        const prevBal = Number(walletBalanceRef.current || 0);
                        setWalletBalance(updated);
                        vendingCache.set('balance', updated, rawUserId);
                        if (Number(syncData.synced_new_deposits || 0) > 0 || updated > prevBal) {
                            setVendingStatus('SUCCESS_BANNER');
                        }
                    }
                }
            } catch (err) {
                if (!signal?.aborted) {
                    console.error('Wallet sync error:', err);
                }
            } finally {
                if (!signal?.aborted) {
                    await fetchWalletAndAccount(signal);
                }
                syncInFlightRef.current = null;
            }
        })();

        syncInFlightRef.current = task;
        return task;
    }, [user, rawUserId, apiHeaders, fetchWalletAndAccount]);

    useEffect(() => {
        if (authLoading) return;
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        fetchAgentBonus(controller?.signal);
        fetchTransactionDetails(controller?.signal);
        return () => controller?.abort();
    }, [authLoading, fetchAgentBonus, fetchTransactionDetails]);

    useEffect(() => {
        if (authLoading) return;
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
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
            return () => {
                cancelled = true;
                controller?.abort();
            };
        }

        (async () => {
            try {
                const resolvedPkgs = await fetchNetworkPackages(selectedNetwork, selectedDataType, routeCatalogCacheRef, controller?.signal);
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
                if (!cancelled) {
                    console.error('Catalog load error:', err);
                }
            } finally {
                if (!cancelled) {
                    setLoadingCatalog(false);
                    setIsBooting(false);
                }
            }
        })();

        return () => {
            cancelled = true;
            controller?.abort();
        };
    }, [authLoading, selectedNetwork, selectedDataType]);

    useEffect(() => {
        if (authLoading) return;
        const uid = resolveUserId(user) === 'guest' ? '' : resolveUserId(user);
        if (!uid) return;

        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        let active = true;
        const triggerSync = (force = false) => {
            if (!active) return;
            runLiveWalletSync(force, controller?.signal);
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
            controller?.abort();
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

    const handleCopyText = useCallback((text, markerId) => {
        const val = String(text || '').trim();
        if (!val) return;
        if (navigator?.clipboard?.writeText) {
            navigator.clipboard.writeText(val).catch(() => {});
        }
        setCopiedTxId(markerId || val);
        setTimeout(() => setCopiedTxId(prev => (prev === (markerId || val) ? '' : prev)), 1600);
    }, []);

    const handleToggleExpandTx = useCallback((txId) => {
        setExpandedTxIds(prev => {
            const next = new Set(prev);
            if (next.has(txId)) next.delete(txId);
            else next.add(txId);
            return next;
        });
    }, []);

    const handleToggleSelectTx = useCallback((txId) => {
        setSelectedTxIds(prev => {
            const next = new Set(prev);
            if (next.has(txId)) next.delete(txId);
            else next.add(txId);
            return next;
        });
    }, []);

    const sortedTransactions = useMemo(() => {
        const list = Array.isArray(transactions) ? [...transactions] : [];
        list.sort((a, b) => {
            const tsA = Number(a?.sortTs || 0);
            const tsB = Number(b?.sortTs || 0);
            return sortOrder === 'newest' ? tsB - tsA : tsA - tsB;
        });
        return list;
    }, [transactions, sortOrder]);

    const visibleTransactions = useMemo(() => {
        if (showAllTransactions || sortedTransactions.length <= COMPACT_PREVIEW_LIMIT) {
            return sortedTransactions;
        }
        return sortedTransactions.slice(0, COMPACT_PREVIEW_LIMIT);
    }, [sortedTransactions, showAllTransactions]);

    const allVisibleSelected = useMemo(() => {
        if (visibleTransactions.length === 0) return false;
        return visibleTransactions.every(tx => selectedTxIds.has(tx.id));
    }, [visibleTransactions, selectedTxIds]);

    const handleToggleSelectAllVisible = useCallback(() => {
        setSelectedTxIds(prev => {
            const next = new Set(prev);
            if (allVisibleSelected) {
                visibleTransactions.forEach(tx => next.delete(tx.id));
            } else {
                visibleTransactions.forEach(tx => next.add(tx.id));
            }
            return next;
        });
    }, [allVisibleSelected, visibleTransactions]);

    const handleCopySelectedIds = useCallback(() => {
        const ids = Array.from(selectedTxIds);
        if (ids.length === 0) return;
        handleCopyText(ids.join('\n'), '__selected_ids__');
    }, [selectedTxIds, handleCopyText]);

    const handleExpandCollapseAllVisible = useCallback(() => {
        setExpandedTxIds(prev => {
            const allExpanded = visibleTransactions.length > 0 && visibleTransactions.every(tx => prev.has(tx.id));
            if (allExpanded) return new Set();
            return new Set(visibleTransactions.map(tx => tx.id));
        });
    }, [visibleTransactions]);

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
        if (purchaseInFlightRef.current || vendingStatus === 'PROCESSING') return;

        const effectivePhone = overridePhone !== undefined ? String(overridePhone || '').trim() : String(recipientPhone || '').trim();
        const routeStatus = getNetworkRouteStatus(selectedNetwork, selectedDataType);

        if (!routeStatus.available) return alert(routeStatus.reason || 'Not available');
        if (!selectedPackage) return alert('Select data package.');
        if (!effectivePhone) return alert('Enter recipient phone.');

        const uid = resolveUserId(user) === 'guest' ? '' : resolveUserId(user);
        const { payload } = buildPurchasePayload(effectivePhone, uid);
        const purchaseKey = `${uid || 'guest'}::${payload.network}::${payload.dataType}::${payload.productCode}::${payload.phone}`;
        const now = Date.now();
        if (recentPurchaseRef.current.key === purchaseKey && (now - recentPurchaseRef.current.ts) < DUPLICATE_PURCHASE_WINDOW_MS) {
            return;
        }

        purchaseInFlightRef.current = true;
        recentPurchaseRef.current = { key: purchaseKey, ts: now };
        setVendingStatus('PROCESSING');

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
                    const nowTs = Date.now();
                    const next = [
                        normalizeTransactionItem({
                            id: result.reference || result.txRef || result.id || `tx-${nowTs}`,
                            title: payload.planName || payload.productCode || 'Data Bundle',
                            network: payload.network,
                            phone: payload.phone,
                            amount: payload.amount,
                            status: 'Completed',
                            createdAt: nowTs,
                            timeText: new Date(nowTs).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
                        }),
                        ...prev
                    ];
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
                recentPurchaseRef.current = { key: '', ts: 0 };
                setVendingStatus(`❌ ${hideVendor(result.error || result.message) || 'Could not complete.'}`);
            }
        } catch {
            recentPurchaseRef.current = { key: '', ts: 0 };
            setVendingStatus('❌ Network error.');
        } finally {
            purchaseInFlightRef.current = false;
        }
    };

    const handlePurchase = async (e) => {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        if (purchaseInFlightRef.current || vendingStatus === 'PROCESSING') return;
        const previewPhone = String(recipientPhone || user?.phone || '').trim();
        if (!previewPhone) return alert('Enter recipient phone.');
        setConfirmPhoneValue(previewPhone);
        setIsEditingConfirmPhone(false);
        setPendingPurchaseEvent(e || { preventDefault: () => {} });
    };

    const handleConfirmPhoneAndProceed = async () => {
        if (purchaseInFlightRef.current || vendingStatus === 'PROCESSING') return;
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
    const isW = theme !== 'brown';
    const ui = useMemo(() => buildUiTheme(), []);

    const accountHolderDisplay = useMemo(() => {
        const rawName = String(virtualAccount?.accountName || virtualAccount?.accountHolderName || `${names.first} ${names.last}` || '').trim().toUpperCase();
        if (!rawName) return 'SELLERACOUNT/USER';
        return rawName.startsWith('SELLERACOUNT/USER') ? rawName : `SELLERACOUNT/USER ${rawName}`;
    }, [virtualAccount, names]);

    if (isBooting) {
        return (
            <div className={`max-w-5xl mx-auto p-6 font-sans min-h-[450px] flex items-center justify-center rounded-2xl ${ui.bg}`}>
                <div className="text-center space-y-3">
                    <div className="w-9 h-9 border-3 border-[#F0B90B] border-t-transparent rounded-full animate-spin mx-auto" />
                    <p className={`text-xs font-bold uppercase tracking-wider ${ui.sub}`}>Syncing Data Node...</p>
                </div>
            </div>
        );
    }

    const isSuccessBanner = vendingStatus === 'SUCCESS_BANNER';
    const isErrorBanner = vendingStatus.startsWith('❌');

    return (
        <div className={`max-w-5xl mx-auto p-3.5 sm:p-6 lg:p-8 font-sans transition-colors duration-200 rounded-2xl ${ui.bg}`}>
            {/* Compact, Expandable, Menu-Able, Selectable & On/Off Transactions Details */}
            <section className="mb-5 rounded-2xl bg-[#181A20] border border-[#2B3139] shadow-lg overflow-hidden">
                <div className={`px-4 sm:px-5 py-3 bg-[#1E2329] ${txDetailsEnabled ? 'border-b border-[#2B3139]' : ''} flex items-center justify-between gap-2`}>
                    <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-8 h-8 rounded-lg bg-[#F0B90B]/12 text-[#F0B90B] border border-[#F0B90B]/35 flex items-center justify-center shrink-0">
                            <FiList size={15} />
                        </span>
                        <div className="min-w-0">
                            <div className="flex items-center gap-2">
                                <h2 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[#EAECEF] truncate">
                                    Transactions Details
                                </h2>
                                {sortedTransactions.length > 0 && (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[#2B3139] text-[#F0B90B] shrink-0">
                                        {sortedTransactions.length}
                                    </span>
                                )}
                            </div>
                            {txDetailsEnabled && (
                                <p className="text-[11px] font-medium text-[#848E9C] truncate">
                                    All-time data & wallet activity • {sortOrder === 'newest' ? 'Newest first' : 'Oldest first'}
                                </p>
                            )}
                        </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0" ref={headerMenuRef}>
                        {/* On / Off Toggle Switch */}
                        <button
                            type="button"
                            role="switch"
                            aria-checked={txDetailsEnabled}
                            onClick={() => setTxDetailsEnabled(prev => !prev)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-extrabold uppercase tracking-wider cursor-pointer transition-colors ${
                                txDetailsEnabled
                                    ? 'bg-[#0ECB81]/15 border-[#0ECB81]/40 text-[#0ECB81]'
                                    : 'bg-[#181A20] border-[#2B3139] text-[#848E9C] hover:text-[#EAECEF]'
                            }`}
                            title="Toggle Transactions Details On or Off"
                        >
                            <span>{txDetailsEnabled ? 'On' : 'Off'}</span>
                            <span className={`w-6 h-3.5 rounded-full p-0.5 flex items-center transition-colors ${
                                txDetailsEnabled ? 'bg-[#0ECB81] justify-end' : 'bg-[#2B3139] justify-start'
                            }`}>
                                <span className="w-2.5 h-2.5 rounded-full bg-[#0B0E11]" />
                            </span>
                        </button>

                        {txDetailsEnabled && (
                            <>
                                <button
                                    type="button"
                                    onClick={() => fetchTransactionDetails()}
                                    disabled={loadingTransactions}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#181A20] border border-[#2B3139] hover:border-[#F0B90B] disabled:opacity-60 text-[11px] font-bold text-[#F0B90B] cursor-pointer transition-colors"
                                    title="Refresh Transactions"
                                >
                                    <FiRefreshCw size={11} className={loadingTransactions ? 'animate-spin' : ''} />
                                    <span className="hidden sm:inline">{loadingTransactions ? 'Syncing' : 'Refresh'}</span>
                                </button>

                                <div className="relative">
                                    <button
                                        type="button"
                                        onClick={() => setShowHeaderMenu(prev => !prev)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#181A20] border border-[#2B3139] hover:border-[#F0B90B]/70 text-[11px] font-bold text-[#EAECEF] hover:text-[#F0B90B] cursor-pointer transition-colors"
                                        aria-label="Transactions Menu"
                                        title="Transactions Menu"
                                    >
                                        <FiSliders size={12} className="text-[#F0B90B]" />
                                        <FiMoreVertical size={12} />
                                    </button>

                                    {showHeaderMenu && (
                                        <div className="absolute right-0 mt-1.5 w-48 rounded-xl bg-[#1E2329] border border-[#323A46] shadow-2xl py-1.5 z-30 text-xs">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setSortOrder(prev => (prev === 'newest' ? 'oldest' : 'newest'));
                                                    setShowHeaderMenu(false);
                                                }}
                                                className="w-full px-3.5 py-2 text-left flex items-center justify-between text-[#EAECEF] hover:bg-[#262C34] hover:text-[#F0B90B] cursor-pointer"
                                            >
                                                <span>Sort: {sortOrder === 'newest' ? 'Oldest First' : 'Newest First'}</span>
                                                {sortOrder === 'newest' ? <FiArrowUp size={12} /> : <FiArrowDown size={12} />}
                                            </button>
                                            {sortedTransactions.length > COMPACT_PREVIEW_LIMIT && (
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setShowAllTransactions(prev => !prev);
                                                        setShowHeaderMenu(false);
                                                    }}
                                                    className="w-full px-3.5 py-2 text-left flex items-center justify-between text-[#EAECEF] hover:bg-[#262C34] hover:text-[#F0B90B] cursor-pointer"
                                                >
                                                    <span>{showAllTransactions ? `Show Top ${COMPACT_PREVIEW_LIMIT}` : `Show All (${sortedTransactions.length})`}</span>
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    handleExpandCollapseAllVisible();
                                                    setShowHeaderMenu(false);
                                                }}
                                                className="w-full px-3.5 py-2 text-left flex items-center justify-between text-[#EAECEF] hover:bg-[#262C34] hover:text-[#F0B90B] cursor-pointer"
                                            >
                                                <span>
                                                    {visibleTransactions.length > 0 && visibleTransactions.every(tx => expandedTxIds.has(tx.id))
                                                        ? 'Collapse All Rows'
                                                        : 'Expand All Rows'}
                                                </span>
                                            </button>
                                            {visibleTransactions.length > 0 && (
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        handleToggleSelectAllVisible();
                                                        setShowHeaderMenu(false);
                                                    }}
                                                    className="w-full px-3.5 py-2 text-left flex items-center justify-between text-[#EAECEF] hover:bg-[#262C34] hover:text-[#F0B90B] cursor-pointer"
                                                >
                                                    <span>{allVisibleSelected ? 'Deselect Visible' : 'Select Visible'}</span>
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setTxDetailsEnabled(false);
                                                    setShowHeaderMenu(false);
                                                }}
                                                className="w-full px-3.5 py-2 text-left flex items-center justify-between text-[#F6465D] hover:bg-[#262C34] cursor-pointer"
                                            >
                                                <span>Turn Section Off</span>
                                            </button>
                                        </div>
                                    )}
                                </div>
                            </>
                        )}
                    </div>
                </div>

                {txDetailsEnabled && (
                    <>
                        {/* Selection Toolbar when 1+ rows are selected */}
                        {selectedTxIds.size > 0 && (
                            <div className="px-4 py-2 bg-[#F0B90B]/10 border-b border-[#F0B90B]/30 flex items-center justify-between gap-2 text-xs">
                                <span className="font-bold text-[#F0B90B]">
                                    {selectedTxIds.size} selected
                                </span>
                                <div className="flex items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={handleCopySelectedIds}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F0B90B] text-[#0B0E11] font-extrabold text-[11px] cursor-pointer hover:bg-[#FCD535]"
                                    >
                                        {copiedTxId === '__selected_ids__' ? <FiCheck size={12} /> : <FiCopy size={12} />}
                                        <span>{copiedTxId === '__selected_ids__' ? 'IDs Copied' : 'Copy IDs'}</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setSelectedTxIds(new Set())}
                                        className="px-2.5 py-1 rounded-lg bg-[#181A20] border border-[#2B3139] text-[#C5CCD6] hover:text-[#EAECEF] text-[11px] font-bold cursor-pointer"
                                    >
                                        Clear
                                    </button>
                                </div>
                            </div>
                        )}

                        <div className="p-2.5 sm:p-3.5 space-y-1.5 bg-[#15171C]">
                            {visibleTransactions.length > 0 ? (
                                <>
                                    {visibleTransactions.map((tx) => {
                                        const isCompleted = /complete|success|paid|delivered/i.test(tx.status);
                                        const isCopiedId = copiedTxId === `id:${tx.id}`;
                                        const isExpanded = expandedTxIds.has(tx.id);
                                        const isSelected = selectedTxIds.has(tx.id);
                                        const isMenuOpen = openRowMenuId === tx.id;

                                        return (
                                            <div
                                                key={tx.id}
                                                data-tx-menu={tx.id}
                                                className={`rounded-xl border transition-all overflow-visible ${
                                                    isSelected
                                                        ? 'bg-[#1D2129] border-[#F0B90B]/70'
                                                        : 'bg-[#181A20] border-[#2B3139] hover:border-[#3A424E]'
                                                }`}
                                            >
                                                <div className="px-3 py-2.5 flex items-center justify-between gap-2">
                                                    {/* Selectable Checkbox */}
                                                    <label className="inline-flex items-center justify-center cursor-pointer shrink-0">
                                                        <input
                                                            type="checkbox"
                                                            checked={isSelected}
                                                            onChange={() => handleToggleSelectTx(tx.id)}
                                                            aria-label={`Select transaction ${tx.id}`}
                                                            className="w-4 h-4 rounded accent-[#F0B90B] cursor-pointer"
                                                        />
                                                    </label>

                                                    {/* Expandable Row Summary Trigger */}
                                                    <button
                                                        type="button"
                                                        onClick={() => handleToggleExpandTx(tx.id)}
                                                        className="min-w-0 flex-1 text-left flex items-center gap-2 cursor-pointer group"
                                                    >
                                                        <div className="min-w-0 flex-1">
                                                            <div className="flex items-center gap-1.5 min-w-0">
                                                                <span className="text-xs sm:text-sm font-bold text-[#EAECEF] truncate">
                                                                    {tx.title}
                                                                </span>
                                                                {tx.network && (
                                                                    <span className="px-1.5 py-0.5 rounded bg-[#F0B90B]/12 text-[#F0B90B] border border-[#F0B90B]/30 text-[9px] font-black uppercase tracking-wider shrink-0">
                                                                        {tx.network}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <div className="flex items-center gap-1.5 text-[11px] font-mono text-[#848E9C] mt-0.5 truncate">
                                                                {tx.phone && <span className="truncate">{tx.phone}</span>}
                                                                {tx.phone && tx.timeText && <span>•</span>}
                                                                {tx.timeText && <span className="truncate">{tx.timeText}</span>}
                                                            </div>
                                                        </div>
                                                        <span className="w-6 h-6 rounded-lg bg-[#1E2329] border border-[#2B3139] group-hover:border-[#F0B90B]/60 flex items-center justify-center text-[#848E9C] group-hover:text-[#F0B90B] shrink-0 transition-colors">
                                                            {isExpanded ? <FiChevronUp size={13} /> : <FiChevronDown size={13} />}
                                                        </span>
                                                    </button>

                                                    {/* Amount, Status & Row Menu */}
                                                    <div className="flex items-center gap-2 shrink-0">
                                                        <div className="text-right">
                                                            <div className="text-xs sm:text-sm font-mono font-black text-[#EAECEF] tabular-nums">
                                                                {tx.amountText}
                                                            </div>
                                                            <span
                                                                className={`inline-flex items-center gap-1 text-[9px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded-full border ${
                                                                    isCompleted
                                                                        ? 'bg-[#0ECB81]/15 text-[#0ECB81] border-[#0ECB81]/35'
                                                                        : 'bg-[#F0B90B]/15 text-[#F0B90B] border-[#F0B90B]/35'
                                                                }`}
                                                            >
                                                                {tx.status}
                                                            </span>
                                                        </div>

                                                        <div className="relative">
                                                            <button
                                                                type="button"
                                                                onClick={() => setOpenRowMenuId(prev => (prev === tx.id ? '' : tx.id))}
                                                                className="w-7 h-7 rounded-lg bg-[#1E2329] hover:bg-[#272D36] border border-[#2B3139] hover:border-[#F0B90B]/60 flex items-center justify-center text-[#C5CCD6] hover:text-[#F0B90B] cursor-pointer transition-colors"
                                                                aria-label="Transaction Actions"
                                                                title="Transaction Actions"
                                                            >
                                                                <FiMoreVertical size={13} />
                                                            </button>

                                                            {isMenuOpen && (
                                                                <div className="absolute right-0 mt-1.5 w-44 rounded-xl bg-[#1E2329] border border-[#323A46] shadow-2xl py-1 z-30 text-xs">
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                            handleCopyText(tx.id, `id:${tx.id}`);
                                                                            setOpenRowMenuId('');
                                                                        }}
                                                                        className="w-full px-3 py-2 text-left flex items-center justify-between text-[#EAECEF] hover:bg-[#262C34] hover:text-[#F0B90B] cursor-pointer"
                                                                    >
                                                                        <span>{isCopiedId ? 'ID Copied!' : 'Copy Transaction ID'}</span>
                                                                        {isCopiedId ? <FiCheck size={12} className="text-[#0ECB81]" /> : <FiCopy size={12} />}
                                                                    </button>
                                                                    {tx.phone && (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => {
                                                                                handleCopyText(tx.phone, `phone:${tx.id}`);
                                                                                setOpenRowMenuId('');
                                                                            }}
                                                                            className="w-full px-3 py-2 text-left flex items-center justify-between text-[#EAECEF] hover:bg-[#262C34] hover:text-[#F0B90B] cursor-pointer"
                                                                        >
                                                                            <span>Copy Recipient</span>
                                                                            <FiSmartphone size={12} />
                                                                        </button>
                                                                    )}
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                            handleToggleExpandTx(tx.id);
                                                                            setOpenRowMenuId('');
                                                                        }}
                                                                        className="w-full px-3 py-2 text-left flex items-center justify-between text-[#EAECEF] hover:bg-[#262C34] hover:text-[#F0B90B] cursor-pointer"
                                                                    >
                                                                        <span>{isExpanded ? 'Hide Details' : 'View Full Details'}</span>
                                                                    </button>
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>

                                                {/* Expandable Full Details */}
                                                {isExpanded && (
                                                    <div className="px-3.5 py-2.5 bg-[#1E2329]/85 border-t border-[#2B3139] rounded-b-xl text-xs space-y-1.5">
                                                        <div className="flex items-center justify-between gap-2 flex-wrap">
                                                            <span className="text-[#848E9C]">Transaction ID:</span>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleCopyText(tx.id, `id:${tx.id}`)}
                                                                className="inline-flex items-center gap-1.5 font-mono font-semibold text-[#EAECEF] hover:text-[#F0B90B] cursor-pointer break-all text-left"
                                                                title="Copy Transaction ID"
                                                            >
                                                                <span>{tx.id}</span>
                                                                {isCopiedId ? <FiCheck size={12} className="text-[#0ECB81]" /> : <FiCopy size={12} />}
                                                            </button>
                                                        </div>
                                                        {tx.phone && (
                                                            <div className="flex items-center justify-between gap-2 flex-wrap">
                                                                <span className="text-[#848E9C]">Recipient:</span>
                                                                <span className="font-mono font-semibold text-[#EAECEF]">{tx.phone}</span>
                                                            </div>
                                                        )}
                                                        <div className="flex items-center justify-between gap-2 flex-wrap">
                                                            <span className="text-[#848E9C]">Package / Activity:</span>
                                                            <span className="font-semibold text-[#EAECEF] text-right">{tx.title}</span>
                                                        </div>
                                                        {tx.timeText && (
                                                            <div className="flex items-center justify-between gap-2 flex-wrap">
                                                                <span className="text-[#848E9C]">Date & Time:</span>
                                                                <span className="font-mono text-[#C5CCD6]">{tx.timeText}</span>
                                                            </div>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}

                                    {sortedTransactions.length > COMPACT_PREVIEW_LIMIT && (
                                        <button
                                            type="button"
                                            onClick={() => setShowAllTransactions(prev => !prev)}
                                            className="w-full py-2 px-3 rounded-xl bg-[#181A20] hover:bg-[#1E2329] border border-[#2B3139] text-[11px] font-extrabold uppercase tracking-wider text-[#F0B90B] cursor-pointer transition-colors"
                                        >
                                            {showAllTransactions
                                                ? 'Show Less'
                                                : `View All ${sortedTransactions.length} Transactions`}
                                        </button>
                                    )}
                                </>
                            ) : (
                                <div className="py-2.5 px-2 text-xs font-medium text-[#848E9C] flex items-center justify-between gap-2 flex-wrap">
                                    <span>No recent transactions recorded yet.</span>
                                    <span className="text-[11px] text-[#848E9C]">Completed orders appear here automatically.</span>
                                </div>
                            )}
                        </div>
                    </>
                )}
            </section>

            {/* Top Binance-Style Fiat Wallet & Funding Account Strip */}
            <section className="mb-5 rounded-2xl bg-[#181A20] border border-[#2B3139] shadow-sm overflow-hidden">
                <div className="px-4 sm:px-6 py-4 bg-[#1E2329] border-b border-[#2B3139] text-[#EAECEF] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <span className="p-2.5 rounded-xl bg-[#F0B90B]/15 border border-[#F0B90B]/40 text-[#F0B90B] shrink-0">
                            <FiCreditCard size={20} />
                        </span>
                        <div>
                            <div className="flex items-center gap-2">
                                <span className="text-[11px] font-black uppercase tracking-widest text-[#F0B90B]">
                                    Fiat Wallet
                                </span>
                                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#0ECB81]/15 text-[#0ECB81] border border-[#0ECB81]/30">
                                    Live Balance
                                </span>
                            </div>
                            <div className="text-2xl sm:text-3xl font-black tracking-tight font-mono mt-0.5 text-[#EAECEF]">
                                ₦{Number(walletBalance || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center gap-2.5 self-start sm:self-center">
                        {canSeeTeamLink && (
                            <button
                                type="button"
                                onClick={() => navigate('/vending-team')}
                                className="px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider bg-[#F0B90B] text-[#0B0E11] hover:bg-[#FCD535] transition-colors cursor-pointer"
                            >
                                Team Portal
                            </button>
                        )}
                        {!virtualAccount?.accountNumber && (
                            <button
                                type="button"
                                onClick={() => setShowModal(true)}
                                className="px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider bg-[#2B3139] text-[#EAECEF] hover:bg-[#363D47] border border-[#3B424C] transition-colors cursor-pointer"
                            >
                                Generate Account
                            </button>
                        )}
                    </div>
                </div>

                <div className="p-4 sm:p-5 bg-[#181A20] flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="space-y-1">
                        <div className="text-[11px] font-black uppercase tracking-widest text-[#F0B90B]">
                            Funding Account
                        </div>
                        <div className="flex items-center gap-2.5 flex-wrap">
                            <span className="text-lg sm:text-xl font-black font-mono tracking-wider text-[#EAECEF]">
                                {virtualAccount?.accountNumber || 'Awaiting Account'}
                            </span>
                            {virtualAccount?.accountNumber && (
                                <button
                                    type="button"
                                    onClick={handleCopyAccountNumber}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#1E2329] border border-[#2B3139] hover:border-[#F0B90B] text-xs font-bold text-[#F0B90B] cursor-pointer transition-colors"
                                >
                                    {copiedAccount ? <FiCheck size={13} className="text-[#0ECB81]" /> : <FiCopy size={13} />}
                                    {copiedAccount ? 'Copied' : 'Copy'}
                                </button>
                            )}
                        </div>
                        <div className="flex items-center gap-2 flex-wrap text-xs font-bold text-[#848E9C] pt-0.5">
                            <span className="px-2 py-0.5 rounded bg-[#1E2329] text-[#EAECEF] border border-[#2B3139]">
                                {virtualAccount?.bankName || 'Paystack-Titan'}
                            </span>
                            <span className="font-mono text-[#EAECEF]">
                                {accountHolderDisplay}
                            </span>
                        </div>
                    </div>

                    <div className="md:text-right border-t md:border-t-0 pt-3 md:pt-0 border-[#2B3139]">
                        <p className="text-xs sm:text-sm font-semibold text-[#EAECEF]">
                            Transfer to your account to auto-credit wallet.
                        </p>
                        <p className="text-[11px] text-[#848E9C] mt-0.5">
                            Instant automated settlement for mobile data orders
                        </p>
                    </div>
                </div>
            </section>

            {isAgent && (
                <div className={`mb-5 px-4 py-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${ui.card}`}>
                    <div className="flex items-start sm:items-center gap-3">
                        <span className="p-2 rounded-lg bg-[#F0B90B]/15 text-[#F0B90B] border border-[#F0B90B]/30 shrink-0">
                            <FiGift size={16} />
                        </span>
                        <div className="text-xs">
                            <div className="font-extrabold uppercase tracking-wider text-[#F0B90B]">
                                10% Agent Sales Bonus
                            </div>
                            <p className={`${ui.sub} mt-0.5 font-mono text-[11px]`}>
                                Claimable: <strong className="text-[#EAECEF]">₦{Number(bonusInfo.claimableBonus || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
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
                                ? 'bg-[#F0B90B] hover:bg-[#FCD535] text-[#0B0E11] cursor-pointer'
                                : 'bg-[#1E2329] text-[#848E9C] cursor-not-allowed border border-[#2B3139]'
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
                                        : 'bg-[#181A20] text-[#EAECEF] border-[#2B3139] hover:bg-[#22262F]'
                                }`}
                            >
                                <span className={`w-2 h-2 rounded-full ${isSelected ? 'bg-[#0B0E11]' : 'bg-[#F0B90B]'}`} />
                                {n.name}
                            </button>
                        );
                    })}
                </div>

                {currentNet.types && (
                    <div className={`flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 py-2 px-3.5 rounded-xl border ${ui.card}`}>
                        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5 w-full">
                            <span className="text-[11px] font-extrabold uppercase tracking-widest text-[#F0B90B] flex items-center gap-1.5 shrink-0 pr-1">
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
                                                ? (t.activeClass || 'bg-[#F0B90B] text-[#0B0E11] border-[#F0B90B]')
                                                : isRouteAvail
                                                    ? 'bg-[#1E2329] text-[#EAECEF] border-[#2B3139] hover:border-[#F0B90B]/60'
                                                    : 'bg-[#14171C] text-[#848E9C] border-[#2B3139]'
                                        }`}
                                    >
                                        <span>{t.label}</span>
                                        {!isRouteAvail && (
                                            <span className="text-[9px] font-bold normal-case px-1.5 py-0.5 rounded bg-[#2B3139] text-[#848E9C]">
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
                <div className="mb-5 px-4 py-3 rounded-xl border border-[#F0B90B]/40 bg-[#F0B90B]/10 text-xs font-semibold text-[#FCD535] flex items-center gap-2.5">
                    <FiShield className="text-[#F0B90B] shrink-0" size={15} />
                    <span>
                        <strong className="font-bold">{currentNet.name} {currentNet.types.find(t => t.id === selectedDataType)?.label || selectedDataType.toUpperCase()}:</strong>{' '}
                        {currentRouteStatus.reason || 'Not available'}
                    </span>
                </div>
            )}

            {/* Binance Golden Successful Banner */}
            {isSuccessBanner && (
                <div className="mb-5 px-5 py-4 rounded-xl bg-[#181A20] border border-[#F0B90B] shadow-md flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                        <span className="p-2 rounded-lg bg-[#F0B90B]/15 text-[#F0B90B] border border-[#F0B90B]/40 shrink-0">
                            <FiCheckCircle size={20} />
                        </span>
                        <span className="text-base sm:text-lg font-black tracking-wide text-[#F0B90B]">
                            Successful
                        </span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setVendingStatus('')}
                        className="text-xs font-bold px-2.5 py-1 rounded-lg text-[#F0B90B] hover:bg-[#F0B90B]/10 cursor-pointer transition-colors"
                        title="Dismiss"
                    >
                        ✕
                    </button>
                </div>
            )}

            {isErrorBanner && (
                <div className="mb-5 px-4 py-3 rounded-xl border border-[#F6465D]/40 bg-[#F6465D]/10 text-xs font-bold text-[#F6465D] flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                        <FiZap size={15} className="text-[#F6465D] shrink-0" />
                        <span>{vendingStatus.replace(/^❌\s*/, '')}</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setVendingStatus('')}
                        className="text-xs font-bold px-2.5 py-1 rounded hover:bg-[#F6465D]/20 cursor-pointer"
                    >
                        ✕
                    </button>
                </div>
            )}

            <div className="grid grid-cols-1 gap-5 items-start">
                <div>
                    <VendingFormTab
                        cardBg={ui.card}
                        innerCardBg={ui.inner}
                        textSub={ui.sub}
                        inputBg={ui.input}
                        tabContainerBg={ui.tab}
                        activeTab={activeTab}
                        setActiveTab={() => {}}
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

            {/* Recipient Confirmation Modal */}
            {pendingPurchaseEvent && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs">
                    <div className="w-full max-w-md rounded-2xl bg-[#181A20] border border-[#2B3139] shadow-2xl overflow-hidden">
                        <div className="px-6 py-4 bg-[#1E2329] border-b border-[#2B3139] text-[#EAECEF] flex items-start justify-between gap-3">
                            <div>
                                <div className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest px-2.5 py-0.5 rounded-full bg-[#F0B90B]/15 text-[#F0B90B] border border-[#F0B90B]/30">
                                    <FiSmartphone size={11} /> Confirm Recipient Number
                                </div>
                                <h3 className="text-lg font-black tracking-tight mt-1.5 text-[#EAECEF]">
                                    Verify Number Before Delivery
                                </h3>
                            </div>
                            <button
                                type="button"
                                onClick={handleCancelPhoneConfirm}
                                className="text-xs font-bold px-2.5 py-1.5 rounded-lg cursor-pointer transition-colors text-[#848E9C] hover:bg-[#2B3139] hover:text-[#EAECEF]"
                                title="Cancel"
                            >
                                ✕
                            </button>
                        </div>

                        <div className="p-6 space-y-5">
                            <p className="text-xs text-[#848E9C] leading-relaxed">
                                Check that the recipient phone number below is accurate or edit it before proceeding.
                            </p>

                            <div className="rounded-xl border border-[#2B3139] bg-[#1E2329] p-4 sm:p-5 space-y-3">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-[11px] font-black uppercase tracking-widest text-[#F0B90B]">
                                        Recipient Phone ({currentNet.name})
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => setIsEditingConfirmPhone(prev => !prev)}
                                        className="text-xs font-extrabold text-[#F0B90B] hover:text-[#FCD535] underline underline-offset-4 cursor-pointer"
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
                                        className="w-full rounded-xl border border-[#2B3139] bg-[#181A20] px-4 py-3 text-2xl sm:text-3xl font-black font-mono tracking-wider text-[#EAECEF] outline-none focus:border-[#F0B90B] focus:ring-2 focus:ring-[#F0B90B]/20"
                                    />
                                ) : (
                                    <div className="text-2xl sm:text-3xl font-black font-mono tracking-wider break-all py-1 text-[#EAECEF]">
                                        {confirmPhoneValue || '—'}
                                    </div>
                                )}
                            </div>

                            <div className="grid grid-cols-2 gap-3 pt-1">
                                <button
                                    type="button"
                                    onClick={handleCancelPhoneConfirm}
                                    className="w-full py-3 px-4 rounded-xl border border-[#2B3139] bg-[#1E2329] hover:bg-[#2B3139] text-[#EAECEF] text-xs font-black uppercase tracking-wider cursor-pointer transition-colors"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={handleConfirmPhoneAndProceed}
                                    disabled={vendingStatus === 'PROCESSING'}
                                    className="w-full py-3 px-4 rounded-xl bg-[#F0B90B] hover:bg-[#FCD535] disabled:opacity-60 text-[#0B0E11] text-xs font-black uppercase tracking-wider shadow-xs cursor-pointer transition-colors"
                                >
                                    {vendingStatus === 'PROCESSING' ? 'Processing...' : 'Proceed'}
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
