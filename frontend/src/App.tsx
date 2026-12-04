import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { LogOut, User, Home } from 'lucide-react';
import { useHealthCheck } from './api/client';
import { useUIStore } from './store/uiStore';
import { useAuthStore } from './store/authStore';
import { useSocket } from './hooks/useSocket';
import TwoPanel from './components/layout/TwoPanel';
import SiteTree from './components/navigation/SiteTree';
import DeviceDetails from './components/device/DeviceDetails';
import DashboardOverview from './components/dashboard/DashboardOverview';
import LoginPage from './components/auth/LoginPage';

function App() {
  const { user, login, logout, checkAuth } = useAuthStore();
  const [authChecked, setAuthChecked] = useState(false);
  const queryClient = useQueryClient();

  useEffect(() => {
    checkAuth().finally(() => setAuthChecked(true));
  }, [checkAuth]);

  useEffect(() => {
    if (!user) queryClient.clear();
  }, [user, queryClient]);

  // Show loading while checking auth
  if (!authChecked) {
    return (
      <div className="flex items-center justify-center h-screen bg-slate-800">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mx-auto mb-4"></div>
          <p className="text-slate-400">Checking authentication...</p>
        </div>
      </div>
    );
  }

  // Show login page if not authenticated
  if (!user) {
    return <LoginPage onLogin={login} />;
  }

  // Show main app
  return <MainApp username={user.username} onLogout={logout} />;
}

function MainApp({ username, onLogout }: { username: string | null; onLogout: () => Promise<void> }) {
  useSocket(); // Connect WebSocket for real-time status updates
  const { data: health } = useHealthCheck();
  const [logoutError, setLogoutError] = useState(false);
  const selectedDeviceId = useUIStore((state) => state.selectedDeviceId);
  const selectDevice = useUIStore((state) => state.selectDevice);

  return (
    <div className="h-screen flex flex-col bg-slate-50">
      {/* Header */}
      <header className="bg-slate-900 text-white px-4 md:px-6 py-3 flex items-center gap-4 justify-between shadow-lg">
        <div className="flex items-center gap-4">
          <button
            onClick={() => selectDevice(null)}
            className="flex items-center gap-2 hover:opacity-80 transition-opacity"
            title="Go to dashboard"
          >
            <Home className="w-5 h-5 text-slate-300" />
            <h1 className="text-sm md:text-lg font-semibold">{__APP_NAME__}</h1>
          </button>
          <span className="hidden xl:inline text-slate-400 text-sm">2.0</span>
        </div>
        <div className="flex items-center gap-6">
          {/* Service Status Indicators */}
          <div className="hidden md:flex items-center gap-4">
            <div className="flex items-center gap-2 text-sm">
              <StatusDot status={health?.services?.netbox?.status} />
              <span className="text-slate-300">NetBox</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <StatusDot status={health?.services?.solarwinds?.status} />
              <span className="text-slate-300">SolarWinds</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <StatusDot status={health?.services?.catalyst?.status} />
              <span className="text-slate-300">Catalyst Center</span>
            </div>
          </div>

          {/* User Menu */}
          <div className="flex items-center gap-3 pl-4 border-l border-slate-600">
            <div className="flex items-center gap-2 text-sm">
              <User className="w-4 h-4 text-slate-400" />
              <span className="text-slate-300">{username}</span>
            </div>
            <button
              onClick={() => { setLogoutError(false); onLogout().catch(() => setLogoutError(true)); }}
              className="flex items-center gap-1 text-sm text-slate-400 hover:text-white transition-colors"
              aria-label="Sign out" title="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {logoutError && <p role="alert" className="bg-red-50 px-4 py-2 text-sm text-red-700">Could not sign out. Try again.</p>}

      {/* Main Content */}
      <TwoPanel
        left={<SiteTree />}
        right={
          selectedDeviceId ? (
            <DeviceDetails deviceId={selectedDeviceId} />
          ) : (
            <DashboardOverview />
          )
        }
      />
    </div>
  );
}

function StatusDot({ status }: { status?: string }) {
  const color = status === 'healthy' ? 'bg-emerald-400' : status === 'unhealthy' ? 'bg-red-400' : 'bg-slate-500';
  return (
    <span title={status ?? 'Checking'}
      className={`inline-block w-2 h-2 rounded-full ${color}`}
    />
  );
}

export default App;
