/**
 * Device detail panel — shows device info card, SolarWinds EventLogViewer,
 * and automation actions (DeviceActions + CommandOutput).
 *
 * Handles both transformed DeviceNode and raw NetBox API shapes via safeString(),
 * and overlays live SolarWinds status from the bulk health cache.
 */
import { useState } from 'react';
import { Server, MapPin, Cpu, Hash } from 'lucide-react';
import { useDevice, useSWBulkHealth } from '../../api/client';
import StatusIndicator from '../navigation/StatusIndicator';
import EventLogViewer from '../analytics/EventLogViewer';
import CommandTabs from './CommandTabs';
import DeviceActions from './DeviceActions';
import DeviceConfig from './DeviceConfig';
import RestoreBackup from './RestoreBackup';
import SwitchPanel from './SwitchPanel';
import DriftBanner from './DriftBanner';

interface DeviceDetailsProps {
  deviceId: number;
}

function safeString(value: unknown, fallback = 'Unknown'): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && value !== null) {
    const obj = value as Record<string, unknown>;
    if (typeof obj.name    === 'string') return obj.name;
    if (typeof obj.display === 'string') return obj.display;
    if (typeof obj.model   === 'string') return obj.model;
    if (typeof obj.address === 'string') return obj.address.split('/')[0];
  }
  return fallback;
}

function swStatusToDeviceStatus(swStatus: string): string {
  switch (swStatus) {
    case 'up':       return 'healthy';
    case 'down':     return 'critical';
    case 'warning':  return 'warning';
    default:         return 'unknown';
  }
}

type DeviceTab = 'overview' | 'configuration' | 'restore' | 'switch-panel';

export default function DeviceDetails({ deviceId }: DeviceDetailsProps) {
  const [activeTab, setActiveTab] = useState<DeviceTab>('overview');
  const { data: device, isLoading, error } = useDevice(deviceId);
  const { data: bulkHealth } = useSWBulkHealth();

  if (isLoading) {
    return (
      <div className="p-6">
        <div className="animate-pulse space-y-6">
          <div className="h-36 bg-slate-200 rounded-lg" />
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

  const rawDevice  = device as unknown as Record<string, unknown>;
  const deviceName = safeString(rawDevice.name, 'Unknown Device');
  const ipAddress  = safeString(rawDevice.ip) !== 'Unknown'
    ? safeString(rawDevice.ip)
    : safeString(rawDevice.primary_ip4, safeString(rawDevice.primary_ip, 'Not assigned'));
  const deviceRole = safeString(rawDevice.role);
  const siteName   = safeString(rawDevice.siteName) !== 'Unknown'
    ? safeString(rawDevice.siteName)
    : safeString(rawDevice.site);
  const deviceType = safeString(rawDevice.deviceType) !== 'Unknown'
    ? safeString(rawDevice.deviceType)
    : safeString(rawDevice.device_type);

  const safeDeviceId = typeof device.id === 'number' ? device.id : Number(device.id) || deviceId;

  const effectiveStatus =
    bulkHealth && ipAddress !== 'Not assigned' && bulkHealth[ipAddress]
      ? swStatusToDeviceStatus(bulkHealth[ipAddress].status)
      : device.status;

  return (
    <div className="p-6 space-y-6">
      {/* ── Device Header Card ─────────────────────────────── */}
      <div className="bg-white rounded-lg shadow-sm border border-slate-200 overflow-hidden">
        {/* Blue accent top strip */}
        <div
          className="h-1.5 w-full"
          style={{ background: 'linear-gradient(to right, #1d4ed8, #0ea5e9)' }}
        />
        <div className="p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="p-3 bg-blue-50 rounded-xl border border-blue-100">
                <Server className="w-8 h-8 text-blue-600" />
              </div>
              <div>
                <h2 className="text-2xl font-bold text-slate-800">{deviceName}</h2>
                <p className="text-slate-500 text-sm mt-0.5">{deviceType}</p>
              </div>
            </div>
            <StatusIndicator status={effectiveStatus} size="lg" showLabel />
          </div>

          {/* Info Grid */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-6 pt-5 border-t border-slate-100">
            <InfoItem icon={<Cpu     className="w-4 h-4" />} label="IP Address" value={ipAddress} />
            <InfoItem icon={<Hash    className="w-4 h-4" />} label="Role"       value={deviceRole} />
            <InfoItem icon={<MapPin  className="w-4 h-4" />} label="Site"       value={siteName} />
            <InfoItem icon={<Server  className="w-4 h-4" />} label="Type"       value={deviceType} />
          </div>
        </div>
      </div>

      {/* ── Drift Banner ────────────────────────────────────── */}
      <DriftBanner deviceId={safeDeviceId} />

      {/* ── Tab Bar ────────────────────────────────────────── */}
      <div className="flex gap-1 border-b border-slate-200">
        {(['overview', 'configuration', 'restore', 'switch-panel'] as DeviceTab[]).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`px-4 py-2.5 text-sm font-medium capitalize transition-colors border-b-2 -mb-px ${
              activeTab === tab
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
            }`}
          >
            {tab === 'switch-panel' ? 'Switch Panel' : tab}
          </button>
        ))}
      </div>

      {/* ── Tab Content ────────────────────────────────────── */}
      {activeTab === 'overview' && (
        <>
          <EventLogViewer deviceIp={ipAddress} deviceName={deviceName} />
          <CommandTabs deviceId={safeDeviceId} />
          <DeviceActions device={device} />
        </>
      )}
      {activeTab === 'configuration' && (
        <DeviceConfig deviceId={safeDeviceId} deviceIp={ipAddress} deviceName={deviceName} />
      )}
      {activeTab === 'restore' && (
        <RestoreBackup deviceId={safeDeviceId} deviceName={deviceName} />
      )}
      {activeTab === 'switch-panel' && (
        <SwitchPanel
          deviceId={safeDeviceId}
          deviceName={deviceName}
          facilityId={safeString(rawDevice.facilityId) !== 'Unknown' ? safeString(rawDevice.facilityId) : safeString((rawDevice.site as any)?.facility ?? (rawDevice.site as any)?.slug ?? 'unknown')}
        />
      )}
    </div>
  );
}

function InfoItem({
  icon, label, value,
}: { icon: React.ReactNode; label: string; value: string | unknown }) {
  const displayValue =
    typeof value === 'object' && value !== null
      ? (value as Record<string, unknown>).name as string || JSON.stringify(value)
      : String(value ?? 'Unknown');

  return (
    <div className="flex items-start gap-2 bg-blue-50/50 rounded-lg px-3 py-2.5 border border-blue-100/60">
      <div className="text-blue-400 mt-0.5 flex-shrink-0">{icon}</div>
      <div className="min-w-0">
        <p className="text-xs text-slate-500">{label}</p>
        <p className="text-sm font-semibold text-slate-700 truncate">{displayValue}</p>
      </div>
    </div>
  );
}
