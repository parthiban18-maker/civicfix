import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function DeptAdminLogin() {
  const { login, API_BASE } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [backendStatus, setBackendStatus] = useState('checking'); // 'online' | 'offline' | 'checking'

  useEffect(() => {
    fetch(`${API_BASE}/departments`)
      .then(res => {
        if (res.ok) setBackendStatus('online');
        else setBackendStatus('offline');
      })
      .catch(() => setBackendStatus('offline'));
  }, [API_BASE]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(email, password, 'DEPT_ADMIN');
      navigate('/admin/dashboard');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#EAF5FF] via-[#F4F8FD] to-blue-50 flex flex-col justify-center py-10 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-lg text-center px-4">
        <Link to="/" className="inline-flex items-center gap-2 mb-3 group">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-civicblue to-brightblue text-white flex items-center justify-center shadow-md">
            <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
            </svg>
          </div>
          <span className="text-2xl font-extrabold text-deepnavy">
            Civic<span className="text-civicblue">Fix</span>
          </span>
        </Link>

        <h2 className="text-3xl font-extrabold text-deepnavy tracking-tight">
          Department Admin Portal
        </h2>
        <p className="mt-1.5 text-xs text-mutedtext">
          Sector-isolated administrative control for municipal complaint resolution.
        </p>
      </div>

      <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-lg px-4">
        <div className="bg-white py-7 px-6 shadow-xl rounded-3xl sm:px-9 border border-blue-100 relative overflow-hidden">
          
          {/* Accent Bar */}
          <div className="absolute top-0 left-0 right-0 h-2 bg-gradient-to-r from-civicblue to-brightblue" />

          <div className="flex justify-between items-center mb-4 pb-2 border-b border-slate-100">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Department Admin
            </span>
          </div>

          {backendStatus === 'offline' && (
            <div className="mb-4 p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs flex items-start gap-2 shadow-xs">
              <span className="text-base flex-shrink-0">⚠️</span>
              <div>
                <p className="font-bold">Backend Service Offline</p>
                <p className="text-[11px] text-amber-800 mt-0.5">
                  Cannot connect to CivicFix backend. Please ensure the backend server is running.
                </p>
              </div>
            </div>
          )}

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
              <svg className="w-4 h-4 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
              </svg>
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy mb-1">
                Departmental Email Address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Enter department admin email"
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 focus:ring-2 focus:ring-civicblue focus:border-civicblue text-xs text-maintext transition-all"
              />
            </div>

            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="block text-xs font-bold uppercase tracking-wider text-deepnavy">
                  Administrative Password
                </label>
                <Link to="/forgot-password" className="text-xs font-semibold text-civicblue hover:underline">
                  Forgot Password?
                </Link>
              </div>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 focus:ring-2 focus:ring-civicblue focus:border-civicblue text-xs text-maintext transition-all pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 text-xs"
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-civicblue to-brightblue hover:from-blue-700 hover:to-blue-600 text-white font-bold text-xs shadow-md hover:shadow-lg transition-all disabled:opacity-50"
            >
              {loading ? 'Authenticating...' : 'Sign In to Department Portal'}
            </button>
          </form>

          <div className="mt-5 text-center text-xs text-mutedtext">
            <span>Official Municipal Department Portal</span>
            <span className="text-slate-500 font-medium block mt-0.5">Your assigned department jurisdiction is loaded automatically from your account.</span>
          </div>

          <div className="mt-3 text-center">
            <Link to="/" className="text-xs text-slate-500 hover:text-slate-700 flex items-center justify-center gap-1">
              <span>←</span>
              <span>Back to Home</span>
            </Link>
          </div>

        </div>
      </div>
    </div>
  );
}
