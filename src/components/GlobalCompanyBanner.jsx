import React, { useState } from 'react';
import {
  FiChevronDown,
  FiChevronUp,
  FiCpu,
  FiLayers,
  FiCheckCircle,
  FiCompass,
  FiTarget,
  FiCode,
  FiEdit3,
} from 'react-icons/fi';

export default function GlobalCompanyBanner({
  brandName = 'DATAPURCHASE.UK',
  websiteUrl = 'https://datapurchase.uk',
  websiteLabel = 'datapurchase.uk',
  canEditPdf = true,
  editPdfHref = '#edit-pdf',
  editPdfLabel = 'Edit PDF',
  onEditPdf,
}) {
  const [expanded, setExpanded] = useState(false);

  const handleEditClick = (event) => {
    if (typeof onEditPdf === 'function') {
      event.preventDefault();
      onEditPdf(event);
    }
  };

  return (
    <header
      data-website-url={websiteUrl}
      data-website-label={websiteLabel}
      className="relative w-full bg-white text-slate-900 border-b border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
    >
      {/* Top Flagship Accent Line */}
      <div className="h-[2px] w-full bg-gradient-to-r from-blue-600 via-indigo-500 to-amber-400" />

      <div className="relative max-w-5xl mx-auto px-4 sm:px-6 py-2">
        {/* Clean Right-Aligned Utility Action Bar */}
        <div className="flex items-center justify-end gap-2.5 sm:gap-3">
          {canEditPdf && (
            <a
              href={editPdfHref}
              onClick={handleEditClick}
              className="group inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-[11px] font-extrabold uppercase tracking-[0.06em] text-slate-800 bg-slate-50 hover:bg-blue-50/90 hover:text-blue-700 border border-slate-200/90 hover:border-blue-300/90 shadow-2xs transition-all duration-150 shrink-0 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            >
              <FiEdit3
                size={13}
                className="text-blue-600 transition-transform duration-150 group-hover:-translate-y-px"
              />
              <span>{editPdfLabel}</span>
            </a>
          )}

          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-[11px] font-extrabold uppercase tracking-[0.06em] transition-all duration-150 cursor-pointer shrink-0 ${
              expanded
                ? 'bg-slate-900 text-white hover:bg-slate-800 shadow-xs ring-1 ring-slate-900/10'
                : 'bg-gradient-to-b from-[#F5C418] to-[#EAB005] hover:from-[#FCD02B] hover:to-[#F0B90B] text-slate-950 shadow-xs ring-1 ring-amber-500/30'
            }`}
          >
            <span>{expanded ? 'Hide Details' : 'Full Details'}</span>
            {expanded ? <FiChevronUp size={14} /> : <FiChevronDown size={14} />}
          </button>
        </div>

        {/* Expandable Full Details Section */}
        {expanded && (
          <div className="mt-3.5 pt-4 border-t border-slate-200/90 space-y-4 text-slate-800">
            {/* Hero & About */}
            <div className="relative bg-gradient-to-br from-slate-50 via-white to-blue-50/40 border border-slate-200/90 rounded-2xl p-4 sm:p-5 space-y-2.5 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center text-[10px] font-extrabold uppercase tracking-[0.12em] px-2.5 py-1 rounded-lg bg-blue-600/8 border border-blue-200/90 text-blue-700">
                  1. About {brandName}
                </span>
                <span className="text-[11px] font-semibold text-slate-500">
                  Digital Services &bull; Data Bundle Marketplace &bull; Blockchain Technology
                </span>
              </div>

              <h2 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                Buy Data. Stay Connected. Experience Digital Convenience.
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                {brandName} is a modern, technology-driven digital platform designed to make purchasing
                mobile data bundles simple, fast, reliable, and accessible. Our mission is to transform
                the digital data purchasing experience through advanced website technology, intelligent
                automation, secure payment infrastructure, and blockchain-powered innovation—for
                personal use, family members, businesses, and customers.
              </p>
              <p className="text-[11px] font-extrabold uppercase tracking-[0.1em] text-blue-700 pt-0.5">
                Fast &bull; Convenient &bull; Reliable &bull; Technology-Driven
              </p>
            </div>

            {/* 2. Core Platform Features */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.12em] text-slate-800">
                <span className="w-6 h-6 rounded-lg bg-blue-50 border border-blue-200/80 text-blue-600 flex items-center justify-center">
                  <FiLayers size={13} />
                </span>
                <span>2. Core Platform Features</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div className="bg-white border border-slate-200/90 hover:border-blue-300/90 hover:shadow-xs rounded-2xl p-4 space-y-2.5 transition-all">
                  <h3 className="text-sm font-extrabold text-slate-900 tracking-tight">
                    High-Quality Data Bundle Purchasing
                  </h3>
                  <ul className="space-y-1.5 text-xs sm:text-sm text-slate-600">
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

                <div className="bg-white border border-slate-200/90 hover:border-blue-300/90 hover:shadow-xs rounded-2xl p-4 space-y-2.5 transition-all">
                  <h3 className="text-sm font-extrabold text-slate-900 tracking-tight">
                    Advanced Payment Infrastructure
                  </h3>
                  <ul className="space-y-1.5 text-xs sm:text-sm text-slate-600">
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

                <div className="bg-white border border-slate-200/90 hover:border-blue-300/90 hover:shadow-xs rounded-2xl p-4 space-y-2.5 transition-all">
                  <h3 className="text-sm font-extrabold text-slate-900 tracking-tight">
                    Intelligent Automation
                  </h3>
                  <ul className="space-y-1.5 text-xs sm:text-sm text-slate-600">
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

                <div className="bg-white border border-slate-200/90 hover:border-blue-300/90 hover:shadow-xs rounded-2xl p-4 space-y-2.5 transition-all">
                  <div className="flex items-center gap-2">
                    <FiCpu className="text-blue-600 shrink-0" size={15} />
                    <h3 className="text-sm font-extrabold text-slate-900 tracking-tight">
                      Blockchain Technology Integration
                    </h3>
                  </div>
                  <ul className="space-y-1.5 text-xs sm:text-sm text-slate-600">
                    <li className="flex items-start gap-2">
                      <FiCheckCircle className="text-emerald-600 shrink-0 mt-0.5" size={14} />
                      <span>Transparent verification, blockchain references, and improved auditability</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <FiCheckCircle className="text-emerald-600 shrink-0 mt-0.5" size={14} />
                      <span>Digital payment, smart contract, and decentralized payment readiness</span>
                    </li>
                  </ul>
                  <p className="text-[11px] text-slate-500 pt-0.5">
                    Blockchain features depend on the networks and integrations implemented.
                  </p>
                </div>
              </div>
            </div>

            {/* 3. Vision, 4. Mission, 5. Technology & 6. Commitment */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div className="bg-slate-50/80 border border-slate-200/90 rounded-2xl p-4 space-y-2">
                <div className="flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.1em] text-blue-700">
                  <FiCompass size={14} />
                  <span>3. Our Vision</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  To establish {brandName} as a trusted digital marketplace for mobile data services,
                  combining modern web technologies, secure financial infrastructure, automation, and
                  blockchain innovation.
                </p>

                <div className="flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.1em] text-blue-700 pt-1.5">
                  <FiTarget size={14} />
                  <span>4. Our Mission</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  To make digital connectivity more accessible through affordable data purchasing,
                  reliable transaction processing, convenient digital payments, a professional user
                  experience, and continuous innovation.
                </p>
              </div>

              <div className="bg-slate-50/80 border border-slate-200/90 rounded-2xl p-4 space-y-2">
                <div className="flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.1em] text-blue-700">
                  <FiCode size={14} />
                  <span>5. Technology &amp; Development</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  Built on scalable modern architecture spanning responsive UI, secure backend systems,
                  API-driven delivery, automated transaction management, digital payments, blockchain
                  integration, database management, performance optimization, and security engineering.
                </p>

                <div className="text-[11px] font-black uppercase tracking-[0.1em] text-blue-700 pt-1.5">
                  6. Platform Commitment
                </div>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  Committed to straightforward, transparent, and efficient mobile data purchasing
                  with continuous reliability, usability, and solution improvements.
                </p>
              </div>
            </div>

            {/* Footer */}
            <div className="bg-gradient-to-r from-blue-50/80 via-slate-50 to-amber-50/50 border border-blue-200/70 rounded-2xl p-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-xs italic text-slate-600">
                    Building innovative digital solutions for a connected future.
                  </p>
                </div>

                <div className="text-xs text-slate-600 sm:text-right space-y-0.5">
                  <p className="font-bold text-slate-900">{brandName} &mdash; Your Connectivity, Our Technology.</p>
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
