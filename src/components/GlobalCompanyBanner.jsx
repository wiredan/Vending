import React, { useState } from 'react';
import {
  FiShield,
  FiChevronDown,
  FiChevronUp,
  FiGlobe,
  FiCpu,
  FiLayers,
  FiCheckCircle,
  FiCompass,
  FiTarget,
  FiCode,
  FiArrowUpRight,
} from 'react-icons/fi';

export default function GlobalCompanyBanner({
  brandName = 'DATAPURCHASE.UK',
  websiteUrl = 'https://datapurchase.uk',
  websiteLabel = 'datapurchase.uk',
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <header className="relative w-full bg-[#070B14] text-slate-100 border-b border-amber-400/35 shadow-[0_18px_45px_-15px_rgba(2,6,23,0.9)] overflow-hidden">
      {/* Top Flagship Accent Line */}
      <div className="h-1 w-full bg-gradient-to-r from-sky-400 via-amber-400 to-emerald-400" />

      {/* Subtle Radial Glows */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/4 h-56 w-80 rounded-full bg-amber-400/10 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-20 right-1/4 h-52 w-80 rounded-full bg-sky-500/10 blur-3xl"
      />

      <div className="relative max-w-5xl mx-auto px-4 sm:px-6 py-4 sm:py-5">
        {/* Always-Visible Flagship Header */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-2 min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="text-xl sm:text-2xl font-black tracking-tight bg-gradient-to-r from-amber-200 via-amber-400 to-yellow-300 bg-clip-text text-transparent">
                {brandName}
              </span>

              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-400/15 border border-emerald-400/40 text-emerald-300 text-[11px] font-extrabold uppercase tracking-wider">
                <FiShield size={12} className="text-emerald-300 shrink-0" />
                Digital Data Marketplace
              </span>

              <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.05] border border-white/10 text-slate-200 text-[11px] font-semibold">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                Instant Connectivity
              </span>
            </div>

            <p className="text-xs sm:text-sm font-medium text-slate-200/95 tracking-wide leading-snug">
              Next-Generation Digital Data Marketplace &bull;{' '}
              <span className="text-amber-300 font-semibold">Smart. Secure. Seamless. Instant Connectivity.</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <a
              href={websiteUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white/[0.06] border border-white/15 text-white hover:border-amber-400/70 hover:bg-white/[0.1] text-xs sm:text-sm font-bold transition-all"
            >
              <FiGlobe className="text-amber-400 shrink-0" size={15} />
              <span>{websiteLabel}</span>
              <FiArrowUpRight className="text-slate-300 shrink-0" size={14} />
            </a>

            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              aria-expanded={expanded}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-300 via-amber-400 to-yellow-400 text-slate-950 hover:from-amber-200 hover:to-amber-300 text-xs sm:text-sm font-black uppercase tracking-wider transition-all shadow-[0_6px_20px_-4px_rgba(251,191,36,0.45)] cursor-pointer"
            >
              <span>{expanded ? 'Hide Details' : 'Full Details'}</span>
              {expanded ? <FiChevronUp size={16} /> : <FiChevronDown size={16} />}
            </button>
          </div>
        </div>

        {/* Expandable Full Details Section */}
        {expanded && (
          <div className="mt-5 pt-5 border-t border-white/10 space-y-5 text-slate-200">
            {/* Hero & About */}
            <div className="bg-slate-900/90 backdrop-blur-md border border-white/10 rounded-2xl p-4 sm:p-6 space-y-2.5 shadow-inner">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-black uppercase tracking-widest px-2.5 py-1 rounded-md bg-amber-400/15 border border-amber-400/35 text-amber-300">
                  1. About {brandName}
                </span>
                <span className="text-[11px] font-semibold text-slate-300">
                  Digital Services &bull; Data Bundle Marketplace &bull; Blockchain Technology
                </span>
              </div>

              <h2 className="text-base sm:text-xl font-black text-white tracking-tight">
                Buy Data. Stay Connected. Experience Digital Convenience.
              </h2>
              <p className="text-xs sm:text-sm text-slate-200/90 leading-relaxed">
                {brandName} is a modern, technology-driven digital platform designed to make purchasing
                mobile data bundles simple, fast, reliable, and accessible. Our mission is to transform
                the digital data purchasing experience through advanced website technology, intelligent
                automation, secure payment infrastructure, and blockchain-powered innovation—for
                personal use, family members, businesses, and customers.
              </p>
              <p className="text-xs font-extrabold uppercase tracking-wider text-amber-300 pt-1">
                Fast &bull; Convenient &bull; Reliable &bull; Technology-Driven
              </p>
            </div>

            {/* 2. Core Platform Features */}
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-amber-300">
                <FiLayers size={15} />
                <span>2. Core Platform Features</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-slate-900/80 border border-white/10 hover:border-amber-400/40 rounded-2xl p-4 sm:p-5 space-y-2.5 transition-colors">
                  <h3 className="text-sm font-black text-white">High-Quality Data Bundle Purchasing</h3>
                  <ul className="space-y-2 text-xs sm:text-sm text-slate-200/90">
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

                <div className="bg-slate-900/80 border border-white/10 hover:border-amber-400/40 rounded-2xl p-4 sm:p-5 space-y-2.5 transition-colors">
                  <h3 className="text-sm font-black text-white">Advanced Payment Infrastructure</h3>
                  <ul className="space-y-2 text-xs sm:text-sm text-slate-200/90">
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

                <div className="bg-slate-900/80 border border-white/10 hover:border-amber-400/40 rounded-2xl p-4 sm:p-5 space-y-2.5 transition-colors">
                  <h3 className="text-sm font-black text-white">Intelligent Automation</h3>
                  <ul className="space-y-2 text-xs sm:text-sm text-slate-200/90">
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

                <div className="bg-slate-900/80 border border-white/10 hover:border-amber-400/40 rounded-2xl p-4 sm:p-5 space-y-2.5 transition-colors">
                  <div className="flex items-center gap-2">
                    <FiCpu className="text-amber-300 shrink-0" size={15} />
                    <h3 className="text-sm font-black text-white">Blockchain Technology Integration</h3>
                  </div>
                  <ul className="space-y-2 text-xs sm:text-sm text-slate-200/90">
                    <li className="flex items-start gap-2">
                      <FiCheckCircle className="text-emerald-400 shrink-0 mt-0.5" size={14} />
                      <span>Transparent verification, blockchain references, and improved auditability</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <FiCheckCircle className="text-emerald-400 shrink-0 mt-0.5" size={14} />
                      <span>Digital payment, smart contract, and decentralized payment readiness</span>
                    </li>
                  </ul>
                  <p className="text-[11px] text-slate-300/80 pt-0.5">
                    Blockchain features depend on the networks and integrations implemented.
                  </p>
                </div>
              </div>
            </div>

            {/* 3. Vision, 4. Mission, 5. Technology & 6. Commitment */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-4 sm:p-5 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-amber-300">
                  <FiCompass size={14} />
                  <span>3. Our Vision</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-200/90 leading-relaxed">
                  To establish {brandName} as a trusted digital marketplace for mobile data services,
                  combining modern web technologies, secure financial infrastructure, automation, and
                  blockchain innovation.
                </p>

                <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-amber-300 pt-2">
                  <FiTarget size={14} />
                  <span>4. Our Mission</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-200/90 leading-relaxed">
                  To make digital connectivity more accessible through affordable data purchasing,
                  reliable transaction processing, convenient digital payments, a professional user
                  experience, and continuous innovation.
                </p>
              </div>

              <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-4 sm:p-5 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-amber-300">
                  <FiCode size={14} />
                  <span>5. Technology &amp; Development</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-200/90 leading-relaxed">
                  Built on scalable modern architecture spanning responsive UI, secure backend systems,
                  API-driven delivery, automated transaction management, digital payments, blockchain
                  integration, database management, performance optimization, and security engineering.
                </p>

                <div className="text-xs font-black uppercase tracking-wider text-amber-300 pt-2">
                  6. Platform Commitment
                </div>
                <p className="text-xs sm:text-sm text-slate-200/90 leading-relaxed">
                  Committed to straightforward, transparent, and efficient mobile data purchasing
                  with continuous reliability, usability, and solution improvements.
                </p>
              </div>
            </div>

            {/* Footer */}
            <div className="bg-gradient-to-r from-slate-900 via-slate-900 to-amber-950/30 border border-amber-400/35 rounded-2xl p-4 sm:p-6">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-xs italic text-slate-300">
                    Building innovative digital solutions for a connected future.
                  </p>
                </div>

                <div className="text-xs text-slate-300 sm:text-right space-y-0.5">
                  <p className="font-bold text-white">{brandName} &mdash; Your Connectivity, Our Technology.</p>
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
