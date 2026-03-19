import { useEffect, useState } from 'react';
import { LogOut, User, Network } from 'lucide-react';
import { useHealthCheck } from './api/client';
import { useUIStore } from './store/uiStore';
import { useAuthStore } from './store/authStore';
import { useSocket } from './hooks/useSocket';
import TwoPanel from './components/layout/TwoPanel';
import SiteTree from './components/navigation/SiteTree';
import DeviceDetails from './components/device/DeviceDetails';
import DashboardOverview from './components/dashboard/DashboardOverview';
import GroupConfigView from './components/site/GroupConfigView';
import FieldAgentPage from './components/agent/FieldAgentPage';
import LoginPage from './components/auth/LoginPage';

function App() {
  const { token, username, isAuthenticated, login, logout, checkAuth } = useAuthStore();
  const [authChecked, setAuthChecked] = useState(false);

  useEffect(() => {
    const verify = async () => {
      if (token) {
        await checkAuth();
      }
      setAuthChecked(true);
    };
    verify();
  }, []);

  if (!authChecked) {
    return (
      <div className="flex items-center justify-center h-screen" style={{ background: '#0f172a' }}>
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-400 mx-auto mb-4" />
          <p className="text-slate-400 text-sm">Checking authentication...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <LoginPage onLogin={login} />;
  }

  return <MainApp username={username} onLogout={logout} />;
}

function MainApp({ username, onLogout }: { username: string | null; onLogout: () => void }) {
  useSocket();
  const { data: health, isLoading: healthLoading } = useHealthCheck();
  const selectedDeviceId = useUIStore((state) => state.selectedDeviceId);
  const selectedSiteId   = useUIStore((state) => state.selectedSiteId);
  const selectedCategory = useUIStore((state) => state.selectedCategory);
  const showFieldAgent   = useUIStore((state) => state.showFieldAgent);
  const selectDevice = useUIStore((state) => state.selectDevice);

  if (healthLoading) {
    return (
      <div className="flex items-center justify-center h-screen" style={{ background: '#0f172a' }}>
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-400 mx-auto mb-4" />
          <p className="text-slate-400 text-sm">Connecting to services...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col bg-slate-50">
      {/* Header — blue gradient Meraki-style */}
      <header
        className="text-white px-6 py-3 flex items-center justify-between shadow-xl flex-shrink-0"
        style={{ background: 'linear-gradient(to right, #0f2460, #1d4ed8)' }}
      >
        {/* Brand */}
        <div className="flex items-center gap-3">
          <button
            onClick={() => selectDevice(null)}
            className="flex items-center gap-3 hover:opacity-85 transition-opacity group"
            title="Go to dashboard"
          >
            <div className="p-1.5 rounded-lg bg-white/10 group-hover:bg-white/20 transition-colors">
              <Network className="w-5 h-5 text-blue-200" />
            </div>
            <div className="flex flex-col leading-none">
              <span className="text-lg font-bold tracking-tight">{__APP_NAME__}</span>
              <span className="text-blue-300 text-xs font-medium mt-0.5">{__APP_SHORT_NAME__}</span>
            </div>
          </button>
        </div>

        {/* Right side */}
        <div className="flex items-center gap-4">
          {/* Service Status Pills */}
          <div className="hidden sm:flex items-center gap-2">
            <ServicePill label="NetBox"      status={health?.services?.netbox?.status} />
            <ServicePill label="SolarWinds" status={health?.services?.solarwinds?.status} />
            <ServicePill label="Ansible"    status={health?.services?.ansible?.status} />
          </div>

          {/* Divider + User */}
          <div className="flex items-center gap-3 pl-4 border-l border-white/20">
            <div className="flex items-center gap-1.5 text-sm">
              <User className="w-4 h-4 text-blue-300" />
              <span className="text-blue-100 font-medium">{username}</span>
            </div>
            <button
              onClick={onLogout}
              title="Sign out"
              className="p-1.5 rounded text-blue-300 hover:text-white hover:bg-white/10 transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Layout */}
      <TwoPanel
        left={<SiteTree />}
        right={
          showFieldAgent ? (
            <FieldAgentPage />
          ) : selectedDeviceId ? (
            <DeviceDetails deviceId={selectedDeviceId} />
          ) : selectedSiteId ? (
            <GroupConfigView mode="site" id={selectedSiteId} />
          ) : selectedCategory ? (
            <GroupConfigView mode="category" id={selectedCategory} />
          ) : (
            <DashboardOverview />
          )
        }
      />
    </div>
  );
}

/** Small colored pill showing service health in the header */
function ServicePill({ label, status }: { label: string; status?: string }) {
  const healthy = status === 'healthy';
  return (
    <div
      className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
        healthy
          ? 'bg-emerald-900/40 text-emerald-300 border-emerald-700/50'
          : 'bg-red-900/40    text-red-300    border-red-700/50'
      }`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${healthy ? 'bg-emerald-400' : 'bg-red-400'}`} />
      {label}
    </div>
  );
}

export default App;
