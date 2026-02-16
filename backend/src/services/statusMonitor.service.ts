import { solarwindsService } from './solarwinds.service';
import { netboxService } from './netbox.service';
import type { SWDeviceHealth } from '../types';

export interface StatusChangeEvent {
  type: 'device:status-change';
  deviceIp: string;
  deviceName: string;
  previousStatus: string;
  currentStatus: string;
  health: SWDeviceHealth;
}

type StatusChangeCallback = (event: StatusChangeEvent) => void;

class StatusMonitorService {
  private previousStatuses: Map<string, string> = new Map();
  private intervalId: NodeJS.Timeout | null = null;
  private onChangeCallback: StatusChangeCallback | null = null;

  start(intervalMs: number = 30000, onChange: StatusChangeCallback) {
    this.onChangeCallback = onChange;
    console.log(`[StatusMonitor] Starting polling loop every ${intervalMs / 1000}s`);

    // Initial check after a short delay (let server finish starting)
    setTimeout(() => this.check(), 5000);

    this.intervalId = setInterval(() => this.check(), intervalMs);
  }

  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  private async check() {
    try {
      const [devices, bulkHealth] = await Promise.all([
        netboxService.getDeviceNodes().catch(() => []),
        solarwindsService.getBulkHealth().catch(() => []),
      ]);

      // Build IP -> health map
      const healthMap = new Map<string, SWDeviceHealth>();
      for (const h of bulkHealth) {
        healthMap.set(h.ipAddress, h);
      }

      // Build IP -> device name map
      const nameMap = new Map<string, string>();
      for (const d of devices) {
        if (d.ip) nameMap.set(d.ip, d.name);
      }

      // Check each NetBox device for status changes
      for (const device of devices) {
        if (!device.ip) continue;
        const health = healthMap.get(device.ip);
        if (!health) continue;

        const currentStatus = health.status;
        const previousStatus = this.previousStatuses.get(device.ip);

        if (previousStatus !== undefined && previousStatus !== currentStatus) {
          console.log(
            `[StatusMonitor] ${device.name} (${device.ip}): ${previousStatus} -> ${currentStatus}`
          );
          this.onChangeCallback?.({
            type: 'device:status-change',
            deviceIp: device.ip,
            deviceName: device.name,
            previousStatus,
            currentStatus,
            health,
          });
        }

        this.previousStatuses.set(device.ip, currentStatus);
      }
    } catch (error) {
      console.error('[StatusMonitor] Error during check:', error);
    }
  }
}

export const statusMonitorService = new StatusMonitorService();
