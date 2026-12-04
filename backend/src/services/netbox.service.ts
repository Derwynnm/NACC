import axios, { type AxiosInstance } from 'axios';
import { isIP } from 'node:net';
import { config } from '../config/env';
import { ApiError, invalidProviderResponse, providerDisabled } from '../lib/api';
import { assertPage, MAX_PAGES, pageLimit, providerOptions, request, TtlCache } from '../lib/integrations';
import { redact } from '../lib/redact';
import { mockNetBox } from '../mocks/providers';
import type { NetBoxSite, NetBoxDevice, SiteNode, DeviceNode } from '../types';

type Params = Record<string, string | number | undefined>;
type NetBoxList<T> = { next: string | null; results: T[] };
type AddressRecord = { id: number; address: string; family: { value: number }; status: { value: string } };
const provider = 'NetBox';


export function canonicalAddress(value: unknown): string {
  if (typeof value !== 'string') return '';
  const address = value.trim();
  if (isIP(address) === 4) return address;
  if (isIP(address) === 6 && !address.includes('%')) return new URL(`http://[${address}]`).hostname.slice(1, -1);
  return '';
}

export function managementAddress(device: NetBoxDevice): string {
  const reference = device.primary_ip4 ?? device.primary_ip ?? device.primary_ip6;
  return canonicalAddress(reference?.address?.split('/')[0]);
}

export class NetBoxService {
  private client: AxiosInstance;
  private cache = new TtlCache(30_000);
  readonly enabled: boolean;

  constructor(private settings: Pick<typeof config.netbox, 'url' | 'token' | 'authScheme'> & { roles?: string[] } = config.netbox, private mock = config.mock, client?: AxiosInstance) {
    this.enabled = mock || Boolean(settings.url && settings.token);
    this.client = client ?? axios.create({
      baseURL: `${settings.url}/api`,
      headers: { Authorization: `${settings.authScheme} ${settings.token}`, Accept: 'application/json' },
      ...providerOptions,
    });
  }

  private read<T>(url: string, params?: Params, signal?: AbortSignal): Promise<T> {
    if (!this.enabled) throw providerDisabled(provider);
    if (this.mock) return Promise.resolve(mockNetBox(url, params) as T);
    return request<T>(this.client, provider, { url, params, ...(signal ? { signal } : {}) });
  }

  private list<T>(endpoint: string, params: Params = {}): Promise<T[]> {
    return this.cache.get(JSON.stringify([endpoint, params]), async () => {
      const results: T[] = [];
      const deadline = AbortSignal.timeout(24_000);
      const visited = new Set<string>();
      const base = new URL(`${this.mock ? 'http://localhost' : this.settings.url}/api${endpoint}`);
      let url = endpoint;
      let query: Params | undefined = { limit: 100, ...params };
      for (let page = 0; page < MAX_PAGES; page++) {
        const data: NetBoxList<T> = await this.read(url, query, deadline);
        assertPage<T>(data?.results, provider);
        results.push(...data.results);
        if (data.next === null) return results;
        if (typeof data.next !== 'string' || !data.next || !data.results.length) throw invalidProviderResponse(provider);
        let next: URL;
        try { next = new URL(data.next, base); } catch { throw invalidProviderResponse(provider); }
        if (next.origin !== base.origin || next.pathname !== base.pathname || next.username || next.password ||
            next.hash || visited.has(next.href)) throw invalidProviderResponse(provider);
        visited.add(next.href);
        url = endpoint + next.search;
        query = undefined;
      }
      return pageLimit(provider);
    });
  }

  getSites() { return this.list<NetBoxSite>('/dcim/sites/'); }

  async getSiteByFacilityId(facility: string) {
    const sites = await this.getSites();
    return sites.find(site => site.facility?.toUpperCase() === facility.toUpperCase()) ?? null;
  }

  async getDevices(params: { site_id?: number; role?: string; status?: string } = {}) {
    const roles = params.role ? [params.role] : this.settings.roles ?? config.netbox.roles;
    const pages = await Promise.all(roles.map(role => this.list<NetBoxDevice>('/dcim/devices/', {
      ...params, role, status: params.status ?? 'active',
    })));
    return [...new Map(pages.flat().map(device => [device.id, device])).values()];
  }

  private async detail<T>(endpoint: string): Promise<T | null> {
    try {
      return await this.read<T>(endpoint);
    } catch (error) {
      if (error instanceof ApiError && error.upstreamStatus === 404) return null;
      throw error;
    }
  }

  getDeviceById(id: number) {
    return this.detail<NetBoxDevice>(`/dcim/devices/${id}/`);
  }

  async getDeviceNodeById(id: number) {
    const [device, sites] = await Promise.all([this.getDeviceById(id), this.getSites()]);
    return device ? this.toDeviceNode(device, this.facilities(sites).get(device.site?.id)) : null;
  }

  async getIpam(id: number) {
    const device = await this.getDeviceById(id);
    if (!device) throw new ApiError(404, 'DEVICE_NOT_FOUND', 'Device not found');
    const reference = device.primary_ip4 ?? device.primary_ip ?? device.primary_ip6;
    if (!reference?.id) return null;
    const record = await this.cache.get(`ipam:${reference.id}`, () => this.detail<AddressRecord>(`/ipam/ip-addresses/${reference.id}/`));
    if (!record) return null;
    return {
      id: record.id,
      family: record.family?.value ?? null,
      prefixLength: /^.+\/\d{1,3}$/.test(record.address) ? Number(record.address.split('/')[1]) : null,
      status: record.status?.value ? redact(record.status.value) : null,
    };
  }

  private facilities(sites: NetBoxSite[]) {
    return new Map(sites.map(site => [site.id, (site.facility || site.slug || '').toUpperCase()]));
  }

  async getSiteNodes(): Promise<SiteNode[]> {
    const [sites, devices] = await Promise.all([this.getSites(), this.getDevices()]);
    const counts = new Map<number, number>();
    for (const device of devices) {
      if (device.site) counts.set(device.site.id, (counts.get(device.site.id) ?? 0) + 1);
    }
    return sites.filter(site => site.facility).map(site => ({
      facilityId: redact(site.facility.toUpperCase()), name: redact(site.name), deviceCount: counts.get(site.id) ?? 0, status: 'unknown',
    }));
  }

  async getDeviceNodes(): Promise<DeviceNode[]> {
    const [sites, devices] = await Promise.all([this.getSites(), this.getDevices()]);
    const facilities = this.facilities(sites);
    return devices.map(device => this.toDeviceNode(device, facilities.get(device.site?.id)));
  }

  private toDeviceNode(device: NetBoxDevice, facility?: string): DeviceNode {
    const status = device.status?.value;
    return {
      id: device.id, name: redact(device.name || 'Unnamed device'), ip: managementAddress(device),
      deviceType: redact(device.device_type?.model || 'Unknown'), role: redact(device.role?.name || 'Unknown'),
      facilityId: redact(facility || (device.site?.facility ?? device.site?.slug ?? '').toUpperCase()),
      siteName: redact(device.site?.name || 'Unknown'),
      status: status === 'offline' || status === 'decommissioning' ? 'offline' : status === 'failed' ? 'critical' : 'unknown',
    };
  }
}

export const netboxService = new NetBoxService();
