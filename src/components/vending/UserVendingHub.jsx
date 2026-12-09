import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { FiSmartphone, FiZap, FiLayers, FiArrowLeft, FiAward, FiShield, FiGlobe, FiCheckCircle, FiGift } from 'react-icons/fi';
import VendingWalletCard from './VendingWalletCard';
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
            ? 'bg-[#16130F] text-[#EAECEF] border border-[#2E261E]'
            : 'bg-[#0B0E11] text-[#EAECEF] border border-[#2B3139]',
        border: isBrown ? 'border-[#2E261E]' : 'border-[#2B3139]',
        card: isBrown
            ? 'bg-[#1E1A14] border-[#2E261E]'
            : 'bg-[#181A20] border-[#2B3139]',
        inner: isBrown ? 'bg-[#26211A] border-[#382F24]' : 'bg-[#1E2329] border-[#2B3139]',
        sub: isBrown ? 'text-[#A89B8C]' : 'text-[#848E9C]',
        input: isBrown
            ? 'bg-[#16130F] border-[#382F24] text-[#EAECEF] focus:border-[#F0B90B] focus:ring-1 focus:ring-[#F0B90B]'
            : 'bg-[#0B0E11] border-[#2B3139] text-[#EAECEF] focus:border-[#F0B90B] focus:ring-1 focus:ring-[#F0B90B]',
        tab: isBrown ? 'bg-[#16130F] border-[#2E261E]' : 'bg-[#1E2329] border-[#2B3139]'
    };
}

function resolveInitialHubTheme(uid) {
    const globalTheme = readSavedTheme();
    if (globalTheme === 'brown') return 'brown';
    const cached = vendingCache.get('theme', null, uid);
    return cached === 'brown' ? 'brown' : 'white';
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
    const [activeTab, setActiveTab] = useState(() => vendingCache.get('tab', 'data', rawUserId));
    const [selectedNetwork, setSelectedNetwork] = useState(() => vendingCache.get('network', 'mtn', rawUserId));
    const [selectedDataType, setSelectedDataType] = useState(() => vendingCache.get('datatype', 'gifting', rawUserId));
    const [voucherType, setVoucherType] = useState(() => vendingCache.get('vouchertype', 'airtime', rawUserId));
    const [theme, setTheme] = useState(() => resolveInitialHubTheme(rawUserId));
    const [walletBalance, setWalletBalance] = useState(() => {
        if (user?.balance !== undefined && Number.isFinite(Number(user.balance))) return Number(user.balance);
        const cached = Number(vendingCache.get('balance', 0, rawUserId));
        return Number.isFinite(cached) ? cached : 0;
    });
    const [virtualAccount, setVirtualAccount] = useState(() => extractUserVirtualAccount(user) || vendingCache.get('va', null, rawUserId));
    const [showModal, setShowModal] = useState(false);
    const [idType, setIdType] = useState('standard');
    const [selectedPackage, setSelectedPackage] = useState('');
    const [selectedVoucherPackage, setSelectedVoucherPackage] = useState('');
    const [voucherQuantity, setVoucherQuantity] = useState(1);
    const [airtimeAmount, setAirtimeAmount] = useState('');
    const [recipientPhone, setRecipientPhone] = useState('');
    const [pendingPurchaseEvent, setPendingPurchaseEvent] = useState(null);
    const [confirmPhoneValue, setConfirmPhoneValue] = useState('');
    const [isEditingConfirmPhone, setIsEditingConfirmPhone] = useState(false);
    const [vendingStatus, setVendingStatus] = useState('');
    const [voucherReceipt, setVoucherReceipt] = useState(null);
    const [voucherListReceipts, setVoucherListReceipts] = useState([]);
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

    useEffect(() => {
        if (activeTab === 'airtime') setSelectedPackage('');
    }, [activeTab]);

    const apiHeaders = useCallback((withJson = false) => {
        const token = authToken || localStorage.getItem('agritrade_token') || localStorage.getItem('token') || '';
        const uid = resolveUserId(user) === 'guest' ? '' : resolveUserId(user);
        return {
            ...(withJson ? { 'Content-Type': 'application/json' } : {}),
            ...(uid ? { 'X-User-Id': uid } : {}),
            ...(token ? { Authorization: `Bearer ${token}` } : {})
        };
    }, [authToken, user]);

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
                setVendingStatus(`✅ Success: ${data.message || 'Claimed 10% agent sales bonus.'}`);
                fetchWalletAndAccount();
            } else {
                setVendingStatus(`❌ Failed: ${data?.error || 'Could not claim 10% sales bonus.'}`);
            }
        } catch {
            setVendingStatus('❌ Network error claiming 10% sales bonus.');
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
                        setWalletBalance(prev => {
                            if (Number(syncData.synced_new_deposits || 0) > 0) {
                                const delta = Math.max(0, updated - Number(prev || 0));
                                setVendingStatus(delta > 0
                                    ? `✅ Successfully synced ₦${delta.toLocaleString()} deposit from bank transfer!`
                                    : `✅ Synced ${syncData.synced_new_deposits} new deposit(s) from bank transfer!`);
                            }
                            return updated;
                        });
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
    }, [authLoading, fetchAgentBonus]);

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
        vendingCache.set('tab', activeTab, rawUserId);
        vendingCache.set('network', selectedNetwork, rawUserId);
        vendingCache.set('datatype', selectedDataType, rawUserId);
        vendingCache.set('vouchertype', voucherType, rawUserId);
        vendingCache.set('theme', theme, rawUserId);
    }, [activeTab, selectedNetwork, selectedDataType, voucherType, theme, rawUserId]);

    useEffect(() => {
        const net = NETWORKS.find(n => n.id === selectedNetwork);
        if (net?.types && !net.types.some(t => t.id === selectedDataType)) setSelectedDataType(net.types[0].id);
    }, [selectedNetwork, selectedDataType]);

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
                setVendingStatus(hideVendor(data.error) || 'Paystack-Titan virtual account is awaiting provisioning and will appear automatically once assigned.');
                fetchWalletAndAccount();
            } else {
                alert(hideVendor(data.error) || 'Failed');
            }
        } catch {
            alert('Network error');
        }
    };

    const buildPurchasePayload = (effectivePhone, uid) => {
        const pkg = activeTab === 'data'
            ? packages.find(p => p.productCode === selectedPackage || p.name === selectedPackage)
            : null;
        const isVoucherTab = activeTab === 'voucher';

        if (activeTab === 'data') {
            const retail = Number.isFinite(Number(pkg?.retailPrice)) && Number(pkg?.retailPrice) > 0 ? Number(pkg.retailPrice) : undefined;
            return {
                isVoucherTab,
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
                    quantity: voucherQuantity,
                    dataType: pkg?.dataType || selectedDataType
                }
            };
        }

        if (activeTab === 'airtime') {
            const amt = Number(airtimeAmount);
            return {
                isVoucherTab,
                payload: {
                    type: 'airtime',
                    network: selectedNetwork,
                    productCode: '',
                    planName: '',
                    amount: amt,
                    retailPrice: amt,
                    phone: effectivePhone || user?.phone || '08030000000',
                    userId: uid,
                    isVoucher: false,
                    quantity: voucherQuantity,
                    dataType: 'airtime'
                }
            };
        }

        const pCode = selectedVoucherPackage && selectedVoucherPackage !== 'custom' ? selectedVoucherPackage : '';
        const amt = pCode ? Number(pCode.split('-')[1] || 100) : Number(airtimeAmount);
        return {
            isVoucherTab,
            payload: {
                type: 'airtime',
                network: selectedNetwork,
                productCode: pCode,
                planName: '',
                amount: amt,
                retailPrice: amt,
                phone: effectivePhone || user?.phone || '08030000000',
                userId: uid,
                isVoucher: true,
                quantity: voucherQuantity,
                dataType: 'airtime'
            }
        };
    };

    const executePurchaseFlow = async (e, overridePhone) => {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        const effectivePhone = overridePhone !== undefined ? String(overridePhone || '').trim() : String(recipientPhone || '').trim();
        const routeStatus = getNetworkRouteStatus(selectedNetwork, selectedDataType);

        if (activeTab === 'data' && !routeStatus.available) return alert(routeStatus.reason || 'Not available');
        if (activeTab === 'data' && !selectedPackage) return alert('Select data package.');
        if (activeTab === 'airtime' && Number(airtimeAmount || 0) < 50) return alert('Min airtime is ₦50.');
        if (activeTab === 'voucher' && !selectedVoucherPackage && Number(airtimeAmount || 0) < 100) return alert('Select a voucher denomination or enter a valid amount.');
        if (activeTab !== 'voucher' && !effectivePhone) return alert('Enter recipient phone.');

        const uid = resolveUserId(user) === 'guest' ? '' : resolveUserId(user);
        setVendingStatus('Processing transaction with fulfillment gateway...');
        setVoucherReceipt(null);
        setVoucherListReceipts([]);

        const { payload } = buildPurchasePayload(effectivePhone, uid);

        try {
            const res = await fetch('/api/vending/purchase', {
                method: 'POST',
                headers: apiHeaders(true),
                body: JSON.stringify(payload)
            });
            const result = await res.json().catch(() => ({}));

            if (Boolean(result.success || (result.message && /success|generated|vended/i.test(result.message)))) {
                const targetPhone = effectivePhone || user?.phone;
                const fallbackMsg = activeTab === 'airtime'
                    ? `Airtime Top-up of ₦${payload.amount?.toLocaleString()} to ${targetPhone} was completed successfully.`
                    : activeTab === 'data'
                        ? `Data bundle subscription successfully delivered to ${targetPhone}.`
                        : `Successfully generated ${voucherQuantity} Airtime E-PIN Voucher Slip(s)!`;
                setVendingStatus(`✅ Success: ${hideVendor(result.message) || fallbackMsg}`);

                if (result.newBalance !== undefined && Number.isFinite(Number(result.newBalance))) {
                    const nextBal = Number(result.newBalance);
                    setWalletBalance(nextBal);
                    vendingCache.set('balance', nextBal, rawUserId);
                }
                fetchWalletAndAccount();
                fetchAgentBonus();
                if (result.vouchers) setVoucherListReceipts(result.vouchers);
                else if (result.voucher) setVoucherReceipt(result.voucher);
            } else {
                setVendingStatus(`❌ Failed: ${hideVendor(result.error || result.message) || 'Transaction could not be completed.'}`);
            }
        } catch {
            setVendingStatus('❌ Network error communicating with fulfillment node.');
        }
    };

    const handlePurchase = async (e) => {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        const previewPhone = String(recipientPhone || user?.phone || '').trim();
        if (activeTab !== 'voucher' && !previewPhone) return alert('Enter recipient phone.');
        setConfirmPhoneValue(previewPhone);
        setIsEditingConfirmPhone(false);
        setPendingPurchaseEvent(e || { preventDefault: () => {} });
    };

    const handleConfirmPhoneAndProceed = async () => {
        const cleanedPhone = String(confirmPhoneValue || '').trim();
        if (activeTab !== 'voucher' && !cleanedPhone) return alert('Enter recipient phone.');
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
    const voucherDenominations = useMemo(
        () => [100, 200, 500, 1000].map(amt => ({ productCode: `${selectedNetwork}-${amt}`, name: `${selectedNetwork.toUpperCase()} ₦${amt} PIN` })),
        [selectedNetwork]
    );
    const currentNet = useMemo(() => NETWORKS.find(n => n.id === selectedNetwork) || NETWORKS[0], [selectedNetwork]);
    const currentRouteStatus = useMemo(() => getNetworkRouteStatus(selectedNetwork, selectedDataType), [selectedNetwork, selectedDataType]);
    const isBrown = theme === 'brown';
    const isW = !isBrown;
    const ui = useMemo(() => buildUiTheme(isBrown), [isBrown]);

    if (isBooting) {
        return (
            <div className={`max-w-5xl mx-auto p-6 font-sans min-h-[450px] flex items-center justify-center rounded-xl ${ui.bg}`}>
                <div className="text-center space-y-3">
                    <div className="w-9 h-9 border-2 border-[#F0B90B] border-t-transparent rounded-full animate-spin mx-auto" />
                    <p className={`text-xs font-semibold uppercase tracking-wider ${ui.sub}`}>Syncing Secure Vending Node...</p>
                </div>
            </div>
        );
    }

    const isOk = vendingStatus.startsWith('✅');

    return (
        <div className={`max-w-5xl mx-auto p-4 sm:p-6 lg:p-8 font-sans transition-colors duration-200 rounded-xl ${ui.bg}`}>
            {/* Binance-style Top Terminal Header */}
            <header className={`mb-6 pb-5 border-b ${ui.border} flex flex-col sm:flex-row sm:items-center justify-between gap-4`}>
                <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                    <button
                        type="button"
                        onClick={() => navigate(-1)}
                        className={`p-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors hover:border-[#F0B90B] hover:text-[#F0B90B] ${ui.inner} text-[#EAECEF]`}
                    >
                        <FiArrowLeft size={15} />
                        <span className="hidden sm:inline">Back</span>
                    </button>
                    <div className="min-w-0">
                        <div className="flex items-center gap-2.5 flex-wrap">
                            <h1 className="text-lg sm:text-2xl font-bold tracking-tight text-[#EAECEF] flex items-center gap-2">
                                <span className="p-1.5 rounded-lg bg-[#F0B90B]/15 border border-[#F0B90B]/40 text-[#F0B90B]">
                                    <FiSmartphone size={17} />
                                </span>
                                Universal Vending &amp; Voucher Hub
                            </h1>
                            <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded bg-[#0ECB81]/15 text-[#0ECB81] border border-[#0ECB81]/30">
                                <span className="w-1.5 h-1.5 rounded-full bg-[#0ECB81]" />
                                Instant Fulfillment
                            </span>
                        </div>
                        <p className={`text-xs sm:text-sm mt-1 leading-relaxed ${ui.sub}`}>
                            Multi-network airtime, SME/Gifting data bundles, and instant E-PIN voucher fulfillment.
                        </p>
                    </div>
                </div>

                {canSeeTeamLink && (
                    <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                        <button
                            type="button"
                            onClick={() => navigate('/vending-team')}
                            className="px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider bg-[#F0B90B] text-[#0B0E11] hover:bg-[#F8D12F] transition-colors cursor-pointer"
                        >
                            Vending Team
                        </button>
                    </div>
                )}
            </header>

            {isAgent && (
                <div className={`mb-5 px-4 py-3.5 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${ui.card}`}>
                    <div className="flex items-start sm:items-center gap-3">
                        <span className="p-2 rounded-lg bg-[#F0B90B]/15 text-[#F0B90B] border border-[#F0B90B]/30 shrink-0">
                            <FiGift size={16} />
                        </span>
                        <div className="text-xs">
                            <div className="font-bold uppercase tracking-wider text-[#F0B90B]">
                                10% Agent Sales Bonus
                            </div>
                            <p className={`${ui.sub} mt-0.5 font-mono text-[11px]`}>
                                Claimable: <strong className="text-[#0ECB81]">₦{Number(bonusInfo.claimableBonus || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                                {' • '}Earned: ₦{Number(bonusInfo.totalBonusEarned || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                {' • '}Claimed: ₦{Number(bonusInfo.totalBonusClaimed || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={handleClaimAgentBonus}
                        disabled={claimingBonus || Number(bonusInfo.claimableBonus || 0) <= 0}
                        className={`px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors shrink-0 ${
                            Number(bonusInfo.claimableBonus || 0) > 0 && !claimingBonus
                                ? 'bg-[#F0B90B] hover:bg-[#F8D12F] text-[#0B0E11] cursor-pointer'
                                : 'bg-[#2B3139] text-[#5E6673] cursor-not-allowed'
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

            {/* Terminal Market Bar */}
            <div className={`mb-5 px-4 py-2.5 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${ui.card}`}>
                <div className="flex items-center gap-2.5 flex-wrap text-xs">
                    <span className="font-bold uppercase tracking-wider text-[#F0B90B]">
                        DATAPURCHASE.UK
                    </span>
                    <span className={ui.sub}>&bull;</span>
                    <span className={`font-medium ${ui.sub}`}>
                        Smart. Secure. Seamless. Instant Connectivity
                    </span>
                </div>
                <div className="flex items-center gap-3 text-[11px] font-semibold">
                    <span className="inline-flex items-center gap-1 text-[#0ECB81]">
                        <FiCheckCircle size={12} /> Automated Settlement
                    </span>
                    <a
                        href="https://datapurchase.uk"
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[#F0B90B] hover:text-[#F8D12F] underline underline-offset-2"
                    >
                        <FiGlobe size={12} /> datapurchase.uk
                    </a>
                </div>
            </div>

            {/* Network & Channel Selector */}
            <div className="space-y-3 mb-5">
                <div className={`p-1 rounded-lg border flex items-center gap-1 overflow-x-auto no-scrollbar ${ui.tab}`}>
                    {NETWORKS.map((n) => {
                        const isSelected = selectedNetwork === n.id;
                        return (
                            <button
                                key={n.id}
                                type="button"
                                onClick={() => setSelectedNetwork(n.id)}
                                className={`flex-1 min-w-[84px] px-4 py-2.5 rounded-md text-xs font-bold uppercase tracking-wider cursor-pointer flex items-center justify-center gap-2 border transition-colors whitespace-nowrap shrink-0 ${
                                    isSelected
                                        ? `${n.color} ${n.border}`
                                        : `bg-transparent text-[#848E9C] border-transparent hover:text-[#EAECEF] hover:bg-[#2B3139]/60`
                                }`}
                            >
                                <span className={`w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-[#0B0E11]' : 'bg-[#848E9C]'}`} />
                                {n.name}
                            </button>
                        );
                    })}
                </div>

                {activeTab === 'data' && currentNet.types && (
                    <div className={`flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 py-2 px-3.5 rounded-lg border ${ui.card}`}>
                        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5 w-full">
                            <span className="text-[11px] font-bold uppercase tracking-widest text-[#F0B90B] flex items-center gap-1.5 shrink-0 pr-1">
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
                                        className={`px-3.5 py-1.5 rounded text-[11px] font-bold uppercase tracking-wider cursor-pointer border transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                                            isActive
                                                ? (t.activeClass || 'bg-[#F0B90B] text-[#0B0E11] border-[#F0B90B]')
                                                : isRouteAvail
                                                    ? `${ui.inner} text-[#EAECEF] hover:border-[#F0B90B]/60`
                                                    : 'bg-[#121418] text-[#5E6673] border-[#2B3139]'
                                        }`}
                                    >
                                        <span>{t.label}</span>
                                        {!isRouteAvail && (
                                            <span className="text-[9px] font-semibold normal-case px-1.5 py-0.5 rounded bg-[#2B3139] text-[#848E9C]">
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

            {activeTab === 'data' && !currentRouteStatus.available && (
                <div className={`mb-5 px-4 py-3 rounded-lg border border-[#F0B90B]/40 bg-[#F0B90B]/10 text-xs font-medium text-[#F0B90B] flex items-center gap-2.5`}>
                    <FiShield className="text-[#F0B90B] shrink-0" size={15} />
                    <span>
                        <strong className="font-bold">{currentNet.name} {currentNet.types.find(t => t.id === selectedDataType)?.label || selectedDataType.toUpperCase()}:</strong>{' '}
                        {currentRouteStatus.reason || 'Not available'}
                    </span>
                </div>
            )}

            {/* Binance-style Transaction Status / Success Banner */}
            {vendingStatus && (
                <div className={`mb-5 p-4 sm:p-5 rounded-lg border flex items-start gap-3.5 transition-all ${
                    isOk
                        ? 'bg-[#181A20] border-[#0ECB81]/50'
                        : 'bg-[#181A20] border-[#F0B90B]/50'
                }`}>
                    <div className={`p-2.5 rounded-lg shrink-0 ${
                        isOk ? 'bg-[#0ECB81]/15 text-[#0ECB81] border border-[#0ECB81]/30' : 'bg-[#F0B90B]/15 text-[#F0B90B] border border-[#F0B90B]/30'
                    }`}>
                        {isOk ? <FiAward size={18} /> : <FiZap size={18} />}
                    </div>
                    <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                            <span className={`text-[10px] font-bold uppercase tracking-widest px-2 py-0.5 rounded ${
                                isOk ? 'bg-[#0ECB81]/15 text-[#0ECB81]' : 'bg-[#F0B90B]/15 text-[#F0B90B]'
                            }`}>
                                {isOk ? 'Order Filled • Instant' : 'System Notice'}
                            </span>
                            <span className="text-[11px] font-mono text-[#848E9C] uppercase">
                                {selectedNetwork} • {activeTab}
                            </span>
                        </div>
                        <h4 className={`text-sm font-bold mt-1.5 ${isOk ? 'text-[#0ECB81]' : 'text-[#F0B90B]'}`}>
                            {isOk ? 'Transaction Completed Successfully' : 'Notice Alert'}
                        </h4>
                        <p className="text-xs mt-1 leading-relaxed break-words text-[#EAECEF]">
                            {hideVendor(vendingStatus.replace(/^[✅❌]\s*(Success:)?\s*/i, ''))}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={() => setVendingStatus('')}
                        className="text-xs font-bold px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer text-[#848E9C] hover:bg-[#2B3139] hover:text-[#EAECEF]"
                        title="Dismiss"
                    >
                        ✕
                    </button>
                </div>
            )}

            {/* Main 12-Column Trading Terminal Layout */}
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
                        activeTab={activeTab}
                        setActiveTab={setActiveTab}
                        canPrintVouchers={true}
                        selectedNetwork={selectedNetwork}
                        selectedPackage={selectedPackage}
                        setSelectedPackage={setSelectedPackage}
                        loadingCatalog={loadingCatalog}
                        filteredPackages={filteredPackages}
                        airtimeAmount={airtimeAmount}
                        setAirtimeAmount={setAirtimeAmount}
                        voucherType={voucherType}
                        setVoucherType={setVoucherType}
                        setSelectedVoucherPackage={setSelectedVoucherPackage}
                        selectedVoucherPackage={selectedVoucherPackage}
                        voucherDenominations={voucherDenominations}
                        voucherQuantity={voucherQuantity}
                        setVoucherQuantity={setVoucherQuantity}
                        recipientPhone={recipientPhone}
                        setRecipientPhone={setRecipientPhone}
                        handlePurchase={handlePurchase}
                        vendingStatus={vendingStatus}
                        voucherListReceipts={voucherListReceipts}
                        voucherReceipt={voucherReceipt}
                    />
                </div>
            </div>

            {/* Binance-style Confirmation Modal */}
            {pendingPurchaseEvent && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs">
                    <div className={`w-full max-w-md rounded-xl border p-6 shadow-2xl space-y-5 ${ui.card}`}>
                        <div className="flex items-start justify-between gap-3 border-b border-[#2B3139] pb-4">
                            <div>
                                <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest px-2.5 py-1 rounded bg-[#F0B90B]/15 text-[#F0B90B] border border-[#F0B90B]/30">
                                    <FiSmartphone size={12} /> Confirm Recipient Number
                                </span>
                                <h3 className="text-lg font-bold tracking-tight mt-2 text-[#EAECEF]">Verify Number Before Delivery</h3>
                                <p className={`text-xs mt-1 leading-relaxed ${ui.sub}`}>
                                    Check that the recipient phone number below is accurate or edit it before proceeding.
                                </p>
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

                        <div className={`rounded-lg border p-4 sm:p-5 space-y-3 ${ui.inner}`}>
                            <div className="flex items-center justify-between gap-2">
                                <span className={`text-[10px] font-bold uppercase tracking-widest ${ui.sub}`}>
                                    Recipient Phone ({currentNet.name})
                                </span>
                                <button
                                    type="button"
                                    onClick={() => setIsEditingConfirmPhone(prev => !prev)}
                                    className="text-xs font-bold text-[#F0B90B] hover:text-[#F8D12F] underline underline-offset-4 cursor-pointer"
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
                                    className={`w-full rounded-lg border px-4 py-3 text-2xl sm:text-3xl font-bold tracking-wider outline-none transition-all ${ui.input}`}
                                />
                            ) : (
                                <div className="text-2xl sm:text-3xl font-bold font-mono tracking-wider break-all py-1 text-[#EAECEF]">
                                    {confirmPhoneValue || '—'}
                                </div>
                            )}
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <button
                                type="button"
                                onClick={handleCancelPhoneConfirm}
                                className="w-full py-3 px-4 rounded-lg border border-[#2B3139] bg-[#1E2329] hover:bg-[#2B3139] text-[#EAECEF] text-xs font-bold uppercase tracking-wider cursor-pointer transition-colors"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={handleConfirmPhoneAndProceed}
                                className="w-full py-3 px-4 rounded-lg bg-[#F0B90B] hover:bg-[#F8D12F] text-[#0B0E11] text-xs font-bold uppercase tracking-wider cursor-pointer transition-colors"
                            >
                                Proceed
                            </button>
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
