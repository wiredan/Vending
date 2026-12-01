import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { FiSmartphone, FiSun, FiMoon, FiZap, FiLayers, FiArrowLeft, FiAward, FiLogOut, FiShield } from 'react-icons/fi';
import VendingWalletCard from './VendingWalletCard';
import VendingFormTab from './VendingFormTab';
import VendingModalKYC from './VendingModalKYC';
import { vendingCache } from '../../utils/vendingCache';

const NETWORKS = [
    {
        id: 'mtn',
        name: 'MTN',
        color: 'bg-amber-400 text-slate-950',
        border: 'border-amber-300',
        types: [
            { id: 'gifting', label: 'Gifting', available: true },
            { id: 'share', label: 'Data Share', available: true },
            { id: 'sme', label: 'SME', available: true }
        ]
    },
    {
        id: 'glo',
        name: 'GLO',
        color: 'bg-emerald-600 text-white',
        border: 'border-emerald-500',
        types: [
            { id: 'cg', label: 'Corporate CG', available: true },
            { id: 'data', label: 'Standard Data', available: true }
        ]
    },
    {
        id: 'airtel',
        name: 'Airtel',
        color: 'bg-rose-600 text-white',
        border: 'border-rose-500',
        types: [
            { id: 'gifting', label: 'Gifting', available: true },
            { id: 'cg', label: 'Corporate CG', available: true }
        ]
    },
    {
        id: '9mobile',
        name: '9mobile',
        color: 'bg-teal-700 text-white',
        border: 'border-teal-500',
        types: [
            { id: 'cg', label: 'Corporate CG', available: true },
            { id: 'data', label: 'Standard Data', available: true }
        ]
    }
];

const FAST_REQUEST_TIMEOUT_MS = 3500;
const CATALOG_REQUEST_TIMEOUT_MS = 10_000;
const CATALOG_CACHE_TTL_MS = 60_000;

const hideVendor = (m) =>
    String(m || '').replace(/pey(?:flex)?|pevf(?:lex)?/gi, 'Gateway').replace(/\s+/g, ' ').trim();

const readStored = (k) => {
    try { return JSON.parse(localStorage.getItem('agritrade_user'))?.[k] || ''; } catch { return ''; }
};

const resolveUserId = (u) =>
    String(u?.uuid || u?.id || readStored('uuid') || readStored('id') || localStorage.getItem('userId') || 'guest').trim();

const resolveUserEmail = (u) =>
    String(u?.email || readStored('email') || localStorage.getItem('userEmail') || '').trim();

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
        return { ...va, accountNumber: acct, bankName: va.bankName || u.virtual_bank_name || 'Paystack-Titan', accountName: name, accountHolderName: va.accountHolderName || name };
    }
    if (u.virtual_account_number) {
        const name = u.virtual_account_name || u.full_name || '';
        return { accountNumber: String(u.virtual_account_number).trim(), bankName: u.virtual_bank_name || 'Paystack-Titan', accountName: name, accountHolderName: name };
    }
    return null;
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

function readPersistedRoutePackages(network, dataType) {
    const stored = vendingCache.get(`pkgs_${network}_${dataType}`, null, 'shared_catalog');
    return Array.isArray(stored) && stored.length > 0 ? stored.map(normPkg) : [];
}

function writePersistedRoutePackages(network, dataType, items) {
    if (Array.isArray(items) && items.length > 0) {
        vendingCache.set(`pkgs_${network}_${dataType}`, items, 'shared_catalog');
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
        if (Array.isArray(mem) && mem.length > 0) return mem.map(normPkg);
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
        return list.map(normPkg);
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

function buildUiTheme(isW) {
    return {
        bg: isW
            ? 'bg-gradient-to-b from-slate-50 via-white to-amber-50/40 text-slate-900 ring-1 ring-slate-200/80 shadow-[0_20px_50px_-15px_rgba(15,23,42,0.08)]'
            : 'bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 text-white ring-1 ring-slate-800/90 shadow-[0_24px_60px_-15px_rgba(0,0,0,0.75)]',
        border: isW ? 'border-slate-200/80' : 'border-slate-800/80',
        card: isW
            ? 'bg-white/95 backdrop-blur-xl border-slate-200/80 shadow-[0_8px_30px_-10px_rgba(15,23,42,0.06)]'
            : 'bg-slate-900/90 backdrop-blur-xl border-slate-800/80 shadow-[0_12px_36px_-12px_rgba(0,0,0,0.6)]',
        inner: isW ? 'bg-slate-50/90 border-slate-200/80' : 'bg-slate-950/80 border-slate-800/80',
        sub: isW ? 'text-slate-600' : 'text-slate-400',
        input: isW
            ? 'bg-white border-slate-300 text-slate-900 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20'
            : 'bg-slate-950 border-slate-800 text-white focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20',
        tab: isW ? 'bg-slate-100/90 border-slate-200/90' : 'bg-slate-950/90 border-slate-800'
    };
}

export default function UserVendingHub() {
    const { user, token: authToken, loading: authLoading, logout, updateUser } = useAuth();
    const navigate = useNavigate();
    const rawUserId = useMemo(() => resolveUserId(user), [user]);
    const names = useMemo(() => splitName(user), [user]);
    const routeCatalogCacheRef = useRef(new Map());

    const [packages, setPackages] = useState([]);
    const [loadingCatalog, setLoadingCatalog] = useState(true);
    const [isBooting, setIsBooting] = useState(false);
    const [activeTab, setActiveTab] = useState(() => vendingCache.get('tab', 'data', rawUserId));
    const [selectedNetwork, setSelectedNetwork] = useState(() => vendingCache.get('network', 'mtn', rawUserId));
    const [selectedDataType, setSelectedDataType] = useState(() => vendingCache.get('datatype', 'gifting', rawUserId));
    const [voucherType, setVoucherType] = useState(() => vendingCache.get('vouchertype', 'airtime', rawUserId));
    const [theme, setTheme] = useState(() => vendingCache.get('theme', 'white', rawUserId));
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

    const isAdminUser = user?.email === 'mtlhumaid@gmail.com' || user?.role === 'admin' || Number(user?.is_admin) === 1;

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
        const initialItems = Array.isArray(cachedEntry?.items) && cachedEntry.items.length > 0
            ? cachedEntry.items
            : (persistedItems.length > 0 ? persistedItems : sameNetFallbackItems);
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
                    const nextList = resolvedPkgs.length > 0 || !hasCachedItems ? resolvedPkgs : initialItems;
                    if (resolvedPkgs.length > 0) {
                        routeCatalogCacheRef.current.set(cacheKey, { items: resolvedPkgs, ts: Date.now() });
                        writePersistedRoutePackages(selectedNetwork, selectedDataType, resolvedPkgs);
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
        let cancelled = false;
        const email = resolveUserEmail(user);

        (async () => {
            try {
                const syncData = await fetchWithTimeout('/api/wallet/sync', {
                    method: 'POST',
                    headers: apiHeaders(true),
                    body: JSON.stringify({ user_id: uid, userId: uid, email: email || undefined })
                }, FAST_REQUEST_TIMEOUT_MS).then(r => r.json().catch(() => null)).catch(() => null);

                if (!cancelled) {
                    if (syncData?.success) {
                        const updated = Number(syncData.current_balance);
                        if (Number.isFinite(updated)) {
                            setWalletBalance(prev => {
                                if (syncData.synced_new_deposits > 0) {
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
                    fetchWalletAndAccount();
                }
            } catch (err) {
                console.error('Wallet sync error:', err);
            }
        })();

        return () => { cancelled = true; };
    }, [authLoading, user, rawUserId, apiHeaders, fetchWalletAndAccount]);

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

        const { isVoucherTab, payload } = buildPurchasePayload(effectivePhone, uid);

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

    const filteredPackages = useMemo(() => packages.map(normPkg), [packages]);
    const voucherDenominations = useMemo(
        () => [100, 200, 500, 1000].map(amt => ({ productCode: `${selectedNetwork}-${amt}`, name: `${selectedNetwork.toUpperCase()} ₦${amt} PIN` })),
        [selectedNetwork]
    );
    const currentNet = useMemo(() => NETWORKS.find(n => n.id === selectedNetwork) || NETWORKS[0], [selectedNetwork]);
    const currentRouteStatus = useMemo(() => getNetworkRouteStatus(selectedNetwork, selectedDataType), [selectedNetwork, selectedDataType]);
    const isW = theme === 'white';
    const ui = useMemo(() => buildUiTheme(isW), [isW]);

    if (isBooting) {
        return (
            <div className={`max-w-5xl mx-auto p-6 font-sans min-h-[450px] flex items-center justify-center ${ui.bg} rounded-3xl border ${ui.border}`}>
                <div className="text-center space-y