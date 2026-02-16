interface StatusIndicatorProps {
  status: 'healthy' | 'warning' | 'critical' | 'unknown' | 'offline' | unknown;
  size?: 'sm' | 'md' | 'lg';
  showLabel?: boolean;
}

const statusColors: Record<string, string> = {
  healthy: 'bg-green-500',
  warning: 'bg-yellow-500',
  critical: 'bg-red-500',
  unknown: 'bg-gray-400',
  offline: 'bg-gray-300',
};

const statusLabels: Record<string, string> = {
  healthy: 'Healthy',
  warning: 'Warning',
  critical: 'Critical',
  unknown: 'Unknown',
  offline: 'Offline',
};

const sizes = {
  sm: 'w-2 h-2',
  md: 'w-2.5 h-2.5',
  lg: 'w-3 h-3',
};

// Extract status string from various formats
function extractStatus(status: unknown): string {
  if (typeof status === 'string') {
    return status;
  }
  if (typeof status === 'object' && status !== null) {
    const obj = status as Record<string, unknown>;
    // Handle NetBox status format {value: "active", label: "Active"}
    if (typeof obj.value === 'string') return obj.value;
    if (typeof obj.label === 'string') return obj.label.toLowerCase();
  }
  return 'unknown';
}

// Map NetBox status values to our status types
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
  showLabel = false
}: StatusIndicatorProps) {
  // Handle undefined, invalid status, or object status
  const rawStatus = extractStatus(status);
  const mappedStatus = mapStatus(rawStatus);
  const safeStatus = statusColors[mappedStatus] ? mappedStatus : 'unknown';

  return (
    <div className="flex items-center gap-1.5">
      <span
        className={`inline-block rounded-full ${statusColors[safeStatus]} ${sizes[size]}`}
        title={statusLabels[safeStatus]}
      />
      {showLabel && (
        <span className="text-xs text-slate-600">{statusLabels[safeStatus]}</span>
      )}
    </div>
  );
}
