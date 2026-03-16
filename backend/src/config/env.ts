/**
 * Application configuration loaded from environment variables.
 *
 * All external service URLs, credentials, and behavioral settings are
 * centralized here. See .env.example in the project root for the full
 * list of variables and their descriptions.
 *
 * Values fall back to safe defaults (empty strings for credentials,
 * generic paths for file locations). Missing critical variables are
 * reported by validateConfig() at startup.
 */
import dotenv from 'dotenv';
import path from 'path';

// Load .env from project root (two levels up from backend/src/config/)
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

export const config = {
  // Application identity — used in API responses, UI header, and startup banner
  app: {
    name: process.env.APP_NAME || 'Network Automation Control Center',
    shortName: process.env.APP_SHORT_NAME || 'NACC',
    description: process.env.APP_DESCRIPTION || 'Network infrastructure management and monitoring',
  },

  // Express server port
  port: parseInt(process.env.API_PORT || '3001', 10),

  // CORS allowed origins (comma-separated in .env, parsed to array here)
  corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:5173,http://localhost:3000')
    .split(',')
    .map(s => s.trim()),

  // NetBox — network inventory source of truth
  netbox: {
    url: process.env.NETBOX_URL || '',
    token: process.env.NETBOX_TOKEN || '',
  },

  // SolarWinds — device monitoring via SWIS REST API
  solarwinds: {
    url: process.env.SOLARWINDS_URL || '',
    username: process.env.SOLARWINDS_USERNAME || '',
    password: process.env.SOLARWINDS_PASSWORD || '',
    verifySsl: process.env.SOLARWINDS_VERIFY_SSL !== 'false',
  },

  // Gitea — configuration version control
  gitea: {
    url: process.env.GITEA_URL || 'http://localhost:3000',
    token: process.env.GITEA_TOKEN || '',
  },

  // Ansible — playbook execution (reserved for future config-push operations)
  ansible: {
    playbookPath: process.env.ANSIBLE_PLAYBOOK_PATH || '/opt/nacc/ansible/playbooks',
    inventoryPath: process.env.ANSIBLE_INVENTORY_PATH || '/opt/nacc/ansible/inventory/netbox.yml',
  },

  // Python scripts — executes show commands and backup_config directly
  python: {
    scriptsPath: process.env.PYTHON_SCRIPTS_PATH || '/opt/nacc/scripts/python',
  },

  // Network device credentials (Ansible uses these to SSH into switches)
  network: {
    username: process.env.NETWORK_USERNAME || '',
    password: process.env.NETWORK_PASSWORD || '',
    secret:   process.env.NETWORK_SECRET   || '', // enable password; falls back to password if unset
  },

  // Application admin password for local auth
  adminPassword: process.env.ADMIN_PASSWORD || 'changeme',
};

/**
 * Validate that critical environment variables are set.
 * Called once at server startup. Logs warnings for missing values
 * but does not prevent the server from starting (some features
 * will simply be unavailable).
 */
export function validateConfig(): void {
  const missing: string[] = [];

  if (!config.netbox.url) missing.push('NETBOX_URL');
  if (!config.netbox.token) missing.push('NETBOX_TOKEN');
  if (!config.solarwinds.url) missing.push('SOLARWINDS_URL');
  if (!config.solarwinds.username) missing.push('SOLARWINDS_USERNAME');
  if (!config.solarwinds.password) missing.push('SOLARWINDS_PASSWORD');

  if (config.adminPassword === 'changeme') {
    console.warn('Warning: ADMIN_PASSWORD is set to the default value. Please change it in .env');
  }

  if (missing.length > 0) {
    console.warn(`Warning: Missing environment variables: ${missing.join(', ')}`);
    console.warn('Some features may not work correctly. See .env.example for required values.');
  }
}
