import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const env = process.env;
const mock = env.NACC_MODE === 'mock';
const production = env.NODE_ENV === 'production';
const serviceUrl = (name: string) => (env[name] ?? '').trim().replace(/\/+$/, '');
const names = (value: string | undefined) => new Set((value ?? '').split(',').map(name => name.trim().toLowerCase()).filter(Boolean));

export const config = {
  mock,
  mockGuest: mock && env.NACC_MOCK_GUEST === 'true',
  production,
  port: Number(env.API_PORT || 3001),
  host: env.API_HOST || '127.0.0.1',
  corsOrigins: (env.CORS_ORIGINS || 'http://localhost:5173,http://localhost:3000,http://127.0.0.1:5173,http://127.0.0.1:3000')
    .split(',').map(origin => origin.trim()).filter(Boolean),
  netbox: {
    url: serviceUrl('NETBOX_URL'),
    token: env.NETBOX_TOKEN || '',
    authScheme: env.NETBOX_AUTH_SCHEME || 'Token',
    roles: [...names(env.NETBOX_DEVICE_ROLES || 'access-switch,distribution-switch')],
  },
  catalyst: {
    url: serviceUrl('CATALYST_URL'),
    username: env.CATALYST_USERNAME || '',
    password: env.CATALYST_PASSWORD || '',
  },
  solarwinds: {
    url: serviceUrl('SOLARWINDS_URL'),
    username: env.SOLARWINDS_USERNAME || '',
    password: env.SOLARWINDS_PASSWORD || '',
    verifySsl: env.SOLARWINDS_VERIFY_SSL !== 'false',
  },
  gitea: {
    url: serviceUrl('GITEA_URL'),
    token: env.GITEA_TOKEN || '',
    backupRepo: env.GITEA_BACKUP_REPO || '',
  },
  python: {
    executable: env.PYTHON_EXECUTABLE || 'python3',
    scriptsPath: path.resolve(env.PYTHON_SCRIPTS_PATH || path.resolve(__dirname, '../../../scripts/python')),
    knownHosts: env.NETWORK_SSH_KNOWN_HOSTS || '',
  },
  network: {
    username: env.NETWORK_USERNAME || '',
    password: env.NETWORK_PASSWORD || '',
    secret: env.NETWORK_SECRET || '',
  },
  adminPassword: env.ADMIN_PASSWORD || '',
  viewers: names(env.NACC_VIEWERS),
  operators: names(env.NACC_OPERATORS),
  admins: names(env.NACC_ADMINS),
};

export function validateConfig() {
  if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) {
    throw new Error('Invalid API_PORT');
  }
  if (production && mock) throw new Error('Mock mode requires a development environment');
  if (mock && !['127.0.0.1', '::1', 'localhost'].includes(config.host)) {
    throw new Error('The mock backend must bind to loopback');
  }
  if (mock && !config.mockGuest && config.adminPassword.length < 12) throw new Error('Set ADMIN_PASSWORD to at least 12 characters for mock development');
  if (config.adminPassword && (config.adminPassword.length < 12 || config.adminPassword === 'changeme')) {
    throw new Error('Set ADMIN_PASSWORD to a strong password of at least 12 characters');
  }
  if (!config.netbox.roles.length || config.netbox.roles.length > 12 || config.netbox.roles.some(role => !/^[a-z0-9_-]+$/.test(role))) {
    throw new Error('Invalid NETBOX_DEVICE_ROLES');
  }
  if (!['Token', 'Bearer'].includes(config.netbox.authScheme)) throw new Error('Invalid NETBOX_AUTH_SCHEME');
  for (const [name, service] of Object.entries({ netbox: config.netbox, catalyst: config.catalyst, solarwinds: config.solarwinds, gitea: config.gitea })) {
    if (!service.url || mock) continue;
    let url: URL;
    try { url = new URL(service.url); } catch { throw new Error(`Invalid ${name} URL`); }
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash ||
        ((production || name === 'catalyst') && url.protocol !== 'https:')) {
      throw new Error(`Invalid or insecure ${name} URL`);
    }
  }
  for (const origin of config.corsOrigins) {
    if (!/^https?:\/\//.test(origin) || new URL(origin).origin !== origin) throw new Error('Invalid CORS_ORIGINS entry');
  }
  if (production && !config.solarwinds.verifySsl) throw new Error('SolarWinds TLS verification is required in production');
}
