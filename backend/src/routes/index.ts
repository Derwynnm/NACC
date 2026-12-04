import { Router } from 'express';
import { route } from '../lib/api';
import netboxRoutes from './netbox';
import solarwindsRoutes from './solarwinds';
import automationRoutes from './automation';
import catalystRoutes from './catalyst';
import { netboxService } from '../services/netbox.service';
import { solarwindsService } from '../services/solarwinds.service';
import { catalystService } from '../services/catalyst.service';
import { inventoryWithHealth } from '../services/monitoring.service';
import { pythonService } from '../services/python.service';
import { TtlCache } from '../lib/integrations';
import { config } from '../config/env';

const router = Router();
const cache = new TtlCache(15_000);

router.use('/netbox', netboxRoutes);
router.use('/solarwinds', solarwindsRoutes);
router.use('/automation', automationRoutes);
router.use('/catalyst', catalystRoutes);

router.get('/status', route(async (_req, res) => {
  const services = await cache.get('status', async () => {
    const state = async (enabled: boolean, check: () => Promise<unknown>) => ({
      status: !enabled ? 'disabled' : await check().then(value => value === false ? false : true, () => false)
        ? 'healthy' : 'unhealthy',
    });
    const [netbox, catalyst, solarwinds, python] = await Promise.all([
      state(netboxService.enabled, () => netboxService.getSites()),
      state(catalystService.enabled, () => catalystService.health()),
      state(solarwindsService.enabled, () => solarwindsService.testConnection()),
      state(true, () => pythonService.available()),
    ]);
    return { netbox, catalyst, solarwinds, python };
  });
  res.json({ success: true, services, mode: config.mock ? 'mock' : 'live' });
}));

router.get('/dashboard', route(async (_req, res) => {
  const [inventory, summary, metrics, issues, solar] = await Promise.allSettled([
    Promise.all([netboxService.getSiteNodes(), inventoryWithHealth()]),
    catalystService.health(), catalystService.devices(), catalystService.issues(),
    solarwindsService.enabled ? solarwindsService.getBulkHealth() : Promise.resolve(null),
  ] as const);
  const [sites, devices] = inventory.status === 'fulfilled' ? inventory.value : [[], []];
  const value = <T>(result: PromiseSettledResult<T>) => result.status === 'fulfilled' ? result.value : null;
  const byStatus = { healthy: 0, warning: 0, critical: 0, unknown: 0, offline: 0 };
  for (const device of devices) byStatus[device.status]++;
  res.json({ success: true, data: {
    mode: config.mock ? 'mock' : 'live',
    inventoryAvailable: inventory.status === 'fulfilled',
    sites: { total: sites.length, list: sites },
    devices: { total: devices.length, byStatus },
    catalyst: {
      enabled: catalystService.enabled,
      health: value(summary),
      metrics: value(metrics)?.map(({ ip, ...device }) => device) ?? null,
      issues: value(issues),
    },
    solarwinds: { enabled: solarwindsService.enabled, connected: solar.status === 'fulfilled' && solar.value !== null },
  } });
}));

export default router;
