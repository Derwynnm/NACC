/**
 * NetBox proxy routes -- translates NetBox API responses into the simplified
 * DeviceNode/SiteNode format consumed by the frontend.
 */
import { Router, Request, Response } from 'express';
import { netboxService } from '../services/netbox.service';

const router = Router();

/**
 * GET /api/netbox/sites
 * Get all sites with device counts
 */
router.get('/sites', async (_req: Request, res: Response) => {
  try {
    const sites = await netboxService.getSiteNodes();
    res.json({ success: true, data: sites });
  } catch (error) {
    console.error('Failed to get sites:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch sites from NetBox',
    });
  }
});

/**
 * GET /api/netbox/sites/:facilityId
 * Get site by facility ID (3-letter code)
 */
router.get('/sites/:facilityId', async (req: Request, res: Response) => {
  try {
    const { facilityId } = req.params;
    const site = await netboxService.getSiteByFacilityId(facilityId);

    if (!site) {
      res.status(404).json({
        success: false,
        error: `Site with facility ID '${facilityId}' not found`,
      });
      return;
    }

    res.json({ success: true, data: site });
  } catch (error) {
    console.error('Failed to get site:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch site from NetBox',
    });
  }
});

/**
 * GET /api/netbox/devices
 * Get all devices
 */
router.get('/devices', async (req: Request, res: Response) => {
  try {
    const { facility } = req.query;

    // Always get transformed DeviceNodes
    let devices = await netboxService.getDeviceNodes();

    // Filter by facility if provided
    if (facility) {
      const facilityUpper = (facility as string).toUpperCase();
      devices = devices.filter(d => d.facilityId === facilityUpper);
    }

    res.json({ success: true, data: devices });
  } catch (error) {
    console.error('Failed to get devices:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch devices from NetBox',
    });
  }
});

/**
 * GET /api/netbox/devices/:id
 * Get device by ID (transformed to DeviceNode format)
 */
router.get('/devices/:id', async (req: Request, res: Response) => {
  try {
    const id = parseInt(req.params.id, 10);
    const device = await netboxService.getDeviceNodeById(id);

    if (!device) {
      res.status(404).json({
        success: false,
        error: `Device with ID ${id} not found`,
      });
      return;
    }

    // Safety transformation - ensure all fields are flat strings, not objects
    // This handles cases where the service might return raw NetBox data
    const safeDevice = {
      id: device.id,
      name: String(device.name || 'Unknown'),
      ip: typeof device.ip === 'object'
        ? (device.ip as { address?: string })?.address?.split('/')[0] || ''
        : String(device.ip || ''),
      deviceType: typeof device.deviceType === 'object'
        ? (device.deviceType as { model?: string })?.model || 'Unknown'
        : String(device.deviceType || 'Unknown'),
      role: typeof device.role === 'object'
        ? (device.role as { name?: string })?.name || 'Unknown'
        : String(device.role || 'Unknown'),
      facilityId: String(device.facilityId || ''),
      siteName: typeof device.siteName === 'object'
        ? (device.siteName as { name?: string })?.name || 'Unknown'
        : String(device.siteName || 'Unknown'),
      status: device.status || 'unknown',
      healthScore: device.healthScore,
      issueCount: device.issueCount,
    };

    res.json({ success: true, data: safeDevice });
  } catch (error) {
    console.error('Failed to get device:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch device from NetBox',
    });
  }
});

/**
 * GET /api/netbox/sites/:facilityId/devices
 * Get devices for a specific site
 */
router.get('/sites/:facilityId/devices', async (req: Request, res: Response) => {
  try {
    const { facilityId } = req.params;
    const facilityUpper = facilityId.toUpperCase();

    // Get transformed DeviceNodes and filter by facility
    const allDevices = await netboxService.getDeviceNodes();
    const devices = allDevices.filter(d => d.facilityId === facilityUpper);

    res.json({ success: true, data: devices });
  } catch (error) {
    console.error('Failed to get devices for site:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch devices from NetBox',
    });
  }
});

export default router;
