import { useState, useMemo } from 'react';
import { Activity, Server, Building2, Wifi, Clock, RefreshCw, FileText, HardDrive, Loader2, CheckCircle, XCircle } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useDashboard, useSites, useSWRecentEvents, useSWSiteEvents, useSWRecentSyslogs, useBackupAll, useJob } from '../../api/client';
import LogEntryRow from '../analytics/LogEntryRow';
import JobHistory from './JobHistory';

const TIME_RANGES = [
  { label: '1 Hour', value: '1h', ms: 60 * 60 * 1000 },
  { label: '6 Hours', value: '6h', ms: 6 * 60 * 60 * 1000 },
  { label: '24 Hours', value: '24h', ms: 24 * 60 * 60 * 1000 },
  { label: '3 Days', value: '3d', ms: 3 * 24 * 60 * 60 * 1000 },
  { label: '7 Days', value: '7d', ms: 7 * 24 * 60 * 60 * 1000 },
];

export default function DashboardOverview() {
  const queryClient = useQueryClient();
  const { data: dashboard, isLoading, error } = useDashboard();
  const { data: sites } = useSites();
  const [selectedSiteFilter, setSelectedSiteFilter] = useState<string | null>(null);
  const [timeRange, setTimeRange] = useState('24h');
  const [backupAllJobId, setBackupAllJobId] = useState<string | null>(null);

  const backupAll = useBackupAll();
  const { data: backupAllJob } = useJob(backupAllJobId || '');

  const handleBackupAll = async () => {
    const job = await backupAll.mutateAsync();
    setBackupAllJobId(job.id);
  };

  const startTime = useMemo(() => {
    const range = TIME_RANGES.find(r => r.value === timeRange);
    if (!range) return undefined;
    return new Date(Date.now() - range.ms).toISOString();
  }, [timeRange]);

  // Always call both hooks (React rules), enable based on filter
  const { data: globalEvents, isLoading: globalLoading } = useSWRecentEvents(50, startTime);
  const { data: siteEvents, isLoading: siteLoading } = useSWSiteEvents(
    selectedSiteFilter,
    startTime,
    100
  );

  const { data: recentSyslogs, isLoading: syslogsLoading } = useSWRecentSyslogs(50, startTime);

  const recentEvents = selectedSiteFilter ? siteEvents : globalEvents;
  const eventsLoading = selectedSiteFilter ? siteLoading : globalLoading;

  if (isLoading) {
    return (
      <div className="p-6">
        <div className="animate-pulse space-y-6">
          <div className="h-8 bg-slate-200 rounded w-48" />
          <div className="grid grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-24 bg-slate-200 rounded" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6">
        <div className="bg-red-50 border border-red-200 rounded-lg p-4">
          <p className="text-red-700">Failed to load dashboard data</p>
        </div>
      </div>
    );
  }

  const swConnected = dashboard?.solarwinds?.connected ?? false;

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-2xl font-bold text-slate-800">Network Overview</h2>
        <p className="text-slate-500 mt-1">
          Organization-Wide Network Infrastructure Status
        </p>
      </div>

      {/* Global Actions */}
      <div className="bg-white rounded-lg shadow-sm border border-slate-200 p-4">
        <h3 className="font-semibold text-slate-800 mb-3">Global Actions</h3>
        <div className="flex items-center gap-4">
          <button
            onClick={handleBackupAll}
            disabled={backupAll.isPending || backupAllJob?.status === 'running'}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
          >
            {backupAllJob?.status === 'running' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <HardDrive className="w-4 h-4" />
            )}
            {backupAllJob?.status === 'running' ? 'Backup Running...' : 'Backup All Devices'}
          </button>

          {backupAllJob?.status === 'success' && (
            <span className="flex items-center gap-1.5 text-sm text-green-600">
              <CheckCircle className="w-4 h-4" />
              Backup complete
            </span>
          )}
          {backupAllJob?.status === 'failed' && (
            <span className="flex items-center gap-1.5 text-sm text-red-600">
              <XCircle className="w-4 h-4" />
              Backup failed — check job history
            </span>
          )}
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Sites */}
        <div className="bg-white rounded-lg shadow-sm border border-slate-200 p-4">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-100 rounded-lg">
              <Building2 className="w-5 h-5 text-blue-600" />
            </div>
            <div>
              <p className="text-2xl font-bold text-slate-800">
                {dashboard?.sites.total || 0}
              </p>
              <p className="text-sm text-slate-500">Sites</p>
            </div>
          </div>
        </div>

        {/* Total Devices */}
        <div className="bg-white rounded-lg shadow-sm border border-slate-200 p-4">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-green-100 rounded-lg">
              <Server className="w-5 h-5 text-green-600" />
            </div>
            <div>
              <p className="text-2xl font-bold text-slate-800">
                {dashboard?.devices.total || 0}
              </p>
              <p className="text-sm text-slate-500">Devices</p>
            </div>
          </div>
        </div>

        {/* SolarWinds Status */}
        <div className="bg-white rounded-lg shadow-sm border border-slate-200 p-4">
          <div className="flex items-center gap-3">
            <div className={`p-2 rounded-lg ${swConnected ? 'bg-green-100' : 'bg-red-100'}`}>
              <Wifi className={`w-5 h-5 ${swConnected ? 'text-green-600' : 'text-red-600'}`} />
            </div>
            <div>
              <p className="text-2xl font-bold text-slate-800">
                {swConnected ? 'Online' : 'Offline'}
              </p>
              <p className="text-sm text-slate-500">SolarWinds</p>
            </div>
          </div>
        </div>

        {/* Devices Down/Critical */}
        <div className="bg-white rounded-lg shadow-sm border border-slate-200 p-4">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-red-100 rounded-lg">
              <Activity className="w-5 h-5 text-red-600" />
            </div>
            <div>
              <p className="text-2xl font-bold text-slate-800">
                {(dashboard?.devices.byStatus.critical || 0) + (dashboard?.devices.byStatus.offline || 0)}
              </p>
              <p className="text-sm text-slate-500">Critical/Offline</p>
            </div>
          </div>
        </div>
      </div>

      {/* Device Status Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Device Status */}
        <div className="bg-white rounded-lg shadow-sm border border-slate-200 p-4">
          <h3 className="font-semibold text-slate-800 mb-4">Device Status</h3>
          <div className="space-y-3">
            <StatusBar
              label="Healthy"
              count={dashboard?.devices.byStatus.healthy || 0}
              total={dashboard?.devices.total || 1}
              color="bg-green-500"
            />
            <StatusBar
              label="Warning"
              count={dashboard?.devices.byStatus.warning || 0}
              total={dashboard?.devices.total || 1}
              color="bg-yellow-500"
            />
            <StatusBar
              label="Critical"
              count={dashboard?.devices.byStatus.critical || 0}
              total={dashboard?.devices.total || 1}
              color="bg-red-500"
            />
            <StatusBar
              label="Unknown"
              count={dashboard?.devices.byStatus.unknown || 0}
              total={dashboard?.devices.total || 1}
              color="bg-gray-400"
            />
          </div>
        </div>

        {/* Monitoring Info */}
        <div className="bg-white rounded-lg shadow-sm border border-slate-200 p-4">
          <h3 className="font-semibold text-slate-800 mb-4">Monitoring</h3>
          <div className="space-y-3">
            <div className="flex items-center justify-between p-2 bg-slate-50 rounded">
              <span className="text-sm text-slate-600">SolarWinds</span>
              <span className={`text-sm font-medium ${swConnected ? 'text-green-600' : 'text-red-600'}`}>
                {swConnected ? 'Connected' : 'Disconnected'}
              </span>
            </div>
            <div className="flex items-center justify-between p-2 bg-slate-50 rounded">
              <span className="text-sm text-slate-600">Total Devices</span>
              <span className="text-sm font-medium text-slate-700">{dashboard?.devices.total || 0}</span>
            </div>
            <div className="flex items-center justify-between p-2 bg-slate-50 rounded">
              <span className="text-sm text-slate-600">Healthy</span>
              <span className="text-sm font-medium text-green-600">{dashboard?.devices.byStatus.healthy || 0}</span>
            </div>
            <div className="flex items-center justify-between p-2 bg-slate-50 rounded">
              <span className="text-sm text-slate-600">Critical/Offline</span>
              <span className="text-sm font-medium text-red-600">{(dashboard?.devices.byStatus.critical || 0) + (dashboard?.devices.byStatus.offline || 0)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Recent Events */}
      <div className="bg-white rounded-lg shadow-sm border border-slate-200 p-4">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold text-slate-800">Recent Events</h3>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-slate-400" />
              <select
                value={timeRange}
                onChange={(e) => setTimeRange(e.target.value)}
                className="text-sm border border-slate-300 rounded-md px-2 py-1 bg-white"
              >
                {TIME_RANGES.map(r => (
                  <option key={r.value} value={r.value}>{r.label}</option>
                ))}
              </select>
            </div>
            <select
              value={selectedSiteFilter || ''}
              onChange={(e) => setSelectedSiteFilter(e.target.value || null)}
              className="text-sm border border-slate-300 rounded-md px-2 py-1 bg-white"
            >
              <option value="">All Sites</option>
              {sites?.map(site => (
                <option key={site.facilityId} value={site.facilityId}>
                  {site.facilityId} - {site.name}
                </option>
              ))}
            </select>
            <button
              onClick={() => {
                queryClient.invalidateQueries({ queryKey: ['swRecentEvents'] });
                queryClient.invalidateQueries({ queryKey: ['swSiteEvents'] });
              }}
              className="flex items-center gap-1 text-sm text-blue-600 hover:text-blue-800 transition-colors"
              title="Refresh events"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${eventsLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>
        {eventsLoading ? (
          <div className="animate-pulse space-y-2">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-16 bg-slate-100 rounded" />
            ))}
          </div>
        ) : recentEvents && recentEvents.length > 0 ? (
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {recentEvents.map(entry => (
              <LogEntryRow key={entry.id} entry={entry} />
            ))}
          </div>
        ) : (
          <div className="bg-green-50 border border-green-200 rounded-lg p-4 text-center">
            <p className="text-green-700 text-sm">No recent events</p>
          </div>
        )}
      </div>

      {/* Recent Syslog (Warning/Error/Critical) */}
      <div className="bg-white rounded-lg shadow-sm border border-slate-200 p-4">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-purple-600" />
            <h3 className="font-semibold text-slate-800">Recent Syslog</h3>
            <span className="text-xs bg-purple-100 text-purple-700 px-2 py-0.5 rounded-full font-medium">
              Warning+
            </span>
          </div>
          <button
            onClick={() => queryClient.invalidateQueries({ queryKey: ['swRecentSyslogs'] })}
            className="flex items-center gap-1 text-sm text-blue-600 hover:text-blue-800 transition-colors"
            title="Refresh syslog"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syslogsLoading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
        {syslogsLoading ? (
          <div className="animate-pulse space-y-2">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-16 bg-slate-100 rounded" />
            ))}
          </div>
        ) : recentSyslogs && recentSyslogs.length > 0 ? (
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {recentSyslogs.map(entry => (
              <LogEntryRow key={entry.id} entry={entry} />
            ))}
          </div>
        ) : (
          <div className="bg-green-50 border border-green-200 rounded-lg p-4 text-center">
            <p className="text-green-700 text-sm">No warning/critical syslog messages</p>
          </div>
        )}
      </div>

      {/* Job History */}
      <JobHistory />

      {/* Instructions */}
      <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
        <h3 className="font-semibold text-blue-800 mb-2">Getting Started</h3>
        <p className="text-blue-700 text-sm">
          Select a site from the left panel to expand it, then click on a device
          to view its details, SolarWinds monitoring data, and automation options.
        </p>
      </div>
    </div>
  );
}

function StatusBar({
  label,
  count,
  total,
  color
}: {
  label: string;
  count: number;
  total: number;
  color: string;
}) {
  const percentage = total > 0 ? (count / total) * 100 : 0;

  return (
    <div className="flex items-center gap-3">
      <span className="text-sm text-slate-600 w-20">{label}</span>
      <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
        <div
          className={`h-full ${color} transition-all duration-300`}
          style={{ width: `${percentage}%` }}
        />
      </div>
      <span className="text-sm font-medium text-slate-700 w-8 text-right">
        {count}
      </span>
    </div>
  );
}
