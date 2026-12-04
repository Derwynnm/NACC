import { inventoryWithHealth } from './monitoring.service';

export function startStatusMonitor(onChange: (event: { deviceId: number; previousStatus: string; currentStatus: string }) => void) {
  let previous = new Map<number, string>();
  let inProgress = false;
  const timer = setInterval(async () => {
    if (inProgress) return;
    inProgress = true;
    try {
      const devices = await inventoryWithHealth();
      const current = new Map<number, string>();
      for (const device of devices) {
        const prior = previous.get(device.id);
        // A provider outage must not turn cached monitoring into false recovery alerts.
        if (!device.healthSource) {
          if (prior) current.set(device.id, prior);
          continue;
        }
        current.set(device.id, device.status);
        if (prior && prior !== device.status) {
          onChange({ deviceId: device.id, previousStatus: prior, currentStatus: device.status });
        }
      }
      previous = current;
    } catch {
      console.warn(JSON.stringify({ event: 'monitor_poll_failed' }));
    } finally {
      inProgress = false;
    }
  }, 30_000);
  timer.unref();
  return () => clearInterval(timer);
}
