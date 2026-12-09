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
    <header className="relative w-full bg-white text-slate-900 border-b border-slate-200 shadow-2xs overflow-hidden">
      {/* Top Flagship Accent Line */}
      <div className="h-0.5 w-full bg-gradient-to-r from-blue-600 via-sky-400 to-amber-400" />

      <div className="relative max-w-5xl mx-auto px-4 sm:px-6 py-2.5 sm:py-3">
        {/* Compact Flagship Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-base sm:text-lg font-black tracking-tight text-blue-700">
                {brandName}
              </span>

              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-blue-700 text-[10px] font-extrabold uppercase tracking-wider">
                <FiShield size={11} className="text-blue-600 shrink-0" />
                Digital Data Marketplace
              </span>

              <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-600 text-[11px] font-semibold">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                Instant Connectivity
              </span>
            </div>

            <p className="text-xs font-medium text-slate-600 tracking-wide leading-snug">
              Next-Generation Digital Data Marketplace &bull;{' '}
              <span className="text-blue-700 font-semibold">Smart. Secure. Seamless. Instant Connectivity.</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href={websiteUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 hover:border-blue-300 hover:bg-slate-100 text-xs font-bold transition-colors"
            >
              <FiGlobe className="text-blue-600 shrink-0" size={14} />
              <span>{websiteLabel}</span>
              <FiArrowUpRight className="text-slate-400 shrink-0" size={13} />
            </a>

            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              aria-expanded={expanded}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#F0B90B] hover:bg-[#FCD535] text-slate-950 text-xs font-black uppercase tracking-wider transition-colors shadow-2xs cursor-pointer"
            >
              <span>{expanded ? 'Hide Details' : 'Full Details'}</span>
              {expanded ? <FiChevronUp size={15} /> : <FiChevronDown size={15} />}
            </button>
          </div>
        </div>

        {/* Expandable Full Details Section */}
        {expanded && (
          <div className="mt-4 pt-4 border-t border-slate-200 space-y-4 text-slate-800">
            {/* Hero & About */}
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[10px] font-black uppercase tracking-widest px-2.5 py-1 rounded-md bg-blue-50 border border-blue-200 text-blue-700">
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
              <p className="text-xs font-extrabold uppercase tracking-wider text-blue-700 pt-0.5">
                Fast &bull; Convenient &bull; Reliable &bull; Technology-Driven
              </p>
            </div>

            {/* 2. Core Platform Features */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-blue-700">
                <FiLayers size={14} />
                <span>2. Core Platform Features</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div className="bg-slate-50/80 border border-slate-200 hover:border-blue-300 rounded-2xl p-4 space-y-2 transition-colors">
                  <h3 className="text-sm font-black text-slate-900">High-Quality Data Bundle Purchasing</h3>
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

                <div className="bg-slate-50/80 border border-slate-200 hover:border-blue-300 rounded-2xl p-4 space-y-2 transition-colors">
                  <h3 className="text-sm font-black text-slate-900">Advanced Payment Infrastructure</h3>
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

                <div className="bg-slate-50/80 border border-slate-200 hover:border-blue-300 rounded-2xl p-4 space-y-2 transition-colors">
                  <h3 className="text-sm font-black text-slate-900">Intelligent Automation</h3>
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

                <div className="bg-slate-50/80 border border-slate-200 hover:border-blue-300 rounded-2xl p-4 space-y-2 transition-colors">
                  <div className="flex items-center gap-2">
                    <FiCpu className="text-blue-600 shrink-0" size={15} />
                    <h3 className="text-sm font-black text-slate-900">Blockchain Technology Integration</h3>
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
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-blue-700">
                  <FiCompass size={14} />
                  <span>3. Our Vision</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  To establish {brandName} as a trusted digital marketplace for mobile data services,
                  combining modern web technologies, secure financial infrastructure, automation, and
                  blockchain innovation.
                </p>

                <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-blue-700 pt-1.5">
                  <FiTarget size={14} />
                  <span>4. Our Mission</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  To make digital connectivity more accessible through affordable data purchasing,
                  reliable transaction processing, convenient digital payments, a professional user
                  experience, and continuous innovation.
                </p>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-blue-700">
                  <FiCode size={14} />
                  <span>5. Technology &amp; Development</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  Built on scalable modern architecture spanning responsive UI, secure backend systems,
                  API-driven delivery, automated transaction management, digital payments, blockchain
                  integration, database management, performance optimization, and security engineering.
                </p>

                <div className="text-xs font-black uppercase tracking-wider text-blue-700 pt-1.5">
                  6. Platform Commitment
                </div>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  Committed to straightforward, transparent, and efficient mobile data purchasing
                  with continuous reliability, usability, and solution improvements.
                </p>
              </div>
            </div>

            {/* Footer */}
            <div className="bg-blue-50/70 border border-blue-200 rounded-2xl p-4">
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
