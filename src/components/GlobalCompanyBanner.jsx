import React, { useState, useCallback, useEffect } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import {
  FiChevronDown,
  FiChevronUp,
  FiGlobe,
  FiCpu,
  FiLayers,
  FiCheckCircle,
  FiCompass,
  FiTarget,
  FiCode,
  FiArrowUpRight,
  FiCopy,
  FiCheck,
  FiCreditCard,
} from 'react-icons/fi';
import { useAuth } from './context/AuthContext';
import Navbar, { THEME_CHANGE_EVENT, normalizeTheme, readSavedTheme, writeSavedTheme } from './components/Navbar';
import AuthPage from './pages/AuthPage';
import UserVendingHub from './components/vending/UserVendingHub';
import VendingTeam from './pages/VendingTeam';

function extractBannerVirtualAccount(u) {
  if (!u || typeof u !== 'object') return null;
  const va = u.virtualAccount;
  if (va && (va.accountNumber || va.account_number)) {
    const acct = String(va.accountNumber || va.account_number).trim();
    const bank = String(va.bankName || u.virtual_bank_name || 'Paystack-Titan').trim();
    return { accountNumber: acct, bankName: bank };
  }
  if (u.virtual_account_number) {
    return {
      accountNumber: String(u.virtual_account_number).trim(),
      bankName: String(u.virtual_bank_name || 'Paystack-Titan').trim(),
    };
  }
  return null;
}

function GlobalCompanyBanner({
  brandName = 'DATAPURCHASE.UK',
  websiteUrl = 'https://datapurchase.uk',
  websiteLabel = 'datapurchase.uk',
  theme = 'white',
  user = null,
}) {
  const [expanded, setExpanded] = useState(false);
  const [copiedAcct, setCopiedAcct] = useState(false);
  const isBrown = theme === 'brown';

  const displayUserName = String(
    user?.full_name ||
      user?.name ||
      [user?.first_name, user?.last_name].filter(Boolean).join(' ') ||
      user?.username ||
      'User'
  ).trim();

  const va = extractBannerVirtualAccount(user);

  const handleCopyVirtualAccount = useCallback(() => {
    const acct = String(va?.accountNumber || '').trim();
    if (!acct) return;
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(acct).catch(() => {});
    }
    setCopiedAcct(true);
    setTimeout(() => setCopiedAcct(false), 1800);
  }, [va]);

  return (
    <header
      className={`w-full border-b transition-colors duration-200 ${
        isBrown
          ? 'bg-[#efe5d8] text-[#3b2818] border-[#d6c3ab]'
          : 'bg-white text-slate-900 border-slate-200 shadow-2xs'
      }`}
    >
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-2.5 sm:py-3">
        {/* User Name & Virtual Account Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`text-sm sm:text-base font-black tracking-tight truncate ${
                  isBrown ? 'text-[#2b1c10]' : 'text-slate-900'
                }`}
              >
                {displayUserName}
              </span>

              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold border ${
                  isBrown
                    ? 'bg-[#e3d4c0] border-[#c8b090] text-[#4a321f]'
                    : 'bg-blue-50 border-blue-200 text-blue-700'
                }`}
              >
                <FiCreditCard size={11} className="shrink-0" />
                <span>{va?.accountNumber || 'No Virtual Account Yet'}</span>
                {va?.bankName && (
                  <span className="text-[10px] font-sans font-semibold opacity-80">
                    ({va.bankName})
                  </span>
                )}
              </span>

              {va?.accountNumber && (
                <button
                  type="button"
                  onClick={handleCopyVirtualAccount}
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                    isBrown
                      ? 'bg-[#f5eee6] border-[#cfb99d] text-[#3b2818] hover:bg-[#e7dac8]'
                      : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
                  }`}
                  title="Copy Virtual Account Number"
                >
                  {copiedAcct ? (
                    <FiCheck size={12} className="text-emerald-600" />
                  ) : (
                    <FiCopy size={12} className="text-blue-600" />
                  )}
                  <span>{copiedAcct ? 'Copied' : 'Copy'}</span>
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href={websiteUrl}
              target="_blank"
              rel="noreferrer"
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-colors ${
                isBrown
                  ? 'bg-[#f5eee6] border-[#cfb99d] text-[#3b2818] hover:bg-[#e7dac8]'
                  : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
              }`}
            >
              <FiGlobe className={isBrown ? 'text-amber-700 shrink-0' : 'text-blue-600 shrink-0'} size={14} />
              <span>{websiteLabel}</span>
              <FiArrowUpRight className={isBrown ? 'text-[#7c5e42] shrink-0' : 'text-slate-400 shrink-0'} size={13} />
            </a>

            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              aria-expanded={expanded}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#F0B90B] hover:bg-[#FCD535] text-slate-950 text-xs font-black uppercase tracking-wider transition-colors shadow-2xs cursor-pointer"
            >
              <span>{expanded ? 'Hide Details' : 'Full Details'}</span>
              {expanded ? <FiChevronUp size={15} /> : <FiChevronDown size={15} />}
            </button>
          </div>
        </div>

        {/* Expandable Full Details Section */}
        {expanded && (
          <div
            className={`mt-4 pt-4 border-t space-y-4 ${
              isBrown ? 'border-[#d6c3ab] text-[#3b2818]' : 'border-slate-200 text-slate-800'
            }`}
          >
            <div
              className={`border rounded-2xl p-4 sm:p-5 space-y-2 ${
                isBrown ? 'bg-[#f5eee6] border-[#d6c3ab]' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`text-[10px] font-black uppercase tracking-widest px-2.5 py-1 rounded-md border ${
                    isBrown
                      ? 'bg-amber-500/15 border-amber-600/30 text-amber-900'
                      : 'bg-blue-50 border-blue-200 text-blue-700'
                  }`}
                >
                  1. About {brandName}
                </span>
                <span className={`text-[11px] font-semibold ${isBrown ? 'text-[#6e5239]' : 'text-slate-500'}`}>
                  Digital Services &bull; Data Bundle Marketplace &bull; Blockchain Technology
                </span>
              </div>

              <h2 className="text-base sm:text-lg font-black tracking-tight">
                Buy Data. Stay Connected. Experience Digital Convenience.
              </h2>
              <p className={`text-xs sm:text-sm leading-relaxed ${isBrown ? 'text-[#4f3824]' : 'text-slate-600'}`}>
                {brandName} is a modern, technology-driven digital platform designed to make purchasing
                mobile data bundles simple, fast, reliable, and accessible. Our mission is to transform
                the digital data purchasing experience through advanced website technology, intelligent
                automation, secure payment infrastructure, and blockchain-powered innovation—for
                personal use, family members, businesses, and customers.
              </p>
              <p className={`text-xs font-extrabold uppercase tracking-wider pt-0.5 ${isBrown ? 'text-amber-800' : 'text-blue-700'}`}>
                Fast &bull; Convenient &bull; Reliable &bull; Technology-Driven
              </p>
            </div>

            <div className="space-y-2.5">
              <div
                className={`flex items-center gap-2 text-xs font-black uppercase tracking-widest ${
                  isBrown ? 'text-amber-800' : 'text-blue-700'
                }`}
              >
                <FiLayers size={14} />
                <span>2. Core Platform Features</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div
                  className={`border rounded-2xl p-4 space-y-2 ${
                    isBrown ? 'bg-[#f5eee6] border-[#d6c3ab]' : 'bg-white border-slate-200'
                  }`}
                >
                  <h3 className="text-sm font-black">High-Quality Data Bundle Purchasing</h3>
                  <ul className={`space-y-1.5 text-xs sm:text-sm ${isBrown ? 'text-[#4f3824]' : 'text-slate-600'}`}>
                    <li className="flex items-start gap-2">
                      <FiCheckCircle className="text-emerald-600 shrink-0 mt-0.5" size={14} />
                      <span>Fast, convenient multi-network data bundle purchases across flexible plans</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <FiCheckCircle className="text-emerald-600 shrink-0 mt-0.5" size={14} />
                      <span>Transparent pricing, automated processing, and instant status updates</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <FiCheckCircle className="text-emerald-600 shrink-0 mt-0.5" size={14} />
                      <span>Clear digital transaction history and an intuitive interface</span>
                    </li>
                  </ul>
                </div>

                <div
                  className={`border rounded-2xl p-4 space-y-2 ${
                    isBrown ? 'bg-[#f5eee6] border-[#d6c3ab]' : 'bg-white border-slate-200'
                  }`}
                >
                  <h3 className="text-sm font-black">Advanced Payment Infrastructure</h3>
                  <ul className={`space-y-1.5 text-xs sm:text-sm ${isBrown ? 'text-[#4f3824]' : 'text-slate-600'}`}>
                    <li className="flex items-start gap-2">
                      <FiCheckCircle className="text-emerald-600 shrink-0 mt-0.5" size={14} />
                      <span>Secure online payment integration with automated verification</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <FiCheckCircle className="text-emerald-600 shrink-0 mt-0.5" size={14} />
                      <span>Real-time wallet balance updates and transaction reference tracking</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <FiCheckCircle className="text-emerald-600 shrink-0 mt-0.5" size={14} />
                      <span>Continuous payment status monitoring and reliable transaction records</span>
                    </li>
                  </ul>
                </div>

                <div
                  className={`border rounded-2xl p-4 space-y-2 ${
                    isBrown ? 'bg-[#f5eee6] border-[#d6c3ab]' : 'bg-white border-slate-200'
                  }`}
                >
                  <h3 className="text-sm font-black">Intelligent Automation</h3>
                  <ul className={`space-y-1.5 text-xs sm:text-sm ${isBrown ? 'text-[#4f3824]' : 'text-slate-600'}`}>
                    <li className="flex items-start gap-2">
                      <FiCheckCircle className="text-emerald-600 shrink-0 mt-0.5" size={14} />
                      <span>Automated data delivery processing and payment-to-purchase workflows</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <FiCheckCircle className="text-emerald-600 shrink-0 mt-0.5" size={14} />
                      <span>Real-time monitoring, confirmation notifications, and error handling</span>
                    </li>
                  </ul>
                </div>

                <div
                  className={`border rounded-2xl p-4 space-y-2 ${
                    isBrown ? 'bg-[#f5eee6] border-[#d6c3ab]' : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <FiCpu className={isBrown ? 'text-amber-700 shrink-0' : 'text-blue-600 shrink-0'} size={15} />
                    <h3 className="text-sm font-black">Blockchain Technology Integration</h3>
                  </div>
                  <ul className={`space-y-1.5 text-xs sm:text-sm ${isBrown ? 'text-[#4f3824]' : 'text-slate-600'}`}>
                    <li className="flex items-start gap-2">
                      <FiCheckCircle className="text-emerald-600 shrink-0 mt-0.5" size={14} />
                      <span>Transparent verification, blockchain references, and improved auditability</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <FiCheckCircle className="text-emerald-600 shrink-0 mt-0.5" size={14} />
                      <span>Digital payment, smart contract, and decentralized payment readiness</span>
                    </li>
                  </ul>
                  <p className={`text-[11px] pt-0.5 ${isBrown ? 'text-[#6e5239]' : 'text-slate-500'}`}>
                    Blockchain features depend on the networks and integrations implemented.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div
                className={`border rounded-2xl p-4 space-y-2 ${
                  isBrown ? 'bg-[#f5eee6] border-[#d6c3ab]' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className={`flex items-center gap-2 text-xs font-black uppercase tracking-wider ${isBrown ? 'text-amber-800' : 'text-blue-700'}`}>
                  <FiCompass size={14} />
                  <span>3. Our Vision</span>
                </div>
                <p className={`text-xs sm:text-sm leading-relaxed ${isBrown ? 'text-[#4f3824]' : 'text-slate-600'}`}>
                  To establish {brandName} as a trusted digital marketplace for mobile data services,
                  combining modern web technologies, secure financial infrastructure, automation, and
                  blockchain innovation.
                </p>

                <div className={`flex items-center gap-2 text-xs font-black uppercase tracking-wider pt-1.5 ${isBrown ? 'text-amber-800' : 'text-blue-700'}`}>
                  <FiTarget size={14} />
                  <span>4. Our Mission</span>
                </div>
                <p className={`text-xs sm:text-sm leading-relaxed ${isBrown ? 'text-[#4f3824]' : 'text-slate-600'}`}>
                  To make digital connectivity more accessible through affordable data purchasing,
                  reliable transaction processing, convenient digital payments, a professional user
                  experience, and continuous innovation.
                </p>
              </div>

              <div
                className={`border rounded-2xl p-4 space-y-2 ${
                  isBrown ? 'bg-[#f5eee6] border-[#d6c3ab]' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className={`flex items-center gap-2 text-xs font-black uppercase tracking-wider ${isBrown ? 'text-amber-800' : 'text-blue-700'}`}>
                  <FiCode size={14} />
                  <span>5. Technology &amp; Development</span>
                </div>
                <p className={`text-xs sm:text-sm leading-relaxed ${isBrown ? 'text-[#4f3824]' : 'text-slate-600'}`}>
                  Built on scalable modern architecture spanning responsive UI, secure backend systems,
                  API-driven delivery, automated transaction management, digital payments, blockchain
                  integration, database management, performance optimization, and security engineering.
                </p>

                <div className={`text-xs font-black uppercase tracking-wider pt-1.5 ${isBrown ? 'text-amber-800' : 'text-blue-700'}`}>
                  6. Platform Commitment
                </div>
                <p className={`text-xs sm:text-sm leading-relaxed ${isBrown ? 'text-[#4f3824]' : 'text-slate-600'}`}>
                  Committed to straightforward, transparent, and efficient mobile data purchasing
                  with continuous reliability, usability, and solution improvements.
                </p>
              </div>
            </div>

            <div
              className={`border rounded-2xl p-4 ${
                isBrown
                  ? 'bg-[#e8dccb] border-[#cfb99d]'
                  : 'bg-blue-50/70 border-blue-200'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <p className={`text-xs italic ${isBrown ? 'text-[#5b412a]' : 'text-slate-600'}`}>
                  Building innovative digital solutions for a connected future.
                </p>

                <div className={`text-xs sm:text-right space-y-0.5 ${isBrown ? 'text-[#5b412a]' : 'text-slate-600'}`}>
                  <p className={`font-bold ${isBrown ? 'text-[#2b1c10]' : 'text-slate-900'}`}>
                    {brandName} &mdash; Your Connectivity, Our Technology.
                  </p>
                  <p>&copy; 2026 {brandName}. All Rights Reserved.</p>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}

function ProtectedRoute({ children }) {
  const { isAuthenticated, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center font-sans">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 border-4 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Syncing Vending Session...
          </p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return children;
}

export default function App() {
  const { user } = useAuth();
  const [theme, setTheme] = useState(readSavedTheme);

  const handleThemeChange = useCallback((nextTheme) => {
    setTheme(writeSavedTheme(nextTheme));
  }, []);

  useEffect(() => {
    const onThemeSync = (event) => {
      setTheme(normalizeTheme(event?.detail?.theme ?? readSavedTheme()));
    };
    window.addEventListener(THEME_CHANGE_EVENT, onThemeSync);
    return () => window.removeEventListener(THEME_CHANGE_EVENT, onThemeSync);
  }, []);

  const isBrown = theme === 'brown';

  return (
    <div
      className={`min-h-screen flex flex-col transition-colors duration-200 ${
        isBrown ? 'bg-[#f5eee6] text-[#3b2818]' : 'bg-white text-slate-900'
      }`}
    >
      <Navbar theme={theme} onThemeChange={handleThemeChange} />
      <GlobalCompanyBanner theme={theme} user={user} />
      <div className="flex-1">
        <Routes>
          <Route path="/login" element={<AuthPage />} />
          <Route
            path="/vending"
            element={
              <ProtectedRoute>
                <UserVendingHub />
              </ProtectedRoute>
            }
          />
          <Route
            path="/vending-team"
            element={
              <ProtectedRoute>
                <VendingTeam />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/vending" replace />} />
        </Routes>
      </div>
    </div>
  );
}
