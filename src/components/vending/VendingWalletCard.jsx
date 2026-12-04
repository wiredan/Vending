import React, { useState, useEffect, useRef } from 'react';
import { FiCreditCard, FiCopy, FiCheck } from 'react-icons/fi';

function formatFullBalance(val) {
    const num = Number(val);
    if (!Number.isFinite(num)) return '0';
    const hasDecimals = Math.abs(num % 1) > 0;
    return num.toLocaleString(undefined, {
        minimumFractionDigits: hasDecimals ? 2 : 0,
        maximumFractionDigits: 2,
    });
}

export default function VendingWalletCard({
    cardBg,
    innerCardBg,
    textSub,
    isWhite,
    walletBalance,
    virtualAccount,
    onOpenModal
}) {
    const [copiedAccount, setCopiedAccount] = useState(false);
    const copyTimerRef = useRef(null);

    useEffect(() => {
        return () => {
            if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
        };
    }, []);

    const resolvedAccountNumber = String(
        virtualAccount?.accountNumber || virtualAccount?.account_number || ''
    ).trim();

    const copyAccount = () => {
        if (!resolvedAccountNumber) return;
        navigator.clipboard?.writeText(resolvedAccountNumber).catch(() => {});
        setCopiedAccount(true);
        if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
        copyTimerRef.current = setTimeout(() => setCopiedAccount(false), 2000);
    };

    const rawBal = Number(walletBalance);
    const displayBalance = Number.isFinite(rawBal) ? rawBal : 0;
    const holderName = virtualAccount?.accountHolderName || virtualAccount?.accountName || virtualAccount?.account_name || '';
    const bankName = virtualAccount?.bankName || virtualAccount?.bank_name || 'Paystack-Titan';

    return (
        <div className={`${cardBg} border rounded-3xl p-5 flex flex-col justify-between shadow-xl space-y-5`}>
            <div>
                <div className="flex items-center justify-between mb-1">
                    <span className={`text-[10px] font-bold uppercase tracking-wider ${textSub}`}>Vending Fiat Wallet</span>
                    <FiCreditCard className="text-amber-500" />
                </div>
                <div className="text-2xl font-black text-emerald-500 font-mono tabular-nums">
                    ₦{formatFullBalance(displayBalance)}
                </div>
            </div>

            {resolvedAccountNumber ? (
                <div className={`p-3.5 ${innerCardBg} border border-amber-500/20 rounded-2xl space-y-2`}>
                    <span className="text-[10px] font-bold uppercase text-amber-500 block">Dedicated Funding Account</span>
                    <div className="flex items-center justify-between">
                        <span className="font-mono text-base font-black">{resolvedAccountNumber}</span>
                        <button
                            type="button"
                            onClick={copyAccount}
                            className="p-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-500 rounded-lg cursor-pointer"
                        >
                            {copiedAccount ? <FiCheck size={14} /> : <FiCopy size={14} />}
                        </button>
                    </div>
                    <div className={`text-[11px] ${textSub}`}>{bankName}</div>
                    {holderName && (
                        <div className={`text-[10px] ${textSub} font-semibold truncate`}>{holderName}</div>
                    )}
                </div>
            ) : (
                <div className={`p-3.5 ${innerCardBg} border rounded-2xl text-center space-y-2`}>
                    <p className={`text-[11px] ${textSub}`}>Generate an instant virtual bank account to fund your wallet.</p>
                    <button
                        type="button"
                        onClick={onOpenModal}
                        className="w-full py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase rounded-xl cursor-pointer transition-all"
                    >
                        Generate Account Number
                    </button>
                </div>
            )}

            <div className={`pt-3 border-t ${isWhite ? 'border-slate-200' : 'border-slate-800/80'}`}>
                <span className={`text-[10px] ${textSub} block`}>Transfer to your account to auto-credit wallet.</span>
            </div>
        </div>
    );
}
