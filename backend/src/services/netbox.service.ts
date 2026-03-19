import axios, { AxiosInstance } from 'axios';
import { config } from '../config/env';
import type { NetBoxSite, NetBoxDevice, SiteNode, DeviceNode } from '../types';

interface NetBoxListResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

// Only access and distribution switches are relevant to this app;
// excludes servers, firewalls, APs, etc. that clutter the device tree.
const ALLOWED_DEVICE_ROLES = ['access-switch', 'distribution-switch'];

/**
 * NetBox REST API client.
 * Source of truth for device inventory — sites, devices, IPs, and roles.
 * Transforms raw NetBox responses into the SiteNode/DeviceNode shapes consumed by the frontend.
 */
class NetBoxService {
  private client: AxiosInstance;

  constructor() {
    this.client = axios.create({
      baseURL: `${config.netbox.url}/api`,
      headers: {
        Authorization: `Token ${config.netbox.token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      timeout: 30000,
    });
  }

  /**
   * Get all sites from NetBox
   */
  async getSites(): Promise<NetBoxSite[]> {
    const response = await this.client.get<NetBoxListResponse<NetBoxSite>>('/dcim/sites/', {
      params: {
        limit: 1000, // Get all sites
      },
    });
    return response.data.results;
  }

  /**
   * Get site by facility ID (3-letter code)
   */
  async getSiteByFacilityId(facilityId: string): Promise<NetBoxSite | null> {
    const response = await this.client.get<NetBoxListResponse<NetBoxSite>>('/dcim/sites/', {
      params: {
        facility: facilityId,
      },
    });
    return response.data.results[0] || null;
  }

  /**
   * Get all devices from NetBox (filtered by Access Switch and Distribution Switch roles)
   */
  async getDevices(params?: {
    site_id?: number;
    facility?: string;
    role?: string;
    status?: string;
    limit?: number;
    offset?: number;
    includeAllRoles?: boolean; // Set to true to bypass role filtering
  }): Promise<NetBoxDevice[]> {
    // If a specific role is requested or includeAllRoles is true, use that
    if (params?.role || params?.includeAllRoles) {
      const response = await this.client.get<NetBoxListResponse<NetBoxDevice>>('/dcim/devices/', {
        params: {
          limit: params?.limit || 1000,
          offset: params?.offset || 0,
          site_id: params?.site_id,
          role: params?.role,
          status: params?.status,
          cf_automation_enabled: true,
        },
      });
      return response.data.results;
    }

    // Otherwise, fetch devices for each allowed role and combine
    const allDevices: NetBoxDevice[] = [];

    for (const role of ALLOWED_DEVICE_ROLES) {
      try {
        const response = await this.client.get<NetBoxListResponse<NetBoxDevice>>('/dcim/devices/', {
          params: {
            limit: params?.limit || 1000,
            offset: params?.offset || 0,
            site_id: params?.site_id,
            role: role,
            status: params?.status || 'active', // Only active devices
            cf_automation_enabled: true,
          },
        });
        allDevices.push(...response.data.results);
      } catch (error) {
        console.error(`Failed to fetch devices with role ${role}:`, error);
      }
    }

    return allDevices;
  }

  /**
   * Get raw device by ID (NetBox format)
   */
  async getDeviceById(id: number): Promise<NetBoxDevice | null> {
    try {
      const response = await this.client.get<NetBoxDevice>(`/dcim/devices/${id}/`);
      return response.data;
    } catch (error) {
      console.error(`Failed to get device ${id}:`, error);
      return null;
    }
  }

  /**
   * Get device by ID transformed to DeviceNode format for UI
   */
  async getDeviceNodeById(id: number): Promise<DeviceNode | null> {
    const device = await this.getDeviceById(id);
    if (!device) return null;

    const rawFacilityId = device.site?.facility || device.site?.slug || '';
    const facilityId = rawFacilityId.toUpperCase();

    return {
      id: device.id,
      name: device.name,
      ip: device.primary_ip4?.address?.split('/')[0] || device.primary_ip?.address?.split('/')[0] || '',
      deviceType: device.device_type?.model || 'Unknown',
      role: device.role?.name || 'Unknown',
      facilityId,
      siteName: device.site?.name || 'Unknown',
      status: this.mapNetBoxStatus(device.status?.value || 'unknown'),
    };
  }

  /**
   * Get device by name
   */
  async getDeviceByName(name: string): Promise<NetBoxDevice | null> {
    const response = await this.client.get<NetBoxListResponse<NetBoxDevice>>('/dcim/devices/', {
      params: {
        name,
      },
    });
    return response.data.results[0] || null;
  }

  /**
   * Get devices for a specific site
   */
  async getDevicesBySite(siteId: number): Promise<NetBoxDevice[]> {
    return this.getDevices({ site_id: siteId });
  }

  /**
   * Get devices by facility ID
   */
  async getDevicesByFacilityId(facilityId: string): Promise<NetBoxDevice[]> {
    const site = await this.getSiteByFacilityId(facilityId);
    if (!site) {
      return [];
    }
    return this.getDevicesBySite(site.id);
  }

  /**
   * Transform NetBox sites to SiteNode format for UI
   */
  async getSiteNodes(): Promise<SiteNode[]> {
    const sites = await this.getSites();
    const devices = await this.getDevices();

    // Workaround: NetBox nested device responses omit site.facility, so we build
    // a siteId -> facilityId lookup from the full site objects fetched above.
    const siteIdToFacility = new Map<number, string>();
    for (const site of sites) {
      if (site.facility) {
        siteIdToFacility.set(site.id, site.facility.toUpperCase());
      }
    }

    // Count devices per site using the siteId lookup
    const deviceCounts = devices.reduce((acc, device) => {
      const facilityId = device.site ? (siteIdToFacility.get(device.site.id) || '') : '';
      if (facilityId) {
        acc[facilityId] = (acc[facilityId] || 0) + 1;
      }
      return acc;
    }, {} as Record<string, number>);

    return sites
      .filter(site => site.facility) // Only include sites with facility IDs
      .map(site => {
        const facilityId = site.facility.toUpperCase();
        return {
          facilityId,
          name: site.name,
          tenant: site.tenant?.name ?? undefined,
          deviceCount: deviceCounts[facilityId] || 0,
          status: 'unknown' as const, // Will be enriched with SolarWinds data
        };
      });
  }

  /**
   * Transform NetBox devices to DeviceNode format for UI
   */
  async getDeviceNodes(): Promise<DeviceNode[]> {
    const [sites, devices] = await Promise.all([this.getSites(), this.getDevices()]);

    // Same workaround as getSiteNodes — nested device.site lacks the facility field
    const siteIdToFacility = new Map<number, string>();
    for (const site of sites) {
      if (site.facility) {
        siteIdToFacility.set(site.id, site.facility.toUpperCase());
      }
    }

    return devices.map(device => {
      const facilityId = device.site
        ? (siteIdToFacility.get(device.site.id) || device.site.slug?.toUpperCase() || '')
        : '';

      return {
        id: device.id,
        name: device.name,
        ip: device.primary_ip4?.address?.split('/')[0] || device.primary_ip?.address?.split('/')[0] || '',
        deviceType: device.device_type?.model || 'Unknown',
        role: device.role?.name || 'Unknown',
        facilityId,
        siteName: device.site?.name || 'Unknown',
        status: this.mapNetBoxStatus(device.status?.value || 'unknown'),
      };
    });
  }

  /**
   * Map NetBox status to our status type
   */
  private mapNetBoxStatus(status: string): DeviceNode['status'] {
    switch (status) {
      case 'active':
        return 'healthy'; // Will be refined with SolarWinds health data
      case 'offline':
      case 'decommissioning':
        return 'offline';
      case 'failed':
        return 'critical';
      case 'planned':
      case 'staged':
        return 'unknown';
      default:
        return 'unknown';
    }
  }

  /**
   * Test NetBox connectivity
   */
  async testConnection(): Promise<boolean> {
    try {
      await this.client.get('/dcim/sites/', { params: { limit: 1 } });
      return true;
    } catch {
      return false;
    }
  }
}

// Export singleton instance
export const netboxService = new NetBoxService();
