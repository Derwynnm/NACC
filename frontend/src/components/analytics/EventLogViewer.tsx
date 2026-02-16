/**
 * SolarWinds monitoring panel with health summary bar, time range selector,
 * and two-column layout for events/alerts vs syslog.
 *
 * Falls back to a "not monitored" state when the device returns a 404 from
 * SolarWinds (i.e., the device IP is not tracked in Orion). When syslog data
 * is unavailable, events/alerts expand to full width.
 */
import { useState, useMemo } from 'react';
import { Activity, AlertTriangle, Clock, Cpu, HardDrive, Wifi, RefreshCw, FileText } from 'lucide-react';
import { useSWDeviceHealth, useSWDeviceLogs, useSWDeviceSyslogs } from '../../api/client';
import LogEntryRow from './LogEntryRow';

interface EventLogViewerProps {
  deviceIp: string;
  deviceName: string;
}

const TIME_RANGES = [
  { label: '1 Hour', value: '1h', ms: 60 * 60 * 1000 },
  { label: '6 Hours', value: '6h', ms: 6 * 60 * 60 * 1000 },
  { label: '24 Hours', value: '24h', ms: 24 * 60 * 60 * 1000 },
  { label: '3 Days', value: '3d', ms: 3 * 24 * 60 * 60 * 1000 },
  { label: '7 Days', value: '7d', ms: 7 * 24 * 60 * 60 * 1000 },
];

export default function EventLogViewer({ deviceIp, deviceName }: EventLogViewerProps) {
  const [timeRange, setTimeRange] = useState('24h');

  const startTime = useMemo(() => {
    const range = TIME_RANGES.find(r => r.value === timeRange);
    if (!range) return undefined;
    return new Date(Date.now() - range.ms).toISOString();
  }, [timeRange]);

  const { data: health, isLoading: healthLoading, error: healthError } = useSWDeviceHealth(deviceIp);
  const { data: logs, isLoading: logsLoading, refetch: refetchLogs } = useSWDeviceLogs(
    deviceIp,
    startTime,
    undefined,
    50
  );
  const { data: syslogs, isLoading: syslogsLoading, refetch: refetchSyslogs, isError: syslogsError } = useSWDeviceSyslogs(
    deviceIp,
    startTime,
    undefined,
    50
  );

  const isLoading = healthLoading || logsLoading || syslogsLoading;
  const notMonitored = healthError && (healthError as { response?: { status?: number } })?.response?.status === 404;

  // If syslog endpoint returned data, show two-column layout; otherwise show events full-width
  const hasSyslogSupport = !syslogsError && syslogs !== undefined;

  // Filter logs to events/alerts only (exclude syslogs since they have their own column)
  const eventAlertLogs = useMemo(() => {
    if (!logs) return [];
    // Only filter out syslogs if we're showing them in a separate column
    if (hasSyslogSupport) return logs.filter(l => l.type !== 'syslog');
    return logs;
  }, [logs, hasSyslogSupport]);

  const handleRefresh = () => {
    refetchLogs();
    if (hasSyslogSupport) refetchSyslogs();
  };

  if (notMonitored) {
    return (
      <div className="bg-white rounded-lg shadow-sm border border-slate-200">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center gap-3">
          <div className="p-2 bg-slate-100 rounded-lg">
            <Activity className="w-5 h-5 text-slate-400" />
          </div>
          <div>
            <h3 className="font-semibold text-slate-800">SolarWinds Monitoring</h3>
            <p className="text-xs text-slate-500">Events, Alerts & Syslog</p>
          </div>
        </div>
        <div className="p-6">
          <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4 text-center">
            <p className="text-yellow-700 font-medium">Not monitored in SolarWinds</p>
            <p className="text-yellow-600 text-sm mt-1">
              {deviceName} ({deviceIp}) was not found in SolarWinds
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-lg shadow-sm border border-slate-200">
      {/* Header */}
      <div className="px-6 py-4 border-b border-slate-200 flex items-center gap-3">
        <div className="p-2 bg-blue-100 rounded-lg">
          <Activity className="w-5 h-5 text-blue-600" />
        </div>
        <div>
          <h3 className="font-semibold text-slate-800">SolarWinds Monitoring</h3>
          <p className="text-xs text-slate-500">Events & Alerts{hasSyslogSupport ? ' & Syslog' : ''}</p>
        </div>
      </div>

      <div className="p-6 space-y-6">
        {isLoading ? (
          <div className="animate-pulse space-y-4">
            <div className="h-20 bg-slate-100 rounded" />
            <div className="h-32 bg-slate-100 rounded" />
          </div>
        ) : (
          <>
            {/* Health Summary Bar */}
            {health && <HealthSummary health={health} />}

            {/* Controls */}
            <div className="flex items-center justify-between">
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
              <button
                onClick={handleRefresh}
                className="flex items-center gap-1 text-sm text-blue-600 hover:text-blue-800 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Refresh
              </button>
            </div>

            {/* Two-Column Layout: Events/Alerts | Syslog */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Left Column: Events & Alerts */}
              <div>
                <div className="flex items-center gap-2 mb-3">
                  <Activity className="w-4 h-4 text-blue-500" />
                  <h4 className="text-sm font-semibold text-slate-700">Events & Alerts</h4>
                  <span className="text-xs text-slate-400">
                    ({eventAlertLogs.length})
                  </span>
                </div>
                {eventAlertLogs.length > 0 ? (
                  <div className="space-y-2 max-h-96 overflow-y-auto">
                    {eventAlertLogs.map((entry) => (
                      <LogEntryRow key={entry.id} entry={entry} />
                    ))}
                  </div>
                ) : (
                  <div className="bg-green-50 border border-green-200 rounded-lg p-4 text-center">
                    <p className="text-green-700 text-sm">No events or alerts</p>
                  </div>
                )}
              </div>

              {/* Right Column: Syslog */}
              <div>
                <div className="flex items-center gap-2 mb-3">
                  <FileText className="w-4 h-4 text-purple-500" />
                  <h4 className="text-sm font-semibold text-slate-700">Syslog Messages</h4>
                  <span className="text-xs text-slate-400">
                    ({syslogs?.length || 0})
                  </span>
                </div>
                {syslogs && syslogs.length > 0 ? (
                  <div className="space-y-2 max-h-96 overflow-y-auto">
                    {syslogs.map((entry) => (
                      <LogEntryRow key={entry.id} entry={entry} />
                    ))}
                  </div>
                ) : (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 text-center">
                    <p className="text-slate-500 text-sm">No syslog messages</p>
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function HealthSummary({ health }: { health: { status: string; cpuLoad: number | null; memoryUsed: number | null; avgResponseTime: number | null; packetLoss: number | null } }) {
  const statusColor = {
    up: 'bg-green-400',
    down: 'bg-red-400',
    warning: 'bg-yellow-400',
    unmanaged: 'bg-gray-400',
    unknown: 'bg-gray-400',
  }[health.status] || 'bg-gray-400';

  const statusLabel = {
    up: 'Up',
    down: 'Down',
    warning: 'Warning',
    unmanaged: 'Unmanaged',
    unknown: 'Unknown',
  }[health.status] || 'Unknown';

  return (
    <div className="bg-gradient-to-r from-slate-50 to-slate-100 rounded-lg p-4">
      <div className="flex items-center gap-6 flex-wrap">
        {/* Status */}
        <div className="flex items-center gap-2">
          <span className={`inline-block w-3 h-3 rounded-full ${statusColor}`} />
          <span className="text-sm font-semibold text-slate-700">{statusLabel}</span>
        </div>

        {/* CPU */}
        {health.cpuLoad != null && (
          <div className="flex items-center gap-1.5">
            <Cpu className="w-4 h-4 text-slate-400" />
            <span className="text-sm text-slate-600">CPU</span>
            <span className={`text-sm font-semibold ${health.cpuLoad > 80 ? 'text-red-600' : health.cpuLoad > 50 ? 'text-yellow-600' : 'text-green-600'}`}>
              {Math.round(health.cpuLoad)}%
            </span>
          </div>
        )}

        {/* Memory */}
        {health.memoryUsed != null && (
          <div className="flex items-center gap-1.5">
            <HardDrive className="w-4 h-4 text-slate-400" />
            <span className="text-sm text-slate-600">Memory</span>
            <span className={`text-sm font-semibold ${health.memoryUsed > 80 ? 'text-red-600' : health.memoryUsed > 50 ? 'text-yellow-600' : 'text-green-600'}`}>
              {Math.round(health.memoryUsed)}%
            </span>
          </div>
        )}

        {/* Response Time */}
        {health.avgResponseTime != null && (
          <div className="flex items-center gap-1.5">
            <Wifi className="w-4 h-4 text-slate-400" />
            <span className="text-sm text-slate-600">Response</span>
            <span className="text-sm font-semibold text-slate-700">
              {Math.round(health.avgResponseTime)}ms
            </span>
          </div>
        )}

        {/* Packet Loss */}
        {health.packetLoss != null && health.packetLoss > 0 && (
          <div className="flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 text-red-400" />
            <span className="text-sm text-slate-600">Loss</span>
            <span className="text-sm font-semibold text-red-600">
              {health.packetLoss.toFixed(1)}%
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
