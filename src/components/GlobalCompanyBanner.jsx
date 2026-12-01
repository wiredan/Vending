import React, { useState } from 'react';
import {
  FiShield,
  FiUserCheck,
  FiChevronDown,
  FiChevronUp,
  FiGlobe,
  FiCpu,
  FiLayers,
  FiCheckCircle,
  FiCompass,
  FiTarget,
  FiCode,
  FiAward,
} from 'react-icons/fi';

export default function GlobalCompanyBanner({
  brandName = 'DATAPURCHASE.UK',
  developerName = 'Murtala Gada Garatu',
  websiteUrl = 'https://datapurchase.uk',
  websiteLabel = 'datapurchase.uk',
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <header className="w-full bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 text-white border-b-2 border-amber-500 shadow-md">
      <div className="max-w-5xl mx-auto px-4 py-4">
        {/* Always-Visible Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="text-xl sm:text-2xl font-black tracking-tight text-amber-400">
                {brandName}
              </span>
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 text-xs font-extrabold uppercase tracking-wider">
                <FiShield size={13} /> Digital Data Marketplace
              </span>
            </div>

            <p className="text-xs sm:text-sm font-semibold text-slate-300">
              Next-Generation Digital Data Marketplace &bull; Smart. Secure. Seamless. Instant Connectivity.
            </p>

            <div className="flex items-center gap-2 text-sm sm:text-base font-bold text-slate-100 pt-0.5">
              <FiUserCheck className="text-amber-400 shrink-0" size={16} />
              <span>Developed by {developerName}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <a
              href={websiteUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-800/95 border border-slate-700 text-slate-100 hover:border-amber-500/60 text-xs sm:text-sm font-bold transition-colors"
            >
              <FiGlobe className="text-amber-400 shrink-0" size={15} />
              <span>{websiteLabel}</span>
            </a>

            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              aria-expanded={expanded}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 text-slate-950 hover:bg-amber-400 text-xs sm:text-sm font-black uppercase tracking-wider transition-colors cursor-pointer"
            >
              <span>{expanded ? 'Hide Details' : 'Full Details'}</span>
              {expanded ? <FiChevronUp size={16} /> : <FiChevronDown size={16} />}
            </button>
          </div>
        </div>

        {/* Expandable Full Details Section */}
        {expanded && (
          <div className="mt-5 pt-5 border-t border-slate-800 space-y-5 text-slate-200">
            {/* Hero & About */}
            <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-black uppercase tracking-widest text-amber-400">
                  1. About {brandName}
                </span>
                <span className="text-[11px] font-semibold text-slate-400">
                  Digital Services &bull; Data Bundle Marketplace &bull; Blockchain Technology
                </span>
              </div>

              <h2 className="text-base sm:text-xl font-black text-white">
                Buy Data. Stay Connected. Experience Digital Convenience.
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                {brandName} is a modern, technology-driven digital platform designed to make purchasing
                mobile data bundles simple, fast, reliable, and accessible. Our mission is to transform
                the digital data purchasing experience through advanced website technology, intelligent
                automation, secure payment infrastructure, and blockchain-powered innovation—for
                personal use, family members, businesses, and customers.
              </p>
              <p className="text-xs font-bold uppercase tracking-wider text-amber-400 pt-1">
                Fast &bull; Convenient &bull; Reliable &bull; Technology-Driven
              </p>
            </div>

            {/* 2. Core Platform Features */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-amber-400">
                <FiLayers size={15} />
                <span>2. Core Platform Features</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 space-y-2">
                  <h3 className="text-sm font-black text-white">High-Quality Data Bundle Purchasing</h3>
                  <ul className="space-y-1.5 text-xs sm:text-sm text-slate-300">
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

                <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 space-y-2">
                  <h3 className="text-sm font-black text-white">Advanced Payment Infrastructure</h3>
                  <ul className="space-y-1.5 text-xs sm:text-sm text-slate-300">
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

                <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 space-y-2">
                  <h3 className="text-sm font-black text-white">Intelligent Automation</h3>
                  <ul className="space-y-1.5 text-xs sm:text-sm text-slate-300">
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

                <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 space-y-2">
                  <div className="flex items-center gap-2">
                    <FiCpu className="text-amber-400 shrink-0" size={15} />
                    <h3 className="text-sm font-black text-white">Blockchain Technology Integration</h3>
                  </div>
                  <ul className="space-y-1.5 text-xs sm:text-sm text-slate-300">
                    <li className="flex items-start gap-2">
                      <FiCheckCircle className="text-emerald-400 shrink-0 mt-0.5" size={14} />
                      <span>Transparent verification, blockchain references, and improved auditability</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <FiCheckCircle className="text-emerald-400 shrink-0 mt-0.5" size={14} />
                      <span>Digital payment, smart contract, and decentralized payment readiness</span>
                    </li>
                  </ul>
                  <p className="text-[11px] text-slate-400 pt-0.5">
                    Blockchain features depend on the networks and integrations implemented.
                  </p>
                </div>
              </div>
            </div>

            {/* 3. Vision, 4. Mission, 5. Technology & 6. Commitment */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-amber-400">
                  <FiCompass size={14} />
                  <span>3. Our Vision</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  To establish {brandName} as a trusted digital marketplace for mobile data services,
                  combining modern web technologies, secure financial infrastructure, automation, and
                  blockchain innovation.
                </p>

                <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-amber-400 pt-2">
                  <FiTarget size={14} />
                  <span>4. Our Mission</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  To make digital connectivity more accessible through affordable data purchasing,
                  reliable transaction processing, convenient digital payments, a professional user
                  experience, and continuous innovation.
                </p>
              </div>

              <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-amber-400">
                  <FiCode size={14} />
                  <span>5. Technology &amp; Development</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  Built on scalable modern architecture spanning responsive UI, secure backend systems,
                  API-driven delivery, automated transaction management, digital payments, blockchain
                  integration, database management, performance optimization, and security engineering.
                </p>

                <div className="text-xs font-black uppercase tracking-wider text-amber-400 pt-2">
                  6. Platform Commitment
                </div>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  Committed to straightforward, transparent, and efficient mobile data purchasing
                  with continuous reliability, usability, and solution improvements.
                </p>
              </div>
            </div>

            {/* Official Development Credit & Footer */}
            <div className="bg-slate-900/95 border border-amber-500/30 rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest text-amber-400">
                    <FiAward size={13} /> Official Development Credit
                  </div>
                  <p className="text-sm sm:text-base font-black text-white">
                    Engineered &amp; Developed by {developerName}
                  </p>
                  <p className="text-xs text-slate-300">
                    Founder &amp; Technology Developer &bull; Website Development &bull; Blockchain
                    Technology &bull; Digital Infrastructure &bull; Software Engineering
                  </p>
                  <p className="text-xs italic text-slate-400">
                    Building innovative digital solutions for a connected future.
                  </p>
                </div>

                <div className="text-xs text-slate-400 sm:text-right space-y-0.5">
                  <p className="font-bold text-slate-200">{brandName} &mdash; Your Connectivity, Our Technology.</p>
                  <p>&copy; 2026 {brandName}. All Rights Reserved.</p>
                  <p>Developed by {developerName}.</p>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
