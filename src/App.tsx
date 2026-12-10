import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ControlCenterLayout } from './layouts/ControlCenterLayout';
import { LandingPage } from './pages/LandingPage';
import { ForgotPasswordPage, LoginPage, RegisterPage } from './pages/AuthPages';
import { DashboardPage } from './pages/DashboardPage';
import { MonitoringPage } from './pages/MonitoringPage';
import { Explorer3DPage } from './pages/Explorer3DPage';
import { PipelinesPage } from './pages/PipelinesPage';
import { LeakagePage } from './pages/LeakagePage';
import { AnomaliesPage } from './pages/AnomaliesPage';
import { ForecastPage } from './pages/ForecastPage';
import { ShortagePage } from './pages/ShortagePage';
import { AlertsPage } from './pages/AlertsPage';
import { InspectionsPage } from './pages/InspectionsPage';
import { ReportsPage } from './pages/ReportsPage';
import { AdminPage } from './pages/AdminPage';

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, authReady } = useAuth();
  const location = useLocation();

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-600">
        Initializing AquaSentinel control session...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  return <>{children}</>;
}

function AdminRoute({ children }: { children: ReactNode }) {
  const { isAdmin } = useAuth();
  if (!isAdmin) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-2">
        <h2 className="font-display text-lg font-bold text-slate-900">
          Administrator Clearance Required
        </h2>
        <p className="text-sm text-slate-600">
          Your account is assigned the Water Management Officer role. Contact a system
          administrator to modify roles, thresholds, or system datasets.
        </p>
      </div>
    );
  }
  return <>{children}</>;
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            {/* Public Routes */}
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />

            {/* Authenticated Control Centre Routes */}
            <Route
              element={
                <ProtectedRoute>
                  <ControlCenterLayout />
                </ProtectedRoute>
              }
            >
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/monitoring" element={<MonitoringPage />} />
              <Route path="/explorer-3d" element={<Explorer3DPage />} />
              <Route path="/pipelines" element={<PipelinesPage />} />
              <Route path="/leakage" element={<LeakagePage />} />
              <Route path="/anomalies" element={<AnomaliesPage />} />
              <Route path="/forecast" element={<ForecastPage />} />
              <Route path="/shortage" element={<ShortagePage />} />
              <Route path="/alerts" element={<AlertsPage />} />
              <Route path="/inspections" element={<InspectionsPage />} />
              <Route path="/reports" element={<ReportsPage />} />
              <Route
                path="/admin"
                element={
                  <AdminRoute>
                    <AdminPage />
                  </AdminRoute>
                }
              />
            </Route>

            {/* Fallback */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
  );
}
