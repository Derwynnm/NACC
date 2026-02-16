import { Activity, AlertTriangle, Bell, FileText } from 'lucide-react';

interface LogEntry {
  id: string;
  type: string;
  timestamp: string;
  message: string;
  severity: string;
  source: string;
}

export default function LogEntryRow({ entry }: { entry: LogEntry }) {
  const badgeConfig = {
    event: { bg: 'bg-blue-100', text: 'text-blue-700', icon: <Activity className="w-3 h-3" />, label: 'Event' },
    alert: { bg: 'bg-red-100', text: 'text-red-700', icon: <AlertTriangle className="w-3 h-3" />, label: 'Alert' },
    alert_history: { bg: 'bg-yellow-100', text: 'text-yellow-700', icon: <Bell className="w-3 h-3" />, label: 'History' },
    syslog: { bg: 'bg-purple-100', text: 'text-purple-700', icon: <FileText className="w-3 h-3" />, label: 'Syslog' },
  }[entry.type] || { bg: 'bg-slate-100', text: 'text-slate-700', icon: null, label: entry.type };

  // SolarWinds returns local timestamps without timezone info.
  // new Date(isoString) treats them as UTC, causing offset errors.
  // Parse as local time when no timezone suffix is present.
  let time: Date;
  const ts = entry.timestamp;
  if (ts && !ts.endsWith('Z') && !/[+-]\d{2}:\d{2}$/.test(ts)) {
    const parts = ts.replace('T', ' ').split(/[- :]/);
    time = new Date(+parts[0], +parts[1] - 1, +parts[2], +parts[3] || 0, +parts[4] || 0, +parts[5] || 0);
  } else {
    time = new Date(ts);
  }
  const timeStr = time.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  return (
    <div className="flex items-start gap-3 p-3 bg-slate-50 rounded-lg hover:bg-slate-100 transition-colors">
      {/* Type Badge */}
      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium ${badgeConfig.bg} ${badgeConfig.text} whitespace-nowrap mt-0.5`}>
        {badgeConfig.icon}
        {badgeConfig.label}
      </span>

      {/* Content */}
      <div className="flex-1 min-w-0">
        <p className="text-sm text-slate-700 break-words">{entry.message}</p>
        <div className="flex items-center gap-3 mt-1">
          <span className="text-xs text-slate-400">{timeStr}</span>
          {entry.source && entry.source !== 'Orion.Events' && (
            <span className="text-xs text-slate-400">{entry.source}</span>
          )}
        </div>
      </div>
    </div>
  );
}
