import { isIP } from 'node:net';
import { Router, type Request } from 'express';
import { ApiError, positiveId, providerDisabled, route } from '../lib/api';
import { redact } from '../lib/redact';
import { requireRole } from '../middleware/auth';
import { solarwindsService as service } from '../services/solarwinds.service';
import { canonicalAddress, managementAddress, netboxService } from '../services/netbox.service';

const router = Router();

function filters(req: Request, defaultLimit = 50) {
  const { startTime, endTime, limit } = req.query;
  function date(value: unknown) {
    if (value === undefined) return undefined;
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value) ||
        !Number.isFinite(Date.parse(value))) throw new ApiError(400, 'INVALID_TIME', 'Use a UTC ISO timestamp');
    return new Date(value).toISOString();
  }
  const start = date(startTime);
  const end = date(endTime);
  const max = limit === undefined ? defaultLimit : positiveId(limit);
  if ((start && end && start > end) || max > 200) throw new ApiError(400, 'INVALID_FILTER', 'Invalid time range or limit');
  return [start, end, max] as const;
}

const ready = () => {
  if (!service.enabled) throw providerDisabled('SolarWinds');
};

async function addressFor(value: string) {
  let address: string | undefined;
  if (isIP(value)) {
    address = (await netboxService.getDeviceNodes()).find(device => device.ip === canonicalAddress(value))?.ip;
  } else {
    const device = await netboxService.getDeviceById(positiveId(value));
    if (device) address = managementAddress(device);
  }
  if (!address) throw new ApiError(404, 'DEVICE_NOT_FOUND', 'Device has no matching NetBox management record');
  return address;
}

function clean<T extends object>(row: T): T {
  return Object.fromEntries(Object.entries(row).map(([key, value]) =>
    [key, typeof value === 'string' ? redact(value) : value],
  )) as T;
}

router.get('/health/bulk', route(async (_req, res) => {
  ready();
  const [devices, health] = await Promise.all([netboxService.getDeviceNodes(), service.getBulkHealth()]);
  const byAddress = new Map(health.map(row => [canonicalAddress(row.ipAddress), row]));
  res.json({ success: true, data: devices.flatMap(device => {
    const row = device.ip ? byAddress.get(device.ip) : undefined;
    if (!row) return [];
    const { ipAddress, ...metrics } = row;
    return [{ deviceId: device.id, ...clean(metrics) }];
  }) });
}));

for (const kind of ['events', 'syslogs'] as const) {
  router.get(`/${kind}/recent`, route(async (req, res) => {
    ready();
    const [start, , limit] = filters(req);
    const inventory = (await netboxService.getDeviceNodes()).map(device => device.ip).filter(Boolean);
    const results = [];
    const deadline = AbortSignal.timeout(24_000);
    const read = kind === 'events' ? service.getRecentEvents.bind(service) : service.getRecentSyslogs.bind(service);
    for (let index = 0; index < inventory.length; index += 100) {
      results.push(...await read(limit, start, inventory.slice(index, index + 100), deadline));
    }
    results.sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
    res.json({ success: true, data: results.slice(0, limit).map(({ ipAddress, ...row }) => clean(row)) });
  }));
}

router.get('/sites/:facilityId/events', route(async (req, res) => {
  ready();
  const [start, end, limit] = filters(req, 100);
  const inventory = (await netboxService.getDeviceNodes())
    .filter(device => device.facilityId === req.params.facilityId.toUpperCase() && device.ip);
  const results = [];
  const deadline = AbortSignal.timeout(24_000);
  for (let index = 0; index < inventory.length; index += 4) {
    results.push(...(await Promise.all(inventory.slice(index, index + 4).map(device =>
      service.getDeviceLogs(device.ip, start, end, limit, deadline),
    ))).flat());
  }
  results.sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
  res.json({ success: true, data: results.slice(0, limit).map(clean) });
}));

router.get('/devices/:device/health', route(async (req, res) => {
  ready();
  const health = await service.getDeviceHealth(await addressFor(req.params.device));
  if (!health) throw new ApiError(404, 'DEVICE_NOT_FOUND', 'Device not found in SolarWinds');
  const { ipAddress, ...safe } = health;
  res.json({ success: true, data: clean(safe) });
}));

const deviceQueries = {
  events: service.getDeviceEvents.bind(service), alerts: (address: string) => service.getDeviceAlerts(address),
  'alerts/history': service.getAlertHistory.bind(service), logs: service.getDeviceLogs.bind(service),
};
for (const [path, read] of Object.entries(deviceQueries)) {
  router.get(`/devices/:device/${path}`, route(async (req, res) => {
    ready();
    const args = filters(req);
    const rows = await read(await addressFor(req.params.device), ...args);
    res.json({ success: true, data: (rows as object[]).map(clean) });
  }));
}

router.get('/devices/:device/syslogs', route(async (req, res) => {
  ready();
  const args = filters(req);
  const rows = await service.getDeviceSyslogs(await addressFor(req.params.device), ...args);
  const data = rows.map(row => clean({
    id: `syslog-${row.SyslogID}`, type: 'syslog', timestamp: row.DateTime, message: row.Message || 'Syslog message',
    severity: typeof row.Severity === 'number' ? (row.Severity <= 3 ? 'critical' : row.Severity <= 5 ? 'warning' : 'info')
      : /^(emergency|alert|critical|error)$/i.test(row.Severity) ? 'critical' : /^(warning|notice)$/i.test(row.Severity) ? 'warning' : 'info',
    source: row.Hostname || 'Syslog',
  }));
  res.json({ success: true, data });
}));

router.get('/syslog/discover', requireRole('admin'), route(async (_req, res) => {
  ready();
  const entity = await service.discoverSyslogEntity();
  res.json({ success: true, data: { syslogEntity: entity || null, available: Boolean(entity) } });
}));

export default router;
