/**
 * SolarWinds proxy routes -- queries SWIS REST API for device health,
 * events, alerts, and syslog messages.
 */
import { Router, Request, Response } from 'express';
import { solarwindsService } from '../services/solarwinds.service';
import { netboxService } from '../services/netbox.service';
import type { SWDeviceHealth } from '../types';

const router = Router();

/**
 * Log an error without dumping Axios socket internals (_timeout, Symbol(kCapture), etc.).
 * Extracts the relevant message/status from Axios errors.
 */
function logError(prefix: string, error: unknown): void {
  if (error instanceof Error) {
    const axiosErr = error as any;
    if (axiosErr.isAxiosError) {
      const status = axiosErr.response?.status;
      const msg = axiosErr.response?.data?.Message || axiosErr.message;
      console.error(`${prefix}: ${msg}${status ? ` (HTTP ${status})` : ''}`);
    } else {
      console.error(`${prefix}: ${error.message}`);
    }
  } else {
    console.error(`${prefix}:`, String(error));
  }
}

/**
 * GET /api/solarwinds/health/bulk
 * Get health for all SolarWinds nodes in one query
 */
router.get('/health/bulk', async (_req: Request, res: Response) => {
  try {
    const healthData = await solarwindsService.getBulkHealth();
    res.json({ success: true, data: healthData });
  } catch (error) {
    logError('Failed to get bulk health', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch bulk health from SolarWinds',
    });
  }
});

/**
 * GET /api/solarwinds/events/recent
 * Get recent events filtered to NetBox inventory devices only
 */
router.get('/events/recent', async (req: Request, res: Response) => {
  try {
    const { limit, startTime } = req.query;
    // Cap at 50 — same rationale as /syslogs/recent
    const maxLimit = Math.min(limit ? parseInt(limit as string, 10) : 25, 50);

    // Fetch inventory IPs first, then query SolarWinds filtered to those IPs
    const devices = await netboxService.getDeviceNodes().catch(() => []);
    const inventoryIps = devices.map(d => d.ip).filter(Boolean);

    const events = await solarwindsService.getRecentEvents(
      maxLimit,
      startTime as string | undefined,
      inventoryIps.length > 0 ? inventoryIps : undefined,
    );

    // Strip internal ipAddress field
    const cleaned = events.map(({ ipAddress, ...rest }) => rest);
    res.json({ success: true, data: cleaned });
  } catch (error) {
    logError('Failed to get recent events', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch recent events from SolarWinds',
    });
  }
});

/**
 * GET /api/solarwinds/sites/:facilityId/events
 * Get aggregated events for all devices at a site
 */
router.get('/sites/:facilityId/events', async (req: Request, res: Response) => {
  try {
    const { facilityId } = req.params;
    const { startTime, endTime, limit } = req.query;

    const devices = await netboxService.getDeviceNodes();
    const siteDevices = devices.filter(
      d => d.facilityId === facilityId.toUpperCase()
    );
    const ips = siteDevices.map(d => d.ip).filter(ip => ip && ip !== '');

    if (ips.length === 0) {
      res.json({ success: true, data: [] });
      return;
    }

    const maxLimit = limit ? parseInt(limit as string, 10) : 100;

    // Fetch logs for all device IPs in parallel
    const allLogs = await Promise.all(
      ips.map(ip =>
        solarwindsService.getDeviceLogs(
          ip,
          startTime as string | undefined,
          endTime as string | undefined,
          maxLimit
        ).catch(() => [])
      )
    );

    // Merge, exclude syslogs (those belong in the syslog column), sort, and limit
    const merged = allLogs.flat().filter(e => e.type !== 'syslog');
    merged.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    res.json({ success: true, data: merged.slice(0, maxLimit) });
  } catch (error) {
    logError('Failed to get site events', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch site events from SolarWinds',
    });
  }
});

/**
 * GET /api/solarwinds/devices/:ip/health
 * Get device health by IP address
 */
router.get('/devices/:ip/health', async (req: Request, res: Response) => {
  try {
    const { ip } = req.params;
    const health = await solarwindsService.getDeviceHealth(ip);

    if (!health) {
      res.status(404).json({
        success: false,
        error: `Device ${ip} not found in SolarWinds`,
      });
      return;
    }

    res.json({ success: true, data: health });
  } catch (error) {
    logError('Failed to get device health', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch device health from SolarWinds',
    });
  }
});

/**
 * GET /api/solarwinds/devices/:ip/events
 * Get events for a device with optional time filtering
 */
router.get('/devices/:ip/events', async (req: Request, res: Response) => {
  try {
    const { ip } = req.params;
    const { startTime, endTime, limit } = req.query;

    const events = await solarwindsService.getDeviceEvents(
      ip,
      startTime as string | undefined,
      endTime as string | undefined,
      limit ? parseInt(limit as string, 10) : 50
    );

    res.json({ success: true, data: events });
  } catch (error) {
    logError('Failed to get device events', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch device events from SolarWinds',
    });
  }
});

/**
 * GET /api/solarwinds/devices/:ip/alerts
 * Get active alerts for a device
 */
router.get('/devices/:ip/alerts', async (req: Request, res: Response) => {
  try {
    const { ip } = req.params;
    const alerts = await solarwindsService.getDeviceAlerts(ip);

    res.json({ success: true, data: alerts });
  } catch (error) {
    logError('Failed to get device alerts', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch device alerts from SolarWinds',
    });
  }
});

/**
 * GET /api/solarwinds/devices/:ip/alerts/history
 * Get alert history for a device with optional time filtering
 */
router.get('/devices/:ip/alerts/history', async (req: Request, res: Response) => {
  try {
    const { ip } = req.params;
    const { startTime, endTime, limit } = req.query;

    const history = await solarwindsService.getAlertHistory(
      ip,
      startTime as string | undefined,
      endTime as string | undefined,
      limit ? parseInt(limit as string, 10) : 50
    );

    res.json({ success: true, data: history });
  } catch (error) {
    logError('Failed to get alert history', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch alert history from SolarWinds',
    });
  }
});

/**
 * GET /api/solarwinds/sites/:facilityId/syslogs
 * Get aggregated syslog messages for all devices at a site
 */
router.get('/sites/:facilityId/syslogs', async (req: Request, res: Response) => {
  try {
    const { facilityId } = req.params;
    const { startTime, endTime, limit } = req.query;

    const devices = await netboxService.getDeviceNodes();
    const siteDevices = devices.filter(
      d => d.facilityId === facilityId.toUpperCase()
    );
    const ips = siteDevices.map(d => d.ip).filter(ip => ip && ip !== '');

    if (ips.length === 0) {
      res.json({ success: true, data: [] });
      return;
    }

    const maxLimit = limit ? parseInt(limit as string, 10) : 100;

    const allSyslogs = await Promise.all(
      ips.map(ip =>
        solarwindsService.getDeviceSyslogs(
          ip,
          startTime as string | undefined,
          endTime as string | undefined,
          maxLimit
        ).catch(() => [])
      )
    );

    // Map to SWLogEntry format, merge, sort, limit
    const merged = allSyslogs.flat().map(s => ({
      id: `syslog-${s.SyslogID}`,
      type: 'syslog' as const,
      timestamp: s.DateTime,
      message: s.Message || `Syslog from ${s.Hostname}`,
      severity: (() => {
        const sev = s.Severity;
        if (typeof sev === 'string') {
          const lower = sev.toLowerCase();
          if (['emergency', 'alert', 'critical', 'error'].includes(lower)) return 'critical' as const;
          if (['warning', 'notice'].includes(lower)) return 'warning' as const;
          return 'info' as const;
        }
        if (sev <= 3) return 'critical' as const;
        if (sev <= 5) return 'warning' as const;
        return 'info' as const;
      })(),
      source: s.Hostname || 'Syslog',
    }));

    merged.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    res.json({ success: true, data: merged.slice(0, maxLimit) });
  } catch (error) {
    logError('Failed to get site syslogs', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch site syslogs from SolarWinds',
    });
  }
});

/**
 * GET /api/solarwinds/syslog/discover
 * Discover available syslog entities in SolarWinds catalog (debug endpoint)
 */
router.get('/syslog/discover', async (_req: Request, res: Response) => {
  try {
    const entity = await solarwindsService.discoverSyslogEntity();
    res.json({ success: true, data: { syslogEntity: entity || null, available: !!entity } });
  } catch (error) {
    logError('Syslog discovery failed', error);
    res.status(500).json({ success: false, error: 'Syslog discovery failed' });
  }
});

/**
 * GET /api/solarwinds/syslogs/recent
 * Get recent syslog messages (Warning+) across all inventory devices
 */
router.get('/syslogs/recent', async (req: Request, res: Response) => {
  try {
    const { limit, startTime } = req.query;
    // Cap at 50 — the dashboard panel is scrollable and 50 Warning+ syslogs is
    // more than enough. Requesting 100+ from SolarWinds significantly increases
    // query time on large syslog tables.
    const maxLimit = Math.min(limit ? parseInt(limit as string, 10) : 25, 50);

    // Fetch inventory IPs to filter to managed devices only
    const devices = await netboxService.getDeviceNodes().catch(() => []);
    const inventoryIps = devices.map(d => d.ip).filter(Boolean);

    const syslogs = await solarwindsService.getRecentSyslogs(
      maxLimit,
      startTime as string | undefined,
      inventoryIps.length > 0 ? inventoryIps : undefined,
    );

    // Strip internal ipAddress field
    const cleaned = syslogs.map(({ ipAddress, ...rest }) => rest);
    res.json({ success: true, data: cleaned });
  } catch (error) {
    logError('Failed to get recent syslogs', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch recent syslogs from SolarWinds',
    });
  }
});

/**
 * GET /api/solarwinds/devices/:ip/syslogs
 * Get syslog messages for a device with optional time filtering
 */
router.get('/devices/:ip/syslogs', async (req: Request, res: Response) => {
  try {
    const { ip } = req.params;
    const { startTime, endTime, limit } = req.query;

    const syslogs = await solarwindsService.getDeviceSyslogs(
      ip,
      startTime as string | undefined,
      endTime as string | undefined,
      limit ? parseInt(limit as string, 10) : 50
    );

    // Map to SWLogEntry format for consistent frontend consumption
    const mapSeverity = (sev: string | number): 'critical' | 'warning' | 'info' => {
      if (typeof sev === 'string') {
        const s = sev.toLowerCase();
        if (['emergency', 'alert', 'critical', 'error'].includes(s)) return 'critical';
        if (['warning', 'notice'].includes(s)) return 'warning';
        return 'info';
      }
      if (sev <= 3) return 'critical';
      if (sev <= 5) return 'warning';
      return 'info';
    };
    const entries = syslogs.map(s => ({
      id: `syslog-${s.SyslogID}`,
      type: 'syslog' as const,
      timestamp: s.DateTime,
      message: s.Message || `Syslog from ${s.Hostname}`,
      severity: mapSeverity(s.Severity),
      source: s.Hostname || 'Syslog',
    }));

    res.json({ success: true, data: entries });
  } catch (error) {
    logError('Failed to get device syslogs', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch device syslogs from SolarWinds',
    });
  }
});

/**
 * GET /api/solarwinds/devices/:ip/logs
 * Get unified logs (events + alerts + alert history) for a device
 */
router.get('/devices/:ip/logs', async (req: Request, res: Response) => {
  try {
    const { ip } = req.params;
    const { startTime, endTime, limit } = req.query;

    const logs = await solarwindsService.getDeviceLogs(
      ip,
      startTime as string | undefined,
      endTime as string | undefined,
      limit ? parseInt(limit as string, 10) : 50
    );

    res.json({ success: true, data: logs });
  } catch (error) {
    logError('Failed to get device logs', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch device logs from SolarWinds',
    });
  }
});

export default router;
