import { Server, MapPin, Hash } from 'lucide-react';
import { useDevice, useHealthCheck } from '../../api/client';
import { useAuthStore } from '../../store/authStore';
import StatusIndicator from '../navigation/StatusIndicator';
import EventLogViewer from '../analytics/EventLogViewer';
import CommandOutput from './CommandOutput';
import DeviceActions from './DeviceActions';

export default function DeviceDetails({ deviceId }: { deviceId: number }) {
  const { data: device, isLoading } = useDevice(deviceId);
  const { data: health } = useHealthCheck();
  const role = useAuthStore(state => state.user?.role);

  if (isLoading) return <p className="p-6 text-slate-600">Loading device…</p>;
  if (!device) return <p className="p-6 text-red-700">Failed to load device details</p>;

  return (
    <div className="p-4 md:p-6 space-y-6">
      <div className="bg-white rounded-lg shadow-sm border border-slate-200 p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <Server className="w-8 h-8 shrink-0 text-teal-700" />
            <div>
              <h2 className="text-2xl font-bold text-slate-900 break-all">{device.name}</h2>
              <p className="text-slate-500">{device.deviceType}</p>
            </div>
          </div>
          <div className="text-right">
            <StatusIndicator status={device.status} size="lg" showLabel />
            {device.healthSource && <p className="mt-2 text-xs text-slate-500">{device.healthSource === 'catalyst' ? 'Catalyst Center' : 'SolarWinds'}</p>}
          </div>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-2 mt-5 text-sm text-slate-700">
          <span className="flex items-center gap-2"><Hash className="w-4 h-4" />{device.role}</span>
          <span className="flex items-center gap-2"><MapPin className="w-4 h-4" />{device.siteName}</span>
        </div>
      </div>
      {health?.services?.solarwinds?.status !== 'disabled' && health?.services?.solarwinds &&
        <EventLogViewer key={device.id} deviceId={device.id} deviceName={device.name} />}
      {role && role !== 'viewer' && <>
        <CommandOutput key={device.id} deviceId={device.id} />
        <DeviceActions key={device.id} device={device} canBackup={role === 'admin'} />
      </>}
    </div>
  );
}
