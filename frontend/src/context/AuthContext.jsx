import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { API_BASE } from '../config/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem('civicfix_token') || '');
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem('civicfix_user');
    if (!saved) return null;
    try {
      return JSON.parse(saved);
    } catch {
      localStorage.removeItem('civicfix_user');
      return null;
    }
  });
  const [loading, setLoading] = useState(true);

  const logout = useCallback(() => {
    setToken('');
    setUser(null);
    localStorage.removeItem('civicfix_token');
    localStorage.removeItem('civicfix_user');
  }, []);

  const verifySession = useCallback(async (activeToken) => {
    if (!activeToken) {
      setLoading(false);
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/auth/me`, {
        headers: { Authorization: `Bearer ${activeToken}` }
      });
      if (!res.ok) {
        throw new Error('Session expired or revoked');
      }
      const userData = await res.json();
      setUser(userData);
      localStorage.setItem('civicfix_user', JSON.stringify(userData));
    } catch {
      logout();
    } finally {
      setLoading(false);
    }
  }, [logout]);

  useEffect(() => {
    verifySession(token);
  }, [token, verifySession]);

  // Re-validate session when returning focus and auto-logout on 401 from protected API calls
  useEffect(() => {
    if (!token) return undefined;

    const nativeFetch = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const response = await nativeFetch(input, init);
      try {
        const reqUrl = typeof input === 'string' ? input : input?.url || '';
        const isApiRequest = reqUrl.startsWith(API_BASE);
        const isAuthEndpoint = reqUrl.startsWith(`${API_BASE}/auth/login`) || reqUrl.startsWith(`${API_BASE}/auth/register`);
        if (isApiRequest && !isAuthEndpoint && response.status === 401) {
          logout();
        }
      } catch {
        // Preserve response on passive inspection failures
      }
      return response;
    };

    const handleFocus = () => {
      verifySession(token);
    };
    window.addEventListener('focus', handleFocus);

    return () => {
      window.fetch = nativeFetch;
      window.removeEventListener('focus', handleFocus);
    };
  }, [token, logout, verifySession]);

  const login = async (email, password, expectedRole) => {
    try {
      const res = await fetch(`${API_BASE}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, expectedRole })
      });
      let data = {};
      try {
        data = await res.json();
      } catch (parseErr) {
        throw new Error(`Server returned invalid response (${res.status} ${res.statusText})`);
      }
      if (!res.ok) {
        throw new Error(data.error || `Authentication failed (${res.status})`);
      }
      setToken(data.token);
      setUser(data.user);
      localStorage.setItem('civicfix_token', data.token);
      localStorage.setItem('civicfix_user', JSON.stringify(data.user));
      return data.user;
    } catch (err) {
      console.error('[CivicFix Auth Error]', err);
      if (err.name === 'TypeError' || err.message?.toLowerCase().includes('failed to fetch')) {
        throw new Error('CivicFix backend service is unreachable. Please ensure the backend server is running.');
      }
      throw err;
    }
  };

  const getDashboardPath = (role) => {
    switch (role) {
      case 'CITIZEN': return '/citizen/dashboard';
      case 'DEPT_ADMIN': return '/admin/dashboard';
      case 'WORKER': return '/worker/dashboard';
      case 'SUPER_ADMIN': return '/super-admin/dashboard';
      case 'UNIFIED_ADMIN': return '/unified-admin/dashboard';
      default: return '/';
    }
  };

  return (
    <AuthContext.Provider value={{
      token,
      user,
      loading,
      login,
      logout,
      isAuthenticated: !!token && !!user,
      getDashboardPath,
      API_BASE
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
}
