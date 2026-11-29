import React from 'react';
import { Link } from 'react-router-dom';

export default function Footer() {
  return (
    <footer className="relative bg-[#102B4E] text-white pt-16 pb-10 overflow-hidden border-t border-slate-700/50 mt-auto">
      {/* City Skyline Silhouette SVG Background Overlay */}
      <div className="absolute inset-0 pointer-events-none opacity-10 flex items-end">
        <svg viewBox="0 0 1440 280" fill="currentColor" className="w-full text-white">
          <path d="M0,280 L0,180 L40,180 L40,120 L70,120 L70,180 L110,180 L110,80 L140,80 L140,40 L160,40 L160,80 L190,80 L190,180 L230,180 L230,150 L270,150 L270,280 L310,280 L310,100 L350,100 L350,280 L420,280 L420,140 L450,140 L450,70 L480,70 L480,140 L520,140 L520,280 L600,280 L600,60 L640,60 L640,280 L700,280 L700,110 L730,110 L730,40 L750,40 L750,110 L780,110 L780,280 L860,280 L860,160 L900,160 L900,280 L960,280 L960,90 L1000,90 L1000,280 L1080,280 L1080,130 L1120,130 L1120,280 L1200,280 L1200,70 L1240,70 L1240,280 L1320,280 L1320,150 L1360,150 L1360,280 L1440,280 Z" />
        </svg>
      </div>

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row items-center justify-between pb-10 border-b border-white/10 gap-8">
          
          {/* Logo & Tagline */}
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-civicblue to-brightblue flex items-center justify-center text-white shadow-md">
              <svg className="w-6 h-6 text-white" viewBox="0 0 32 32" fill="none">
                <rect x="5" y="14" width="4" height="12" rx="1" fill="#3288FF" />
                <rect x="11" y="8" width="5" height="18" rx="1.5" fill="white" />
                <rect x="18" y="11" width="5" height="15" rx="1.5" fill="#EAF5FF" />
                <rect x="25" y="16" width="3" height="10" rx="1" fill="#DDF8EF" />
                <path d="M4 27C7 24 13 24 16 26.5C19 24 25 24 28 27" stroke="#08A88A" strokeWidth="2.5" strokeLinecap="round" />
              </svg>
            </div>
            <div>
              <div className="text-xl font-bold tracking-tight text-white leading-none">
                Civic<span className="text-brightblue">Fix</span>
              </div>
              <div className="text-xs text-slate-300 tracking-wide mt-1">
                Your City. Our Priority.
              </div>
            </div>
          </div>

          {/* Navigation Links */}
          <div className="flex flex-wrap items-center justify-center gap-6 text-sm text-slate-300 font-medium">
            <Link to="/" className="hover:text-white transition-colors">Home</Link>
            <span className="text-slate-600">|</span>
            <Link to="/#about" className="hover:text-white transition-colors">About</Link>
            <span className="text-slate-600">|</span>
            <Link to="/#services" className="hover:text-white transition-colors">Services</Link>
            <span className="text-slate-600">|</span>
            <Link to="/#contact" className="hover:text-white transition-colors">Contact</Link>
            <span className="text-slate-600">|</span>
            <Link to="/privacy" className="hover:text-white transition-colors">Privacy Policy</Link>
            <span className="text-slate-600">|</span>
            <Link to="/terms" className="hover:text-white transition-colors">Terms of Use</Link>
          </div>

          {/* Supporting Tagline & Leaf Icon */}
          <div className="flex items-center gap-2 text-slate-200 text-xs sm:text-sm font-medium bg-white/5 px-4 py-2 rounded-full border border-white/10">
            <svg className="w-4 h-4 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" />
            </svg>
            <span>Better Infrastructure. Brighter Future.</span>
          </div>

        </div>

        {/* Bottom Bar: Copyright */}
        <div className="pt-6 flex flex-col sm:flex-row items-center justify-between text-xs text-slate-400 gap-4">
          <div>
            © 2026 CivicFix. All rights reserved. Municipal Infrastructure Management Platform.
          </div>
          <div className="flex items-center gap-4">
            <span className="inline-flex items-center gap-1.5 text-emerald-400">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
              Live Municipal Network Connected
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}
