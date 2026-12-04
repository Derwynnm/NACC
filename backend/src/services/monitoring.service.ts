import { catalystService } from './catalyst.service';
import { canonicalAddress, netboxService } from './netbox.service';
import { solarwindsService } from './solarwinds.service';
import type { DeviceNode, SWDeviceHealth } from '../types';

function solarStatus(status: SWDeviceHealth['status']): DeviceNode['status'] {
  if (status === 'up') return 'healthy';
  if (status === 'down') return 'critical';
  if (status === 'warning') return 'warning';
  return 'unknown';
}

export async function inventoryWithHealth() {
  const [devices, catalyst, solar] = await Promise.all([
    netboxService.getDeviceNodes(),
    catalystService.enabled ? catalystService.devices().catch(() => []) : [],
    solarwindsService.enabled ? solarwindsService.getBulkHealth().catch(() => []) : [],
  ]);
  const catalystByIp = new Map(catalyst.filter(device => device.ip).map(device => [canonicalAddress(device.ip), device]));
  const solarByIp = new Map(solar.map(device => [canonicalAddress(device.ipAddress), device]));
  return devices.map(({ ip, ...device }) => {
    const primary = ip ? catalystByIp.get(ip) : undefined;
    const fallback = ip ? solarByIp.get(ip) : undefined;
    if (primary) return { ...device, status: primary.status, healthSource: 'catalyst' as const };
    if (fallback) return { ...device, status: solarStatus(fallback.status), healthSource: 'solarwinds' as const };
    return { ...device, healthSource: null };
  });
}
