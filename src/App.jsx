import React, { useState, useCallback } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import {
  FiShield,
  FiUserCheck,
  FiChevronDown,
  FiChevronUp,
  FiGlobe,
  FiCpu,
  FiLayers,
  FiCheckCircle,
  FiCompass,
  FiTarget,
  FiCode,
  FiAward,
  FiArrowUpRight,
} from 'react-icons/fi';
import { useAuth } from './context/AuthContext';
import Navbar, { readSavedTheme, writeSavedTheme } from './components/Navbar';
import AuthPage from './pages/AuthPage';
import UserVendingHub from './components/vending/UserVendingHub';
import VendingTeam from './pages/VendingTeam';
import AgentVending from './pages/AgentVending';

function GlobalCompanyBanner({
  brandName = 'DATAPURCHASE.UK',
  developerName = 'Murtala Gada Garatu',
  websiteUrl = 'https://datapurchase.uk',
  websiteLabel = 'datapurchase.uk',
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <header className="w-full bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 text-white border-b border-amber-500/50 shadow-[0_12px_40px_-12px_rgba(0,0,0,0.75)]">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 sm:py-5">
        {/* Always-Visible Flagship Header */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="text-xl sm:text-2xl font-black tracking-tight bg-gradient-to-r from-amber-300 via-amber-400 to-yellow-300 bg-clip-text text-transparent">
                {brandName}
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 text-[11px] font-extrabold uppercase tracking-wider shadow-2xs">
                <FiShield size={12} /> Digital Data Marketplace
              </span>
              <span className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-full bg-slate-800/90 border border-slate-700/80 text-slate-300 text-[11px] font-semibold">
                Instant Connectivity
              </span>
            </div>

            <p className="text-xs sm:text-sm font-medium text-slate-300 tracking-wide">
              Next-Generation Digital Data Marketplace &bull; Smart. Secure. Seamless. Instant Connectivity.
            </p>

            <div className="inline-flex items-center gap-2 pt-1 text-xs sm:text-sm font-bold text-slate-100">
              <span className="p-1.5 rounded-lg bg-amber-500/15 border border-amber-400/25 text-amber-400">
                <FiUserCheck size={14} />
              </span>
              <span>Developed by {developerName}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <a
              href={websiteUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-slate-900/95 border border-slate-700/90 text-slate-100 hover:border-amber-400/70 hover:bg-slate-800/90 text-xs sm:text-sm font-bold transition-all shadow-2xs"
            >
              <FiGlobe className="text-amber-400 shrink-0" size={15} />
              <span>{websiteLabel}</span>
              <FiArrowUpRight className="text-slate-400 shrink-0" size={14} />
            </a>

            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              aria-expanded={expanded}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-400 text-slate-950 hover:from-amber-300 hover:to-amber-400 text-xs sm:text-sm font-black uppercase tracking-wider transition-all shadow-sm cursor-pointer"
            >
              <span>{expanded ? 'Hide Details' : 'Full Details'}</span>
              {expanded ? <FiChevronUp size={16} /> : <FiChevronDown size={16} />}
            </button>
          </div>
        </div>

        {/* Expandable Full Details Section */}
        {expanded && (
          <div className="mt-5 pt-5 border-t border-slate-800/90 space-y-5 text-slate-200">
            <div className="bg-slate-900/85 backdrop-blur-md border border-slate-800/90 rounded-2xl p-4 sm:p-6 space-y-2.5 shadow-inner">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-black uppercase tracking-widest px-2.5 py-1 rounded-md bg-amber-500/10 border border-amber-500/25 text-amber-400">
                  1. About {brandName}
                </span>
                <span className="text-[11px] font-semibold text-slate-400">
                  Digital Services &bull; Data Bundle Marketplace &bull; Blockchain Technology
                </span>
              </div>

              <h2 className="text-base sm:text-xl font-black text-white tracking-tight">
                Buy Data. Stay Connected. Experience Digital Convenience.
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                {brandName} is a modern, technology-driven digital platform designed to make purchasing
                mobile data bundles simple, fast, reliable, and accessible. Our mission is to transform
                the digital data purchasing experience through advanced website technology, intelligent
                automation, secure payment infrastructure, and blockchain-powered innovation—for
                personal use, family members, businesses, and customers.
              </p>
              <p className="text-xs font-extrabold uppercase tracking-wider text-amber-400 pt-1">
                Fast &bull; Convenient &bull; Reliable &bull; Technology-Driven
              </p>
            </div>

            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-amber-400">
                <FiLayers size={15} />
                <span>2. Core Platform Features</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-slate-900/75 border border-slate-800/90 hover:border-slate-700/90 rounded-2xl p-4 sm:p-5 space-y-2.5 transition-colors">
                  <h3 className="text-sm font-black text-white">High-Quality Data Bundle Purchasing</h3>
                  <ul className="space-y-2 text-xs sm:text-sm text-slate-300">
                    <li className="flex items-start gap-2">
                      <FiCheckCircle className="text-emerald-400 shrink-0 mt-0.5" size={14} />
                      <span>Fast, convenient multi-network data bundle purchases across flexible plans</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <FiCheckCircle className="text-emerald-400 shrink-0 mt-0.5" size={14} />
                      <span>Transparent pricing, automated processing, and instant status updates</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <FiCheckCircle className="text-emerald-400 shrink-0 mt-0.5" size={14} />
                      <span>Clear digital transaction history and an intuitive interface</span>
                    </li>
                  </ul>
                </div>

                <div className="bg-slate-900/75 border border-slate-800/90 hover:border-slate-700/90 rounded-2xl p-4 sm:p-5 space-y-2.5 transition-colors">
                  <h3 className="text-sm font-black text-white">Advanced Payment Infrastructure</h3>
                  <ul className="space-y-2 text-xs sm:text-sm text-slate-300">
                    <li className="flex items-start gap-2">
                      <FiCheckCircle className="text-emerald-400 shrink-0 mt-0.5" size={14} />
                      <span>Secure online payment integration with automated verification</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <FiCheckCircle className="text-emerald-400 shrink-0 mt-0.5" size={14} />
                      <span>Real-time wallet balance updates and transaction reference tracking</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <FiCheckCircle className="text-emerald-400 shrink-0 mt-0.5" size={14} />
                      <span>Continuous payment status monitoring and reliable transaction records</span>
                    </li>
                  </ul>
                </div>

                <div className="bg-slate-900/75 border border-slate-800/90 hover:border-slate-700/90 rounded-2xl p-4 sm:p-5 space-y-2.5 transition-colors">
                  <h3 className="text-sm font-black text-white">Intelligent Automation</h3>
                  <ul className="space-y-2 text-xs sm:text-sm text-slate-300">
                    <li className="flex items-start gap-2">
                      <FiCheckCircle className="text-emerald-400 shrink-0 mt-0.5" size={14} />
                      <span>Automated data delivery processing and payment-to-purchase workflows</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <FiCheckCircle className="text-emerald-400 shrink-0 mt-0.5" size={14} />
                      <span>Real-time monitoring, confirmation notifications, and error handling</span>
                    </li>
                  </ul>
                </div>

                <div className="bg-slate-900/75 border border-slate-800/90 hover:border-slate-700/90 rounded-2xl p-4 sm:p-5 space-y-2.5 transition-colors">
                  <div className="flex items-center gap-2">
                    <FiCpu className="text-amber-400 shrink-0" size={15} />
                    <h3 className="text-sm font-black text-white">Blockchain Technology Integration</h3>
                  </div>
                  <ul className="space-y-2 text-xs sm:text-sm text-slate-300">
                    <li className="flex items-start gap-2">
                      <FiCheckCircle className="text-emerald-400 shrink-0 mt-0.5" size={14} />
                      <span>Transparent verification, blockchain references, and improved auditability</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <FiCheckCircle className="text-emerald-400 shrink-0 mt-0.5" size={14} />
                      <span>Digital payment, smart contract, and decentralized payment readiness</span>
                    </li>
                  </ul>
                  <p className="text-[11px] text-slate-400 pt-0.5">
                    Blockchain features depend on the networks and integrations implemented.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-slate-900/75 border border-slate-800/90 rounded-2xl p-4 sm:p-5 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-amber-400">
                  <FiCompass size={14} />
                  <span>3. Our Vision</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  To establish {brandName} as a trusted digital marketplace for mobile data services,
                  combining modern web technologies, secure financial infrastructure, automation, and
                  blockchain innovation.
                </p>

                <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-amber-400 pt-2">
                  <FiTarget size={14} />
                  <span>4. Our Mission</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  To make digital connectivity more accessible through affordable data purchasing,
                  reliable transaction processing, convenient digital payments, a professional user
                  experience, and continuous innovation.
                </p>
              </div>

              <div className="bg-slate-900/75 border border-slate-800/90 rounded-2xl p-4 sm:p-5 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-amber-400">
                  <FiCode size={14} />
                  <span>5. Technology &amp; Development</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  Built on scalable modern architecture spanning responsive UI, secure backend systems,
                  API-driven delivery, automated transaction management, digital payments, blockchain
                  integration, database management, performance optimization, and security engineering.
                </p>

                <div className="text-xs font-black uppercase tracking-wider text-amber-400 pt-2">
                  6. Platform Commitment
                </div>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  Committed to straightforward, transparent, and efficient mobile data purchasing
                  with continuous reliability, usability, and solution improvements.
                </p>
              </div>
            </div>

            <div className="bg-gradient-to-r from-slate-900 via-slate-900/95 to-amber-950/20 border border-amber-500/35 rounded-2xl p-4 sm:p-6">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest text-amber-400">
                    <FiAward size={13} /> Official Development Credit
                  </div>
                  <p className="text-sm sm:text-base font-black text-white">
                    Engineered &amp; Developed by {developerName}
                  </p>
                  <p className="text-xs text-slate-300">
                    Founder &amp; Technology Developer &bull; Website Development &bull; Blockchain
                    Technology &bull; Digital Infrastructure &bull; Software Engineering
                  </p>
                  <p className="text-xs italic text-slate-400">
                    Building innovative digital solutions for a connected future.
                  </p>
                </div>

                <div className="text-xs text-slate-400 sm:text-right space-y-0.5">
                  <p className="font-bold text-slate-200">{brandName} &mdash; Your Connectivity, Our Technology.</p>
                  <p>&copy; 2026 {brandName}. All Rights Reserved.</p>
                  <p>Developed by {developerName}.</p>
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
  const [theme, setTheme] = useState(readSavedTheme);

  const handleThemeChange = useCallback((nextTheme) => {
    setTheme(writeSavedTheme(nextTheme));
  }, []);

  const isBrown = theme === 'brown';

  return (
    <div
      className={`min-h-screen flex flex-col transition-colors duration-200 ${
        isBrown ? 'bg-[#f5eee6] text-[#3b2818]' : 'bg-white text-slate-900'
      }`}
    >
      <Navbar theme={theme} onThemeChange={handleThemeChange} />
      <GlobalCompanyBanner />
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
          <Route
            path="/agent-vending"
            element={
              <ProtectedRoute>
                <AgentVending />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/vending" replace />} />
        </Routes>
      </div>
    </div>
  );
}
