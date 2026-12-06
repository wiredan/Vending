/* ============================================================
   Wiredan Vending Hub - VendingTeam.jsx (Team Daily Sales & Operator Tracking)
   Path: src/pages/VendingTeam.jsx
   ============================================================ */

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  FiUsers,
  FiCalendar,
  FiCheckCircle,
  FiRefreshCw,
  FiSun,
  FiMoon,
  FiCopy,
  FiCheck,
  FiLock,
  FiSearch,
} from 'react-icons/fi';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import VendingUserDirectory from '../components/vending/VendingUserDirectory';

const LOCKED_FUNDS_ADMIN_EMAIL = 'mtlhumaid@gmail.com';
const AUTO_SYNC_INTERVAL_MS = 30000;

function toNum(val) {
  const num = Number(val);
  return Number.isFinite(num) ? num : 0;
}

function formatFullMoney(val) {
  const num = toNum(val);
  const hasDecimals = Math.abs(num % 1) > 0;
  return num.toLocaleString(undefined, {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  });
}

function readStoredUser() {
  try {
    return JSON.parse(localStorage.getItem('agritrade_user') || 'null');
  } catch {
    return null;
  }
}

export default function VendingTeam() {
  const authContext = useAuth();
  const { token, user, loading: authLoading } = authContext || {};
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [syncError, setSyncError] = useState('');
  const [lastSyncedAt, setLastSyncedAt] = useState('');
  const [theme, setTheme] = useState('light');
  const [copiedId, setCopiedId] = useState('');
  const [purchaseQuery, setPurchaseQuery] = useState('');
  const copyTimerRef = useRef(null);
  const [teamData, setTeamData] = useState({
    summary: {
      totalRevenue: 0,
      totalVolumeGB: 0,
      totalOrders: 0,
      activeAgents: 0,
      totalUsers: 0,
      totalAllUsersBalance: 0,
      totalLockedFunds: 0,
    },
    userDirectory: [],
    lockedFundsBreakdown: [],
    dailyBreakdown: [],
    agentPerformance: [],
    recentSales: [],
  });

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const effectiveUser = useMemo(() => user || readStoredUser() || {}, [user]);
  const callerEmail = String(effectiveUser?.email || '').trim().toLowerCase();
  const callerRole = String(effectiveUser?.role || '').trim().toLowerCase();
  const callerUserId = String(
    effectiveUser?.uuid ||
      effectiveUser?.id ||
      localStorage.getItem('userId') ||
      ''
  ).trim();
  const canViewLockedFunds = callerEmail === LOCKED_FUNDS_ADMIN_EMAIL;
  const isAuthorizedUser =
    canViewLockedFunds ||
    callerUserId === '9642037183' ||
    callerRole === 'admin' ||
    callerRole === 'super_admin' ||
    callerRole === 'agent' ||
    Number(effectiveUser?.is_admin ?? effectiveUser?.isAdmin ?? 0) === 1;

  const fetchTeamSales = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch('/api/vending-team', {
        cache: 'no-store',
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(callerUserId ? { 'X-User-Id': callerUserId } : {}),
          ...(callerEmail ? { 'X-User-Email': callerEmail } : {}),
        },
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setSyncError('');
        setLastSyncedAt(new Date().toLocaleTimeString());
        setTeamData((prev) => ({
          ...prev,
          ...data,
          summary: {
            ...prev.summary,
            ...(data.summary || {}),
          },
          userDirectory: Array.isArray(data.userDirectory) ? data.userDirectory : [],
          lockedFundsBreakdown: Array.isArray(data.lockedFundsBreakdown)
            ? data.lockedFundsBreakdown
            : [],
          dailyBreakdown: Array.isArray(data.dailyBreakdown) ? data.dailyBreakdown : [],
          agentPerformance: Array.isArray(data.agentPerformance) ? data.agentPerformance : [],
          recentSales: Array.isArray(data.recentSales) ? data.recentSales : [],
        }));
      } else {
        setSyncError(data?.error || `Failed to sync D1 balances (HTTP ${res.status}).`);
      }
    } catch (err) {
      console.error('Vending Team Sync Error:', err);
      setSyncError(err?.message || 'Network error while syncing D1 balances.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [token, callerUserId, callerEmail]);

  useEffect(() => {
    if (authLoading) return;
    if (!isAuthorizedUser) {
      navigate('/vending', { replace: true });
      return;
    }
    fetchTeamSales();

    const intervalId = setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchTeamSales({ silent: true });
      }
    }, AUTO_SYNC_INTERVAL_MS);

    const handleFocus = () => {
      fetchTeamSales({ silent: true });
    };
    window.addEventListener('focus', handleFocus);

    return () => {
      clearInterval(intervalId);
      window.removeEventListener('focus', handleFocus);
    };
  }, [authLoading, isAuthorizedUser, navigate, fetchTeamSales]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  };

  const handleCopy = (val) => {
    if (!val) return;
    navigator.clipboard?.writeText(String(val)).catch(() => {});
    setCopiedId(String(val));
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopiedId(''), 1800);
  };

  const {
    summary,
    userDirectory = [],
    lockedFundsBreakdown = [],
    dailyBreakdown = [],
    agentPerformance = [],
    recentSales = [],
  } = teamData;

  const totalAllUsersBalance = useMemo(() => {
    if (summary?.totalAllUsersBalance !== undefined && Number.isFinite(Number(summary.totalAllUsersBalance))) {
      return Number(summary.totalAllUsersBalance);
    }
    return userDirectory.reduce((sum, u) => sum + toNum(u?.balance), 0);
  }, [summary, userDirectory]);

  const lockedTotal = useMemo(() => {
    if (summary?.totalLockedFunds !== undefined && Number.isFinite(Number(summary.totalLockedFunds))) {
      return Number(summary.totalLockedFunds);
    }
    return lockedFundsBreakdown.reduce(
      (sum, row) => sum + toNum(row.locked_amount ?? row.amount),
      0
    );
  }, [summary, lockedFundsBreakdown]);

  const totalUsersCount = useMemo(() => {
    const count = Number(summary?.totalUsers);
    return Number.isFinite(count) && count > 0 ? count : userDirectory.length;
  }, [summary, userDirectory]);

  const filteredSales = useMemo(() => {
    const q = String(purchaseQuery || '').trim().toLowerCase();
    if (!q) return recentSales;
    return recentSales.filter((sale) => {
      const hay = `${sale.userName || ''} ${sale.agentName || ''} ${sale.userUuid || ''} ${sale.userId || ''} ${sale.productName || ''} ${sale.product_name || ''} ${sale.created_at || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [recentSales, purchaseQuery]);

  const isLight = theme === 'light';
  const bgClass = isLight
    ? 'bg-gradient-to-br from-slate-50 via-white to-emerald-50/40 text-slate-900'
    : 'bg-gradient-to-br from-[#060A12] via-[#080F1E] to-[#06121A] text-white';
  const cardBgClass = isLight
    ? 'bg-white/95 backdrop-blur-xl border-slate-200/90 shadow-[0_12px_32px_-12px_rgba(15,23,42,0.08)]'
    : 'bg-[#0B1324]/95 backdrop-blur-xl border-slate-800/90 shadow-[0_18px_40px_-14px_rgba(0,0,0,0.65)]';
  const subCardBgClass = isLight
    ? 'bg-slate-50/90 border-slate-200/80 hover:border-emerald-500/40'
    : 'bg-slate-900/75 border-slate-800/80 hover:border-emerald-500/40';
  const textMuted = isLight ? 'text-slate-500' : 'text-slate-400';
  const tableHeaderClass = isLight
    ? 'border-b border-slate-200/90 text-slate-500 bg-slate-50/70'
    : 'border-b border-slate-800/90 text-slate-400 bg-slate-900/50';
  const tableRowHover = isLight ? 'hover:bg-emerald-50/40' : 'hover:bg-slate-800/40';

  return (
    <div className={`p-4 sm:p-6 lg:p-8 font-sans min-h-screen transition-colors duration-300 ${bgClass}`}>
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div
          className={`rounded-3xl border p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${cardBgClass}`}
        >
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-500/12 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-mono text-[10px] font-black uppercase tracking-wider rounded-full">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Vending Team Division
              </span>
              <span className={`font-mono text-xs ${textMuted}`}>
                Live D1 Balances &amp; Active Sales Tracker{lastSyncedAt ? ` • Synced ${lastSyncedAt}` : ''}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl lg:text-3xl font-black tracking-tight flex items-center gap-2.5 text-emerald-600 dark:text-emerald-400">
              <span className="p-2 rounded-2xl bg-emerald-500/12 border border-emerald-500/25">
                <FiUsers size={20} />
              </span>
              <span>Vending Team Daily Records</span>
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={toggleTheme}
              className={`px-3.5 py-2.5 rounded-xl border flex items-center gap-2 font-bold text-xs uppercase tracking-wider transition-all cursor-pointer ${
                isLight
                  ? 'bg-slate-50 border-slate-300/90 text-slate-700 hover:bg-slate-100'
                  : 'bg-slate-900/90 border-slate-700/90 text-amber-400 hover:bg-slate-800'
              }`}
              title="Toggle Theme"
            >
              {isLight ? (
                <FiMoon size={15} className="text-slate-700" />
              ) : (
                <FiSun size={15} className="text-amber-400" />
              )}
              <span>{isLight ? 'Dark Mode' : 'Light Mode'}</span>
            </button>

            <button
              type="button"
              onClick={() => navigate('/vending')}
              className={`px-4 py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider transition-all cursor-pointer border ${
                isLight
                  ? 'bg-white hover:bg-slate-50 text-slate-800 border-slate-300/90'
                  : 'bg-slate-900/90 hover:bg-slate-800 text-slate-200 border-slate-700/90'
              }`}
            >
              ← Vending Hub
            </button>

            <button
              type="button"
              onClick={() => fetchTeamSales()}
              className="px-4 py-2.5 bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-black text-xs uppercase tracking-wider rounded-xl transition-all cursor-pointer shadow-md shadow-emerald-500/20 flex items-center gap-2"
            >
              <FiRefreshCw className={loading ? 'animate-spin' : ''} /> Sync Team Ledger
            </button>
          </div>
        </div>

        {syncError && (
          <div className="p-4 rounded-2xl border border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300 font-mono text-xs flex items-center justify-between gap-3">
            <span>D1 Sync Notice: {syncError}</span>
            <button
              type="button"
              onClick={() => fetchTeamSales()}
              className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black uppercase text-[10px] cursor-pointer shrink-0 transition-colors"
            >
              Retry Now
            </button>
          </div>
        )}

        {/* Executive All-Users Balance & System Locked Funds Bar */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className={`border border-emerald-500/35 rounded-3xl p-5 sm:p-6 flex items-center justify-between gap-4 transition-all ${cardBgClass}`}>
            <div>
              <span className="text-[10px] font-black uppercase tracking-widest text-emerald-600 dark:text-emerald-400 block">
                Total All-Users Balance (D1)
              </span>
              <div className="text-2xl sm:text-3xl font-black font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-1.5">
                ₦{formatFullMoney(totalAllUsersBalance)}
              </div>
              <p className={`text-[11px] font-mono mt-1.5 ${textMuted}`}>
                Across {totalUsersCount.toLocaleString()} registered D1 user accounts
              </p>
            </div>
            <div className="px-3.5 py-2.5 rounded-2xl bg-emerald-500/12 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 font-mono text-[11px] font-black tracking-wider shrink-0">
              ALL USERS
            </div>
          </div>

          <div className={`border border-amber-500/35 rounded-3xl p-5 sm:p-6 flex items-center justify-between gap-4 transition-all ${cardBgClass}`}>
            <div>
              <span className="text-[10px] font-black uppercase tracking-widest text-amber-600 dark:text-amber-400 block">
                Total Locked Funds in System
              </span>
              <div className="text-2xl sm:text-3xl font-black font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-1.5">
                ₦{formatFullMoney(lockedTotal)}
              </div>
              <p className={`text-[11px] font-mono mt-1.5 ${textMuted}`}>
                Real-time locked / held funds synchronized from D1
              </p>
            </div>
            <div className="p-3.5 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 shrink-0">
              <FiLock size={20} />
            </div>
          </div>
        </div>

        {/* Summary Metrics Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className={`border rounded-2xl p-5 space-y-1.5 transition-all ${cardBgClass}`}>
            <span className={`text-[10px] font-black uppercase tracking-widest ${textMuted}`}>
              Total Team Revenue
            </span>
            <div className="text-2xl font-black font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
              ₦{formatFullMoney(summary.totalRevenue)}
            </div>
            <p className={`text-[10px] font-mono ${textMuted}`}>Cumulative recorded sales</p>
          </div>
          <div className={`border rounded-2xl p-5 space-y-1.5 transition-all ${cardBgClass}`}>
            <span className={`text-[10px] font-black uppercase tracking-widest ${textMuted}`}>
              Total Data Volume
            </span>
            <div className="text-2xl font-black font-mono tabular-nums text-amber-500 dark:text-amber-400">
              {toNum(summary.totalVolumeGB)} GB
            </div>
            <p className={`text-[10px] font-mono ${textMuted}`}>Delivered data bundles</p>
          </div>
          <div className={`border rounded-2xl p-5 space-y-1.5 transition-all ${cardBgClass}`}>
            <span className={`text-[10px] font-black uppercase tracking-widest ${textMuted}`}>
              Total Orders
            </span>
            <div className="text-2xl font-black font-mono tabular-nums text-blue-600 dark:text-blue-400">
              {toNum(summary.totalOrders)}
            </div>
            <p className={`text-[10px] font-mono ${textMuted}`}>Successful transactions</p>
          </div>
          <div className={`border rounded-2xl p-5 space-y-1.5 transition-all ${cardBgClass}`}>
            <span className={`text-[10px] font-black uppercase tracking-widest ${textMuted}`}>
              Active Operators
            </span>
            <div className="text-2xl font-black font-mono tabular-nums text-purple-600 dark:text-purple-400">
              {toNum(summary.activeAgents)}
            </div>
            <p className={`text-[10px] font-mono ${textMuted}`}>
              Contributing agents ({totalUsersCount} total users • ₦{formatFullMoney(totalAllUsersBalance)} pool)
            </p>
          </div>
        </div>

        {/* Locked Funds Panel — Clearly Visible to mtlhumaid@gmail.com */}
        {canViewLockedFunds && (
          <div className={`border border-amber-500/35 rounded-3xl p-5 sm:p-6 space-y-4 transition-all ${cardBgClass}`}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-amber-500/20">
              <div className="flex items-center gap-3">
                <span className="p-2.5 rounded-xl bg-amber-500/15 text-amber-600 border border-amber-500/30">
                  <FiLock size={16} />
                </span>
                <div>
                  <h2 className="text-xs font-black uppercase tracking-wider text-amber-600 dark:text-amber-400">
                    Locked Funds ({LOCKED_FUNDS_ADMIN_EMAIL})
                  </h2>
                  <p className={`text-[11px] font-mono ${textMuted}`}>
                    All locked / held balances synchronized from D1
                  </p>
                </div>
              </div>
              <div className="text-left sm:text-right font-mono">
                <span className={`text-[10px] uppercase block ${textMuted}`}>Total Locked Funds</span>
                <span className="text-xl font-black tabular-nums text-amber-600 dark:text-amber-400">
                  ₦{lockedTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
            </div>

            {lockedFundsBreakdown.length === 0 ? (
              <div className={`p-4 rounded-2xl border font-mono text-xs flex items-center justify-between ${subCardBgClass}`}>
                <span className={textMuted}>No locked funds items currently recorded.</span>
                <span className="font-bold tabular-nums text-emerald-600">₦{lockedTotal.toFixed(2)}</span>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-slate-200/70 dark:border-slate-800/80">
                <table className="w-full text-left text-xs font-mono">
                  <thead>
                    <tr className={`text-[10px] uppercase ${tableHeaderClass}`}>
                      <th className="py-2.5 px-3.5">Account / User</th>
                      <th className="py-2.5 px-3.5">Lock Details</th>
                      <th className="py-2.5 px-3.5">Status</th>
                      <th className="py-2.5 px-3.5 text-right">Locked Amount (₦)</th>
                    </tr>
                  </thead>
                  <tbody className={`divide-y ${isLight ? 'divide-slate-100' : 'divide-slate-800/60'}`}>
                    {lockedFundsBreakdown.map((item, idx) => (
                      <tr key={item.id || idx} className={`transition-colors ${tableRowHover}`}>
                        <td className="py-2.5 px-3.5 font-bold">
                          {item.user_name || item.email || item.user_id || 'Account'}
                        </td>
                        <td className={`py-2.5 px-3.5 ${textMuted}`}>
                          {item.reason || item.description || 'Locked Fiat Funds'}
                        </td>
                        <td className="py-2.5 px-3.5">
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                            {item.status || 'LOCKED'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3.5 text-right font-black tabular-nums text-amber-600 dark:text-amber-400">
                          ₦{toNum(item.locked_amount ?? item.amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* D1 Full User Directory & Live Virtual/Fiat Wallets */}
        <VendingUserDirectory
          users={userDirectory}
          loading={loading}
          isLight={isLight}
        />

        {/* Tables Section */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Daily Breakdown */}
          <div className={`border rounded-3xl p-5 sm:p-6 space-y-4 transition-all ${cardBgClass}`}>
            <h3 className="text-xs font-black uppercase text-emerald-600 dark:text-emerald-400 tracking-wider flex items-center gap-2">
              <FiCalendar /> Daily Sales Breakdown
            </h3>
            <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
              {loading ? (
                <p className={`text-xs text-center py-6 ${textMuted}`}>Loading daily records...</p>
              ) : dailyBreakdown.length === 0 ? (
                <p className={`text-xs text-center py-6 ${textMuted}`}>No daily records found.</p>
              ) : (
                dailyBreakdown.map((day, idx) => (
                  <div
                    key={idx}
                    className={`p-3.5 border rounded-2xl flex items-center justify-between font-mono text-xs transition-all ${subCardBgClass}`}
                  >
                    <div>
                      <span className={`font-bold ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                        {day.date}
                      </span>
                      <div className={`text-[10px] mt-0.5 ${textMuted}`}>{day.totalOrders} orders processed</div>
                    </div>
                    <div className="text-right">
                      <span className="font-black tabular-nums text-amber-500 dark:text-amber-400">
                        {toNum(day.volumeGB)} GB
                      </span>
                      <div className="text-[10px] tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
                        ₦{formatFullMoney(day.revenue)}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Operator Performance */}
          <div className={`border rounded-3xl p-5 sm:p-6 space-y-4 transition-all ${cardBgClass}`}>
            <h3 className="text-xs font-black uppercase text-emerald-600 dark:text-emerald-400 tracking-wider flex items-center gap-2">
              <FiUsers /> Operator / Agent Performance
            </h3>
            <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
              {loading ? (
                <p className={`text-xs text-center py-6 ${textMuted}`}>Loading agent metrics...</p>
              ) : agentPerformance.length === 0 ? (
                <p className={`text-xs text-center py-6 ${textMuted}`}>No agent data recorded yet.</p>
              ) : (
                agentPerformance.map((agent, idx) => {
                  const displayUuid = agent.userUuid || agent.agentId;
                  return (
                    <div
                      key={idx}
                      className={`p-3.5 border rounded-2xl flex items-center justify-between gap-3 font-mono text-xs transition-all ${subCardBgClass}`}
                    >
                      <div className="min-w-0">
                        <div className={`font-bold truncate ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                          {agent.agentName || displayUuid}
                        </div>
                        <div className="flex items-center gap-1.5 mt-1">
                          <span className="text-[10px] px-2 py-0.5 rounded-md bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 truncate max-w-[190px]">
                            UUID: {displayUuid}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopy(displayUuid)}
                            className="text-slate-400 hover:text-emerald-500 cursor-pointer shrink-0 transition-colors"
                            title="Copy UUID"
                          >
                            {copiedId === String(displayUuid) ? (
                              <FiCheck size={11} className="text-emerald-500" />
                            ) : (
                              <FiCopy size={11} />
                            )}
                          </button>
                        </div>
                        <div className={`text-[10px] mt-1 ${textMuted}`}>
                          {agent.ordersCount} sales executed
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="font-black tabular-nums text-blue-600 dark:text-blue-400">
                          {toNum(agent.volumeGB)} GB
                        </span>
                        <div className="text-[10px] tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
                          ₦{formatFullMoney(agent.revenueGenerated)}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* All Purchases History (phone numbers hidden visibly) */}
        <div className={`border rounded-3xl p-5 sm:p-6 space-y-4 transition-all ${cardBgClass}`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h3 className="text-xs font-black uppercase text-emerald-600 dark:text-emerald-400 tracking-wider flex items-center gap-2">
              <FiCheckCircle /> All Purchases History ({filteredSales.length})
            </h3>
            <div className="relative w-full sm:w-72">
              <FiSearch className={`w-3.5 h-3.5 absolute left-3.5 top-1/2 -translate-y-1/2 ${textMuted}`} />
              <input
                type="text"
                value={purchaseQuery}
                onChange={(e) => setPurchaseQuery(e.target.value)}
                placeholder="Search user, plan, UUID..."
                className={`w-full pl-9 pr-3.5 py-2 rounded-xl border text-xs font-mono outline-none transition-all ${
                  isLight
                    ? 'bg-slate-50 border-slate-200 text-slate-900 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20'
                    : 'bg-slate-900 border-slate-700 text-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20'
                }`}
              />
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200/70 dark:border-slate-800/80">
            <table className="w-full text-left text-xs font-mono">
              <thead>
                <tr className={`text-[10px] uppercase ${tableHeaderClass}`}>
                  <th className="py-3 px-3.5">Timestamp</th>
                  <th className="py-3 px-3.5">User Name &amp; UUID</th>
                  <th className="py-3 px-3.5">Product / Plan</th>
                  <th className="py-3 px-3.5 text-right">Amount (₦)</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${isLight ? 'divide-slate-100' : 'divide-slate-800/60'}`}>
                {loading ? (
                  <tr>
                    <td colSpan="4" className={`text-center py-8 ${textMuted}`}>
                      Syncing sales feed...
                    </td>
                  </tr>
                ) : filteredSales.length === 0 ? (
                  <tr>
                    <td colSpan="4" className={`text-center py-8 ${textMuted}`}>
                      No transactions recorded yet.
                    </td>
                  </tr>
                ) : (
                  filteredSales.map((sale, i) => {
                    const saleUuid = sale.userUuid || sale.userId || 'UNKNOWN';
                    const saleUserName = sale.userName || sale.agentName || saleUuid;
                    return (
                      <tr key={sale.id || i} className={`transition-colors ${tableRowHover}`}>
                        <td className={`py-3 px-3.5 text-[11px] whitespace-nowrap ${textMuted}`}>
                          {sale.created_at}
                        </td>
                        <td className="py-3 px-3.5">
                          <div className={`font-bold ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
                            {saleUserName}
                          </div>
                          <div className="inline-flex items-center gap-1.5 mt-1 px-2 py-0.5 rounded-md bg-slate-500/10 text-[10px] text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
                            <span>{saleUuid}</span>
                            <button
                              type="button"
                              onClick={() => handleCopy(saleUuid)}
                              className="hover:text-emerald-500 cursor-pointer transition-colors"
                              title="Copy UUID"
                            >
                              {copiedId === String(saleUuid) ? (
                                <FiCheck size={10} className="text-emerald-500" />
                              ) : (
                                <FiCopy size={10} />
                              )}
                            </button>
                          </div>
                        </td>
                        <td className={`py-3 px-3.5 font-bold ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                          {sale.productName || sale.product_name || sale.productId || sale.product_id}
                        </td>
                        <td className="py-3 px-3.5 text-right font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                          ₦{formatFullMoney(sale.price || sale.amount)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
