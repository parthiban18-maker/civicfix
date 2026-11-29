import React, { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';

export default function Home() {
  const location = useLocation();

  useEffect(() => {
    if (location.hash) {
      const targetId = location.hash.replace('#', '');
      const scroll = () => {
        const el = document.getElementById(targetId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      };
      scroll();
      const timer = setTimeout(scroll, 120);
      return () => clearTimeout(timer);
    }
  }, [location.hash]);
  const categories = [
    {
      id: 'pothole',
      name: 'Potholes and Road Damage',
      desc: 'Cratered asphalt, road fissures, broken curbs, and pavement damage.',
      image: '/cat_pothole.jpg',
      badge: 'High Priority',
      badgeColor: 'bg-red-50 text-red-700 border-red-200'
    },
    {
      id: 'garbage',
      name: 'Garbage and Sanitation',
      desc: 'Overflowing public bins, illegal dumping heaps, and uncollected municipal waste.',
      image: '/cat_garbage.jpg',
      badge: 'Sanitation',
      badgeColor: 'bg-emerald-50 text-emerald-700 border-emerald-200'
    },
    {
      id: 'streetlight',
      name: 'Street Lighting',
      desc: 'Dark street fixtures, damaged electric poles, and flickering highway lamps.',
      image: '/cat_streetlight.jpg',
      badge: 'Electrical',
      badgeColor: 'bg-amber-50 text-amber-700 border-amber-200'
    },
    {
      id: 'water_leak',
      name: 'Water Leakage',
      desc: 'Burst municipal supply mains, leaking junctions, and roadside water loss.',
      image: '/cat_water_leak.jpg',
      badge: 'Water Supply',
      badgeColor: 'bg-blue-50 text-blue-700 border-blue-200'
    },
    {
      id: 'drainage',
      name: 'Drainage and Sewerage',
      desc: 'Clogged storm drains, blocked sewer lines, open manholes, and street waterlogging.',
      image: '/cat_drainage.jpg',
      badge: 'Drainage',
      badgeColor: 'bg-teal-50 text-teal-700 border-teal-200'
    },
    {
      id: 'parks',
      name: 'Parks & Public Spaces',
      desc: 'Broken park benches, fallen trees, overgrown vegetation, and damaged playgrounds.',
      icon: '🌳',
      badge: 'Horticulture',
      badgeColor: 'bg-green-50 text-green-700 border-green-200'
    },
    {
      id: 'buildings',
      name: 'Public Buildings & Facilities',
      desc: 'Damaged civic dispensaries, public restrooms, bus stops, and library facilities.',
      icon: '🏛️',
      badge: 'Civil Works',
      badgeColor: 'bg-indigo-50 text-indigo-700 border-indigo-200'
    },
    {
      id: 'environment',
      name: 'Environment & Pollution',
      desc: 'Open burning of plastics, toxic industrial runoff, and neighborhood smoke hazards.',
      icon: '🌿',
      badge: 'Environment',
      badgeColor: 'bg-emerald-50 text-emerald-700 border-emerald-200'
    },
    {
      id: 'flood',
      name: 'Flood Control & Water Resources',
      desc: 'Retention pond overflow, riverbank erosion, and seasonal monsoon flood risks.',
      icon: '🌊',
      badge: 'Flood Control',
      badgeColor: 'bg-cyan-50 text-cyan-700 border-cyan-200'
    },
    {
      id: 'transport',
      name: 'Public Transport Infrastructure',
      desc: 'Broken bus stop shelters, damaged traffic signals, and missing directional signages.',
      icon: '🚌',
      badge: 'Traffic Dept',
      badgeColor: 'bg-violet-50 text-violet-700 border-violet-200'
    }
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F8FD]">
      
      {/* ======================================================== */}
      {/* 1. HERO SECTION (Closely matching Reference Image)       */}
      {/* ======================================================== */}
      <section className="relative overflow-hidden pt-10 pb-20 lg:pt-14 lg:pb-28">
        
        {/* Cityscape Illustrated Backdrop */}
        <div className="absolute inset-0 pointer-events-none opacity-25 lg:opacity-30 flex items-center justify-center -z-10">
          <img 
            src="/CivicFix_Dashboard_Hero.png" 
            alt="Cityscape Background" 
            className="w-full h-full object-cover object-top filter blur-[0.5px]"
          />
        </div>

        {/* Ambient Gradient Overlay for text contrast */}
        <div className="absolute inset-0 bg-gradient-to-b from-[#EAF5FF]/85 via-[#F4F8FD]/75 to-[#F4F8FD] -z-10" />

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            
            {/* Left Hero Typography */}
            <div className="lg:col-span-7 space-y-4">
              
              {/* Top Pill Badge */}
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/90 border border-blue-200/80 shadow-xs backdrop-blur-md">
                <span className="w-2.5 h-2.5 rounded-full bg-tealaccent animate-pulse"></span>
                <span className="text-xs font-semibold text-deepnavy tracking-wide">
                  Smart Civic Management Platform
                </span>
              </div>

              {/* Main Headline */}
              <div className="space-y-1">
                <h1 className="text-5xl sm:text-6xl lg:text-7xl font-extrabold tracking-tight text-deepnavy leading-tight">
                  Civic<span className="text-civicblue">Fix</span>
                </h1>
                <h2 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-tight">
                  <span className="text-deepnavy">Your City. </span>
                  <span className="text-civicblue">Our </span>
                  <span className="text-tealaccent">Priority.</span>
                </h2>
              </div>

              {/* Supporting Text */}
              <p className="text-base sm:text-lg text-mutedtext max-w-xl leading-relaxed font-normal pt-1">
                A modern platform to report civic issues, track progress and build a cleaner, safer and better city for everyone.
              </p>

              {/* Script Subtitle Tagline */}
              <div className="pt-2">
                <span className="text-xl sm:text-2xl font-serif italic text-tealaccent tracking-wide drop-shadow-xs">
                  Together for a Better Tomorrow
                </span>
                <div className="w-36 h-1 bg-gradient-to-r from-tealaccent to-transparent rounded-full mt-1"></div>
              </div>

              {/* Quick Hero Action Buttons */}
              <div className="pt-5 flex flex-wrap items-center gap-3.5">
                <a
                  href="#login"
                  onClick={(e) => {
                    e.preventDefault();
                    document.getElementById('login')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  className="px-6 py-3.5 rounded-2xl bg-gradient-to-r from-civicblue to-brightblue hover:from-blue-700 hover:to-blue-600 text-white font-bold text-sm sm:text-base shadow-lg hover:shadow-xl hover:-translate-y-0.5 transition-all flex items-center gap-2.5 group cursor-pointer"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11 16l-4-4m0 0l4-4m-4 4h14m-5 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h7a3 3 0 013 3v1" />
                  </svg>
                  <span>Login to Portals</span>
                  <span className="group-hover:translate-y-0.5 transition-transform">↓</span>
                </a>

                <Link
                  to="/register"
                  className="px-5 py-3.5 rounded-2xl bg-white hover:bg-emerald-50 text-tealaccent border border-emerald-200 font-bold text-sm sm:text-base shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all flex items-center gap-2"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
                  </svg>
                  <span>Citizen Registration</span>
                </Link>
              </div>

            </div>

            {/* Right Hero Visual Accent (Cleaner Streets, Safer Communities, Stronger Cities) */}
            <div className="lg:col-span-5 flex flex-col items-center lg:items-end justify-center">
              <div className="relative p-6 sm:p-8 rounded-3xl bg-white/80 border border-white/80 shadow-xl backdrop-blur-md max-w-sm w-full">
                <div className="absolute -top-3 -right-3 bg-gradient-to-tr from-brightblue to-tealaccent text-white p-2 rounded-2xl shadow-md">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                  </svg>
                </div>
                
                <h3 className="text-lg font-bold text-deepnavy mb-3 flex items-center gap-2">
                  <span>Municipal Mission</span>
                </h3>
                
                <ul className="space-y-3 text-sm font-semibold">
                  <li className="flex items-center gap-3 text-deepnavy bg-emerald-50/70 p-2.5 rounded-xl border border-emerald-100">
                    <span className="w-6 h-6 rounded-lg bg-tealaccent text-white flex items-center justify-center text-xs shadow-xs">✓</span>
                    <span>Cleaner Streets</span>
                  </li>
                  <li className="flex items-center gap-3 text-deepnavy bg-blue-50/70 p-2.5 rounded-xl border border-blue-100">
                    <span className="w-6 h-6 rounded-lg bg-civicblue text-white flex items-center justify-center text-xs shadow-xs">✓</span>
                    <span>Safer Communities</span>
                  </li>
                  <li className="flex items-center gap-3 text-deepnavy bg-purple-50/70 p-2.5 rounded-xl border border-purple-100">
                    <span className="w-6 h-6 rounded-lg bg-violetaccent text-white flex items-center justify-center text-xs shadow-xs">✓</span>
                    <span>Stronger Cities</span>
                  </li>
                </ul>

                <div className="mt-4 pt-3 border-t border-slate-100 text-xs text-mutedtext text-center">
                  Live across all 10 municipal engineering sectors
                </div>
              </div>
            </div>

          </div>

        </div>

      </section>

      {/* ======================================================== */}
      {/* 2. FOUR ROLE-SELECTION CARDS (Reference Image Row)      */}
      {/* ======================================================== */}
      <section id="login" className="relative -mt-6 sm:-mt-10 z-20 pb-16 scroll-mt-24">
        <div id="portals" className="scroll-mt-24" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            
            {/* Card 1: Citizen (Green / Teal Accent) */}
            <div className="group rounded-3xl bg-white p-6 shadow-lg hover:shadow-2xl transition-all duration-300 border border-emerald-100 flex flex-col justify-between hover:-translate-y-1 relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-100/50 rounded-full blur-2xl -z-10 pointer-events-none group-hover:scale-125 transition-transform" />
              
              <div>
                {/* Illustration Graphic */}
                <div className="h-44 w-full rounded-2xl bg-gradient-to-b from-emerald-50 to-teal-50/40 p-4 flex items-center justify-center relative overflow-hidden border border-emerald-100/60 mb-5">
                  <div className="text-center space-y-2">
                    <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-tealaccent to-emerald-400 text-white flex items-center justify-center mx-auto shadow-md">
                      <svg className="w-9 h-9" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z" />
                      </svg>
                    </div>
                    <span className="text-xs font-bold text-tealaccent tracking-wide block">Mobile Report & GPS</span>
                  </div>
                </div>

                {/* Role Header */}
                <div className="flex items-center gap-3 mb-2">
                  <div className="w-9 h-9 rounded-full bg-tealaccent text-white flex items-center justify-center font-bold text-sm shadow-xs">
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                    </svg>
                  </div>
                  <h3 className="text-xl font-bold text-deepnavy">Citizen</h3>
                </div>

                <p className="text-sm text-mutedtext leading-relaxed mb-6 font-normal">
                  Report civic issues, upload photos and track your complaints in real time.
                </p>
              </div>

              <Link
                to="/login/citizen"
                className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-tealaccent to-emerald-500 hover:from-teal-600 hover:to-emerald-600 text-white font-semibold text-sm shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2"
              >
                <span>Citizen Login</span>
                <span>→</span>
              </Link>
            </div>

            {/* Card 2: Department Admin (Blue Accent) */}
            <div className="group rounded-3xl bg-white p-6 shadow-lg hover:shadow-2xl transition-all duration-300 border border-blue-100 flex flex-col justify-between hover:-translate-y-1 relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-blue-100/50 rounded-full blur-2xl -z-10 pointer-events-none group-hover:scale-125 transition-transform" />
              
              <div>
                {/* Illustration Graphic */}
                <div className="h-44 w-full rounded-2xl bg-gradient-to-b from-blue-50 to-sky-50/40 p-4 flex items-center justify-center relative overflow-hidden border border-blue-100/60 mb-5">
                  <div className="text-center space-y-2">
                    <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-civicblue to-brightblue text-white flex items-center justify-center mx-auto shadow-md">
                      <svg className="w-9 h-9" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                      </svg>
                    </div>
                    <span className="text-xs font-bold text-civicblue tracking-wide block">Dispatch & SLA Control</span>
                  </div>
                </div>

                {/* Role Header */}
                <div className="flex items-center gap-3 mb-2">
                  <div className="w-9 h-9 rounded-full bg-civicblue text-white flex items-center justify-center font-bold text-sm shadow-xs">
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 14v3m4-3v3m4-3v3M3 21h18M3 10h18M3 7l9-4 9 4M4 10h16v11H4V10z" />
                    </svg>
                  </div>
                  <h3 className="text-xl font-bold text-deepnavy">Department Admin</h3>
                </div>

                <p className="text-sm text-mutedtext leading-relaxed mb-6 font-normal">
                  Manage departmental complaints, assign workers and verify repairs.
                </p>
              </div>

              <Link
                to="/login/department-admin"
                className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-civicblue to-brightblue hover:from-blue-700 hover:to-blue-600 text-white font-semibold text-sm shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2"
              >
                <span>Admin Login</span>
                <span>→</span>
              </Link>
            </div>

            {/* Card 3: Worker (Amber / Orange Accent) */}
            <div className="group rounded-3xl bg-white p-6 shadow-lg hover:shadow-2xl transition-all duration-300 border border-amber-100 flex flex-col justify-between hover:-translate-y-1 relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-amber-100/50 rounded-full blur-2xl -z-10 pointer-events-none group-hover:scale-125 transition-transform" />
              
              <div>
                {/* Illustration Graphic */}
                <div className="h-44 w-full rounded-2xl bg-gradient-to-b from-amber-50 to-orange-50/40 p-4 flex items-center justify-center relative overflow-hidden border border-amber-100/60 mb-5">
                  <div className="text-center space-y-2">
                    <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-warmamber to-orange-500 text-white flex items-center justify-center mx-auto shadow-md">
                      <svg className="w-9 h-9" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                      </svg>
                    </div>
                    <span className="text-xs font-bold text-amber-700 tracking-wide block">Field Proof & Progress</span>
                  </div>
                </div>

                {/* Role Header */}
                <div className="flex items-center gap-3 mb-2">
                  <div className="w-9 h-9 rounded-full bg-warmamber text-white flex items-center justify-center font-bold text-sm shadow-xs">
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                    </svg>
                  </div>
                  <h3 className="text-xl font-bold text-deepnavy">Worker</h3>
                </div>

                <p className="text-sm text-mutedtext leading-relaxed mb-6 font-normal">
                  View assigned jobs, update progress and upload completion evidence.
                </p>
              </div>

              <Link
                to="/login/worker"
                className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-warmamber to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white font-semibold text-sm shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2"
              >
                <span>Worker Login</span>
                <span>→</span>
              </Link>
            </div>

            {/* Card 4: Super Admin (Violet & Deep Navy Accent) */}
            <div className="group rounded-3xl bg-white p-6 shadow-lg hover:shadow-2xl transition-all duration-300 border border-purple-100 flex flex-col justify-between hover:-translate-y-1 relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-purple-100/50 rounded-full blur-2xl -z-10 pointer-events-none group-hover:scale-125 transition-transform" />
              
              <div>
                {/* Illustration Graphic */}
                <div className="h-44 w-full rounded-2xl bg-gradient-to-b from-purple-50 to-indigo-50/40 p-4 flex items-center justify-center relative overflow-hidden border border-purple-100/60 mb-5">
                  <div className="text-center space-y-2">
                    <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-violetaccent to-indigo-600 text-white flex items-center justify-center mx-auto shadow-md">
                      <svg className="w-9 h-9" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                      </svg>
                    </div>
                    <span className="text-xs font-bold text-violetaccent tracking-wide block">City Command Centre</span>
                  </div>
                </div>

                {/* Role Header */}
                <div className="flex items-center gap-3 mb-2">
                  <div className="w-9 h-9 rounded-full bg-violetaccent text-white flex items-center justify-center font-bold text-sm shadow-xs">
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                    </svg>
                  </div>
                  <h3 className="text-xl font-bold text-deepnavy">Super Admin</h3>
                </div>

                <p className="text-sm text-mutedtext leading-relaxed mb-6 font-normal">
                  Monitor all departments, workers, overdue jobs and analytics.
                </p>
              </div>

              <Link
                to="/login/super-admin"
                className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-violetaccent to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white font-semibold text-sm shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2"
              >
                <span>Super Admin Login</span>
                <span>→</span>
              </Link>
            </div>

          </div>

          {/* Dedicated Unified Admin Command Portal Banner */}
          <div className="mt-8 bg-gradient-to-r from-deepnavy via-[#1e3a68] to-civicblue rounded-3xl p-6 sm:p-8 text-white shadow-xl relative overflow-hidden flex flex-col md:flex-row items-center justify-between gap-6 border border-blue-400/30">
            <div className="flex items-center gap-4 relative z-10">
              <div className="w-16 h-16 rounded-2xl bg-white/10 backdrop-blur-md flex items-center justify-center text-white border border-white/20 shadow-inner flex-shrink-0">
                <svg className="w-9 h-9 text-sky-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                </svg>
              </div>
              <div>
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-sky-400/20 text-sky-200 text-xs font-bold tracking-wider uppercase mb-1 border border-sky-300/30">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                  Centralized Command
                </div>
                <h3 className="text-xl sm:text-2xl font-extrabold text-white">
                  Unified Operations Administrator
                </h3>
                <p className="text-sm text-blue-100 max-w-xl font-normal mt-1">
                  One login to monitor all 10 municipal engineering departments, registered field technicians, real-time availability, and cross-department complaint routing.
                </p>
              </div>
            </div>

            <div className="flex-shrink-0 relative z-10 w-full sm:w-auto">
              <Link
                to="/login/unified-admin"
                className="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-white hover:bg-sky-50 text-deepnavy font-bold text-sm shadow-lg hover:shadow-xl transition-all flex items-center justify-center gap-2 group"
              >
                <span>Launch Unified Command</span>
                <span className="group-hover:translate-x-1 transition-transform">→</span>
              </Link>
            </div>
          </div>

        </div>
      </section>

      {/* ======================================================== */}
      {/* 3. WHY CIVICFIX SECTION (Exact Reference Bar)            */}
      {/* ======================================================== */}
      <section className="py-12 bg-white border-y border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          
          <div className="flex flex-col lg:flex-row items-center justify-between gap-8">
            
            {/* Title / Stylized Tag */}
            <div className="flex-shrink-0 text-center lg:text-left">
              <span className="text-2xl sm:text-3xl font-extrabold text-civicblue font-serif italic">
                Why CivicFix?
              </span>
              <div className="w-20 h-1 bg-tealaccent rounded-full mx-auto lg:mx-0 mt-1"></div>
            </div>

            {/* 4 Feature Items */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-6 w-full">
              
              {/* Feature 1 */}
              <div className="flex items-center gap-4 p-4 rounded-2xl bg-[#F4F8FD] border border-blue-100/60 shadow-xs">
                <div className="w-12 h-12 rounded-xl bg-tealaccent text-white flex items-center justify-center flex-shrink-0 shadow-sm">
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 10V3L4 14h7v7l9-11h-7z" />
                  </svg>
                </div>
                <div>
                  <h4 className="font-bold text-sm text-deepnavy">Faster Response</h4>
                  <p className="text-xs text-mutedtext">Quickly address civic issues.</p>
                </div>
              </div>

              {/* Feature 2 */}
              <div className="flex items-center gap-4 p-4 rounded-2xl bg-[#F4F8FD] border border-blue-100/60 shadow-xs">
                <div className="w-12 h-12 rounded-xl bg-civicblue text-white flex items-center justify-center flex-shrink-0 shadow-sm">
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                  </svg>
                </div>
                <div>
                  <h4 className="font-bold text-sm text-deepnavy">Greater Transparency</h4>
                  <p className="text-xs text-mutedtext">Track every step.</p>
                </div>
              </div>

              {/* Feature 3 */}
              <div className="flex items-center gap-4 p-4 rounded-2xl bg-[#F4F8FD] border border-amber-100/60 shadow-xs">
                <div className="w-12 h-12 rounded-xl bg-warmamber text-white flex items-center justify-center flex-shrink-0 shadow-sm">
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
                  </svg>
                </div>
                <div>
                  <h4 className="font-bold text-sm text-deepnavy">Stronger Communities</h4>
                  <p className="text-xs text-mutedtext">Support cleaner, safer cities.</p>
                </div>
              </div>

              {/* Feature 4 */}
              <div className="flex items-center gap-4 p-4 rounded-2xl bg-[#F4F8FD] border border-purple-100/60 shadow-xs">
                <div className="w-12 h-12 rounded-xl bg-violetaccent text-white flex items-center justify-center flex-shrink-0 shadow-sm">
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                  </svg>
                </div>
                <div>
                  <h4 className="font-bold text-sm text-deepnavy">Data-Driven Decisions</h4>
                  <p className="text-xs text-mutedtext">Improve municipal management.</p>
                </div>
              </div>

            </div>

          </div>

        </div>
      </section>

      {/* ======================================================== */}
      {/* 4. SUPPORTED CIVIC CATEGORIES SECTION                    */}
      {/* ======================================================== */}
      <section id="categories" className="py-20 bg-[#F4F8FD]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          
          <div className="text-center max-w-3xl mx-auto mb-16">
            <span className="text-xs font-bold uppercase tracking-wider text-civicblue bg-blue-100/60 px-3 py-1 rounded-full border border-blue-200">
              Municipal Services
            </span>
            <h2 className="text-3xl sm:text-4xl font-extrabold text-deepnavy tracking-tight mt-3">
              Supported Civic Categories
            </h2>
            <p className="text-base text-mutedtext mt-2 font-normal">
              Common municipal infrastructure challenges handled by CivicFix teams.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-6">
            {categories.map((cat) => (
              <div 
                key={cat.id}
                className="group rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-sm hover:shadow-xl transition-all duration-300 flex flex-col justify-between hover:-translate-y-1"
              >
                <div>
                  <div className="h-36 w-full overflow-hidden bg-slate-100 relative">
                    {cat.image ? (
                      <img 
                        src={cat.image} 
                        alt={cat.name} 
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        onError={(e) => {
                          e.target.style.display = 'none';
                          e.target.nextSibling.style.display = 'flex';
                        }}
                      />
                    ) : null}
                    <div 
                      className="w-full h-full items-center justify-center text-4xl bg-gradient-to-tr from-slate-100 to-blue-50"
                      style={{ display: cat.image ? 'none' : 'flex' }}
                    >
                      {cat.icon || '🏛️'}
                    </div>

                    <div className="absolute top-2.5 right-2.5">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${cat.badgeColor}`}>
                        {cat.badge}
                      </span>
                    </div>
                  </div>

                  <div className="p-4">
                    <h3 className="font-bold text-sm text-deepnavy leading-snug group-hover:text-civicblue transition-colors">
                      {cat.name}
                    </h3>
                    <p className="text-xs text-mutedtext mt-1.5 leading-relaxed font-normal">
                      {cat.desc}
                    </p>
                  </div>
                </div>

                <div className="p-4 pt-0">
                  <Link
                    to="/login/citizen"
                    className="text-xs font-semibold text-civicblue hover:text-brightblue flex items-center gap-1 group-hover:gap-1.5 transition-all"
                  >
                    <span>Report this issue</span>
                    <span>→</span>
                  </Link>
                </div>
              </div>
            ))}
          </div>

        </div>
      </section>

      {/* ======================================================== */}
      {/* 5. HOW CIVICFIX WORKS (4-Step Workflow)                  */}
      {/* ======================================================== */}
      <section id="services" className="py-20 bg-white border-t border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          
          <div className="text-center max-w-3xl mx-auto mb-16">
            <span className="text-xs font-bold uppercase tracking-wider text-tealaccent bg-emerald-100/60 px-3 py-1 rounded-full border border-emerald-200">
              Transparent Operations
            </span>
            <h2 className="text-3xl sm:text-4xl font-extrabold text-deepnavy tracking-tight mt-3">
              How CivicFix Works
            </h2>
            <p className="text-base text-mutedtext mt-2 font-normal">
              A stateful, accountable civic problem resolution lifecycle from report to verified signoff.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8 relative">
            
            {/* Step 1 */}
            <div className="p-6 rounded-2xl bg-[#F4F8FD] border border-blue-100 relative">
              <div className="w-12 h-12 rounded-xl bg-tealaccent text-white flex items-center justify-center font-extrabold text-lg shadow-sm mb-4">
                1
              </div>
              <h3 className="font-bold text-base text-deepnavy mb-2">1. Citizen Reports Issue</h3>
              <p className="text-sm text-mutedtext leading-relaxed">
                Citizens submit issue details with photos, location, and severity. Each complaint receives an atomic tracking ID.
              </p>
            </div>

            {/* Step 2 */}
            <div className="p-6 rounded-2xl bg-[#F4F8FD] border border-blue-100 relative">
              <div className="w-12 h-12 rounded-xl bg-civicblue text-white flex items-center justify-center font-extrabold text-lg shadow-sm mb-4">
                2
              </div>
              <h3 className="font-bold text-base text-deepnavy mb-2">2. Department Review</h3>
              <p className="text-sm text-mutedtext leading-relaxed">
                Department Admins validate the issue, confirm SLA deadlines, and assign eligible field technicians based on active workload.
              </p>
            </div>

            {/* Step 3 */}
            <div className="p-6 rounded-2xl bg-[#F4F8FD] border border-amber-100 relative">
              <div className="w-12 h-12 rounded-xl bg-warmamber text-white flex items-center justify-center font-extrabold text-lg shadow-sm mb-4">
                3
              </div>
              <h3 className="font-bold text-base text-deepnavy mb-2">3. Field Crew Execution</h3>
              <p className="text-sm text-mutedtext leading-relaxed">
                Field technicians inspect on-site, log progress updates, and upload mandatory photo proof upon work completion.
              </p>
            </div>

            {/* Step 4 */}
            <div className="p-6 rounded-2xl bg-[#F4F8FD] border border-purple-100 relative">
              <div className="w-12 h-12 rounded-xl bg-violetaccent text-white flex items-center justify-center font-extrabold text-lg shadow-sm mb-4">
                4
              </div>
              <h3 className="font-bold text-base text-deepnavy mb-2">4. Verification & Feedback</h3>
              <p className="text-sm text-mutedtext leading-relaxed">
                Department Admin conducts verified signoff. The ticket is officially marked Resolved and the citizen rates the service.
              </p>
            </div>

          </div>

        </div>
      </section>

      {/* ======================================================== */}
      {/* 6. ABOUT CIVICFIX SECTION                                */}
      {/* ======================================================== */}
      <section id="about" className="py-20 bg-gradient-to-b from-[#F4F8FD] to-white border-t border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
            
            <div className="space-y-6">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-100/70 text-civicblue text-xs font-bold uppercase tracking-wider">
                Municipal Governance Platform
              </div>
              <h2 className="text-3xl sm:text-4xl font-extrabold text-deepnavy tracking-tight leading-tight">
                About CivicFix & Infrastructure Monitoring
              </h2>
              <p className="text-base text-mutedtext leading-relaxed">
                CivicFix is designed as a centralized municipal command and public service platform. By connecting citizens directly with specialized engineering departments, field crews, and supervisory commissioners, CivicFix eliminates bureaucratic bottlenecks and enforces strict SLA accountability.
              </p>
              
              <div className="grid grid-cols-2 gap-4 pt-2">
                <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-xs">
                  <div className="text-2xl font-extrabold text-civicblue">100%</div>
                  <div className="text-xs text-mutedtext mt-1">Verified Resolution Protocol with Photo Evidence</div>
                </div>
                <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-xs">
                  <div className="text-2xl font-extrabold text-tealaccent">FCFS</div>
                  <div className="text-xs text-mutedtext mt-1">First-Come, First-Served Chronological Queue</div>
                </div>
              </div>
            </div>

            <div className="p-8 rounded-3xl bg-white border border-slate-200 shadow-xl space-y-5">
              <h3 className="text-xl font-bold text-deepnavy">SLA & Overdue Compliance Engine</h3>
              <p className="text-sm text-mutedtext leading-relaxed">
                Unlike static ticketing systems, CivicFix runs an active background daemon evaluating server-recorded resolution deadlines against Indian Standard Time (IST). Delayed work orders immediately flag Super Admin oversight dashboards for priority reallocation.
              </p>
              <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900 space-y-1">
                <span className="font-bold block">Automated SLA Tracking & Background Compliance Monitoring:</span>
                <span>Department Admins and Unified Command assign SLA deadlines to complaints with real-time escalation and automated overdue tracking.</span>
              </div>
            </div>

          </div>
        </div>
      </section>

      {/* ======================================================== */}
      {/* 7. CONTACT SECTION                                       */}
      {/* ======================================================== */}
      <section id="contact" className="py-16 bg-white border-t border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center max-w-2xl">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-deepnavy">
            Municipal Contact & Emergency Helplines
          </h2>
          <p className="text-sm text-mutedtext mt-2">
            For life-threatening road cave-ins or high-voltage line hazards, contact city command dispatch directly.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-4 text-sm font-semibold">
            <span className="px-4 py-2 rounded-xl bg-[#F4F8FD] border border-blue-200 text-deepnavy">
              📞 24/7 Civic Helpline: 1800-CIVIC-FIX
            </span>
            <span className="px-4 py-2 rounded-xl bg-[#F4F8FD] border border-blue-200 text-deepnavy">
              ✉️ support@civicfix.gov.in
            </span>
          </div>
        </div>
      </section>

    </div>
  );
}
