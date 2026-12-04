import assert from 'node:assert/strict';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { once } from 'node:events';
import { test } from 'node:test';
import axios from 'axios';
import { ApiError } from '../src/lib/api';
import { request, TtlCache } from '../src/lib/integrations';
import { CatalystService } from '../src/services/catalyst.service';
import { NetBoxService } from '../src/services/netbox.service';
import { SolarWindsService } from '../src/services/solarwinds.service';

async function withFixture(handler: (req: IncomingMessage, res: ServerResponse, url: URL) => void, run: (base: string) => Promise<void>) {
  const server = createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    handler(req, res, new URL(req.url ?? '/', 'http://localhost'));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert(address && typeof address !== 'string');
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
}

test('Catalyst refreshes an expired token once, reuses it, and follows one-based pagination', async () => {
  let logins = 0;
  const offsets: string[] = [];
  await withFixture((req, res, url) => {
    if (req.method === 'POST') return res.end(JSON.stringify({ Token: `fixture-session-${++logins}` }));
    if (req.headers['x-auth-token'] === 'fixture-session-1') {
      res.statusCode = 401;
      return res.end('{}');
    }
    if (url.pathname.endsWith('/network-health')) {
      return res.end(JSON.stringify({ response: [{ healthScore: 81, timeinMillis: 1_700_000_000_000 }], monitoredDevices: 2 }));
    }
    if (url.pathname.endsWith('/assuranceIssues')) {
      return res.end(JSON.stringify({ response: [{
        issueId: 'example', summary: 'Device at 192.0.2.4 had high CPU', priority: 'P1', mostRecentOccurredTime: 1_700_000_000_000,
      }] }));
    }
    const offset = url.searchParams.get('offset')!;
    offsets.push(offset);
    res.end(JSON.stringify({ response: [{
      id: `device-${offset}`, name: 'fixture-switch', managementIpAddress: '192.0.2.4',
      overallHealthScore: 7, cpuUtilization: '56%', memoryUtilization: null,
    }], page: { count: 2 } }));
  }, async url => {
    const catalyst = new CatalystService({ url, username: 'fixture', password: 'fixture' }, false);
    const [devices, duplicate, health, issues] = await Promise.all([
      catalyst.devices(), catalyst.devices(), catalyst.health(), catalyst.issues(),
    ]);
    assert.equal(logins, 2);
    assert.deepEqual(offsets, ['1', '2']);
    assert.equal(devices, duplicate);
    assert.equal(devices[0].status, 'warning');
    assert.equal(devices[0].cpu, 56);
    assert.equal(devices[0].memory, null);
    assert.equal(health.score, 81);
    assert.equal(health.monitored, 2);
    assert.match(issues[0].title, /\[address\]/);
  });
});

test('NetBox follows same-collection links and rejects unsafe or cyclic pagination', async () => {
  let mode = 'next';
  let requests = 0;
  await withFixture((_req, res, url) => {
    requests++;
    const site = { id: url.searchParams.has('offset') ? 2 : 1, name: 'Sample Site' };
    const next = mode === 'foreign' ? 'https://example.invalid/api/dcim/sites/?offset=1'
      : mode === 'cycle' || !url.searchParams.has('offset') ? '?offset=1' : null;
    res.end(JSON.stringify({ results: [site], next }));
  }, async url => {
    const service = () => new NetBoxService({ url, token: 'fixture-only', authScheme: 'Token' }, false);
    const first = service();
    assert.deepEqual((await first.getSites()).map(site => site.id), [1, 2]);
    await first.getSites();
    assert.equal(requests, 2);
    mode = 'foreign';
    await assert.rejects(service().getSites(), { code: 'INVALID_PROVIDER_RESPONSE' });
    assert.equal(requests, 3);
    mode = 'cycle';
    await assert.rejects(service().getSites(), { code: 'INVALID_PROVIDER_RESPONSE' });
    assert.equal(requests, 5);
  });
});

test('SolarWinds paginates bulk metrics and coalesces simultaneous reads', async () => {
  const ranges: string[] = [];
  await withFixture((_req, res, url) => {
    const range = /WITH ROWS (\d+ TO \d+)/.exec(url.searchParams.get('query') ?? '')?.[1] ?? '';
    ranges.push(range);
    const initial = range === '1 TO 500';
    const results = Array.from({ length: initial ? 500 : 1 }, (_, index) => ({
      NodeID: initial ? index + 1 : 501, IPAddress: '192.0.2.1', Status: initial ? 1 : 2,
    }));
    res.end(JSON.stringify({ results }));
  }, async url => {
    const solar = new SolarWindsService({ url, username: 'fixture', password: 'fixture', verifySsl: true }, false);
    const [first, second] = await Promise.all([solar.getBulkHealth(), solar.getBulkHealth()]);
    assert.equal(first, second);
    assert.equal(first.at(-1)?.status, 'down');
    assert.deepEqual(ranges, ['1 TO 500', '501 TO 1000']);
  });
});

test('retryable reads recover, writes do not replay, and cancellations produce sanitized errors', async () => {
  let reads = 0;
  let writes = 0;
  await withFixture((req, res, url) => {
    if (url.pathname === '/slow') return;
    if (req.method === 'POST') {
      writes++;
      res.statusCode = 503;
    } else {
      res.statusCode = ++reads > 1 ? 200 : 429;
      res.setHeader('Retry-After', '0');
    }
    res.end(JSON.stringify({ providerDetail: 'example fixture detail' }));
  }, async url => {
    const client = axios.create({ baseURL: url, maxRedirects: 0 });
    await request(client, 'Fixture', { url: '/' });
    assert.equal(reads, 2);
    await assert.rejects(request(client, 'Fixture', { url: '/', method: 'POST' }), {
      code: 'PROVIDER_UNAVAILABLE', message: 'Fixture request failed',
    });
    assert.equal(writes, 1);
    await assert.rejects(request(client, 'Fixture', { url: '/slow', signal: AbortSignal.timeout(30) }), ApiError);
  });
});

test('cache expires, evicts, and does not retain rejected loads', async () => {
  const cache = new TtlCache(1000, 1);
  await assert.rejects(cache.get('a', async () => { throw new Error('fixture'); }));
  assert.equal(await cache.get('a', async () => 1), 1);
  assert.equal(await cache.get('b', async () => 2), 2);
  assert.equal(await cache.get('a', async () => 3), 3);
  const expired = new TtlCache(0);
  assert.equal(await expired.get('a', async () => 4), 4);
  assert.equal(await expired.get('a', async () => 5), 5);
});
