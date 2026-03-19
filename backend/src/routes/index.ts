/**
 * Route aggregator -- mounts NetBox, SolarWinds, and Automation sub-routers,
 * plus the dashboard summary endpoint.
 */
import { Router, Request, Response } from 'express';
import netboxRoutes from './netbox';
import solarwindsRoutes from './solarwinds';
import automationRoutes from './automation';
import agentRoutes from './agent';
import { netboxService } from '../services/netbox.service';
import { solarwindsService } from '../services/solarwinds.service';

const router = Router();

// Mount route modules
router.use('/netbox', netboxRoutes);
router.use('/solarwinds', solarwindsRoutes);
router.use('/automation', automationRoutes);
router.use('/agent', agentRoutes);

/**
 * GET /api/dashboard
 * Get aggregated dashboard data (sites, devices, SolarWinds status)
 */
router.get('/dashboard', async (_req: Request, res: Response) => {
  try {
    // Fetch data in parallel (including bulk SolarWinds health)
    const [sites, devices, swConnected, bulkHealth] = await Promise.all([
      netboxService.getSiteNodes().catch(() => []),
      netboxService.getDeviceNodes().catch(() => []),
      solarwindsService.testConnection().catch(() => false),
      solarwindsService.getBulkHealth().catch(() => []),
    ]);

    // Build IP -> SolarWinds status map
    const healthMap = new Map<string, string>();
    for (const h of bulkHealth) {
      healthMap.set(h.ipAddress, h.status);
    }

    // Enrich device statuses with SolarWinds data
    const swStatusMap: Record<string, string> = {
      up: 'healthy',
      down: 'critical',
      warning: 'warning',
      unmanaged: 'unknown',
      unknown: 'unknown',
    };
    for (const d of devices) {
      const swStatus = healthMap.get(d.ip);
      if (swStatus) {
        d.status = (swStatusMap[swStatus] || d.status) as typeof d.status;
      }
    }

    const totalDevices = devices.length;

    res.json({
      success: true,
      data: {
        sites: {
          total: sites.length,
          list: sites,
        },
        devices: {
          total: totalDevices,
          byStatus: {
            healthy: devices.filter(d => d.status === 'healthy').length,
            warning: devices.filter(d => d.status === 'warning').length,
            critical: devices.filter(d => d.status === 'critical').length,
            unknown: devices.filter(d => d.status === 'unknown').length,
            offline: devices.filter(d => d.status === 'offline').length,
          },
        },
        solarwinds: {
          connected: swConnected,
        },
      },
    });
  } catch (error) {
    console.error('Failed to get dashboard data:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch dashboard data',
    });
  }
});

export default router;
