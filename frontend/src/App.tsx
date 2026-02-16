import { useEffect, useState } from 'react';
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
  const { token, username, isAuthenticated, login, logout, checkAuth } = useAuthStore();
  const [authChecked, setAuthChecked] = useState(false);

  // Check authentication on mount
  useEffect(() => {
    const verify = async () => {
      if (token) {
        await checkAuth();
      }
      setAuthChecked(true);
    };
    verify();
  }, []);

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
  if (!isAuthenticated) {
    return <LoginPage onLogin={login} />;
  }

  // Show main app
  return <MainApp username={username} onLogout={logout} />;
}

function MainApp({ username, onLogout }: { username: string | null; onLogout: () => void }) {
  useSocket(); // Connect WebSocket for real-time status updates
  const { data: health, isLoading: healthLoading } = useHealthCheck();
  const selectedDeviceId = useUIStore((state) => state.selectedDeviceId);
  const selectDevice = useUIStore((state) => state.selectDevice);

  if (healthLoading) {
    return (
      <div className="flex items-center justify-center h-screen bg-slate-50">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mx-auto mb-4"></div>
          <p className="text-slate-600">Connecting to services...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col bg-slate-50">
      {/* Header */}
      <header className="bg-slate-800 text-white px-6 py-3 flex items-center justify-between shadow-lg">
        <div className="flex items-center gap-4">
          <button
            onClick={() => selectDevice(null)}
            className="flex items-center gap-2 hover:opacity-80 transition-opacity"
            title="Go to dashboard"
          >
            <Home className="w-5 h-5 text-slate-300" />
            <h1 className="text-xl font-bold">{__APP_NAME__}</h1>
          </button>
          <span className="text-slate-400 text-sm">{__APP_SHORT_NAME__}</span>
        </div>
        <div className="flex items-center gap-6">
          {/* Service Status Indicators */}
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 text-sm">
              <StatusDot status={health?.services?.netbox?.status} />
              <span className="text-slate-300">NetBox</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <StatusDot status={health?.services?.solarwinds?.status} />
              <span className="text-slate-300">SolarWinds</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <StatusDot status={health?.services?.ansible?.status} />
              <span className="text-slate-300">Ansible</span>
            </div>
          </div>

          {/* User Menu */}
          <div className="flex items-center gap-3 pl-4 border-l border-slate-600">
            <div className="flex items-center gap-2 text-sm">
              <User className="w-4 h-4 text-slate-400" />
              <span className="text-slate-300">{username}</span>
            </div>
            <button
              onClick={onLogout}
              className="flex items-center gap-1 text-sm text-slate-400 hover:text-white transition-colors"
              title="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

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
  const isHealthy = status === 'healthy';
  return (
    <span
      className={`inline-block w-2 h-2 rounded-full ${isHealthy ? 'bg-green-400' : 'bg-red-400'
        }`}
    />
  );
}

export default App;
