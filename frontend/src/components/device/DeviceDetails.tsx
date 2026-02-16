/**
 * Device detail panel -- shows device info card, SolarWinds EventLogViewer,
 * and automation actions (DeviceActions + CommandOutput).
 *
 * Handles both transformed DeviceNode and raw NetBox API shapes via safeString(),
 * and overlays live SolarWinds status from the bulk health cache.
 */
import { Server, MapPin, Cpu, Hash } from 'lucide-react';
import { useDevice, useSWBulkHealth } from '../../api/client';
import StatusIndicator from '../navigation/StatusIndicator';
import EventLogViewer from '../analytics/EventLogViewer';
import CommandOutput from './CommandOutput';
import DeviceActions from './DeviceActions';

interface DeviceDetailsProps {
  deviceId: number;
}

// Helper to safely extract string from value that might be object or string
function safeString(value: unknown, fallback = 'Unknown'): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && value !== null) {
    // Try common NetBox nested property names
    const obj = value as Record<string, unknown>;
    if (typeof obj.name === 'string') return obj.name;
    if (typeof obj.display === 'string') return obj.display;
    if (typeof obj.model === 'string') return obj.model;
    if (typeof obj.address === 'string') return obj.address.split('/')[0]; // IP addresses
  }
  return fallback;
}

function swStatusToDeviceStatus(swStatus: string): string {
  switch (swStatus) {
    case 'up': return 'healthy';
    case 'down': return 'critical';
    case 'warning': return 'warning';
    case 'unmanaged':
    case 'unknown':
    default: return 'unknown';
  }
}

export default function DeviceDetails({ deviceId }: DeviceDetailsProps) {
  const { data: device, isLoading, error } = useDevice(deviceId);
  const { data: bulkHealth } = useSWBulkHealth();

  if (isLoading) {
    return (
      <div className="p-6">
        <div className="animate-pulse space-y-6">
          <div className="h-32 bg-slate-200 rounded-lg" />
          <div className="h-64 bg-slate-200 rounded-lg" />
          <div className="h-32 bg-slate-200 rounded-lg" />
        </div>
      </div>
    );
  }

  if (error || !device) {
    return (
      <div className="p-6">
        <div className="bg-red-50 border border-red-200 rounded-lg p-4">
          <p className="text-red-700">Failed to load device details</p>
        </div>
      </div>
    );
  }

  // Extract values safely - handle both transformed DeviceNode and raw NetBox formats
  const rawDevice = device as unknown as Record<string, unknown>;
  const deviceName = safeString(rawDevice.name, 'Unknown Device');
  const ipAddress = safeString(rawDevice.ip) !== 'Unknown'
    ? safeString(rawDevice.ip)
    : safeString(rawDevice.primary_ip4, safeString(rawDevice.primary_ip, 'Not assigned'));
  const deviceRole = safeString(rawDevice.role);
  const siteName = safeString(rawDevice.siteName) !== 'Unknown'
    ? safeString(rawDevice.siteName)
    : safeString(rawDevice.site);
  const deviceType = safeString(rawDevice.deviceType) !== 'Unknown'
    ? safeString(rawDevice.deviceType)
    : safeString(rawDevice.device_type);

  // Get device ID safely (use from fetched data, fallback to prop)
  const safeDeviceId = typeof device.id === 'number' ? device.id : Number(device.id) || deviceId;

  return (
    <div className="p-6 space-y-6">
      {/* Device Header */}
      <div className="bg-white rounded-lg shadow-sm border border-slate-200 p-6">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-slate-100 rounded-lg">
              <Server className="w-8 h-8 text-slate-600" />
            </div>
            <div>
              <h2 className="text-2xl font-bold text-slate-800">{deviceName}</h2>
              <p className="text-slate-500">{deviceType}</p>
            </div>
          </div>
          <StatusIndicator
            status={
              (bulkHealth && ipAddress !== 'Not assigned' && bulkHealth[ipAddress])
                ? swStatusToDeviceStatus(bulkHealth[ipAddress].status)
                : device.status
            }
            size="lg"
            showLabel
          />
        </div>

        {/* Device Info Grid */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-6">
          <InfoItem
            icon={<Cpu className="w-4 h-4" />}
            label="IP Address"
            value={ipAddress}
          />
          <InfoItem
            icon={<Hash className="w-4 h-4" />}
            label="Role"
            value={deviceRole}
          />
          <InfoItem
            icon={<MapPin className="w-4 h-4" />}
            label="Site"
            value={siteName}
          />
          <InfoItem
            icon={<Server className="w-4 h-4" />}
            label="Type"
            value={deviceType}
          />
        </div>
      </div>

      {/* SolarWinds Monitoring */}
      <EventLogViewer deviceIp={ipAddress} deviceName={deviceName} />

      {/* Command Output History */}
      <CommandOutput deviceId={safeDeviceId} />

      {/* Automation Actions */}
      <DeviceActions device={device} />
    </div>
  );
}

function InfoItem({
  icon,
  label,
  value
}: {
  icon: React.ReactNode;
  label: string;
  value: string | unknown;
}) {
  // Ensure value is always a string - handle objects gracefully
  const displayValue = typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>).name as string || JSON.stringify(value)
    : String(value ?? 'Unknown');

  return (
    <div className="flex items-start gap-2">
      <div className="text-slate-400 mt-0.5">{icon}</div>
      <div>
        <p className="text-xs text-slate-500">{label}</p>
        <p className="text-sm font-medium text-slate-700">{displayValue}</p>
      </div>
    </div>
  );
}
