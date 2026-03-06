interface StatusIndicatorProps {
  status: 'healthy' | 'warning' | 'critical' | 'unknown' | 'offline' | unknown;
  size?: 'sm' | 'md' | 'lg';
  showLabel?: boolean;
}

interface StatusCfg {
  dot: string;
  pillBg: string;
  pillText: string;
  pillBorder: string;
  label: string;
}

const statusConfig: Record<string, StatusCfg> = {
  healthy:  { dot: 'bg-emerald-400', pillBg: 'bg-emerald-900/50', pillText: 'text-emerald-300', pillBorder: 'border-emerald-700/60', label: 'Healthy' },
  warning:  { dot: 'bg-amber-400',   pillBg: 'bg-amber-900/50',   pillText: 'text-amber-300',   pillBorder: 'border-amber-700/60',   label: 'Warning' },
  critical: { dot: 'bg-red-500',     pillBg: 'bg-red-900/50',     pillText: 'text-red-300',     pillBorder: 'border-red-700/60',     label: 'Critical' },
  unknown:  { dot: 'bg-slate-500',   pillBg: 'bg-slate-800/70',   pillText: 'text-slate-400',   pillBorder: 'border-slate-600/50',   label: 'Unknown' },
  offline:  { dot: 'bg-slate-600',   pillBg: 'bg-slate-800/70',   pillText: 'text-slate-500',   pillBorder: 'border-slate-600/50',   label: 'Offline' },
};

// Light-mode pill variants (used in DeviceDetails header on white card)
const statusPillLight: Record<string, string> = {
  healthy:  'bg-emerald-100 text-emerald-700 border-emerald-200',
  warning:  'bg-amber-100   text-amber-700   border-amber-200',
  critical: 'bg-red-100     text-red-700     border-red-200',
  unknown:  'bg-slate-100   text-slate-600   border-slate-200',
  offline:  'bg-slate-100   text-slate-500   border-slate-200',
};

const dotSizes = { sm: 'w-2 h-2', md: 'w-2.5 h-2.5', lg: 'w-3 h-3' };

function extractStatus(status: unknown): string {
  if (typeof status === 'string') return status;
  if (typeof status === 'object' && status !== null) {
    const obj = status as Record<string, unknown>;
    if (typeof obj.value === 'string') return obj.value;
    if (typeof obj.label === 'string') return obj.label.toLowerCase();
  }
  return 'unknown';
}

function mapStatus(rawStatus: string): string {
  const mapping: Record<string, string> = {
    active: 'healthy',
    offline: 'offline',
    failed: 'critical',
    planned: 'unknown',
    staged: 'unknown',
    decommissioning: 'offline',
  };
  return mapping[rawStatus] || rawStatus;
}

export default function StatusIndicator({
  status,
  size = 'md',
  showLabel = false,
}: StatusIndicatorProps) {
  const rawStatus = extractStatus(status);
  const mappedStatus = mapStatus(rawStatus);
  const safeStatus = statusConfig[mappedStatus] ? mappedStatus : 'unknown';
  const cfg = statusConfig[safeStatus];
  const lightPill = statusPillLight[safeStatus] || statusPillLight.unknown;

  if (showLabel) {
    // Light-mode pill badge with label (used in DeviceDetails on white cards)
    return (
      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${lightPill}`}>
        <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
        {cfg.label}
      </span>
    );
  }

  // Small status dot (used in sidebar tree, etc.)
  return (
    <span
      className={`inline-block rounded-full flex-shrink-0 ${cfg.dot} ${dotSizes[size]}`}
      title={cfg.label}
    />
  );
}
