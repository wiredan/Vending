import React, { useState } from 'react';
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
} from 'react-icons/fi';
import { useAuth } from './context/AuthContext';
import AuthPage from './pages/AuthPage';
import UserVendingHub from './components/vending/UserVendingHub';
import VendingTeam from './pages/VendingTeam';

function GlobalCompanyBanner() {
  const [expanded, setExpanded] = useState(false);

  return (
    <header className="w-full bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 text-white border-b-2 border-amber-500 shadow-md">
      <div className="max-w-5xl mx-auto px-4 py-4">
        {/* Top Bar (Always Visible) */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="text-xl sm:text-2xl font-black tracking-tight text-amber-400">
                DATAPURCHASE.UK
              </span>
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 text-xs font-extrabold uppercase tracking-wider">
                <FiShield size={13} /> Verified Platform
              </span>
            </div>

            <p className="text-xs sm:text-sm font-semibold text-slate-300">
              Next-Generation Digital Data Marketplace &bull; Smart. Secure. Seamless.
            </p>

            <div className="flex items-center gap-2 text-sm sm:text-base font-bold text-slate-100 pt-0.5">
              <FiUserCheck className="text-amber-400 shrink-0" size={16} />
              <span>Developed by Murtala Gada Garatu</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <a
              href="https://datapurchase.uk"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-800/95 border border-slate-700 text-slate-100 hover:border-amber-500/60 text-xs sm:text-sm font-bold transition-colors"
            >
              <FiGlobe className="text-amber-400 shrink-0" size={15} />
              <span>datapurchase.uk</span>
            </a>

            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              aria-expanded={expanded}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 text-slate-950 hover:bg-amber-400 text-xs sm:text-sm font-black uppercase tracking-wider transition-colors cursor-pointer"
            >
              <span>{expanded ? 'Hide Details' : 'Platform Details'}</span>
              {expanded ? <FiChevronUp size={16} /> : <FiChevronDown size={16} />}
            </button>
          </div>
        </div>

        {/* Expandable Full Details Panel */}
        {expanded && (
          <div className="mt-5 pt-5 border-t border-slate-800 space-y-5 text-slate-200">
            {/* About & Hero */}
            <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-2">
              <div className="text-xs font-black uppercase tracking-widest text-amber-400">
                About DATAPURCHASE.UK
              </div>
              <h2 className="text-base sm:text-lg font-black text-white">
                Buy Data. Stay Connected. Experience Digital Convenience.
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                DATAPURCHASE.UK is a modern, technology-driven digital platform designed to make
                purchasing mobile data bundles simple, fast, reliable, and accessible—combining
                intelligent automation, secure payment infrastructure, and blockchain-powered
                innovation.
              </p>
            </div>

            {/* Core Features Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 space-y-2">
                <div className="flex items-center gap-2 text-sm font-black text-amber-400">
                  <FiLayers size={16} />
                  <span>High-Quality Data &amp; Automation</span>
                </div>
                <ul className="space-y-1.5 text-xs sm:text-sm text-slate-300">
                  <li className="flex items-start gap-2">
                    <FiCheckCircle className="text-emerald-400 shrink-0 mt-0.5" size={14} />
                    <span>Multi-network data bundles with transparent pricing</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <FiCheckCircle className="text-emerald-400 shrink-0 mt-0.5" size={14} />
                    <span>Automated payment-to-purchase workflows &amp; instant status</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <FiCheckCircle className="text-emerald-400 shrink-0 mt-0.5" size={14} />
                    <span>Real-time wallet updates &amp; digital transaction history</span>
                  </li>
                </ul>
              </div>

              <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 space-y-2">
                <div className="flex items-center gap-2 text-sm font-black text-amber-400">
                  <FiCpu size={16} />
                  <span>Blockchain &amp; Payment Infrastructure</span>
                </div>
                <ul className="space-y-1.5 text-xs sm:text-sm text-slate-300">
                  <li className="flex items-start gap-2">
                    <FiCheckCircle className="text-emerald-400 shrink-0 mt-0.5" size={14} />
                    <span>Secure online payment integration &amp; automated verification</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <FiCheckCircle className="text-emerald-400 shrink-0 mt-0.5" size={14} />
                    <span>Blockchain-ready transaction references &amp; auditability</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <FiCheckCircle className="text-emerald-400 shrink-0 mt-0.5" size={14} />
                    <span>Scalable API-driven delivery &amp; smart contract vision</span>
                  </li>
                </ul>
              </div>
            </div>

            {/* Vision & Official Credit Footer */}
            <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="space-y-1">
                <div className="text-[11px] font-black uppercase tracking-widest text-amber-400">
                  Official Development Credit
                </div>
                <p className="text-sm sm:text-base font-black text-white">
                  Murtala Gada Garatu &mdash; Founder &amp; Technology Developer
                </p>
                <p className="text-xs text-slate-400">
                  Website Development &bull; Blockchain Technology &bull; Digital Infrastructure
                </p>
              </div>
              <div className="text-xs text-slate-400 sm:text-right">
                <p className="font-bold text-slate-200">DATAPURCHASE.UK</p>
                <p>&copy; 2026 DATAPURCHASE.UK. All Rights Reserved.</p>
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
  return (
    <div className="min-h-screen flex flex-col bg-white text-slate-900">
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
          <Route path="*" element={<Navigate to="/vending" replace />} />
        </Routes>
      </div>
    </div>
  );
}
