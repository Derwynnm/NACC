import { useState, useMemo } from 'react';
import { Clock, RefreshCw, FileText } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useSites, useSWRecentEvents, useSWSiteEvents, useSWRecentSyslogs } from '../../api/client';
import LogEntryRow from '../analytics/LogEntryRow';

const TIME_RANGES = [
  { label: '1 Hour', value: '1h', ms: 60 * 60 * 1000 },
  { label: '6 Hours', value: '6h', ms: 6 * 60 * 60 * 1000 },
  { label: '24 Hours', value: '24h', ms: 24 * 60 * 60 * 1000 },
  { label: '3 Days', value: '3d', ms: 3 * 24 * 60 * 60 * 1000 },
  { label: '7 Days', value: '7d', ms: 7 * 24 * 60 * 60 * 1000 },
];

export default function SolarWindsActivity() {
  const queryClient = useQueryClient();
  const { data: sites } = useSites();
  const [selectedSiteFilter, setSelectedSiteFilter] = useState<string | null>(null);
  const [timeRange, setTimeRange] = useState('24h');
  const startTime = useMemo(() => new Date(Date.now() - TIME_RANGES.find(range => range.value === timeRange)!.ms).toISOString(), [timeRange]);
  const global = useSWRecentEvents(50, startTime, !selectedSiteFilter);
  const site = useSWSiteEvents(selectedSiteFilter, startTime, 100);
  const syslogs = useSWRecentSyslogs(50, startTime);
  const events = selectedSiteFilter ? site : global;
  const { data: recentEvents, isLoading: eventsLoading } = events;
  const { data: recentSyslogs, isLoading: syslogsLoading } = syslogs;

  return (
    <>
      {/* SolarWinds events */}
      <div className="bg-white rounded-lg shadow-sm border border-slate-200 p-4">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold text-slate-800">SolarWinds events</h3>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-slate-400" />
              <select aria-label="SolarWinds time range"
                value={timeRange}
                onChange={(e) => setTimeRange(e.target.value)}
                className="text-sm border border-slate-300 rounded-md px-2 py-1 bg-white"
              >
                {TIME_RANGES.map(r => (
                  <option key={r.value} value={r.value}>{r.label}</option>
                ))}
              </select>
            </div>
            <select aria-label="SolarWinds site"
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
        {events.isError ? <p className="text-sm text-red-700">SolarWinds events unavailable</p> : eventsLoading ? (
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

      {/* SolarWinds syslog (Warning/Error/Critical) */}
      <div className="bg-white rounded-lg shadow-sm border border-slate-200 p-4">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-purple-600" />
            <h3 className="font-semibold text-slate-800">SolarWinds syslog</h3>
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
        {syslogs.isError ? <p className="text-sm text-red-700">SolarWinds syslog unavailable</p> : syslogsLoading ? (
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

    </>
  );
}
