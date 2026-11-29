import React, { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function Navbar() {
  const { user, isAuthenticated, logout, getDashboardPath } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const getRoleBadge = (role) => {
    switch (role) {
      case 'CITIZEN':
        return <span className="bg-emerald-100 text-tealaccent text-xs font-bold px-2.5 py-0.5 rounded-full border border-emerald-200">CITIZEN</span>;
      case 'DEPT_ADMIN':
        return <span className="bg-blue-100 text-civicblue text-xs font-bold px-2.5 py-0.5 rounded-full border border-blue-200">DEPT ADMIN</span>;
      case 'WORKER':
        return <span className="bg-amber-100 text-amber-700 text-xs font-bold px-2.5 py-0.5 rounded-full border border-amber-200">WORKER</span>;
      case 'SUPER_ADMIN':
        return <span className="bg-purple-100 text-violetaccent text-xs font-bold px-2.5 py-0.5 rounded-full border border-purple-200">SUPER ADMIN</span>;
      case 'UNIFIED_ADMIN':
        return <span className="bg-sky-100 text-civicblue text-xs font-bold px-2.5 py-0.5 rounded-full border border-sky-300">UNIFIED ADMIN</span>;
      default:
        return null;
    }
  };

  const isHome = location.pathname === '/';

  // Navigate to Home before clearing AuthProvider state so React Router v7 transition isn't overridden by ProtectedRoute
  const handleLogout = () => {
    setMobileMenuOpen(false);
    localStorage.removeItem('civicfix_token');
    localStorage.removeItem('civicfix_user');
    navigate('/', { replace: true });
    setTimeout(() => {
      logout();
    }, 30);
  };

  return (
    <header className="sticky top-0 z-50 glass-header shadow-sm transition-all duration-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-20">
          
          {/* Brand Logo & Tagline */}
          <Link to="/" className="flex items-center gap-3 group">
            <div className="relative w-11 h-11 flex-shrink-0 flex items-center justify-center rounded-xl bg-gradient-to-tr from-civicblue to-brightblue shadow-md group-hover:scale-105 transition-transform duration-200">
              {/* Civic Skyline & Leaf SVG */}
              <svg className="w-7 h-7 text-white" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
                <rect x="5" y="14" width="4" height="12" rx="1" fill="#3288FF" />
                <rect x="11" y="8" width="5" height="18" rx="1.5" fill="white" />
                <rect x="18" y="11" width="5" height="15" rx="1.5" fill="#EAF5FF" />
                <rect x="25" y="16" width="3" height="10" rx="1" fill="#DDF8EF" />
                <circle cx="13.5" cy="12" r="1" fill="#1769E0" />
                <circle cx="13.5" cy="16" r="1" fill="#1769E0" />
                <circle cx="20.5" cy="15" r="1" fill="#1769E0" />
                {/* Sprout Leaf Base */}
                <path d="M4 27C7 24 13 24 16 26.5C19 24 25 24 28 27" stroke="#08A88A" strokeWidth="2.5" strokeLinecap="round" />
              </svg>
            </div>
            <div>
              <div className="text-2xl font-extrabold tracking-tight text-deepnavy leading-none">
                Civic<span className="text-civicblue">Fix</span>
              </div>
              <div className="text-[11px] font-medium text-mutedtext tracking-wide mt-1">
                Your City. Our Priority.
              </div>
            </div>
          </Link>

          {/* Center Navigation Links (Matching Reference Image) */}
          <nav className="hidden xl:flex items-center gap-6 lg:gap-8">
            <Link 
              to="/" 
              className={`text-sm font-semibold flex items-center gap-1.5 transition-colors pb-1 ${
                isHome ? 'text-civicblue border-b-2 border-civicblue' : 'text-maintext hover:text-civicblue'
              }`}
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
              </svg>
              Home
            </Link>
            <Link to="/#about" className="text-sm font-medium text-maintext hover:text-civicblue transition-colors">
              About
            </Link>
            <Link to="/#services" className="text-sm font-medium text-maintext hover:text-civicblue transition-colors">
              Services
            </Link>
            <Link to="/#categories" className="text-sm font-medium text-maintext hover:text-civicblue transition-colors">
              Categories
            </Link>
            <Link to="/#contact" className="text-sm font-medium text-maintext hover:text-civicblue transition-colors">
              Contact
            </Link>
          </nav>

          {/* Right Action / Profile Area */}
          <div className="hidden md:flex items-center gap-3 lg:gap-4 flex-shrink-0">
            {isAuthenticated ? (
              <div className="flex items-center gap-3 lg:gap-4">
                <Link
                  to={getDashboardPath(user?.role)}
                  className="text-right hover:opacity-90 transition-opacity flex flex-col items-end group"
                  title={`${user?.name} (${user?.role})`}
                >
                  <div className="text-xs lg:text-sm font-bold text-maintext group-hover:text-civicblue transition-colors flex items-center justify-end gap-1 whitespace-nowrap">
                    <span>{user?.name || 'User'}</span>
                  </div>
                  <div className="mt-0.5 flex justify-end">
                    {getRoleBadge(user?.role)}
                  </div>
                </Link>
                <button
                  id="navbar-logout-btn"
                  onClick={handleLogout}
                  className="inline-flex items-center justify-center h-8 lg:h-9 px-3 lg:px-4 text-xs lg:text-sm font-medium rounded-lg text-rose-600 hover:text-rose-700 bg-white hover:bg-rose-50 border border-rose-200 shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
                >
                  Logout
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2.5">
                {/* A Smarter City Starts With You - Clickable badge leading to login portals */}
                <Link
                  to="/#login"
                  onClick={(e) => {
                    if (location.pathname === '/') {
                      e.preventDefault();
                      document.getElementById('login')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }
                  }}
                  className="hidden xl:flex items-center gap-3 bg-skyblue/70 hover:bg-blue-100/70 px-4 py-2 rounded-full border border-blue-100 shadow-sm transition-colors cursor-pointer group"
                  title="Click to view all role login portals"
                >
                  <div className="w-8 h-8 rounded-full bg-civicblue flex items-center justify-center text-white shadow-xs group-hover:scale-105 transition-transform">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                    </svg>
                  </div>
                  <div className="text-xs font-semibold text-deepnavy leading-tight text-left">
                    A Smarter City<br /><span className="text-civicblue font-normal">Starts With You</span>
                  </div>
                </Link>

                {/* Primary Login Button on Main Page Header */}
                <Link
                  id="navbar-login-btn"
                  to="/#login"
                  onClick={(e) => {
                    if (location.pathname === '/') {
                      e.preventDefault();
                      document.getElementById('login')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }
                  }}
                  className="inline-flex items-center justify-center gap-2 h-10 px-5 text-sm font-bold rounded-xl bg-gradient-to-r from-civicblue to-brightblue hover:from-blue-700 hover:to-blue-600 text-white shadow-md hover:shadow-lg hover:-translate-y-0.5 transition-all cursor-pointer whitespace-nowrap"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11 16l-4-4m0 0l4-4m-4 4h14m-5 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h7a3 3 0 013 3v1" />
                  </svg>
                  <span>Login</span>
                </Link>
              </div>
            )}
          </div>

          {/* Mobile Menu Button */}
          <div className="flex items-center md:hidden">
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 rounded-lg text-maintext hover:bg-gray-100"
              aria-label="Toggle menu"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                {mobileMenuOpen ? (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                ) : (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16" />
                )}
              </svg>
            </button>
          </div>

        </div>
      </div>

      {/* Mobile Drawer Menu */}
      {mobileMenuOpen && (
        <div className="md:hidden bg-white border-b border-gray-200 px-4 pt-2 pb-6 space-y-3 animate-fade-in shadow-lg">
          <Link
            to="/"
            onClick={() => setMobileMenuOpen(false)}
            className="block px-3 py-2 text-base font-semibold text-civicblue bg-blue-50 rounded-lg"
          >
            Home
          </Link>
          <Link
            to="/#about"
            onClick={() => setMobileMenuOpen(false)}
            className="block px-3 py-2 text-base font-medium text-maintext hover:bg-gray-50 rounded-lg"
          >
            About
          </Link>
          <Link
            to="/#services"
            onClick={() => setMobileMenuOpen(false)}
            className="block px-3 py-2 text-base font-medium text-maintext hover:bg-gray-50 rounded-lg"
          >
            Services
          </Link>
          <Link
            to="/#categories"
            onClick={() => setMobileMenuOpen(false)}
            className="block px-3 py-2 text-base font-medium text-maintext hover:bg-gray-50 rounded-lg"
          >
            Categories
          </Link>
          <Link
            to="/#contact"
            onClick={() => setMobileMenuOpen(false)}
            className="block px-3 py-2 text-base font-medium text-maintext hover:bg-gray-50 rounded-lg"
          >
            Contact
          </Link>

          <div className="pt-3 border-t border-gray-100">
            {isAuthenticated ? (
              <div className="space-y-2">
                <Link
                  to={getDashboardPath(user?.role)}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center justify-between px-3 py-2 hover:bg-gray-50 rounded-lg"
                >
                  <span className="font-semibold text-sm text-deepnavy">{user?.name}</span>
                  {getRoleBadge(user?.role)}
                </Link>
                <button
                  onClick={handleLogout}
                  className="block w-full text-center py-2 text-rose-600 bg-rose-50 rounded-lg text-sm font-medium cursor-pointer"
                >
                  Logout
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                <Link
                  to="/#login"
                  onClick={(e) => {
                    setMobileMenuOpen(false);
                    if (location.pathname === '/') {
                      e.preventDefault();
                      document.getElementById('login')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }
                  }}
                  className="block w-full text-center py-3 bg-gradient-to-r from-civicblue to-brightblue text-white rounded-xl font-bold text-sm shadow-md"
                >
                  Login to Portals
                </Link>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <Link
                    to="/login/citizen"
                    onClick={() => setMobileMenuOpen(false)}
                    className="text-center py-2 bg-emerald-50 text-tealaccent rounded-lg font-semibold text-xs border border-emerald-200"
                  >
                    Citizen Login
                  </Link>
                  <Link
                    to="/login/department-admin"
                    onClick={() => setMobileMenuOpen(false)}
                    className="text-center py-2 bg-blue-50 text-civicblue rounded-lg font-semibold text-xs border border-blue-200"
                  >
                    Admin Login
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
