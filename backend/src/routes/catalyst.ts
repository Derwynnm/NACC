import { Router } from 'express';
import { route } from '../lib/api';
import { catalystService } from '../services/catalyst.service';

const router = Router();

router.get('/health', route(async (_req, res) => {
  res.json({ success: true, data: await catalystService.health() });
}));
router.get('/devices', route(async (_req, res) => {
  const devices = await catalystService.devices();
  res.json({ success: true, data: devices.map(({ ip, ...device }) => device) });
}));
router.get('/issues', route(async (_req, res) => {
  res.json({ success: true, data: await catalystService.issues() });
}));
router.get('/topology', route(async (_req, res) => {
  res.json({ success: true, data: await catalystService.topology() });
}));

export default router;
