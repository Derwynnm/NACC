import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { io as connect } from 'socket.io-client';

process.env.NACC_MODE = 'mock';
process.env.NACC_MOCK_GUEST = 'true';
process.env.ADMIN_PASSWORD = randomBytes(24).toString('hex');
process.env.CORS_ORIGINS = 'http://localhost:5173';
const { createApp } = require('../src/index') as typeof import('../src/index');
const { httpServer, io } = createApp();
const { config } = require('../src/config/env') as typeof import('../src/config/env');
let base: string;

before(async () => {
  httpServer.listen(0, '127.0.0.1');
  await once(httpServer, 'listening');
  const address = httpServer.address();
  assert(address && typeof address !== 'string');
  base = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  await io.close();
});

const call = (path: string, options?: RequestInit) => fetch(base + '/api' + path, options);
function post(path: string, body: unknown, cookie?: string, origin = 'http://localhost:5173') {
  return call(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), Origin: origin },
    body: JSON.stringify(body),
  });
}
async function login(viewer = false) {
  const response = viewer ? await post('/auth/demo', {}) : await post('/auth/login', {
    username: 'admin', password: process.env.ADMIN_PASSWORD,
  });
  assert.equal(response.status, 200);
  const cookie = response.headers.get('set-cookie')!;
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  assert.equal((await response.json()).data.token, undefined);
  return cookie.split(';')[0];
}

test('mock dashboard, topology, IPAM, and status expose normalized data only', async () => {
  assert.equal((await call('/dashboard')).status, 401);
  assert.deepEqual(await (await call('/health')).json(), { success: true, mockGuest: true });
  const cookie = await login();
  const get = (path: string) => call(path, { headers: { Cookie: cookie } });
  const dashboard = await get('/dashboard');
  assert.equal(dashboard.status, 200);
  assert.equal(dashboard.headers.get('cache-control'), 'no-store');
  const data = (await dashboard.json()).data;
  assert.equal(data.mode, 'mock');
  assert.equal(data.catalyst.health.score, 83);
  assert.equal(data.catalyst.metrics.length, 6);
  assert.equal(data.catalyst.issues.length, 2);
  assert.equal(data.devices.byStatus.critical, 1);
  assert.equal(data.solarwinds.enabled, false);
  assert(!JSON.stringify(data).includes('192.0.2.'));
  const nodes = (await (await get('/netbox/devices')).json()).data;
  assert.equal(nodes[1].healthSource, 'catalyst');
  assert.equal(nodes[1].ip, undefined);
  assert.deepEqual((await (await get('/netbox/devices/1/ipam')).json()).data, { id: 1, family: 4, prefixLength: 24, status: 'active' });
  const graph = (await (await get('/catalyst/topology')).json()).data;
  assert.equal(graph.nodes.length, 6);
  assert.equal(graph.links.length, 5);
  assert.equal((await get('/solarwinds/health/bulk')).status, 503);
});

test('automation uses inventory IDs and enforces roles, job ownership, and allowed commands', async () => {
  const admin = await login();
  const viewer = await login(true);
  assert.equal((await post('/automation/run', { deviceId: 1, playbook: 'show_version' }, viewer)).status, 403);
  assert.equal((await post('/automation/run', { deviceId: 1, playbook: 'arbitrary_command' }, admin)).status, 400);
  assert.equal((await post('/automation/run', { deviceId: -1, playbook: 'show_version' }, admin)).status, 400);
  assert.equal((await post('/automation/execute', { deviceIp: '192.0.2.100', playbook: 'show_version' }, admin)).status, 404);
  const result = await post('/automation/run', { deviceId: 1, playbook: 'show_version' }, admin);
  assert.equal(result.status, 200);
  const { data: job } = await result.json();
  assert.equal(job.status, 'success');
  assert.equal(job.deviceIp, undefined);
  assert.equal((await call(`/automation/jobs/${job.id}`, { headers: { Cookie: viewer } })).status, 404);
  assert.equal((await post('/automation/backup/1', {}, viewer)).status, 403);
  const backup = await post('/automation/backup/1', {}, admin);
  assert.equal((await backup.json()).data.output, 'Mock Gitea backup completed');
});

test('cross-origin writes and unauthenticated sockets are rejected, and logout revokes sockets', async () => {
  const cookie = await login();
  assert.equal((await post('/auth/logout', {}, cookie, 'https://example.invalid')).status, 403);
  const socket = (headers: Record<string, string>) => connect(base, {
    transports: ['websocket'], extraHeaders: headers, forceNew: true, reconnection: false, timeout: 1000,
  });
  for (const headers of [{}, { Cookie: cookie, Origin: 'https://example.invalid' }]) {
    const rejected = socket(headers as Record<string, string>);
    await new Promise<void>((resolve, reject) => {
      rejected.once('connect_error', () => resolve());
      rejected.once('connect', () => reject(new Error('Unauthorized socket connected')));
    }).finally(() => rejected.close());
  }
  const allowed = socket({ Cookie: cookie, Origin: 'http://localhost:5173' });
  await once(allowed, 'connect');
  const disconnected = once(allowed, 'disconnect');
  assert.equal((await post('/auth/logout', {}, cookie)).status, 200);
  assert.equal((await call('/auth/me', { headers: { Cookie: cookie } })).status, 401);
  await disconnected;
});

test('Gitea accounts receive only the NACC role assigned to their login', async () => {
  const previousMode = config.mock;
  const previousUrl = config.gitea.url;
  let calls = 0;
  const gitea = createServer((req, res) => {
    calls++;
    assert.equal(req.url, '/api/v1/user');
    assert.match(req.headers.authorization ?? '', /^Basic /);
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ login: 'fixture-operator' }));
  });
  gitea.listen(0, '127.0.0.1');
  await once(gitea, 'listening');
  const address = gitea.address();
  assert(address && typeof address !== 'string');
  config.mock = false;
  config.gitea.url = `http://127.0.0.1:${address.port}`;
  config.operators.add('fixture-operator');
  try {
    assert.equal((await post('/auth/login', { username: 'unlisted', password: 'fixture-only' })).status, 401);
    assert.equal(calls, 0);
    const response = await post('/auth/login', { username: 'fixture-operator', password: 'fixture-only' });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).data.role, 'operator');
    const cookie = response.headers.get('set-cookie')!.split(';')[0];
    assert.equal((await post('/automation/backup/1', {}, cookie)).status, 403);
    assert.equal(calls, 1);
  } finally {
    config.mock = previousMode;
    config.gitea.url = previousUrl;
    config.operators.delete('fixture-operator');
    await new Promise<void>(resolve => gitea.close(() => resolve()));
  }
});

test('the login endpoint limits repeated attempts', async () => {
  for (let attempt = 0; attempt < 8; attempt++) {
    assert.equal((await post('/auth/login', { username: 'fixture', password: 'incorrect' })).status, 401);
  }
  const final = await post('/auth/login', { username: 'fixture', password: 'incorrect' });
  assert.equal(final.status, 429);
  assert.equal((await final.json()).code, 'LOGIN_RATE_LIMITED');
});
