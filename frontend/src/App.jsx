import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';

import Navbar from './components/Navbar';
import Footer from './components/Footer';

import Home from './pages/Home';
import CitizenLogin from './pages/CitizenLogin';
import DeptAdminLogin from './pages/DeptAdminLogin';
import WorkerLogin from './pages/WorkerLogin';
import SuperAdminLogin from './pages/SuperAdminLogin';
import Register from './pages/Register';
import ForgotPassword from './pages/ForgotPassword';

import CitizenDashboard from './pages/CitizenDashboard';
import DeptAdminDashboard from './pages/DeptAdminDashboard';
import WorkerDashboard from './pages/WorkerDashboard';
import SuperAdminDashboard from './pages/SuperAdminDashboard';
import UnifiedAdminLogin from './pages/UnifiedAdminLogin';
import UnifiedAdminDashboard from './pages/UnifiedAdminDashboard';
import LegalInfo from './pages/LegalInfo';
import ErrorBoundary from './components/ErrorBoundary';

function ProtectedRoute({ children, allowedRoles }) {
  const { user, isAuthenticated, loading, getDashboardPath } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F8FD]">
        <div className="w-10 h-10 border-4 border-civicblue border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  if (!isAuthenticated) {
    // Redirect to matching login portal based on required role
    if (allowedRoles.includes('CITIZEN')) return <Navigate to="/login/citizen" replace />;
    if (allowedRoles.includes('DEPT_ADMIN')) return <Navigate to="/login/department-admin" replace />;
    if (allowedRoles.includes('WORKER')) return <Navigate to="/login/worker" replace />;
    if (allowedRoles.includes('UNIFIED_ADMIN')) return <Navigate to="/login/unified-admin" replace />;
    if (allowedRoles.includes('SUPER_ADMIN')) return <Navigate to="/login/super-admin" replace />;
    return <Navigate to="/login/citizen" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to={getDashboardPath(user.role)} replace />;
  }

  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <div className="min-h-screen flex flex-col bg-[#F4F8FD] text-[#183153]">
          <Navbar />
          
          <main className="flex-grow">
            <ErrorBoundary>
              <Routes>
                {/* Public Landing & Informational */}
                <Route path="/" element={<Home />} />
                <Route path="/login" element={<Navigate to="/#login" replace />} />
                <Route path="/portals" element={<Navigate to="/#login" replace />} />

                {/* 5 Dedicated Role Login Portals */}
                <Route path="/login/citizen" element={<CitizenLogin />} />
                <Route path="/login/department-admin" element={<DeptAdminLogin />} />
                <Route path="/login/worker" element={<WorkerLogin />} />
                <Route path="/login/super-admin" element={<SuperAdminLogin />} />
                <Route path="/login/unified-admin" element={<UnifiedAdminLogin />} />

                {/* Citizen Registration & Password Recovery */}
                <Route path="/register" element={<Register />} />
                <Route path="/forgot-password" element={<ForgotPassword />} />
                <Route path="/privacy" element={<LegalInfo mode="privacy" />} />
                <Route path="/terms" element={<LegalInfo mode="terms" />} />

                {/* Role-Specific Protected Dashboards */}
                <Route
                  path="/citizen/dashboard"
                  element={
                    <ProtectedRoute allowedRoles={['CITIZEN']}>
                      <CitizenDashboard />
                    </ProtectedRoute>
                  }
                />

                <Route
                  path="/admin/dashboard"
                  element={
                    <ProtectedRoute allowedRoles={['DEPT_ADMIN', 'SUPER_ADMIN']}>
                      <DeptAdminDashboard />
                    </ProtectedRoute>
                  }
                />

                <Route
                  path="/worker/dashboard"
                  element={
                    <ProtectedRoute allowedRoles={['WORKER']}>
                      <WorkerDashboard />
                    </ProtectedRoute>
                  }
                />

                <Route
                  path="/super-admin/dashboard"
                  element={
                    <ProtectedRoute allowedRoles={['SUPER_ADMIN']}>
                      <SuperAdminDashboard />
                    </ProtectedRoute>
                  }
                />

                <Route
                  path="/unified-admin/dashboard"
                  element={
                    <ProtectedRoute allowedRoles={['UNIFIED_ADMIN', 'SUPER_ADMIN']}>
                      <UnifiedAdminDashboard />
                    </ProtectedRoute>
                  }
                />

                {/* Catch-all redirect */}
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </ErrorBoundary>
          </main>

          <Footer />
        </div>
      </BrowserRouter>
    </AuthProvider>
  );
}