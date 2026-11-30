import React from 'react';
import { FiShield } from 'react-icons/fi';

export default function VendingModalKYC({
    showModal,
    onClose,
    isWhite,
    textSub,
    tabContainerBg,
    idType,
    setIdType,
    handleGenerateVirtualAccount
}) {
    if (!showModal) return null;

    const selectedMode = idType === 'instant' || idType === 'nin' ? 'instant' : 'standard';

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
            <div className={`${isWhite ? 'bg-white border-slate-200 text-slate-900' : 'bg-slate-900 border-slate-800 text-white'} border rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4`}>
                <div className="flex items-center justify-between">
                    <h3 className="text-sm font-black uppercase text-amber-500 flex items-center gap-2">
                        <FiShield /> Instant Virtual Account
                    </h3>
                    <button type="button" onClick={onClose} className={`${textSub} text-xs font-bold cursor-pointer`}>
                        ✕
                    </button>
                </div>
                <p className={`text-xs ${textSub}`}>
                    Generate your Naira funding account number automatically—no BVN, NIN, phone, or name required.
                </p>
                <form onSubmit={handleGenerateVirtualAccount} className="space-y-3">
                    {setIdType && (
                        <div className={`grid grid-cols-2 gap-2 p-1 ${tabContainerBg} rounded-xl border`}>
                            <button
                                type="button"
                                onClick={() => setIdType('standard')}
                                className={`py-1.5 text-[11px] font-black uppercase rounded-lg cursor-pointer ${
                                    selectedMode === 'standard' ? 'bg-amber-500 text-slate-950' : textSub
                                }`}
                            >
                                Standard
                            </button>
                            <button
                                type="button"
                                onClick={() => setIdType('instant')}
                                className={`py-1.5 text-[11px] font-black uppercase rounded-lg cursor-pointer ${
                                    selectedMode === 'instant' ? 'bg-amber-500 text-slate-950' : textSub
                                }`}
                            >
                                Instant Vault
                            </button>
                        </div>
                    )}
                    <button
                        type="submit"
                        className="w-full py-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase rounded-xl cursor-pointer"
                    >
                        Generate Virtual Account
                    </button>
                </form>
            </div>
        </div>
    );
}
