import axios, { type AxiosInstance } from 'axios';
import { ApiError, invalidProviderResponse, providerDisabled } from '../lib/api';
import { assertPage, MAX_PAGES, pageLimit, providerOptions, request, TtlCache } from '../lib/integrations';
import { redact } from '../lib/redact';
import { config } from '../config/env';
import { mockCatalyst } from '../mocks/providers';

const provider = 'Catalyst Center';
type Row = Record<string, unknown>;
type Page = { response: unknown; page?: { count?: number } };
const identifier = (value: unknown) => typeof value === 'string' && /^[a-z\d_-]{1,100}$/i.test(value) ? value : null;
const label = (value: unknown) => typeof value === 'string' ? redact(value).slice(0, 250) : null;

function metric(value: unknown, maximum = 100): number | null {
  const number = typeof value === 'number' || (typeof value === 'string' && /^\d+(\.\d+)?%?$/.test(value.trim()))
    ? Number(String(value).trim().replace(/%$/, '')) : NaN;
  return Number.isFinite(number) && number >= 0 && number <= maximum ? number : null;
}

function timestamp(value: unknown): string | null {
  const time = typeof value === 'number' ? new Date(value) : typeof value === 'string' ? new Date(value) : null;
  return time && Number.isFinite(time.getTime()) ? time.toISOString() : null;
}

export class CatalystService {
  readonly enabled: boolean;
  private client: AxiosInstance;
  private cache = new TtlCache(30_000);
  private token?: { value: string; expires: number };
  private login?: Promise<string>;

  constructor(private settings = config.catalyst, private mock = config.mock, client?: AxiosInstance) {
    this.enabled = mock || Boolean(settings.url && settings.username && settings.password);
    this.client = client ?? axios.create({ baseURL: settings.url, ...providerOptions });
  }

  private async getToken() {
    if (this.token && this.token.expires > Date.now()) return this.token.value;
    if (!this.login) {
      this.login = request<{ Token?: unknown }>(this.client, provider, {
        url: '/dna/system/api/v1/auth/token',
        method: 'POST',
        auth: { username: this.settings.username, password: this.settings.password },
      }).then(data => {
        if (typeof data?.Token !== 'string' || !data.Token) throw invalidProviderResponse(provider);
        this.token = { value: data.Token, expires: Date.now() + 45 * 60_000 };
        return data.Token;
      }).finally(() => { this.login = undefined; });
    }
    return this.login;
  }

  private async get<T>(url: string, params?: Row, deadline?: AbortSignal): Promise<T> {
    if (!this.enabled) throw providerDisabled(provider);
    if (this.mock) return mockCatalyst(url, params) as T;
    const token = await this.getToken();
    const read = (value: string) => request<T>(this.client, provider, {
      url, params, headers: { 'X-Auth-Token': value },
      signal: deadline ? AbortSignal.any([deadline, AbortSignal.timeout(14_000)]) : AbortSignal.timeout(14_000),
    });
    try {
      return await read(token);
    } catch (error) {
      if (!(error instanceof ApiError) || error.upstreamStatus !== 401) throw error;
      if (this.token?.value === token) this.token = undefined;
      return read(await this.getToken());
    }
  }

  private async paginate(url: string, params: Row, key: string): Promise<Row[]> {
    const result = new Map<string, Row>();
    const limit = 100;
    const deadline = AbortSignal.timeout(24_000);
    let offset = 1;
    for (let page = 0; page < MAX_PAGES; page++) {
      const data = await this.get<Page>(url, { ...params, offset, limit }, deadline);
      const rows = data?.response;
      assertPage<Row>(rows, provider);
      let added = 0;
      for (const row of rows) {
        const id = identifier(row[key]);
        if (!id) throw invalidProviderResponse(provider);
        if (!result.has(id)) added++;
        result.set(id, row);
      }
      if (rows.length && !added) throw invalidProviderResponse(provider);
      offset += rows.length;
      const count = data.page?.count;
      if (!rows.length || (typeof count === 'number' && count >= offset - 1 ? offset > count : rows.length < limit)) {
        return [...result.values()];
      }
    }
    return pageLimit(provider);
  }

  health() {
    return this.cache.get('health', async () => {
      const data = await this.get<Row>('/dna/intent/api/v1/network-health');
      if (!data || !Array.isArray(data.response)) throw invalidProviderResponse(provider);
      const points = data.response.filter((row): row is Row => row && typeof row === 'object')
        .map(row => ({ score: metric(row.healthScore), observedAt: timestamp(row.timeinMillis ?? row.time) }))
        .sort((a, b) => (a.observedAt ?? '').localeCompare(b.observedAt ?? ''));
      return {
        score: metric(data.latestHealthScore) ?? points.at(-1)?.score ?? null,
        observedAt: points.at(-1)?.observedAt ?? null,
        monitored: metric(data.monitoredDevices, Number.MAX_SAFE_INTEGER),
        healthy: metric(data.monitoredHealthyDevices, Number.MAX_SAFE_INTEGER),
        unhealthy: metric(data.monitoredUnHealthyDevices, Number.MAX_SAFE_INTEGER),
        trend: points.filter(point => point.score !== null && point.observedAt).slice(-24),
      };
    });
  }

  devices() {
    return this.cache.get('devices', async () => {
      const rows = await this.paginate('/dna/data/api/v1/networkDevices', { sortBy: 'id' }, 'id');
      return rows.map(row => {
        const score = metric(row.overallHealthScore, 10);
        const reachability = String(row.reachability ?? row.communicationState ?? '').toLowerCase();
        const status = reachability === 'unreachable' ? 'critical'
          : score === null || score === 0 ? 'unknown' : score >= 8 ? 'healthy' : score >= 4 ? 'warning' : 'critical';
        return {
          id: identifier(row.id)!,
          name: label(row.name) ?? 'Unnamed device',
          ip: typeof row.managementIpAddress === 'string' ? row.managementIpAddress : '',
          score,
          status,
          cpu: metric(row.cpuUtilization ?? row.avgCpuUtilization),
          memory: metric(row.memoryUtilization ?? row.memory),
          observedAt: timestamp(row.timestamp),
        } as const;
      });
    });
  }

  issues() {
    return this.cache.get('issues', async () => {
      const endTime = Date.now();
      const rows = await this.paginate('/dna/data/api/v1/assuranceIssues', {
        startTime: endTime - 86_400_000, endTime, status: 'active', sortBy: 'mostRecentOccurredTime', order: 'desc',
      }, 'issueId');
      return rows.map(row => ({
        id: identifier(row.issueId)!,
        title: label(row.summary ?? row.name) ?? 'Assurance issue',
        priority: /^P[1-4]$/.test(String(row.priority)) ? String(row.priority) : null,
        severity: label(row.severity),
        site: label(row.siteName),
        lastSeen: timestamp(row.mostRecentOccurredTime),
        deviceId: identifier(row.networkDeviceId ?? row.entityId),
      }));
    });
  }

  topology() {
    return this.cache.get('topology', async () => {
      const data = await this.get<{ response?: { nodes?: unknown; links?: unknown } }>('/dna/intent/api/v1/topology/physical-topology');
      const nodes = data?.response?.nodes;
      const links = data?.response?.links;
      assertPage<Row>(nodes, provider);
      assertPage<Row>(links, provider);
      const idMap = new Map<string, string>();
      const graphNodes = nodes.map((row, index) => {
        const id = `node-${index + 1}`;
        if (typeof row.id === 'string' || typeof row.id === 'number') idMap.set(String(row.id), id);
        return { id, label: label(row.label ?? row.name) ?? 'Network node', type: label(row.nodeType ?? row.role) };
      });
      const graphLinks = links.flatMap((row, index) => {
        const source = idMap.get(String(row.source));
        const target = idMap.get(String(row.target));
        return source && target ? [{ id: `link-${index + 1}`, source, target }] : [];
      });
      return { nodes: graphNodes, links: graphLinks };
    });
  }
}

export const catalystService = new CatalystService();
