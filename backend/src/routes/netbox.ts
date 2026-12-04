import { Router } from 'express';
import { ApiError, positiveId, route } from '../lib/api';
import { netboxService } from '../services/netbox.service';
import { inventoryWithHealth } from '../services/monitoring.service';

const router = Router();

router.get('/sites', route(async (_req, res) => {
  res.json({ success: true, data: await netboxService.getSiteNodes() });
}));

router.get('/sites/:facilityId', route(async (req, res) => {
  const site = (await netboxService.getSiteNodes()).find(site => site.facilityId === req.params.facilityId.toUpperCase());
  if (!site) throw new ApiError(404, 'SITE_NOT_FOUND', 'Site not found');
  res.json({ success: true, data: site });
}));

router.get(['/devices', '/sites/:facilityId/devices'], route(async (req, res) => {
  const facility = req.params.facilityId ?? req.query.facility;
  if (facility !== undefined && (typeof facility !== 'string' || facility.length > 80)) {
    throw new ApiError(400, 'INVALID_FACILITY', 'Invalid facility filter');
  }
  const devices = await inventoryWithHealth();
  res.json({ success: true, data: facility ? devices.filter(device => device.facilityId === facility.toUpperCase()) : devices });
}));

router.get('/devices/:id/ipam', route(async (req, res) => {
  res.json({ success: true, data: await netboxService.getIpam(positiveId(req.params.id)) });
}));

router.get('/devices/:id', route(async (req, res) => {
  const id = positiveId(req.params.id);
  const devices = await inventoryWithHealth();
  const monitored = devices.find(device => device.id === id);
  if (monitored) return res.json({ success: true, data: monitored });
  const device = await netboxService.getDeviceNodeById(id);
  if (!device) throw new ApiError(404, 'DEVICE_NOT_FOUND', 'Device not found');
  const { ip, ...safe } = device;
  return res.json({ success: true, data: { ...safe, healthSource: null } });
}));

export default router;
