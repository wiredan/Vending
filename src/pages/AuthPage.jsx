import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FiLock, FiUser, FiPhone, FiSmartphone, FiShield } from 'react-icons/fi';
import { useAuth } from '../context/AuthContext';

function normalizePhone(rawPhone) {
  const digits = String(rawPhone || '').replace(/\D+/g, '');
  if (!digits) return '';
  if (digits.startsWith('234') && digits.length >= 13) {
    return `0${digits.slice(3, 13)}`;
  }
  return digits;
}

export default function AuthPage() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handlePinChange = (rawValue) => {
    const digitsOnly = String(rawValue || '').replace(/\D+/g, '').slice(0, 4);
    setPassword(digitsOnly);
  };

  const handlePinKeyDown = (e) => {
    if (['e', 'E', '+', '-', '.'].includes(e.key)) {
      e.preventDefault();
    }
  };

  const ensureVirtualAccountOnUser = async (rawUser, token, fallback = {}) => {
    const baseUser = rawUser && typeof rawUser === 'object' ? { ...rawUser } : {};
    let virtualAccount = baseUser.virtualAccount || fallback.virtualAccount || null;

    if (!virtualAccount?.accountNumber) {
      const uid = baseUser.uuid || baseUser.id || '';
      const userEmail = baseUser.email || fallback.email || '';
      const userPhone = baseUser.phone || fallback.phone || '';
      const userFullName = baseUser.full_name || baseUser.fullName || fallback.fullName || '';

      try {
        const res = await fetch('/api/wallet/create-virtual-account', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...(uid ? { 'X-User-Id': String(uid) } : {}),
          },
          credentials: 'include',
          body: JSON.stringify({
            userId: uid,
            email: userEmail,
            phone: userPhone,
            fullName: userFullName,
          }),
        });
        const vaData = await res.json().catch(() => null);
        if (res.ok && vaData?.success && vaData?.accountNumber) {
          virtualAccount = {
            accountNumber: vaData.accountNumber,
            bankName: vaData.bankName || 'Wiredan-Vault',
            accountName: vaData.accountName || userFullName || userEmail || userPhone || 'Wiredan User',
            accountHolderName:
              vaData.accountHolderName ||
              vaData.accountName ||
              userFullName ||
              userEmail ||
              userPhone ||
              'Wiredan User',
          };
        }
      } catch {}
    }

    if (virtualAccount?.accountNumber) {
      return {
        ...baseUser,
        virtualAccount,
        virtual_account_number: baseUser.virtual_account_number || virtualAccount.accountNumber,
        virtual_bank_name: baseUser.virtual_bank_name || virtualAccount.bankName,
        virtual_account_name: baseUser.virtual_account_name || virtualAccount.accountName,
      };
    }

    return baseUser;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    const cleanPhone = normalizePhone(phone);
    const cleanPin = String(password || '').replace(/\D+/g, '').slice(0, 4);
    const cleanFullName = String(fullName || '').trim();

    if (!cleanPhone || cleanPhone.length < 7) {
      setErrorMsg('Enter a valid phone number.');
      return;
    }

    if (!/^\d{4}$/.test(cleanPin)) {
      setErrorMsg('Enter your 4-digit numeric PIN.');
      return;
    }

    const effectiveEmail = `${cleanPhone}@phone.wiredan.local`;

    setSubmitting(true);
    try {
      const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/login';

      const bodyPayload =
        mode === 'register'
          ? {
              phone: cleanPhone,
              pin: cleanPin,
              password: cleanPin,
              full_name: cleanFullName,
            }
          : {
              phone: cleanPhone,
              pin: cleanPin,
              password: cleanPin,
            };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(bodyPayload),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setErrorMsg(data?.error || data?.message || 'Authentication failed.');
        return;
      }

      const finalUser =
        mode === 'register'
          ? await ensureVirtualAccountOnUser(data.user || data, data.token, {
              email: effectiveEmail,
              phone: cleanPhone,
              fullName: cleanFullName,
              virtualAccount: data.virtualAccount,
            })
          : {
              ...(data.user || data),
              ...(data.virtualAccount ? { virtualAccount: data.virtualAccount } : {}),
            };

      login(finalUser, data.token);
      navigate('/vending', { replace: true });
    } catch {
      setErrorMsg('Network error while authenticating.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-white text-slate-900 flex items-center justify-center p-4 sm:p-6 font-sans">
      <div className="w-full max-w-md bg-white border border-slate-200/90 rounded-3xl p-6 sm:p-8 shadow-[0_20px_50px_-15px_rgba(15,23,42,0.08)] space-y-6">
        <div className="text-center space-y-2.5">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-50 border border-amber-200/80 text-amber-700 text-xs font-black uppercase tracking-wider">
            <FiSmartphone size={15} /> Universal Vending &amp; Voucher Hub
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 pt-1">
            {mode === 'login' ? 'Sign In to Vending Hub' : 'Create Vending Account'}
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            {mode === 'login'
              ? 'Sign in with your Phone Number and 4-digit PIN.'
              : 'Sign up with your Phone Number and a 4-digit PIN.'}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-1.5 p-1.5 rounded-2xl bg-slate-100/90 border border-slate-200/80">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setErrorMsg('');
            }}
            className={`py-3 text-sm font-black uppercase tracking-wider rounded-xl transition-all cursor-pointer ${
              mode === 'login'
                ? 'bg-amber-500 text-slate-950 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Login
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setErrorMsg('');
            }}
            className={`py-3 text-sm font-black uppercase tracking-wider rounded-xl transition-all cursor-pointer ${
              mode === 'register'
                ? 'bg-amber-500 text-slate-950 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Sign Up
          </button>
        </div>

        {errorMsg && (
          <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-semibold flex items-start gap-2.5">
            <span className="mt-0.5 shrink-0 font-black">!</span>
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          {mode === 'register' && (
            <div>
              <label className="block text-xs font-black uppercase tracking-wider text-slate-700 mb-2">
                Full Name <span className="font-normal text-slate-400">(Optional)</span>
              </label>
              <div className="relative">
                <FiUser className="w-5 h-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="e.g. Murtala Maaruf"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full min-h-[52px] bg-white border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 rounded-xl pl-12 pr-4 py-3.5 text-base outline-none transition-all"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-black uppercase tracking-wider text-slate-700 mb-2">
              Phone Number
            </label>
            <div className="relative">
              <FiPhone className="w-5 h-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                type="tel"
                required
                inputMode="tel"
                placeholder="08012345678"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full min-h-[52px] bg-white border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 rounded-xl pl-12 pr-4 py-3.5 text-base font-medium outline-none transition-all"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-black uppercase tracking-wider text-slate-700 mb-2">
              4-Digit PIN
            </label>
            <div className="relative">
              <FiLock className="w-5 h-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                inputMode="numeric"
                pattern="[0-9]{4}"
                maxLength={4}
                autoComplete="one-time-code"
                placeholder="••••"
                value={password}
                onChange={(e) => handlePinChange(e.target.value)}
                onKeyDown={handlePinKeyDown}
                className="w-full min-h-[54px] bg-white border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 rounded-xl pl-12 pr-4 py-3.5 text-lg font-bold tracking-[0.35em] outline-none transition-all"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[54px] bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 disabled:opacity-60 text-slate-950 font-black text-sm uppercase tracking-wider py-4 rounded-xl transition-all cursor-pointer shadow-sm"
          >
            {submitting
              ? 'Processing...'
              : mode === 'login'
                ? 'Sign In'
                : 'Create Account'}
          </button>
        </form>

        <div className="pt-3 border-t border-slate-100 flex items-center justify-center gap-2 text-xs text-slate-500">
          <FiShield className="text-emerald-600 shrink-0" size={15} />
          <span>Protected wallet &amp; automated virtual account provisioning</span>
        </div>
      </div>
    </div>
  );
}
