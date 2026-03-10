import { useState, useMemo } from 'react';
import {
  Activity, Server, Building2, Wifi, Clock, RefreshCw,
  FileText, HardDrive, Loader2, CheckCircle, XCircle,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useDashboard, useSites, useSWRecentEvents, useSWSiteEvents,
  useSWRecentSyslogs, useSWSiteSyslogs, useBackupAll, useJob,
} from '../../api/client';
import LogEntryRow from '../analytics/LogEntryRow';
import JobHistory from './JobHistory';

const TIME_RANGES = [
  { label: '1 Hour',  value: '1h',  ms: 60 * 60 * 1000 },
  { label: '6 Hours', value: '6h',  ms: 6  * 60 * 60 * 1000 },
  { label: '24 Hours',value: '24h', ms: 24 * 60 * 60 * 1000 },
  { label: '3 Days',  value: '3d',  ms: 3  * 24 * 60 * 60 * 1000 },
  { label: '7 Days',  value: '7d',  ms: 7  * 24 * 60 * 60 * 1000 },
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
    const range = TIME_RANGES.find((r) => r.value === timeRange);
    return range ? new Date(Date.now() - range.ms).toISOString() : undefined;
  }, [timeRange]);

  const { data: globalEvents,  isLoading: globalLoading,        isError: globalEventsError        } = useSWRecentEvents(100, startTime);
  const { data: siteEvents,    isLoading: siteLoading,          isError: siteEventsError          } = useSWSiteEvents(selectedSiteFilter, startTime, 100);
  const { data: globalSyslogs, isLoading: globalSyslogsLoading, isError: globalSyslogsError       } = useSWRecentSyslogs(100, startTime);
  const { data: siteSyslogs,   isLoading: siteSyslogsLoading,   isError: siteSyslogsError         } = useSWSiteSyslogs(selectedSiteFilter, startTime, 100);

  const recentEvents   = selectedSiteFilter ? siteEvents   : globalEvents;
  const eventsLoading  = selectedSiteFilter ? siteLoading  : globalLoading;
  const eventsError    = selectedSiteFilter ? siteEventsError  : globalEventsError;
  const recentSyslogs  = selectedSiteFilter ? siteSyslogs  : globalSyslogs;
  const syslogsLoading = selectedSiteFilter ? siteSyslogsLoading : globalSyslogsLoading;
  const syslogsError   = selectedSiteFilter ? siteSyslogsError  : globalSyslogsError;

  if (isLoading) {
    return (
      <div className="p-6">
        <div className="animate-pulse space-y-6">
          <div className="h-8 bg-slate-200 rounded w-48" />
          <div className="grid grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => <div key={i} className="h-24 bg-slate-200 rounded" />)}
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

  const swConnected    = dashboard?.solarwinds?.connected ?? false;
  const totalCritical  = (dashboard?.devices.byStatus.critical  || 0)
                       + (dashboard?.devices.byStatus.offline   || 0);

  return (
    <div className="p-6 space-y-6">
      {/* ── Header ──────────────────────────────────────────── */}
      <div>
        <h2 className="text-2xl font-bold text-slate-800">Network Overview</h2>
        <p className="text-slate-500 mt-0.5 text-sm">Organization-Wide Network Infrastructure Status</p>
      </div>

      {/* ── Global Actions ──────────────────────────────────── */}
      <div className="card">
        <div className="card-header">
          <HardDrive className="w-5 h-5 text-blue-600" />
          <h3 className="font-semibold text-slate-800">Global Actions</h3>
        </div>
        <div className="px-5 py-4 flex items-center gap-4">
          <button
            onClick={handleBackupAll}
            disabled={backupAll.isPending || backupAllJob?.status === 'running'}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white text-sm font-medium
                       rounded-lg hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed
                       transition-colors shadow-sm"
          >
            {backupAllJob?.status === 'running'
              ? <Loader2 className="w-4 h-4 animate-spin" />
              : <HardDrive className="w-4 h-4" />}
            {backupAllJob?.status === 'running' ? 'Backup Running…' : 'Backup All Devices'}
          </button>

          {backupAllJob?.status === 'success' && (
            <span className="flex items-center gap-1.5 text-sm text-emerald-600 font-medium">
              <CheckCircle className="w-4 h-4" /> Backup complete
            </span>
          )}
          {backupAllJob?.status === 'failed' && (
            <span className="flex items-center gap-1.5 text-sm text-red-600 font-medium">
              <XCircle className="w-4 h-4" /> Backup failed — check job history
            </span>
          )}
        </div>
      </div>

      {/* ── Stat Cards ──────────────────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Sites */}
        <div className="stat-card stat-card-blue">
          <div className="p-4 flex items-center gap-3">
            <div className="p-2 bg-blue-100 rounded-lg">
              <Building2 className="w-5 h-5 text-blue-600" />
            </div>
            <div>
              <p className="text-2xl font-bold text-slate-800">{dashboard?.sites.total || 0}</p>
              <p className="text-sm text-slate-500">Sites</p>
            </div>
          </div>
        </div>

        {/* Devices */}
        <div className="stat-card stat-card-blue">
          <div className="p-4 flex items-center gap-3">
            <div className="p-2 bg-blue-100 rounded-lg">
              <Server className="w-5 h-5 text-blue-600" />
            </div>
            <div>
              <p className="text-2xl font-bold text-slate-800">{dashboard?.devices.total || 0}</p>
              <p className="text-sm text-slate-500">Devices</p>
            </div>
          </div>
        </div>

        {/* SolarWinds */}
        <div className={`stat-card ${swConnected ? 'stat-card-green' : 'stat-card-red'}`}>
          <div className="p-4 flex items-center gap-3">
            <div className={`p-2 rounded-lg ${swConnected ? 'bg-emerald-100' : 'bg-red-100'}`}>
              <Wifi className={`w-5 h-5 ${swConnected ? 'text-emerald-600' : 'text-red-600'}`} />
            </div>
            <div>
              <p className="text-2xl font-bold text-slate-800">{swConnected ? 'Online' : 'Offline'}</p>
              <p className="text-sm text-slate-500">SolarWinds</p>
            </div>
          </div>
        </div>

        {/* Critical / Offline */}
        <div className={`stat-card ${totalCritical > 0 ? 'stat-card-red' : 'stat-card-green'}`}>
          <div className="p-4 flex items-center gap-3">
            <div className={`p-2 rounded-lg ${totalCritical > 0 ? 'bg-red-100' : 'bg-emerald-100'}`}>
              <Activity className={`w-5 h-5 ${totalCritical > 0 ? 'text-red-600' : 'text-emerald-600'}`} />
            </div>
            <div>
              <p className={`text-2xl font-bold ${totalCritical > 0 ? 'text-red-700' : 'text-slate-800'}`}>
                {totalCritical}
              </p>
              <p className="text-sm text-slate-500">Critical / Offline</p>
            </div>
          </div>
        </div>
      </div>

      {/* ── Status + Monitoring ──────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Device Status Bars */}
        <div className="card">
          <div className="card-header">
            <Activity className="w-5 h-5 text-blue-600" />
            <h3 className="font-semibold text-slate-800">Device Status</h3>
          </div>
          <div className="px-5 py-4 space-y-3">
            <StatusBar label="Healthy"  count={dashboard?.devices.byStatus.healthy  || 0} total={dashboard?.devices.total || 1} color="bg-emerald-500" />
            <StatusBar label="Warning"  count={dashboard?.devices.byStatus.warning  || 0} total={dashboard?.devices.total || 1} color="bg-amber-400" />
            <StatusBar label="Critical" count={dashboard?.devices.byStatus.critical || 0} total={dashboard?.devices.total || 1} color="bg-red-500" />
            <StatusBar label="Unknown"  count={dashboard?.devices.byStatus.unknown  || 0} total={dashboard?.devices.total || 1} color="bg-slate-400" />
          </div>
        </div>

        {/* Monitoring Info */}
        <div className="card">
          <div className="card-header">
            <Wifi className="w-5 h-5 text-blue-600" />
            <h3 className="font-semibold text-slate-800">Monitoring</h3>
          </div>
          <div className="px-5 py-4 space-y-2">
            {[
              { label: 'SolarWinds',     value: swConnected ? 'Connected' : 'Disconnected', accent: swConnected ? 'text-emerald-600' : 'text-red-600' },
              { label: 'Total Devices',  value: String(dashboard?.devices.total || 0),        accent: 'text-slate-700' },
              { label: 'Healthy',        value: String(dashboard?.devices.byStatus.healthy || 0), accent: 'text-emerald-600' },
              { label: 'Critical / Offline', value: String(totalCritical),                   accent: totalCritical > 0 ? 'text-red-600' : 'text-slate-700' },
            ].map(({ label, value, accent }) => (
              <div key={label} className="flex items-center justify-between px-3 py-2 bg-slate-50 rounded-lg">
                <span className="text-sm text-slate-600">{label}</span>
                <span className={`text-sm font-semibold ${accent}`}>{value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── Events & Syslog ──────────────────────────────────── */}
      <div className="card">
        <div className="card-header">
          <Activity className="w-5 h-5 text-blue-600" />
          <h3 className="font-semibold text-slate-800 flex-1">Events & Syslog</h3>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-slate-400" />
              <select
                value={timeRange}
                onChange={(e) => setTimeRange(e.target.value)}
                className="text-sm border border-slate-300 rounded-md px-2 py-1 bg-white"
              >
                {TIME_RANGES.map((r) => (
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
              {sites?.map((site) => (
                <option key={site.facilityId} value={site.facilityId}>
                  {site.facilityId} – {site.name}
                </option>
              ))}
            </select>
            <button
              onClick={() => {
                queryClient.invalidateQueries({ queryKey: ['swRecentEvents'] });
                queryClient.invalidateQueries({ queryKey: ['swSiteEvents'] });
                queryClient.invalidateQueries({ queryKey: ['swRecentSyslogs'] });
                queryClient.invalidateQueries({ queryKey: ['swSiteSyslogs'] });
              }}
              className="flex items-center gap-1 text-sm text-blue-600 hover:text-blue-800 transition-colors"
              title="Refresh"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${eventsLoading || syslogsLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        <div className="px-5 py-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Events & Alerts */}
            <div>
              <div className="flex items-center gap-2 mb-3">
                <Activity className="w-4 h-4 text-blue-500" />
                <h4 className="text-sm font-semibold text-slate-700">Events & Alerts</h4>
                <span className="text-xs text-slate-400">({recentEvents?.length ?? 0})</span>
              </div>
              {eventsLoading ? (
                <div className="animate-pulse space-y-2">
                  {[1, 2, 3].map((i) => <div key={i} className="h-16 bg-slate-100 rounded" />)}
                </div>
              ) : eventsError ? (
                <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-center">
                  <p className="text-red-700 text-sm">Failed to load events</p>
                </div>
              ) : recentEvents && recentEvents.length > 0 ? (
                <div className="space-y-2 max-h-96 overflow-y-auto light-scroll">
                  {recentEvents.map((entry) => (
                    <LogEntryRow key={entry.id} entry={entry} />
                  ))}
                </div>
              ) : (
                <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-4 text-center">
                  <p className="text-emerald-700 text-sm">No recent events</p>
                </div>
              )}
            </div>

            {/* Syslog Messages */}
            <div>
              <div className="flex items-center gap-2 mb-3">
                <FileText className="w-4 h-4 text-purple-500" />
                <h4 className="text-sm font-semibold text-slate-700">
                  Syslog Messages
                  <span className="ml-2 text-xs bg-purple-100 text-purple-700 px-2 py-0.5 rounded-full font-medium">
                    Warning+
                  </span>
                </h4>
                <span className="text-xs text-slate-400">({recentSyslogs?.length ?? 0})</span>
              </div>
              {syslogsLoading ? (
                <div className="animate-pulse space-y-2">
                  {[1, 2, 3].map((i) => <div key={i} className="h-16 bg-slate-100 rounded" />)}
                </div>
              ) : syslogsError ? (
                <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-center">
                  <p className="text-red-700 text-sm">Failed to load syslog messages</p>
                </div>
              ) : recentSyslogs && recentSyslogs.length > 0 ? (
                <div className="space-y-2 max-h-96 overflow-y-auto light-scroll">
                  {recentSyslogs.map((entry) => (
                    <LogEntryRow key={entry.id} entry={entry} />
                  ))}
                </div>
              ) : (
                <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-4 text-center">
                  <p className="text-emerald-700 text-sm">No warning/critical syslog messages</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ── Job History ──────────────────────────────────────── */}
      <JobHistory />

      {/* ── Getting Started ──────────────────────────────────── */}
      <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
        <h3 className="font-semibold text-blue-800 mb-1">Getting Started</h3>
        <p className="text-blue-700 text-sm">
          Select a site from the left panel to expand it, then click on a device to view its
          details, SolarWinds monitoring data, and automation options.
        </p>
      </div>
    </div>
  );
}

// ─── StatusBar ────────────────────────────────────────────────────────────────

function StatusBar({
  label, count, total, color,
}: { label: string; count: number; total: number; color: string }) {
  const pct = total > 0 ? (count / total) * 100 : 0;
  return (
    <div className="flex items-center gap-3">
      <span className="text-sm text-slate-600 w-20">{label}</span>
      <div className="flex-1 h-3 bg-slate-100 rounded-full overflow-hidden">
        <div
          className={`h-full ${color} rounded-full transition-all duration-500`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="text-sm font-semibold text-slate-700 w-8 text-right">{count}</span>
    </div>
  );
}
