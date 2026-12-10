import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  Box,
  ClipboardCheck,
  Droplets,
  FileSpreadsheet,
  Gauge,
  GitBranch,
  LayoutDashboard,
  LogOut,
  Menu,
  Shield,
  TrendingUp,
  Waves,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';

interface NavGroup {
  heading: string;
  items: Array<{
    to: string;
    label: string;
    icon: typeof LayoutDashboard;
    adminOnly?: boolean;
  }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    heading: 'Operations',
    items: [
      { to: '/dashboard', label: 'Main Dashboard', icon: LayoutDashboard },
      { to: '/monitoring', label: 'Water Monitoring', icon: Activity },
      { to: '/explorer-3d', label: '3D Pipeline Explorer', icon: Box },
      { to: '/pipelines', label: 'Pipeline Management', icon: GitBranch },
    ],
  },
  {
    heading: 'Machine Learning',
    items: [
      { to: '/leakage', label: 'Leakage Detection', icon: Droplets },
      { to: '/anomalies', label: 'Anomaly Detection', icon: AlertTriangle },
      { to: '/forecast', label: 'Demand Forecasting', icon: TrendingUp },
      { to: '/shortage', label: 'Shortage Prediction', icon: Waves },
    ],
  },
  {
    heading: 'Response & Governance',
    items: [
      { to: '/alerts', label: 'Alerts & Notifications', icon: Bell },
      { to: '/inspections', label: 'Inspection Priority', icon: ClipboardCheck },
      { to: '/reports', label: 'Reports & Analytics', icon: FileSpreadsheet },
      { to: '/admin', label: 'Admin Panel', icon: Shield, adminOnly: true },
    ],
  },
];

const ROUTE_TITLES: Record<string, string> = {
  '/dashboard': 'Main Operations Dashboard',
  '/monitoring': 'Real-Time Sensor Monitoring',
  '/explorer-3d': '3D Pipeline Network Explorer',
  '/pipelines': 'Pipeline Asset Inventory',
  '/leakage': 'Random Forest Leakage Detection',
  '/anomalies': 'Isolation Forest Anomaly Detection',
  '/forecast': 'XGBoost & Time-Series Demand Forecasting',
  '/shortage': 'Area-Wise Water Shortage Analysis',
  '/alerts': 'Alerts & Notification Queue',
  '/inspections': 'Inspection Prioritisation',
  '/reports': 'Reports & Export Center',
  '/admin': 'System Administration & Audit',
};

export function ControlCenterLayout() {
  const { user, isAdmin, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [unreadAlerts, setUnreadAlerts] = useState<number>(0);

  useEffect(() => {
    let active = true;
    api
      .getAlerts({ status: 'New' })
      .then((res) => {
        if (active) setUnreadAlerts(res.unreadCount);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [location.pathname]);

  const currentTitle = ROUTE_TITLES[location.pathname] || 'AquaSentinel Control Centre';

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-[#07162b] text-slate-200 border-r border-slate-800">
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800/80">
          <Link
            to="/"
            className="font-display text-lg font-bold tracking-tight text-white flex items-center gap-2.5 whitespace-nowrap"
          >
            <Gauge className="w-5 h-5 text-sky-400 shrink-0" />
            AquaSentinel
          </Link>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-6" aria-label="Control centre navigation">
          {NAV_GROUPS.map((group) => {
            const visibleItems = group.items.filter((item) => !item.adminOnly || isAdmin);
            if (visibleItems.length === 0) return null;
            return (
              <div key={group.heading}>
                <p className="px-3 mb-2 text-xs font-medium text-slate-400">{group.heading}</p>
                <div className="space-y-0.5">
                  {visibleItems.map((item) => {
                    const Icon = item.icon;
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        className={({ isActive }) =>
                          `flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                            isActive
                              ? 'bg-sky-600/20 text-white border border-sky-500/30'
                              : 'text-slate-300 hover:bg-white/5 hover:text-white border border-transparent'
                          }`
                        }
                      >
                        <span className="flex items-center gap-2.5 truncate">
                          <Icon className="w-4 h-4 shrink-0 text-sky-400" />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {item.to === '/alerts' && unreadAlerts > 0 && (
                          <span className="font-mono text-xs font-semibold text-amber-300 tabular-nums">
                            {unreadAlerts}
                          </span>
                        )}
                      </NavLink>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800/80 text-xs text-slate-300 space-y-2">
          <div className="truncate font-medium text-white">{user?.displayName}</div>
          <div className="flex items-center justify-between text-slate-400">
            <span className="truncate">{user?.role}</span>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1 text-slate-300 hover:text-white transition-colors whitespace-nowrap"
              aria-label="Sign out"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign out
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-[#07162b] text-slate-200 flex flex-col h-full">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-800">
              <span className="font-display font-bold text-white flex items-center gap-2">
                <Gauge className="w-4 h-4 text-sky-400" />
                AquaSentinel
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 text-slate-300 hover:text-white"
                aria-label="Close navigation menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
              {NAV_GROUPS.map((group) => {
                const visibleItems = group.items.filter((item) => !item.adminOnly || isAdmin);
                if (visibleItems.length === 0) return null;
                return (
                  <div key={group.heading}>
                    <p className="px-3 mb-1.5 text-xs font-medium text-slate-400">{group.heading}</p>
                    <div className="space-y-1">
                      {visibleItems.map((item) => {
                        const Icon = item.icon;
                        return (
                          <NavLink
                            key={item.to}
                            to={item.to}
                            onClick={() => setMobileMenuOpen(false)}
                            className={({ isActive }) =>
                              `flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium ${
                                isActive ? 'bg-sky-600/25 text-white' : 'text-slate-300 hover:bg-white/5'
                              }`
                            }
                          >
                            <Icon className="w-4 h-4 text-sky-400 shrink-0" />
                            {item.label}
                          </NavLink>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-800 flex items-center justify-between text-xs">
              <span className="text-slate-300 truncate">{user?.email}</span>
              <button
                type="button"
                onClick={handleLogout}
                className="text-sky-300 hover:text-white font-medium whitespace-nowrap ml-2"
              >
                Sign out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-base sm:text-lg font-bold text-slate-900 truncate">
                {currentTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-5 shrink-0 text-xs text-slate-600">
            <span className="hidden md:inline-flex items-center gap-1.5 font-mono text-slate-600 whitespace-nowrap">
              <BarChart3 className="w-3.5 h-3.5 text-sky-700" />
              Simulated Telemetry Source
            </span>
            <Link
              to="/alerts"
              className="inline-flex items-center gap-1.5 text-slate-700 hover:text-sky-700 font-medium whitespace-nowrap"
            >
              <Bell className="w-4 h-4" />
              <span className="hidden sm:inline">Alerts</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                ({unreadAlerts})
              </span>
            </Link>
            <Link
              to="/explorer-3d"
              className="hidden sm:inline-flex items-center px-3 py-1.5 rounded-lg bg-[#07162b] text-white text-xs font-medium hover:bg-[#0c2340] transition-colors whitespace-nowrap"
            >
              3D Network
            </Link>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="max-w-[1360px] mx-auto">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
