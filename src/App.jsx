import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { FiShield, FiPhoneCall, FiMapPin, FiUserCheck } from 'react-icons/fi';
import { useAuth } from './context/AuthContext';
import AuthPage from './pages/AuthPage';
import UserVendingHub from './components/vending/UserVendingHub';
import VendingTeam from './pages/VendingTeam';

function GlobalCompanyBanner({
  companyName = 'Wiredan Ventures',
  ownerName = 'Murtala Ma’aruf',
  supportPhone = '08012345678',
  location = 'Nigeria',
}) {
  return (
    <header className="w-full bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 text-white border-b-2 border-amber-500 px-4 py-4 shadow-md">
      <div className="max-w-5xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="text-lg sm:text-2xl font-black tracking-tight text-amber-400">
              {companyName}
            </span>
            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 text-xs font-extrabold uppercase tracking-wider">
              <FiShield size={13} /> Verified Operator
            </span>
          </div>

          <div className="flex items-center gap-2 text-sm sm:text-base font-bold text-slate-100">
            <FiUserCheck className="text-amber-400 shrink-0" size={16} />
            <span>Owner: {ownerName}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs sm:text-sm font-extrabold">
          <a
            href={`tel:${supportPhone}`}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors"
          >
            <FiPhoneCall size={15} />
            <span>{supportPhone}</span>
          </a>
          <span className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-800/95 border border-slate-700 text-slate-100">
            <FiMapPin className="text-amber-400 shrink-0" size={15} />
            <span>{location}</span>
          </span>
        </div>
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
