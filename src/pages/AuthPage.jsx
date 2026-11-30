import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { GoogleLogin } from '@react-oauth/google';
import { FiMail, FiLock, FiUser, FiPhone, FiSmartphone, FiShield } from 'react-icons/fi';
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
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const isPinOnlyMode =
    mode === 'register' && !String(email || '').trim() && Boolean(String(phone || '').trim());
  const maxSecretLength = isPinOnlyMode ? 4 : 8;

  const handleSecretChange = (rawValue) => {
    let nextValue = String(rawValue || '');
    if (isPinOnlyMode) {
      nextValue = nextValue.replace(/\D+/g, '').slice(0, 4);
    } else {
      nextValue = nextValue.slice(0, 8);
    }
    setPassword(nextValue);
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

  const handleEmailSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    const cleanPhone = normalizePhone(phone);
    const rawEmail = String(email || '').trim().toLowerCase();
    const cleanPassword = String(password || '');
    const cleanFullName = String(fullName || '').trim();

    if (!cleanPassword) {
      setErrorMsg('Enter a password or 4-digit PIN.');
      return;
    }

    if (mode === 'register') {
      if (!rawEmail && (!cleanPhone || cleanPhone.length < 7)) {
        setErrorMsg('Enter an email address or a valid phone number.');
        return;
      }
      if (rawEmail && !rawEmail.includes('@')) {
        setErrorMsg('Enter a valid email address or leave it blank.');
        return;
      }
      if (!rawEmail && cleanPhone) {
        if (!/^\d{4}$/.test(cleanPassword)) {
          setErrorMsg('Exactly 4-digit PIN is required when signing up with phone number.');
          return;
        }
      } else if (cleanPassword.length !== 8) {
        setErrorMsg('Password must be exactly 8 characters.');
        return;
      }
    } else if (!rawEmail && (!cleanPhone || cleanPhone.length < 7)) {
      setErrorMsg('Enter your email address or phone number.');
      return;
    }

    const effectiveEmail =
      rawEmail || (cleanPhone ? `${cleanPhone}@phone.wiredan.local` : '');

    setSubmitting(true);
    try {
      const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const isPhoneOnlyRegistration = mode === 'register' && !rawEmail && Boolean(cleanPhone);

      const bodyPayload =
        mode === 'register'
          ? isPhoneOnlyRegistration
            ? {
                phone: cleanPhone,
                pin: /^\d{4}$/.test(cleanPassword) ? cleanPassword : undefined,
                password: cleanPassword,
                full_name: cleanFullName,
              }
            : {
                email: effectiveEmail,
                password: cleanPassword,
                full_name: cleanFullName,
                phone: cleanPhone,
              }
          : rawEmail
            ? {
                email: rawEmail,
                password: cleanPassword,
              }
            : {
                phone: cleanPhone,
                pin: cleanPassword,
                password: cleanPassword,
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

  const handleGoogleSuccess = async (credentialResponse) => {
    setErrorMsg('');
    const idToken = credentialResponse?.credential;
    if (!idToken) {
      setErrorMsg('Google sign-in did not return a credential.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ credential: idToken }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setErrorMsg(data?.error || data?.message || 'Google sign-in failed.');
        return;
      }

      const finalUser = await ensureVirtualAccountOnUser(data.user || data, data.token, {
        virtualAccount: data.virtualAccount,
      });

      login(finalUser, data.token);
      navigate('/vending', { replace: true });
    } catch {
      setErrorMsg('Network error during Google sign-in.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-white text-slate-900 flex items-center justify-center p-4 sm:p-6 font-sans">
      <div className="w-full max-w-md bg-white border border-slate-200/90 rounded-3xl p-6 sm:p-8 shadow-[0_20px_50px_-15px_rgba(15,23,42,0.08)] space-y-6">
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-amber-50 border border-amber-200/80 text-amber-700 text-[11px] font-black uppercase tracking-wider">
            <FiSmartphone size={13} /> Universal Vending &amp; Voucher Hub
          </div>
          <h1 className="text-2xl font-black tracking-tight text-slate-900 pt-0.5">
            {mode === 'login' ? 'Sign In to Vending Hub' : 'Create Vending Account'}
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            {mode === 'login'
              ? 'Sign in with Email or Phone Number, or continue with Google OAuth.'
              : 'Sign up with Phone (4-digit PIN) or Email (8-char password, email optional) or Google OAuth.'}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-1 p-1.5 rounded-2xl bg-slate-100/90 border border-slate-200/80">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setErrorMsg('');
            }}
            className={`py-2.5 text-xs font-black uppercase tracking-wider rounded-xl transition-all cursor-pointer ${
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
            className={`py-2.5 text-xs font-black uppercase tracking-wider rounded-xl transition-all cursor-pointer ${
              mode === 'register'
                ? 'bg-amber-500 text-slate-950 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Sign Up
          </button>
        </div>

        {errorMsg && (
          <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-start gap-2.5">
            <span className="mt-0.5 shrink-0 font-black">!</span>
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleEmailSubmit} className="space-y-4">
          {mode === 'register' && (
            <>
              <div>
                <label className="block text-[10px] font-black uppercase tracking-wider text-slate-600 mb-1.5">
                  Full Name <span className="font-normal text-slate-400">(Optional)</span>
                </label>
                <div className="relative">
                  <FiUser className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type="text"
                    placeholder="e.g. Murtala Maaruf"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full bg-white border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 rounded-xl pl-10 pr-3.5 py-3 text-xs outline-none transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase tracking-wider text-slate-600 mb-1.5">
                  Phone Number
                </label>
                <div className="relative">
                  <FiPhone className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type="tel"
                    placeholder="08012345678"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full bg-white border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 rounded-xl pl-10 pr-3.5 py-3 text-xs outline-none transition-all"
                  />
                </div>
              </div>
            </>
          )}

          <div>
            <label className="block text-[10px] font-black uppercase tracking-wider text-slate-600 mb-1.5">
              Email Address{' '}
              <span className="font-normal text-slate-400">
                {mode === 'register' ? '(Optional)' : '(or Phone)'}
              </span>
            </label>
            <div className="relative">
              <FiMail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
              <input
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-white border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 rounded-xl pl-10 pr-3.5 py-3 text-xs outline-none transition-all"
              />
            </div>
          </div>

          {mode === 'login' && !String(email || '').trim() && (
            <div>
              <label className="block text-[10px] font-black uppercase tracking-wider text-slate-600 mb-1.5">
                Phone Number <span className="font-normal text-slate-400">(if not using Email)</span>
              </label>
              <div className="relative">
                <FiPhone className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                <input
                  type="tel"
                  placeholder="08012345678"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full bg-white border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 rounded-xl pl-10 pr-3.5 py-3 text-xs outline-none transition-all"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-[10px] font-black uppercase tracking-wider text-slate-600 mb-1.5">
              {isPinOnlyMode ? '4-Digit PIN' : 'Password'}
            </label>
            <div className="relative">
              <FiLock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
              <input
                type="password"
                required
                inputMode={isPinOnlyMode ? 'numeric' : undefined}
                maxLength={maxSecretLength}
                placeholder={isPinOnlyMode ? '••••' : '••••••••'}
                value={password}
                onChange={(e) => handleSecretChange(e.target.value)}
                className="w-full bg-white border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 rounded-xl pl-10 pr-3.5 py-3 text-xs outline-none transition-all"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 disabled:opacity-60 text-slate-950 font-black text-xs uppercase tracking-wider py-3.5 rounded-xl transition-all cursor-pointer shadow-sm"
          >
            {submitting
              ? 'Processing...'
              : mode === 'login'
                ? 'Sign In'
                : 'Create Account'}
          </button>
        </form>

        <div className="relative py-0.5 flex items-center justify-center">
          <div className="border-t border-slate-200 w-full" />
          <span className="bg-white px-3.5 text-[10px] font-black uppercase tracking-widest text-slate-400">
            Or
          </span>
          <div className="border-t border-slate-200 w-full" />
        </div>

        <div className="flex justify-center">
          <GoogleLogin
            onSuccess={handleGoogleSuccess}
            onError={() => setErrorMsg('Google OAuth popup was closed or failed.')}
            theme="outline"
            shape="pill"
            text={mode === 'login' ? 'signin_with' : 'signup_with'}
          />
        </div>

        <div className="pt-3 border-t border-slate-100 flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
          <FiShield className="text-emerald-600 shrink-0" size={13} />
          <span>Protected wallet &amp; automated virtual account provisioning</span>
        </div>
      </div>
    </div>
  );
}
