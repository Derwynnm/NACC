/**
 * Gitea service — direct REST calls to the Gitea instance for config backup history.
 *
 * Used by the restore-preview and restore endpoints to:
 *   1. Fetch the last N commits for a device's .cfg file
 *   2. Retrieve file content at a specific commit SHA
 *   3. Compute a diff-based set of inverse IOS commands to revert the device
 *
 * File structure in Gitea: {GITEA_BACKUP_REPO}/{facilityId}/{deviceName}.cfg
 */
import axios from 'axios';
import { config } from '../config/env';

// ── Types ──────────────────────────────────────────────────────────────────────

export interface GiteaCommit {
  sha: string;
  message: string;
  timestamp: string; // ISO 8601
  author: string;
}

export interface InterfaceChange {
  interfaceName: string;   // e.g. "GigabitEthernet1/0/1"
  addedLines: string[];    // present in latest, absent in previous → needs negation
  removedLines: string[];  // present in previous, absent in latest → needs restore
  restoreCommands: string[];
}

export interface RestoreDiff {
  latestCommit: GiteaCommit;
  previousCommit: GiteaCommit;
  changes: InterfaceChange[];
  hasChanges: boolean;
}

// ── IOS negation rules ─────────────────────────────────────────────────────────

/**
 * Given an IOS config line that was added in the latest backup, return the command
 * needed to revert it (the "no" form, or an inverse command for special cases).
 */
function negateIosLine(line: string): string {
  const t = line.trim();

  // Lines starting with "no " are already negative — reverting means removing the "no"
  if (t.startsWith('no ')) return t.slice(3);

  // Compound commands — strip the value to produce clean "no <keyword>" form
  const stripValue = (prefix: string) =>
    t.toLowerCase().startsWith(prefix.toLowerCase()) ? `no ${prefix.trim()}` : null;

  return (
    stripValue('description') ??
    stripValue('switchport mode') ??
    stripValue('switchport access vlan') ??
    stripValue('switchport trunk allowed vlan') ??
    stripValue('switchport trunk native vlan') ??
    stripValue('ip address') ??
    stripValue('spanning-tree portfast') ??
    stripValue('spanning-tree bpduguard') ??
    stripValue('spanning-tree guard root') ??
    stripValue('switchport port-security maximum') ??
    stripValue('switchport port-security violation') ??
    stripValue('switchport port-security mac-address') ??
    stripValue('switchport port-security') ??
    `no ${t}` // best-effort fallback
  );
}

// ── Config parser ──────────────────────────────────────────────────────────────

/**
 * Parse a Cisco IOS running-config string into a map of interface name → config lines.
 * Only interface sections are returned; global config is ignored (we only restore
 * interface-level changes since that's all DeviceConfig modifies).
 */
function parseInterfaceSections(configText: string): Map<string, string[]> {
  const sections = new Map<string, string[]>();
  let currentIface: string | null = null;
  let currentLines: string[] = [];

  for (const raw of configText.split('\n')) {
    const line = raw.trimEnd();
    if (/^interface\s+\S/i.test(line)) {
      if (currentIface !== null) sections.set(currentIface, currentLines);
      currentIface = line.replace(/^interface\s+/i, '').trim();
      currentLines = [];
    } else if (currentIface !== null) {
      // End of interface block — blank line or non-indented non-interface line
      if (line === '!' || (!line.startsWith(' ') && line !== '')) {
        sections.set(currentIface, currentLines);
        currentIface = null;
        currentLines = [];
      } else if (line.startsWith(' ')) {
        currentLines.push(line.trim());
      }
    }
  }
  if (currentIface !== null) sections.set(currentIface, currentLines);
  return sections;
}

// ── Service class ──────────────────────────────────────────────────────────────

class GiteaService {
  private get baseUrl() { return config.gitea.url; }
  private get token()   { return config.gitea.token; }
  private get repo()    { return process.env.GITEA_BACKUP_REPO || 'RISD/network-configs-backup'; }

  private headers() {
    return { Authorization: `token ${this.token}`, 'Content-Type': 'application/json' };
  }

  private filePath(facilityId: string, deviceName: string) {
    return `${facilityId}/${deviceName}.cfg`;
  }

  /**
   * Get the last `limit` commits that touched a device's config file.
   */
  async getFileCommits(facilityId: string, deviceName: string, limit = 2): Promise<GiteaCommit[]> {
    const path = this.filePath(facilityId, deviceName);
    const url  = `${this.baseUrl}/api/v1/repos/${this.repo}/commits`;

    const { data } = await axios.get(url, {
      headers: this.headers(),
      params: { path, limit, token: this.token },
    });

    return (data as any[]).map((c: any) => ({
      sha:       c.sha,
      message:   c.commit?.message?.trim() ?? '',
      timestamp: c.commit?.author?.date ?? c.created ?? '',
      author:    c.commit?.author?.name ?? 'unknown',
    }));
  }

  /**
   * Retrieve the raw text content of a file at a specific commit SHA.
   */
  async getFileAtRef(facilityId: string, deviceName: string, ref: string): Promise<string> {
    const path = this.filePath(facilityId, deviceName);
    const url  = `${this.baseUrl}/api/v1/repos/${this.repo}/raw/${path}`;

    const { data } = await axios.get(url, {
      headers: this.headers(),
      params: { ref, token: this.token },
      responseType: 'text',
    });
    return typeof data === 'string' ? data : JSON.stringify(data);
  }

  /**
   * Compute a diff-based restore plan between the latest two backups.
   * Returns only interface-section changes and the inverse commands needed to revert them.
   */
  async getRestoreDiff(facilityId: string, deviceName: string): Promise<RestoreDiff> {
    const commits = await this.getFileCommits(facilityId, deviceName, 2);

    if (commits.length < 2) {
      throw new Error(
        `Only ${commits.length} backup commit(s) found for ${deviceName} — need at least 2 to restore`
      );
    }

    const [latestCommit, previousCommit] = commits;

    const [latestText, previousText] = await Promise.all([
      this.getFileAtRef(facilityId, deviceName, latestCommit.sha),
      this.getFileAtRef(facilityId, deviceName, previousCommit.sha),
    ]);

    const latestSections   = parseInterfaceSections(latestText);
    const previousSections = parseInterfaceSections(previousText);

    const changes: InterfaceChange[] = [];

    // Find interfaces that changed between the two commits
    const allIfaces = new Set([...latestSections.keys(), ...previousSections.keys()]);

    for (const ifaceName of allIfaces) {
      const latestLines   = new Set(latestSections.get(ifaceName)   ?? []);
      const previousLines = new Set(previousSections.get(ifaceName) ?? []);

      const addedLines   = [...latestLines].filter(l => !previousLines.has(l));
      const removedLines = [...previousLines].filter(l => !latestLines.has(l));

      if (addedLines.length === 0 && removedLines.length === 0) continue;

      // Build restore commands: negate added lines, restore removed lines
      const restoreCommands: string[] = [
        ...addedLines.map(negateIosLine),
        ...removedLines, // re-add lines that were removed
      ];

      changes.push({ interfaceName: ifaceName, addedLines, removedLines, restoreCommands });
    }

    return {
      latestCommit,
      previousCommit,
      changes,
      hasChanges: changes.length > 0,
    };
  }

  /**
   * Retrieve the raw text of the most recent backup for a device.
   * Throws if no backup commits exist yet.
   */
  async getLatestConfig(facilityId: string, deviceName: string): Promise<string> {
    const commits = await this.getFileCommits(facilityId, deviceName, 1);
    if (commits.length === 0) {
      throw new Error(`No backup commits found for ${deviceName} in Gitea`);
    }
    return this.getFileAtRef(facilityId, deviceName, commits[0].sha);
  }

  /**
   * Commit arbitrary text content to Gitea (used for field agent session logs).
   * Creates the file if it doesn't exist; updates it if it does (e.g. reconnect to same path).
   * Path is relative to the repo root, e.g. "field-agent-sessions/2025-01-15/agent-xyz.log"
   */
  async commitLog(path: string, content: string, message: string): Promise<void> {
    const url = `${this.baseUrl}/api/v1/repos/${this.repo}/contents/${path}`;
    const b64 = Buffer.from(content).toString('base64');

    // Check if file already exists to get its SHA (required for updates)
    const existing = await axios.get(url, {
      headers: this.headers(),
      params: { token: this.token },
    }).catch(() => null);

    const sha = existing?.data?.sha;
    const body = { message, content: b64, ...(sha ? { sha } : {}) };

    await axios[sha ? 'put' : 'post'](url, body, { headers: this.headers() });
  }
}

export const giteaService = new GiteaService();
