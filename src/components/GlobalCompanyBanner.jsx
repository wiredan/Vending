import React from 'react';
import { FiShield, FiPhoneCall, FiMapPin, FiUserCheck } from 'react-icons/fi';

export default function GlobalCompanyBanner({
  companyName = 'Wiredan Ventures',
  ownerName = 'Murtala Maaruf',
  supportPhone = '08012345678',
  location = 'Nigeria',
}) {
  return (
    <div className="w-full bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white border-b-2 border-amber-500 px-4 py-3.5 shadow-sm">
      <div className="max-w-4xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-base sm:text-lg font-black tracking-tight text-amber-400">
              {companyName}
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-[11px] font-bold uppercase tracking-wider">
              <FiShield size={11} /> Verified Merchant
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-200">
            <FiUserCheck className="text-amber-400 shrink-0" size={14} />
            <span>Owner: {ownerName}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
          <a
            href={`tel:${supportPhone}`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors"
          >
            <FiPhoneCall size={13} />
            <span>{supportPhone}</span>
          </a>
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-slate-200">
            <FiMapPin className="text-amber-400" size={13} />
            <span>{location}</span>
          </span>
        </div>
      </div>
    </div>
  );
}
