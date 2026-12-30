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
    FiShield,
    FiList,
    FiRefreshCw,
    FiChevronDown,
    FiChevronUp,
    FiArrowDown,
    FiArrowUp,
    FiMoreVertical,
    FiSliders,
    FiLock,
    FiArrowRight,
    FiEye,
    FiEyeOff,
    FiPlus,
    FiClock,
    FiWifi,
    FiPhoneCall,
    FiTv,
    FiAward,
    FiUsers,
    FiCode,
    FiGrid,
    FiChevronRight
} from 'react-icons/fi';
import VendingFormTab from './VendingFormTab';
import VendingModalKYC from './VendingModalKYC';
import { vendingCache } from '../../utils/vendingCache';
import { getOrCreateClientIntent, clearClientIntent, CLIENT_INTENT_WINDOW_MS } from '../../utils/purchaseIdempotency';
import { THEME_CHANGE_EVENT, normalizeTheme, readSavedTheme } from '../Navbar';

const NETWORKS = [
    {
        id: 'mtn',
        name: 'MTN',
        color: 'bg-[#F0B90B] text-slate-900 border-[#F0B90B]',
        border: 'border-[#F0B90B]',
        types: [
            { id: 'gifting', label: 'Gifting', available: true, activeClass: 'bg-[#F0B90B] text-slate-900 border-[#F0B90B]' },
            { id: 'share', label: 'Data Share', available: true, activeClass: 'bg-[#F0B90B] text-slate-900 border-[#F0B90B]' },
            { id: 'sme', label: 'SME', available: true, activeClass: 'bg-[#F0B90B] text-slate-900 border-[#F0B90B]' }
        ]
    },
    {
        id: 'glo',
        name: 'GLO',
        color: 'bg-[#F0B90B] text-slate-900 border-[#F0B90B]',
        border: 'border-[#F0B90B]',
        types: [
            { id: 'cg', label: 'Corporate CG', available: true, activeClass: 'bg-[#F0B90B] text-slate-900 border-[#F0B90B]' },
            { id: 'data', label: 'Standard Data', available: true, activeClass: 'bg-[#F0B90B] text-slate-900 border-[#F0B90B]' }
        ]
    },
    {
        id: 'airtel',
        name: 'Airtel',
        color: 'bg-[#F0B90B] text-slate-900 border-[#F0B90B]',
        border: 'border-[#F0B90B]',
        types: [
            { id: 'gifting', label: 'Gifting', available: true, activeClass: 'bg-[#F0B90B] text-slate-900 border-[#F0B90B]' },
            { id: 'cg', label: 'Corporate CG', available: true, activeClass: 'bg-[#F0B90B] text-slate-900 border-[#F0B90B]' }
        ]
    },
    {
        id: '9mobile',
        name: '9mobile',
        color: 'bg-[#F0B90B] text-slate-900 border-[#F0B90B]',
        border: 'border-[#F0B90B]',
        types: [
            { id: 'cg', label: 'Corporate CG', available: true, activeClass: 'bg-[#F0B90B] text-slate-900 border-[#F0B90B]' },
            { id: 'data', label: 'Standard Data', available: true, activeClass: 'bg-[#F0B90B] text-slate-900 border-[#F0B90B]' }
        ]
    }
];

const SERVICES_GRID = [
    { id: 'data', label: 'DATA', icon: FiWifi, circleClass: 'bg-purple-600 text-white' },
    { id: 'airtime', label: 'AIRTIME', icon: FiPhoneCall, circleClass: 'bg-blue-600 text-white' },
    { id: 'electricity', label: 'ELECTRICITY', icon: FiZap, circleClass: 'bg-amber-500 text-white' },
    { id: 'cable_tv', label: 'CABLE TV', icon: FiTv, circleClass: 'bg-emerald-600 text-white' },
    { id: 'exam_pins', label: 'EXAM PINS', icon: FiAward, circleClass: 'bg-orange-600 text-white' },
    { id: 'referrals', label: 'REFERRALS', icon: FiUsers, circleClass: 'bg-rose-500 text-white' },
    { id: 'api_portal', label: 'API PORTAL', icon: FiCode, circleClass: 'bg-cyan-500 text-white' },
    { id: 'more', label: 'MORE', icon: FiGrid, circleClass: 'bg-slate-600 text-white' }
];

const FAST_REQUEST_TIMEOUT_MS = 3500;
const CATALOG_REQUEST_TIMEOUT_MS = 10_000;
const CATALOG_CACHE_TTL_MS = 60_000;
const WALLET_SYNC_COOLDOWN_MS = 15_000;
const DUPLICATE_PURCHASE_WINDOW_MS = CLIENT_INTENT_WINDOW_MS;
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
        bg: 'bg-slate-100 text-slate-900 border border-slate-200',
        border: 'border-slate-200',
        card: 'bg-white border-slate-200 shadow-sm',
        inner: 'bg-slate-50 border-slate-200',
        sub: 'text-slate-500',
        input: 'bg-white border-slate-300 text-slate-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20',
        tab: 'bg-slate-100 border-slate-200'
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
    const confirmClickLockRef = useRef(false);
    const vendingStatusRef = useRef('');
    const recentPurchaseRef = useRef({ key: '', ts: 0 });
    const completedPurchaseRef = useRef({ key: '', expiresAt: 0, meta: null });
    const headerMenuRef = useRef(null);
    const topBannerRef = useRef(null);
    const dataVendingSectionRef = useRef(null);
    const historySectionRef = useRef(null);

    const [packages, setPackages] = useState([]);
    const [loadingCatalog, setLoadingCatalog] = useState(true);
    const [isBooting, setIsBooting] = useState(false);
    const [activeTab, setActiveTab] = useState(() => {
        const saved = vendingCache.get('tab', 'data', rawUserId);
        return saved === 'airtime' ? 'airtime' : 'data';
    });
    const [selectedNetwork, setSelectedNetwork] = useState(() => vendingCache.get('network', 'mtn', rawUserId));
    const [selectedDataType, setSelectedDataType] = useState(() => vendingCache.get('datatype', 'gifting', rawUserId));
    const [theme, setTheme] = useState(() => resolveInitialHubTheme(rawUserId));
    const [hideBalance, setHideBalance] = useState(false);
    const [showFundingDrawer, setShowFundingDrawer] = useState(false);
    const [showAllServices, setShowAllServices] = useState(false);
    const [walletBalance, setWalletBalance] = useState(() => {
        if (user?.balance !== undefined && Number.isFinite(Number(user.balance))) return Number(user.balance);
        const cached = Number(vendingCache.get('balance', 0, rawUserId));
        return Number.isFinite(cached) ? cached : 0;
    });
    const [virtualAccount, setVirtualAccount] = useState(() => extractUserVirtualAccount(user) || vendingCache.get('va', null, rawUserId));
    const [copiedAccount, setCopiedAccount] = useState(false);
    const [copiedTxId, setCopiedTxId] = useState('');
    const [txDetailsEnabled, setTxDetailsEnabled] = useState(() => Boolean(vendingCache.get('tx_details_enabled', false, rawUserId)));
    const [expandedTxIds, setExpandedTxIds] = useState(() => new Set());
    const [selectedTxIds, setSelectedTxIds] = useState(() => new Set());
    const [showAllTransactions, setShowAllTransactions] = useState(false);
    const [openRowMenuId, setOpenRowMenuId] = useState('');
    const [showHeaderMenu, setShowHeaderMenu] = useState(false);
    const [sortOrder, setSortOrder] = useState('newest');
    const [showModal, setShowModal] = useState(false);
    const [idType, setIdType] = useState('standard');
    const [selectedPackage, setSelectedPackage] = useState('');
    const [airtimeAmount, setAirtimeAmount] = useState('');
    const [recipientPhone, setRecipientPhone] = useState('');
    const [pendingPurchaseEvent, setPendingPurchaseEvent] = useState(null);
    const [confirmPhoneValue, setConfirmPhoneValue] = useState('');
    const [isEditingConfirmPhone, setIsEditingConfirmPhone] = useState(false);
    const [vendingStatus, setVendingStatus] = useState('');
    const [activePurchaseMeta, setActivePurchaseMeta] = useState(null);
    const [completedOrderLock, setCompletedOrderLock] = useState(null);
    const [lockNowTick, setLockNowTick] = useState(() => Date.now());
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

    const setTrackedVendingStatus = useCallback((nextStatus) => {
        vendingStatusRef.current = nextStatus;
        setVendingStatus(nextStatus);
    }, []);

    useEffect(() => {
        walletBalanceRef.current = Number(walletBalance || 0);
    }, [walletBalance]);

    useEffect(() => {
        vendingStatusRef.current = vendingStatus;
    }, [vendingStatus]);

    useEffect(() => {
        if (!completedOrderLock?.expiresAt) return;
        const remainingMs = completedOrderLock.expiresAt - Date.now();
        if (remainingMs <= 0) {
            setLockNowTick(Date.now());
            return;
        }
        const timer = setTimeout(() => {
            setLockNowTick(Date.now());
        }, remainingMs + 50);
        return () => clearTimeout(timer);
    }, [completedOrderLock]);

    useEffect(() => {
        if (vendingStatus === 'PROCESSING' || vendingStatus === 'SUCCESS_BANNER') {
            const scrollToTop = () => {
                if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                }
                topBannerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            };
            scrollToTop();
            const rafId = typeof requestAnimationFrame !== 'undefined'
                ? requestAnimationFrame(scrollToTop)
                : null;
            return () => {
                if (rafId !== null && typeof cancelAnimationFrame !== 'undefined') {
                    cancelAnimationFrame(rafId);
                }
            };
        }
    }, [vendingStatus]);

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
                setTrackedVendingStatus('SUCCESS_BANNER');
                fetchWalletAndAccount();
                fetchTransactionDetails();
            } else {
                setTrackedVendingStatus(`❌ ${hideVendor(data?.error) || 'Could not claim bonus.'}`);
            }
        } catch {
            setTrackedVendingStatus('❌ Network error claiming bonus.');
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
                if (typeof updateUser === 'function') {
                    updateUser({ balance: next });
                }
            }
            const nextVa = data.virtualAccount || null;
            setVirtualAccount(nextVa);
            vendingCache.set('va', nextVa, rawUserId);
        } catch (err) {
            if (!signal?.aborted) {
                console.error('fetchWalletAndAccount error:', err);
            }
        }
    }, [user, apiHeaders, rawUserId, updateUser]);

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
                        if (typeof updateUser === 'function') {
                            updateUser({ balance: updated });
                        }
                        if (Number(syncData.synced_new_deposits || 0) > 0 || updated > prevBal) {
                            setTrackedVendingStatus('SUCCESS_BANNER');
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
    }, [user, rawUserId, apiHeaders, fetchWalletAndAccount, updateUser, setTrackedVendingStatus]);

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
        vendingCache.set('tab', activeTab, rawUserId);
        vendingCache.set('network', selectedNetwork, rawUserId);
        vendingCache.set('datatype', selectedDataType, rawUserId);
        vendingCache.set('theme', theme, rawUserId);
    }, [activeTab, selectedNetwork, selectedDataType, theme, rawUserId]);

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
                setTrackedVendingStatus('PENDING');
                fetchWalletAndAccount();
            } else {
                alert(hideVendor(data.error) || 'Failed');
            }
        } catch {
            alert('Network error');
        }
    };

    const buildPurchasePayload = (effectivePhone, uid) => {
        if (activeTab === 'airtime') {
            const amt = Number(airtimeAmount || 0);
            const planLabel = `₦${amt.toLocaleString()} Airtime`;
            return {
                isVoucherTab: false,
                payload: {
                    type: 'airtime',
                    network: selectedNetwork,
                    productCode: 'airtime',
                    planName: planLabel,
                    amount: amt,
                    retailPrice: amt,
                    phone: effectivePhone || user?.phone || '08030000000',
                    userId: uid,
                    isVoucher: false,
                    quantity: 1,
                    dataType: 'airtime'
                }
            };
        }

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
        if (purchaseInFlightRef.current || vendingStatusRef.current === 'PROCESSING') return;

        const effectivePhone = overridePhone !== undefined ? String(overridePhone || '').trim() : String(recipientPhone || '').trim();
        const isAirtime = activeTab === 'airtime';
        const routeStatus = isAirtime
            ? { available: true, reason: '' }
            : getNetworkRouteStatus(selectedNetwork, selectedDataType);

        if (!routeStatus.available) return alert(routeStatus.reason || 'Not available');
        if (isAirtime) {
            const amt = Number(airtimeAmount);
            if (!Number.isFinite(amt) || amt <= 0) return alert('Enter a valid airtime amount.');
        } else if (!selectedPackage) {
            return alert('Select data package.');
        }
        if (!effectivePhone) return alert('Enter recipient phone.');

        const uid = resolveUserId(user) === 'guest' ? '' : resolveUserId(user);
        const { payload } = buildPurchasePayload(effectivePhone, uid);
        const purchaseKey = `${uid || 'guest'}::${payload.type}::${payload.network}::${payload.dataType}::${payload.productCode}::${payload.amount}::${payload.phone}`;
        const now = Date.now();

        if (completedPurchaseRef.current.key === purchaseKey && now < completedPurchaseRef.current.expiresAt) {
            setActivePurchaseMeta(completedPurchaseRef.current.meta);
            setCompletedOrderLock(completedPurchaseRef.current);
            setLockNowTick(now);
            setTrackedVendingStatus('SUCCESS_BANNER');
            return;
        }

        const { key: idempotencyKey, storageKey } = getOrCreateClientIntent(payload, DUPLICATE_PURCHASE_WINDOW_MS);
        const requestPayload = { ...payload, idempotencyKey };

        if (recentPurchaseRef.current.key === purchaseKey && (now - recentPurchaseRef.current.ts) < DUPLICATE_PURCHASE_WINDOW_MS) {
            setTrackedVendingStatus('🔒 Duplicate purchase prevented. Please wait a few seconds.');
            return;
        }

        purchaseInFlightRef.current = true;
        recentPurchaseRef.current = { key: purchaseKey, ts: now };
        const balanceBeforeAttempt = Number(walletBalanceRef.current || 0);
        const initialMeta = {
            network: String(payload.network || '').toUpperCase(),
            planName: payload.planName || (isAirtime ? 'Airtime Top-Up' : payload.productCode || 'Data Bundle'),
            phone: payload.phone,
            amount: Number(payload.amount || 0),
        };
        setActivePurchaseMeta(initialMeta);
        setTrackedVendingStatus('PROCESSING');

        try {
            const res = await fetch('/api/vending/purchase', {
                method: 'POST',
                headers: {
                    ...apiHeaders(true),
                    'Idempotency-Key': idempotencyKey,
                },
                body: JSON.stringify(requestPayload)
            });
            const result = await res.json().catch(() => ({}));

            if (Boolean(result.success || (result.message && /success|generated|vended/i.test(result.message)))) {
                const lockUntil = Date.now() + DUPLICATE_PURCHASE_WINDOW_MS;
                const completedMeta = {
                    ...initialMeta,
                    reference: String(result.reference || result.txRef || result.id || idempotencyKey).trim(),
                    status: 'Completed',
                };
                completedPurchaseRef.current = { key: purchaseKey, expiresAt: lockUntil, meta: completedMeta };
                setCompletedOrderLock({ key: purchaseKey, expiresAt: lockUntil, meta: completedMeta });
                setLockNowTick(Date.now());
                setActivePurchaseMeta(completedMeta);
                setTrackedVendingStatus('SUCCESS_BANNER');
                setTransactions(prev => {
                    const nowTs = Date.now();
                    const next = [
                        normalizeTransactionItem({
                            id: result.reference || result.txRef || result.id || `tx-${nowTs}`,
                            title: payload.planName || (isAirtime ? 'Airtime Top-Up' : payload.productCode || 'Data Bundle'),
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

                const returnedBal = Number(result.newBalance ?? result.balance ?? result.current_balance);
                if (Number.isFinite(returnedBal)) {
                    walletBalanceRef.current = returnedBal;
                    setWalletBalance(returnedBal);
                    vendingCache.set('balance', returnedBal, rawUserId);
                    if (typeof updateUser === 'function') {
                        updateUser({ balance: returnedBal });
                    }
                } else if (Number.isFinite(Number(payload.amount)) && Number(payload.amount) > 0) {
                    const optimisticBal = Math.max(0, Number(balanceBeforeAttempt) - Number(payload.amount));
                    walletBalanceRef.current = optimisticBal;
                    setWalletBalance(optimisticBal);
                    vendingCache.set('balance', optimisticBal, rawUserId);
                    if (typeof updateUser === 'function') {
                        updateUser({ balance: optimisticBal });
                    }
                }
                fetchWalletAndAccount();
                runLiveWalletSync(true);
                fetchAgentBonus();
                fetchTransactionDetails();
            } else if (result.pending) {
                const heldBal = Number(result.newBalance ?? result.balance ?? result.current_balance);
                if (Number.isFinite(heldBal)) {
                    walletBalanceRef.current = heldBal;
                    setWalletBalance(heldBal);
                    vendingCache.set('balance', heldBal, rawUserId);
                    if (typeof updateUser === 'function') {
                        updateUser({ balance: heldBal });
                    }
                } else if (Number.isFinite(Number(payload.amount)) && Number(payload.amount) > 0) {
                    const debitedBal = Math.max(0, Number(balanceBeforeAttempt) - Number(payload.amount));
                    walletBalanceRef.current = debitedBal;
                    setWalletBalance(debitedBal);
                    vendingCache.set('balance', debitedBal, rawUserId);
                    if (typeof updateUser === 'function') {
                        updateUser({ balance: debitedBal });
                    }
                }
                setTransactions(prev => {
                    const nowTs = Date.now();
                    const next = [
                        normalizeTransactionItem({
                            id: result.reference || result.orderId || `tx-pending-${nowTs}`,
                            title: payload.planName || (isAirtime ? 'Airtime Top-Up' : payload.productCode || 'Data Bundle'),
                            network: payload.network,
                            phone: payload.phone,
                            amount: payload.amount,
                            status: 'Pending',
                            createdAt: nowTs,
                            timeText: new Date(nowTs).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
                        }),
                        ...prev
                    ];
                    vendingCache.set('tx_details', next, rawUserId);
                    return next;
                });
                setTrackedVendingStatus(`⏳ ${hideVendor(result.error || result.message) || 'Order is pending verification.'}`);
                fetchWalletAndAccount();
                fetchTransactionDetails();
            } else {
                const restoredBal = Number(result.newBalance ?? result.balance ?? result.current_balance);
                if (Number.isFinite(restoredBal)) {
                    walletBalanceRef.current = restoredBal;
                    setWalletBalance(restoredBal);
                    vendingCache.set('balance', restoredBal, rawUserId);
                    if (typeof updateUser === 'function') {
                        updateUser({ balance: restoredBal });
                    }
                } else if (Number(walletBalanceRef.current || 0) < balanceBeforeAttempt) {
                    walletBalanceRef.current = balanceBeforeAttempt;
                    setWalletBalance(balanceBeforeAttempt);
                    vendingCache.set('balance', balanceBeforeAttempt, rawUserId);
                    if (typeof updateUser === 'function') {
                        updateUser({ balance: balanceBeforeAttempt });
                    }
                }
                clearClientIntent(storageKey);
                recentPurchaseRef.current = { key: '', ts: 0 };
                setTrackedVendingStatus(`❌ ${hideVendor(result.error || result.message) || 'Could not complete.'}`);
                fetchWalletAndAccount();
                fetchTransactionDetails();
            }
        } catch {
            if (Number(walletBalanceRef.current || 0) < balanceBeforeAttempt) {
                walletBalanceRef.current = balanceBeforeAttempt;
                setWalletBalance(balanceBeforeAttempt);
                vendingCache.set('balance', balanceBeforeAttempt, rawUserId);
                if (typeof updateUser === 'function') {
                    updateUser({ balance: balanceBeforeAttempt });
                }
            }
            recentPurchaseRef.current = { key: '', ts: 0 };
            setTrackedVendingStatus('❌ Network error.');
        } finally {
            purchaseInFlightRef.current = false;
            confirmClickLockRef.current = false;
        }
    };

    const handlePurchase = async (e) => {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        if (purchaseInFlightRef.current || confirmClickLockRef.current || vendingStatusRef.current === 'PROCESSING') return;
        if (activeTab === 'airtime') {
            const amt = Number(airtimeAmount);
            if (!Number.isFinite(amt) || amt <= 0) return alert('Enter a valid airtime amount.');
        } else if (!selectedPackage) {
            return alert('Select data package.');
        }
        const previewPhone = String(recipientPhone || user?.phone || '').trim();
        if (!previewPhone) return alert('Enter recipient phone.');
        setConfirmPhoneValue(previewPhone);
        setIsEditingConfirmPhone(false);
        setPendingPurchaseEvent(e || { preventDefault: () => {} });
    };

    const handleConfirmPhoneAndProceed = async () => {
        if (confirmClickLockRef.current || purchaseInFlightRef.current || vendingStatusRef.current === 'PROCESSING') return;
        const cleanedPhone = String(confirmPhoneValue || '').trim();
        if (!cleanedPhone) return alert('Enter recipient phone.');
        confirmClickLockRef.current = true;
        setRecipientPhone(cleanedPhone);
        const ev = pendingPurchaseEvent;
        setPendingPurchaseEvent(null);
        setIsEditingConfirmPhone(false);
        try {
            await executePurchaseFlow(ev, cleanedPhone);
        } finally {
            confirmClickLockRef.current = false;
        }
    };

    const handleCancelPhoneConfirm = () => {
        confirmClickLockRef.current = false;
        setPendingPurchaseEvent(null);
        setIsEditingConfirmPhone(false);
    };

    const handleServiceAction = useCallback((serviceId) => {
        if (serviceId === 'data') {
            setActiveTab('data');
            dataVendingSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            return;
        }
        if (serviceId === 'airtime') {
            setActiveTab('airtime');
            dataVendingSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            return;
        }
        if (serviceId === 'referrals') {
            if (canSeeTeamLink) navigate('/vending-team');
            else setShowFundingDrawer(prev => !prev);
            return;
        }
        if (serviceId === 'more') {
            setShowAllServices(prev => !prev);
            return;
        }
        dataVendingSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, [canSeeTeamLink, navigate]);

    const filteredPackages = useMemo(() => sanitizePackageList(packages), [packages]);
    const currentNet = useMemo(() => NETWORKS.find(n => n.id === selectedNetwork) || NETWORKS[0], [selectedNetwork]);
    const currentRouteStatus = useMemo(() => getNetworkRouteStatus(selectedNetwork, selectedDataType), [selectedNetwork, selectedDataType]);
    const isW = theme !== 'brown';
    const ui = useMemo(() => buildUiTheme(), []);

    const activeDraftKey = useMemo(() => {
        const uid = resolveUserId(user) === 'guest' ? '' : resolveUserId(user);
        if (activeTab === 'airtime') {
            const amt = Number(airtimeAmount || 0);
            const ph = String(recipientPhone || user?.phone || '08030000000').trim();
            return `${uid || 'guest'}::airtime::${selectedNetwork}::airtime::airtime::${amt}::${ph}`;
        }
        const pkg = packages.find(p => p.productCode === selectedPackage || p.name === selectedPackage);
        const code = pkg?.productCode || selectedPackage || '';
        const amt = Number(pkg?.retailPrice ?? 0);
        const ph = String(recipientPhone || user?.phone || '08030000000').trim();
        const dType = pkg?.dataType || selectedDataType;
        return `${uid || 'guest'}::data::${selectedNetwork}::${dType}::${code}::${amt}::${ph}`;
    }, [user, activeTab, airtimeAmount, recipientPhone, selectedNetwork, packages, selectedPackage, selectedDataType]);

    const isOrderAlreadyCompleted = Boolean(
        completedOrderLock &&
        completedOrderLock.key === activeDraftKey &&
        lockNowTick < completedOrderLock.expiresAt
    );

    const isBuyButtonDeactivated =
        vendingStatus === 'PROCESSING' ||
        purchaseInFlightRef.current ||
        isOrderAlreadyCompleted;

    const greetingName = useMemo(() => {
        const rawFirst = String(names.first || user?.username || 'USER').trim().toUpperCase();
        return rawFirst || 'USER';
    }, [names.first, user]);

    const formattedBalance = useMemo(() => {
        if (hideBalance) return '₦••••••';
        return `₦${Number(walletBalance || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }, [hideBalance, walletBalance]);

    const rewardsAmountDisplay = useMemo(() => {
        const rewardVal = isAgent ? Number(bonusInfo.claimableBonus || 0) : 0;
        return `₦${rewardVal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }, [isAgent, bonusInfo.claimableBonus]);

    const accountHolderDisplay = useMemo(() => {
        const rawName = String(virtualAccount?.accountName || virtualAccount?.accountHolderName || `${names.first} ${names.last}` || '').trim().toUpperCase();
        if (!rawName) return 'SELLERACOUNT/USER';
        return rawName.startsWith('SELLERACOUNT/USER') ? rawName : `SELLERACOUNT/USER ${rawName}`;
    }, [virtualAccount, names]);

    if (isBooting) {
        return (
            <div className={`max-w-md mx-auto p-6 font-sans min-h-[450px] flex items-center justify-center rounded-2xl ${ui.bg}`}>
                <div className="text-center space-y-3">
                    <div className="w-9 h-9 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
                    <p className={`text-xs font-bold uppercase tracking-wider ${ui.sub}`}>Syncing Data Node...</p>
                </div>
            </div>
        );
    }

    const isSuccessBanner = vendingStatus === 'SUCCESS_BANNER';
    const isPendingBanner = vendingStatus.startsWith('⏳');
    const isErrorBanner = vendingStatus.startsWith('❌') || vendingStatus.startsWith('🔒');
    const displayedPurchaseDetails = activePurchaseMeta || completedOrderLock?.meta || null;

    return (
        <div
            ref={topBannerRef}
            className="scroll-mt-4 max-w-md mx-auto p-3.5 sm:p-4 font-sans bg-slate-50 text-slate-900 rounded-3xl border border-slate-200 shadow-sm space-y-4"
        >
            {/* Live Waiting Banner with Moving Icon & Purchase Details while locked */}
            {vendingStatus === 'PROCESSING' && (
                <div
                    role="status"
                    aria-live="polite"
                    className="px-4 py-3.5 rounded-2xl bg-gradient-to-r from-sky-50 via-cyan-50/90 to-sky-100/80 border border-sky-400 shadow-md flex items-center justify-between gap-3"
                >
                    <div className="flex items-center gap-3 min-w-0">
                        <span className="w-10 h-10 rounded-xl bg-sky-600 text-white shadow-sm flex items-center justify-center shrink-0">
                            <FiRefreshCw size={18} className="animate-spin" />
                        </span>
                        <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-black uppercase tracking-widest text-emerald-800">
                                    <span className="w-2 h-2 rounded-full bg-emerald-600 animate-ping" />
                                    Live
                                </span>
                                <span className="text-[10px] font-black uppercase tracking-widest text-sky-800 flex items-center gap-1">
                                    <FiLock size={11} /> Duplicate Lock Active
                                </span>
                            </div>
                            <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                                <span className="text-sm font-black tracking-wide text-slate-900">
                                    Dispatching order
                                </span>
                                <FiArrowRight size={15} className="text-sky-700 animate-bounce" />
                                {activePurchaseMeta && (
                                    <span className="text-xs font-mono font-bold text-slate-800 truncate">
                                        {activePurchaseMeta.network} • {activePurchaseMeta.planName} → {activePurchaseMeta.phone}
                                        {activePurchaseMeta.amount > 0
                                            ? ` (₦${Number(activePurchaseMeta.amount).toLocaleString()})`
                                            : ''}
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Top Green Successful Banner with Purchase Details on Successful Purchase */}
            {isSuccessBanner && (
                <div
                    role="status"
                    aria-live="polite"
                    className="px-4 py-3.5 rounded-2xl bg-gradient-to-r from-emerald-50 via-emerald-100/90 to-teal-50 border border-emerald-400 shadow-md flex items-start justify-between gap-3"
                >
                    <div className="flex items-start gap-3 min-w-0">
                        <span className="w-9 h-9 rounded-xl bg-emerald-600 text-white shadow-sm flex items-center justify-center shrink-0 mt-0.5">
                            <FiCheckCircle size={18} />
                        </span>
                        <div className="min-w-0 space-y-1">
                            <div className="text-[10px] font-black uppercase tracking-widest text-emerald-700">
                                Verified Settlement • Single Purchase Locked
                            </div>
                            <div className="text-sm font-black tracking-wide text-emerald-950">
                                Completed
                            </div>
                            {displayedPurchaseDetails && (
                                <div className="text-xs font-mono text-emerald-950/90 space-y-0.5 pt-0.5">
                                    <div className="font-bold truncate">
                                        {displayedPurchaseDetails.network} • {displayedPurchaseDetails.planName}
                                    </div>
                                    <div>
                                        Recipient: <span className="font-bold">{displayedPurchaseDetails.phone}</span>
                                        {Number(displayedPurchaseDetails.amount) > 0 && (
                                            <span> • ₦{Number(displayedPurchaseDetails.amount).toLocaleString()}</span>
                                        )}
                                    </div>
                                    {displayedPurchaseDetails.reference && (
                                        <div className="text-[11px] text-emerald-800 truncate">
                                            Ref: {displayedPurchaseDetails.reference}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => setTrackedVendingStatus('')}
                        className="text-xs font-bold px-2 py-1 rounded-lg text-emerald-800 hover:bg-emerald-200/70 cursor-pointer transition-colors shrink-0"
                        title="Dismiss"
                    >
                        ✕
                    </button>
                </div>
            )}

            {/* Pending Verification Banner */}
            {isPendingBanner && (
                <div
                    role="status"
                    aria-live="polite"
                    className="px-4 py-3.5 rounded-2xl bg-amber-50 border border-amber-300 shadow-sm flex items-center justify-between gap-3 text-amber-950"
                >
                    <div className="flex items-center gap-2.5 min-w-0 text-xs font-bold">
                        <FiClock size={16} className="text-amber-700 shrink-0" />
                        <span>{vendingStatus.replace(/^⏳\s*/, '')}</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setTrackedVendingStatus('')}
                        className="text-xs font-bold px-2 py-1 rounded-lg text-amber-800 hover:bg-amber-200/70 cursor-pointer transition-colors shrink-0"
                        title="Dismiss"
                    >
                        ✕
                    </button>
                </div>
            )}

            {/* Blue Balance Hero Card matching screenshot */}
            <section className="relative rounded-2xl bg-gradient-to-br from-blue-600 via-blue-500 to-sky-400 text-white p-5 shadow-md overflow-hidden">
                <div className="pointer-events-none absolute -right-8 -top-8 w-36 h-36 rounded-full bg-white/10" />
                <div className="pointer-events-none absolute right-6 bottom-2 w-24 h-24 rounded-full bg-sky-300/15" />

                <div className="relative flex items-start justify-between gap-3">
                    <div>
                        <h1 className="text-lg font-extrabold tracking-tight leading-snug">
                            Hi, {greetingName}
                        </h1>
                        <p className="text-xs text-blue-100 font-medium mt-0.5">
                            Welcome back
                        </p>
                    </div>

                    <button
                        type="button"
                        onClick={() => runLiveWalletSync(true)}
                        className="w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center text-white transition-colors cursor-pointer shrink-0"
                        title="Sync Wallet Balance"
                        aria-label="Sync Wallet Balance"
                    >
                        <FiRefreshCw size={14} />
                    </button>
                </div>

                <div className="relative mt-5 text-center">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-blue-100">
                        MAIN BALANCE
                    </div>

                    <div className="mt-1.5 inline-flex items-center justify-center gap-2.5">
                        <span className="text-3xl font-extrabold tracking-tight font-mono tabular-nums">
                            {formattedBalance}
                        </span>
                        <button
                            type="button"
                            onClick={() => setHideBalance(prev => !prev)}
                            className="p-1.5 rounded-full text-blue-100 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
                            aria-label={hideBalance ? 'Show balance' : 'Hide balance'}
                            title={hideBalance ? 'Show balance' : 'Hide balance'}
                        >
                            {hideBalance ? <FiEye size={16} /> : <FiEyeOff size={16} />}
                        </button>
                    </div>

                    <div className="mt-3 flex justify-center">
                        <button
                            type="button"
                            onClick={() => {
                                if (isAgent && Number(bonusInfo.claimableBonus || 0) > 0) {
                                    handleClaimAgentBonus();
                                } else {
                                    setShowFundingDrawer(prev => !prev);
                                }
                            }}
                            disabled={claimingBonus}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-white/20 hover:bg-white/25 text-white text-xs font-semibold transition-colors cursor-pointer"
                        >
                            <FiGift size={13} />
                            <span>REWARDS: {rewardsAmountDisplay}</span>
                        </button>
                    </div>
                </div>
            </section>

            {/* Primary Action Buttons: + ADD MONEY & HISTORY */}
            <div className="grid grid-cols-2 gap-3">
                <button
                    type="button"
                    onClick={() => {
                        if (!virtualAccount?.accountNumber) setShowModal(true);
                        else setShowFundingDrawer(prev => !prev);
                    }}
                    className="py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold uppercase tracking-wider shadow-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                    <FiPlus size={15} />
                    <span>ADD MONEY</span>
                </button>

                <button
                    type="button"
                    onClick={() => {
                        setTxDetailsEnabled(true);
                        setTimeout(() => {
                            historySectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }, 50);
                    }}
                    className="py-3 px-4 rounded-xl bg-blue-50/90 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                    <FiClock size={15} />
                    <span>HISTORY</span>
                </button>
            </div>

            {/* Expandable Funding Account & Agent Bonus Card (toggled via ADD MONEY / REWARDS) */}
            {(showFundingDrawer || !virtualAccount?.accountNumber) && (
                <section className="rounded-2xl bg-white border border-slate-200 p-4 shadow-sm space-y-3">
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold uppercase tracking-wider text-blue-700">
                            Funding Account
                        </span>
                        <div className="flex items-center gap-2">
                            {canSeeTeamLink && (
                                <button
                                    type="button"
                                    onClick={() => navigate('/vending-team')}
                                    className="px-2.5 py-1 rounded-lg text-[10px] font-extrabold uppercase tracking-wider bg-amber-400 text-slate-900 hover:bg-amber-300 cursor-pointer"
                                >
                                    Team Portal
                                </button>
                            )}
                            {!virtualAccount?.accountNumber && (
                                <button
                                    type="button"
                                    onClick={() => setShowModal(true)}
                                    className="px-2.5 py-1 rounded-lg text-[10px] font-extrabold uppercase tracking-wider bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 cursor-pointer"
                                >
                                    Generate Account
                                </button>
                            )}
                        </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-base font-black font-mono tracking-wider text-slate-900">
                            {virtualAccount?.accountNumber || 'Awaiting Account'}
                        </span>
                        {virtualAccount?.accountNumber && (
                            <button
                                type="button"
                                onClick={handleCopyAccountNumber}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-800 cursor-pointer"
                            >
                                {copiedAccount ? <FiCheck size={12} className="text-emerald-600" /> : <FiCopy size={12} />}
                                <span>{copiedAccount ? 'Copied' : 'Copy'}</span>
                            </button>
                        )}
                    </div>

                    <div className="text-[11px] text-slate-600 flex items-center justify-between gap-2 flex-wrap">
                        <span className="font-semibold text-slate-700">{virtualAccount?.bankName || 'Paystack-Titan'}</span>
                        <span className="font-mono truncate">{accountHolderDisplay}</span>
                    </div>

                    {isAgent && (
                        <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                            <span className="text-[11px] font-mono text-slate-600">
                                Bonus: <strong>{rewardsAmountDisplay}</strong>
                            </span>
                            <button
                                type="button"
                                onClick={handleClaimAgentBonus}
                                disabled={claimingBonus || Number(bonusInfo.claimableBonus || 0) <= 0}
                                className="px-3 py-1 rounded-lg text-[11px] font-extrabold uppercase bg-amber-400 hover:bg-amber-300 disabled:bg-slate-100 disabled:text-slate-400 text-slate-900 cursor-pointer"
                            >
                                {claimingBonus ? 'Claiming...' : 'Claim Bonus'}
                            </button>
                        </div>
                    )}
                </section>
            )}

            {/* SERVICES 4x2 Grid matching screenshot */}
            <section className="rounded-2xl bg-white border border-slate-200 p-4 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                    <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                        SERVICES
                    </h2>
                    <button
                        type="button"
                        onClick={() => setShowAllServices(prev => !prev)}
                        className="inline-flex items-center gap-0.5 text-xs font-bold uppercase tracking-wider text-blue-600 hover:text-blue-700 cursor-pointer"
                    >
                        <span>ALL</span>
                        <FiChevronRight size={14} />
                    </button>
                </div>

                <div className="grid grid-cols-4 gap-y-4 gap-x-2 text-center">
                    {SERVICES_GRID.map((svc) => {
                        const IconComp = svc.icon;
                        const isActiveService = svc.id === activeTab;
                        return (
                            <button
                                key={svc.id}
                                type="button"
                                onClick={() => handleServiceAction(svc.id)}
                                className="flex flex-col items-center gap-1.5 group cursor-pointer focus:outline-none"
                            >
                                <span
                                    className={`w-12 h-12 rounded-full ${svc.circleClass} flex items-center justify-center shadow-sm transition-transform group-hover:scale-105 ${
                                        isActiveService ? 'ring-2 ring-offset-2 ring-blue-500' : ''
                                    }`}
                                >
                                    <IconComp size={20} />
                                </span>
                                <span className="text-[10px] font-bold uppercase tracking-tight text-slate-700 leading-tight">
                                    {svc.label}
                                </span>
                            </button>
                        );
                    })}
                </div>

                {showAllServices && (
                    <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-600">
                        <span>{activeTab === 'airtime' ? 'Airtime purchase is active below.' : 'Data vending is active below.'}</span>
                        {canSeeTeamLink && (
                            <button
                                type="button"
                                onClick={() => navigate('/vending-team')}
                                className="font-bold text-blue-600 hover:underline cursor-pointer"
                            >
                                Open Team Portal →
                            </button>
                        )}
                    </div>
                )}
            </section>

            {/* Vending Section (Networks, Channels & VendingFormTab) */}
            <section ref={dataVendingSectionRef} className="scroll-mt-4 space-y-3">
                <div className={`p-1.5 rounded-xl border flex items-center gap-1.5 overflow-x-auto no-scrollbar ${ui.tab}`}>
                    {NETWORKS.map((n) => {
                        const isSelected = selectedNetwork === n.id;
                        return (
                            <button
                                key={n.id}
                                type="button"
                                onClick={() => setSelectedNetwork(n.id)}
                                className={`flex-1 min-w-[72px] px-3 py-2 rounded-lg text-xs font-extrabold uppercase tracking-wider cursor-pointer flex items-center justify-center gap-1.5 border transition-colors whitespace-nowrap shrink-0 ${
                                    isSelected
                                        ? `${n.color} ${n.border}`
                                        : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
                                }`}
                            >
                                <span className={`w-2 h-2 rounded-full ${isSelected ? 'bg-slate-900' : 'bg-[#F0B90B]'}`} />
                                {n.name}
                            </button>
                        );
                    })}
                </div>

                {activeTab === 'data' && currentNet.types && (
                    <div className={`flex items-center justify-between gap-2 py-2 px-3 rounded-xl border ${ui.card}`}>
                        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 w-full">
                            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 flex items-center gap-1 shrink-0 pr-1">
                                <FiLayers size={12} /> Channel:
                            </span>
                            {currentNet.types.map((t) => {
                                const isRouteAvail = t.available !== false;
                                const isActive = selectedDataType === t.id;
                                return (
                                    <button
                                        key={t.id}
                                        type="button"
                                        onClick={() => setSelectedDataType(t.id)}
                                        className={`px-3 py-1 rounded-lg text-[11px] font-extrabold uppercase tracking-wider cursor-pointer border transition-colors whitespace-nowrap shrink-0 flex items-center gap-1 ${
                                            isActive
                                                ? (t.activeClass || 'bg-[#F0B90B] text-slate-900 border-[#F0B90B]')
                                                : isRouteAvail
                                                    ? 'bg-slate-50 text-slate-800 border-slate-200 hover:border-amber-400'
                                                    : 'bg-slate-50 text-slate-400 border-slate-200'
                                        }`}
                                    >
                                        <span>{t.label}</span>
                                        {!isRouteAvail && (
                                            <span className="text-[9px] font-bold normal-case px-1.5 py-0.5 rounded bg-slate-200 text-slate-700">
                                                {t.reason || 'Not available'}
                                            </span>
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                )}

                {activeTab === 'data' && !currentRouteStatus.available && (
                    <div className="px-4 py-3 rounded-xl border border-amber-300 bg-amber-50 text-xs font-semibold text-amber-900 flex items-center gap-2.5">
                        <FiShield className="text-amber-700 shrink-0" size={15} />
                        <span>
                            <strong className="font-bold">{currentNet.name} {currentNet.types.find(t => t.id === selectedDataType)?.label || selectedDataType.toUpperCase()}:</strong>{' '}
                            {currentRouteStatus.reason || 'Not available'}
                        </span>
                    </div>
                )}

                {isErrorBanner && (
                    <div className="px-4 py-3 rounded-xl border border-rose-300 bg-rose-50 text-xs font-bold text-rose-700 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                            <FiZap size={15} className="text-rose-700 shrink-0" />
                            <span>{vendingStatus.replace(/^❌\s*/, '')}</span>
                        </div>
                        <button
                            type="button"
                            onClick={() => setTrackedVendingStatus('')}
                            className="text-xs font-bold px-2 py-1 rounded hover:bg-rose-100 cursor-pointer"
                        >
                            ✕
                        </button>
                    </div>
                )}

                <VendingFormTab
                    cardBg={ui.card}
                    innerCardBg={ui.inner}
                    textSub={ui.sub}
                    inputBg={ui.input}
                    tabContainerBg={ui.tab}
                    activeTab={activeTab}
                    setActiveTab={setActiveTab}
                    canPrintVouchers={false}
                    selectedNetwork={selectedNetwork}
                    selectedPackage={selectedPackage}
                    setSelectedPackage={setSelectedPackage}
                    loadingCatalog={loadingCatalog}
                    filteredPackages={filteredPackages}
                    airtimeAmount={airtimeAmount}
                    setAirtimeAmount={setAirtimeAmount}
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
                    vendingStatus={isOrderAlreadyCompleted && vendingStatus !== 'PROCESSING' ? 'COMPLETED_LOCKED' : vendingStatus}
                    disabled={isBuyButtonDeactivated}
                    isPurchaseLocked={isBuyButtonDeactivated}
                    isOrderCompleted={isOrderAlreadyCompleted}
                    voucherListReceipts={[]}
                    voucherReceipt={null}
                />
            </section>

            {/* Transactions Details / History Section */}
            <section ref={historySectionRef} className="scroll-mt-4 rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
                <div className={`px-4 py-3 bg-slate-50 ${txDetailsEnabled ? 'border-b border-slate-200' : ''} flex items-center justify-between gap-2`}>
                    <div className="flex items-center gap-2 min-w-0">
                        <span className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 border border-blue-200 flex items-center justify-center shrink-0">
                            <FiList size={14} />
                        </span>
                        <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                                <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 truncate">
                                    Transactions Details
                                </h2>
                                {sortedTransactions.length > 0 && (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-blue-100 text-blue-700 shrink-0">
                                        {sortedTransactions.length}
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0" ref={headerMenuRef}>
                        <button
                            type="button"
                            role="switch"
                            aria-checked={txDetailsEnabled}
                            onClick={() => setTxDetailsEnabled(prev => !prev)}
                            className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[10px] font-extrabold uppercase tracking-wider cursor-pointer transition-colors ${
                                txDetailsEnabled
                                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                                    : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
                            }`}
                            title="Toggle Transactions Details On or Off"
                        >
                            <span>{txDetailsEnabled ? 'On' : 'Off'}</span>
                            <span className={`w-5 h-3 rounded-full p-0.5 flex items-center transition-colors ${
                                txDetailsEnabled ? 'bg-emerald-500 justify-end' : 'bg-slate-300 justify-start'
                            }`}>
                                <span className="w-2 h-2 rounded-full bg-white" />
                            </span>
                        </button>

                        {txDetailsEnabled && (
                            <>
                                <button
                                    type="button"
                                    onClick={() => fetchTransactionDetails()}
                                    disabled={loadingTransactions}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-slate-200 hover:border-blue-400 disabled:opacity-60 text-[10px] font-bold text-blue-700 cursor-pointer transition-colors"
                                    title="Refresh Transactions"
                                >
                                    <FiRefreshCw size={11} className={loadingTransactions ? 'animate-spin' : ''} />
                                </button>

                                <div className="relative">
                                    <button
                                        type="button"
                                        onClick={() => setShowHeaderMenu(prev => !prev)}
                                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-slate-200 hover:border-blue-400 text-[10px] font-bold text-slate-800 cursor-pointer transition-colors"
                                        aria-label="Transactions Menu"
                                        title="Transactions Menu"
                                    >
                                        <FiSliders size={11} />
                                        <FiMoreVertical size={11} />
                                    </button>

                                    {showHeaderMenu && (
                                        <div className="absolute right-0 mt-1.5 w-44 rounded-xl bg-white border border-slate-200 shadow-xl py-1.5 z-30 text-xs">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setSortOrder(prev => (prev === 'newest' ? 'oldest' : 'newest'));
                                                    setShowHeaderMenu(false);
                                                }}
                                                className="w-full px-3 py-2 text-left flex items-center justify-between text-slate-800 hover:bg-slate-50 cursor-pointer"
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
                                                    className="w-full px-3 py-2 text-left flex items-center justify-between text-slate-800 hover:bg-slate-50 cursor-pointer"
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
                                                className="w-full px-3 py-2 text-left flex items-center justify-between text-slate-800 hover:bg-slate-50 cursor-pointer"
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
                                                    className="w-full px-3 py-2 text-left flex items-center justify-between text-slate-800 hover:bg-slate-50 cursor-pointer"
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
                                                className="w-full px-3 py-2 text-left flex items-center justify-between text-rose-700 hover:bg-slate-50 cursor-pointer"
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
                        {selectedTxIds.size > 0 && (
                            <div className="px-3.5 py-2 bg-blue-50 border-b border-blue-100 flex items-center justify-between gap-2 text-xs">
                                <span className="font-bold text-slate-900">
                                    {selectedTxIds.size} selected
                                </span>
                                <div className="flex items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={handleCopySelectedIds}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 text-white font-extrabold text-[11px] cursor-pointer hover:bg-blue-700"
                                    >
                                        {copiedTxId === '__selected_ids__' ? <FiCheck size={12} /> : <FiCopy size={12} />}
                                        <span>{copiedTxId === '__selected_ids__' ? 'IDs Copied' : 'Copy IDs'}</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setSelectedTxIds(new Set())}
                                        className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                                    >
                                        Clear
                                    </button>
                                </div>
                            </div>
                        )}

                        <div className="p-2.5 space-y-1.5 bg-slate-50/70">
                            {visibleTransactions.length > 0 ? (
                                <>
                                    {visibleTransactions.map((tx) => {
                                        const isCompleted = /complete|success|paid|delivered/i.test(tx.status);
                                        const isFailed = /fail|reject|error|refund|cancel/i.test(tx.status);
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
                                                        ? 'bg-blue-50/70 border-blue-400'
                                                        : 'bg-white border-slate-200 hover:border-slate-300'
                                                }`}
                                            >
                                                <div className="px-3 py-2 flex items-center justify-between gap-2">
                                                    <label className="inline-flex items-center justify-center cursor-pointer shrink-0">
                                                        <input
                                                            type="checkbox"
                                                            checked={isSelected}
                                                            onChange={() => handleToggleSelectTx(tx.id)}
                                                            aria-label={`Select transaction ${tx.id}`}
                                                            className="w-4 h-4 rounded accent-blue-600 cursor-pointer"
                                                        />
                                                    </label>

                                                    <button
                                                        type="button"
                                                        onClick={() => handleToggleExpandTx(tx.id)}
                                                        className="min-w-0 flex-1 text-left flex items-center gap-2 cursor-pointer group"
                                                    >
                                                        <div className="min-w-0 flex-1">
                                                            <div className="flex items-center gap-1.5 min-w-0">
                                                                <span className="text-xs font-bold text-slate-900 truncate">
                                                                    {tx.title}
                                                                </span>
                                                                {tx.network && (
                                                                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 text-[9px] font-black uppercase tracking-wider shrink-0">
                                                                        {tx.network}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <div className="flex items-center gap-1.5 text-[10px] font-mono text-slate-500 mt-0.5 truncate">
                                                                {tx.phone && <span className="truncate">{tx.phone}</span>}
                                                                {tx.phone && tx.timeText && <span>•</span>}
                                                                {tx.timeText && <span className="truncate">{tx.timeText}</span>}
                                                            </div>
                                                        </div>
                                                        <span className="w-6 h-6 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-center text-slate-600 shrink-0">
                                                            {isExpanded ? <FiChevronUp size={13} /> : <FiChevronDown size={13} />}
                                                        </span>
                                                    </button>

                                                    <div className="flex items-center gap-1.5 shrink-0">
                                                        <div className="text-right">
                                                            <div className="text-xs font-mono font-black text-slate-900 tabular-nums">
                                                                {tx.amountText}
                                                            </div>
                                                            <span
                                                                className={`inline-flex items-center text-[9px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded-full border ${
                                                                    isCompleted
                                                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                                        : isFailed
                                                                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                                                                            : 'bg-amber-50 text-amber-800 border-amber-200'
                                                                }`}
                                                            >
                                                                {tx.status}
                                                            </span>
                                                        </div>

                                                        <div className="relative">
                                                            <button
                                                                type="button"
                                                                onClick={() => setOpenRowMenuId(prev => (prev === tx.id ? '' : tx.id))}
                                                                className="w-7 h-7 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700 cursor-pointer"
                                                                aria-label="Transaction Actions"
                                                                title="Transaction Actions"
                                                            >
                                                                <FiMoreVertical size={13} />
                                                            </button>

                                                            {isMenuOpen && (
                                                                <div className="absolute right-0 mt-1.5 w-44 rounded-xl bg-white border border-slate-200 shadow-xl py-1 z-30 text-xs">
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                            handleCopyText(tx.id, `id:${tx.id}`);
                                                                            setOpenRowMenuId('');
                                                                        }}
                                                                        className="w-full px-3 py-2 text-left flex items-center justify-between text-slate-800 hover:bg-slate-50 cursor-pointer"
                                                                    >
                                                                        <span>{isCopiedId ? 'ID Copied!' : 'Copy Transaction ID'}</span>
                                                                        {isCopiedId ? <FiCheck size={12} className="text-emerald-600" /> : <FiCopy size={12} />}
                                                                    </button>
                                                                    {tx.phone && (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => {
                                                                                handleCopyText(tx.phone, `phone:${tx.id}`);
                                                                                setOpenRowMenuId('');
                                                                            }}
                                                                            className="w-full px-3 py-2 text-left flex items-center justify-between text-slate-800 hover:bg-slate-50 cursor-pointer"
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
                                                                        className="w-full px-3 py-2 text-left flex items-center justify-between text-slate-800 hover:bg-slate-50 cursor-pointer"
                                                                    >
                                                                        <span>{isExpanded ? 'Hide Details' : 'View Full Details'}</span>
                                                                    </button>
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>

                                                {isExpanded && (
                                                    <div className="px-3 py-2 bg-slate-50 border-t border-slate-200 rounded-b-xl text-xs space-y-1">
                                                        <div className="flex items-center justify-between gap-2 flex-wrap">
                                                            <span className="text-slate-500">Transaction ID:</span>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleCopyText(tx.id, `id:${tx.id}`)}
                                                                className="inline-flex items-center gap-1 font-mono font-semibold text-slate-900 cursor-pointer break-all text-left"
                                                            >
                                                                <span>{tx.id}</span>
                                                                {isCopiedId ? <FiCheck size={12} className="text-emerald-600" /> : <FiCopy size={12} />}
                                                            </button>
                                                        </div>
                                                        {tx.phone && (
                                                            <div className="flex items-center justify-between gap-2">
                                                                <span className="text-slate-500">Recipient:</span>
                                                                <span className="font-mono font-semibold text-slate-900">{tx.phone}</span>
                                                            </div>
                                                        )}
                                                        <div className="flex items-center justify-between gap-2">
                                                            <span className="text-slate-500">Package / Activity:</span>
                                                            <span className="font-semibold text-slate-900 text-right">{tx.title}</span>
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}

                                    {sortedTransactions.length > COMPACT_PREVIEW_LIMIT && (
                                        <button
                                            type="button"
                                            onClick={() => setShowAllTransactions(prev => !prev)}
                                            className="w-full py-2 px-3 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-[11px] font-extrabold uppercase tracking-wider text-blue-600 cursor-pointer transition-colors"
                                        >
                                            {showAllTransactions
                                                ? 'Show Less'
                                                : `View All ${sortedTransactions.length} Transactions`}
                                        </button>
                                    )}
                                </>
                            ) : (
                                <div className="py-2.5 px-2 text-xs font-medium text-slate-500 flex items-center justify-between gap-2 flex-wrap">
                                    <span>No recent transactions recorded yet.</span>
                                </div>
                            )}
                        </div>
                    </>
                )}
            </section>

            {/* Recipient Confirmation Modal */}
            {pendingPurchaseEvent && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/40 backdrop-blur-sm">
                    <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
                        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 text-slate-900 flex items-start justify-between gap-3">
                            <div>
                                <div className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                                    <FiSmartphone size={11} /> Confirm Recipient Number
                                </div>
                                <h3 className="text-lg font-black tracking-tight mt-1.5 text-slate-900">
                                    Verify Number Before Delivery
                                </h3>
                            </div>
                            <button
                                type="button"
                                onClick={handleCancelPhoneConfirm}
                                className="text-xs font-bold px-2.5 py-1.5 rounded-lg cursor-pointer transition-colors text-slate-600 hover:bg-slate-200 hover:text-slate-900"
                                title="Cancel"
                            >
                                ✕
                            </button>
                        </div>

                        <div className="p-6 space-y-5">
                            <p className="text-xs text-slate-600 leading-relaxed">
                                Check that the recipient phone number below is accurate or edit it before proceeding.
                            </p>

                            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 sm:p-5 space-y-3">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-[11px] font-black uppercase tracking-widest text-blue-700">
                                        Recipient Phone ({currentNet.name})
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => setIsEditingConfirmPhone(prev => !prev)}
                                        className="text-xs font-extrabold text-blue-700 hover:text-blue-800 underline underline-offset-4 cursor-pointer"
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
                                        className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-2xl sm:text-3xl font-black font-mono tracking-wider text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                                    />
                                ) : (
                                    <div className="text-2xl sm:text-3xl font-black font-mono tracking-wider break-all py-1 text-slate-900">
                                        {confirmPhoneValue || '—'}
                                    </div>
                                )}
                            </div>

                            <div className="grid grid-cols-2 gap-3 pt-1">
                                <button
                                    type="button"
                                    onClick={handleCancelPhoneConfirm}
                                    className="w-full py-3 px-4 rounded-xl border border-slate-200 bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs font-black uppercase tracking-wider cursor-pointer transition-colors"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={handleConfirmPhoneAndProceed}
                                    disabled={vendingStatus === 'PROCESSING'}
                                    className="w-full py-3 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-900 text-xs font-black uppercase tracking-wider shadow-sm cursor-pointer transition-colors"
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
