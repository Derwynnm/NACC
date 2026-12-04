import { ApiError } from '../lib/api';

const sites = [
  { id: 1, name: 'North Campus', slug: 'north', facility: 'NTH' },
  { id: 2, name: 'West Campus', slug: 'west', facility: 'WST' },
];
const now = Date.now();
const names = ['nacc-access-01', 'nacc-dist-01', 'nacc-access-02', 'nacc-dist-02', 'nacc-access-03', 'nacc-access-04'];
const devices = names.map((name, index) => ({
  id: index + 1, name, site: sites[index < 4 ? 0 : 1],
  primary_ip4: { id: index + 1, address: `192.0.2.${index + 1}/24` },
  device_type: { model: index % 2 === 0 ? 'Catalyst 9300' : 'Catalyst 9500', manufacturer: { slug: 'cisco', name: 'Cisco' } },
  role: { name: index % 2 === 0 ? 'Access Switch' : 'Distribution Switch', slug: index % 2 === 0 ? 'access-switch' : 'distribution-switch' },
  status: { value: 'active' },
}));
const catalystDevices = devices.map((device, index) => ({
  id: `catalyst-${device.id}`, name: device.name, managementIpAddress: device.primary_ip4.address.split('/')[0],
  overallHealthScore: [10, 6, 9, 10, 3, 8][index], cpuUtilization: [24, 84, 36, 31, 93, 18][index],
  memoryUtilization: [42, 61, 43, 51, 79, 47][index], timestamp: now,
}));

export function mockNetBox(url: string, params?: Record<string, unknown>) {
  if (url === '/dcim/sites/') {
    return { results: sites.filter(site => !params?.facility || site.facility === params.facility), next: null, count: sites.length };
  }
  if (url === '/dcim/devices/') {
    const results = devices.filter(device => (!params?.role || device.role.slug === params.role) &&
      (!params?.site_id || device.site.id === params.site_id) && (!params?.name || device.name === params.name));
    return { results, next: null, count: results.length };
  }
  const id = Number(url.split('/').at(-2));
  if (url.startsWith('/dcim/devices/') && devices[id - 1]) return devices[id - 1];
  if (url.startsWith('/ipam/ip-addresses/') && devices[id - 1]) {
    return { id, address: devices[id - 1].primary_ip4.address, family: { value: 4 }, status: { value: 'active' } };
  }
  throw new ApiError(502, 'PROVIDER_UNAVAILABLE', 'NetBox request failed', 404);
}

export function mockCatalyst(url: string, params?: Record<string, unknown>) {
  if (url.endsWith('/network-health')) {
    return {
      latestHealthScore: 83, monitoredDevices: 6, monitoredHealthyDevices: 4, monitoredUnHealthyDevices: 2,
      response: [80, 82, 78, 83, 87, 88, 85, 83].map((healthScore, index) => ({
        healthScore, timeinMillis: now - (7 - index) * 300_000,
      })),
    };
  }
  if (url.endsWith('/networkDevices')) {
    const offset = Number(params?.offset ?? 1);
    return { response: catalystDevices.slice(offset - 1, offset + 1), page: { count: catalystDevices.length } };
  }
  if (url.endsWith('/assuranceIssues')) {
    return { response: [
      { issueId: 'demo-1', summary: 'Sustained high CPU utilization', priority: 'P1', severity: 'high',
        siteName: 'West Campus', entityId: 'catalyst-5', mostRecentOccurredTime: now - 600_000 },
      { issueId: 'demo-2', summary: 'Interface error rate above threshold', priority: 'P2', severity: 'medium',
        siteName: 'North Campus', entityId: 'catalyst-2', mostRecentOccurredTime: now - 1_800_000 },
    ], page: { count: 2 } };
  }
  if (url.endsWith('/physical-topology')) {
    return { response: {
      nodes: catalystDevices.map(device => ({ id: device.id, label: device.name, nodeType: 'switch' })),
      links: catalystDevices.slice(1).map(device => ({ source: catalystDevices[0].id, target: device.id })),
    } };
  }
  throw new Error('Missing Catalyst Center fixture');
}
