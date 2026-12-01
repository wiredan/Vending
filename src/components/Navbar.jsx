import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { FiSun, FiCoffee, FiLogOut, FiShield } from 'react-icons/fi';
import { useAuth } from '../context/AuthContext';

export const THEME_STORAGE_KEY = 'datapurchase_theme';
export const THEME_CHANGE_EVENT = 'datapurchase:theme-change';

export function normalizeTheme(value) {
  return value === 'brown' ? 'brown' : 'white';
}

export function readSavedTheme() {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    return normalizeTheme(raw);
  } catch {
    return 'white';
  }
}

export function writeSavedTheme(nextTheme) {
  const normalized = normalizeTheme(nextTheme);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, normalized);
  } catch {}
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(THEME_CHANGE_EVENT, { detail: { theme: normalized } })
    );
  }
  return normalized;
}

export default function Navbar({ theme: controlledTheme, onThemeChange }) {
  const [internalTheme, setInternalTheme] = useState(readSavedTheme);
  const { isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();

  const activeTheme = normalizeTheme(
    controlledTheme !== undefined ? controlledTheme : internalTheme
  );
  const isBrown = activeTheme === 'brown';

  useEffect(() => {
    const handleExternalChange = (event) => {
      const next = normalizeTheme(event?.detail?.theme ?? readSavedTheme());
      setInternalTheme(next);
    };
    const handleStorage = (event) => {
      if (event.key === THEME_STORAGE_KEY) {
        setInternalTheme(normalizeTheme(event.newValue));
      }
    };
    window.addEventListener(THEME_CHANGE_EVENT, handleExternalChange);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(THEME_CHANGE_EVENT, handleExternalChange);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const handleToggleTheme = useCallback(() => {
    const next = isBrown ? 'white' : 'brown';
    setInternalTheme(next);
    writeSavedTheme(next);
    if (typeof onThemeChange === 'function') {
      onThemeChange(next);
    }
  }, [isBrown, onThemeChange]);

  const handleLogout = useCallback(() => {
    logout();
    navigate('/login', { replace: true });
  }, [logout, navigate]);

  return (
    <nav
      aria-label="Primary Navigation"
      className={`w-full border-b transition-colors duration-200 ${
        isBrown
          ? 'bg-[#efe6dc]/95 border-[#d6c3ad] text-[#3b2818]'
          : 'bg-white/95 border-slate-200/90 text-slate-900'
      } backdrop-blur-md sticky top-0 z-40`}
    >
      <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
        <Link
          to="/vending"
          className="flex items-center gap-2 min-w-0 group"
        >
          <span className="text-sm sm:text-base font-black tracking-tight text-amber-600 group-hover:text-amber-500 transition-colors truncate">
            DATAPURCHASE.UK
          </span>
          <span
            className={`hidden sm:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider border ${
              isBrown
                ? 'bg-[#e4d5c3] border-[#cbb295] text-[#5c3d24]'
                : 'bg-amber-50 border-amber-200/80 text-amber-800'
            }`}
          >
            <FiShield size={11} /> Instant Data
          </span>
        </Link>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleToggleTheme}
            aria-label={isBrown ? 'Switch to White Theme' : 'Switch to Light Brown Theme'}
            title={isBrown ? 'Switch to White Theme' : 'Switch to Light Brown Theme'}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold border transition-all cursor-pointer ${
              isBrown
                ? 'bg-[#fffaf4] border-[#c8ae8e] text-[#4a321f] hover:bg-[#f7ede0] shadow-2xs'
                : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-amber-50/60 hover:border-amber-300 shadow-2xs'
            }`}
          >
            {isBrown ? (
              <>
                <FiSun size={14} className="text-amber-600" />
                <span>White</span>
              </>
            ) : (
              <>
                <FiCoffee size={14} className="text-[#8b5a2b]" />
                <span>Light Brown</span>
              </>
            )}
          </button>

          {isAuthenticated && (
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Logout"
              title="Logout"
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold border transition-all cursor-pointer ${
                isBrown
                  ? 'bg-[#fffaf4] border-[#c8ae8e] text-[#6b2d26] hover:bg-rose-50 hover:border-rose-300 hover:text-rose-700'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-600'
              }`}
            >
              <FiLogOut size={14} />
              <span>Logout</span>
            </button>
          )}
        </div>
      </div>
    </nav>
  );
}
