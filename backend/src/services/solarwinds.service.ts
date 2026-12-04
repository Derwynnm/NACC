import axios, { AxiosInstance } from 'axios';
import https from 'https';
import { ApiError, providerDisabled } from '../lib/api';
import { assertPage, MAX_PAGES, pageLimit, providerOptions, request, TtlCache } from '../lib/integrations';
import { config } from '../config/env';
import type { SWISQueryResponse, SWNode, SWDeviceHealth, SWEvent, SWActiveAlert, SWAlertHistory, SWSyslog, SWLogEntry } from '../types';

/**
 * SWIS REST API client for SolarWinds Orion.
 * Queries device health, events, alerts, and syslog via SWQL over HTTPS Basic Auth.
 * Matched to NetBox inventory by IP address.
 */
export class SolarWindsService {
  private client: AxiosInstance;
  private cache = new TtlCache(15_000);
  readonly enabled: boolean;
  private discovery = new TtlCache(300_000, 1);
  // Three-state: null = not yet discovered, false = no syslog entity available, string = discovered entity name
  private syslogColumns: { id: string; dateTime: string; message: string; severity: string | null; hostname: string | null; nodeId: string; messageType: string | null } | null = null;
  private syslogSeverityType: 'string' | 'numeric' | null = null;

  constructor(settings = config.solarwinds, mock = config.mock, client?: AxiosInstance) {
    this.enabled = !mock && Boolean(settings.url && settings.username && settings.password);
    const credentials = Buffer.from(
      `${settings.username}:${settings.password}`
    ).toString('base64');

    this.client = client ?? axios.create({
      baseURL: settings.url,
      httpsAgent: new https.Agent({
        rejectUnauthorized: settings.verifySsl,
      }),
      ...providerOptions,
      headers: {
        Authorization: `Basic ${credentials}`,
        'Content-Type': 'application/json',
      },
    });
  }

  /**
   * Execute a SWQL query against the SWIS REST API
   */
  private query<T>(swql: string, signal?: AbortSignal): Promise<T[]> {
    if (!this.enabled) throw providerDisabled('SolarWinds');
    return this.cache.get(swql, async () => {
      const data = await request<SWISQueryResponse<T>>(this.client, 'SolarWinds', {
        url: '/SolarWinds/InformationService/v3/Json/Query',
        params: { query: swql },
        ...(signal ? { signal } : {}),
      });
      assertPage<T>(data?.results, 'SolarWinds');
      return data.results;
    });
  }

  /**
   * Get a SolarWinds node by IP address
   */
  async getNodeByIp(ip: string): Promise<SWNode | null> {
    const results = await this.query<SWNode>(
      `SELECT NodeID, Caption, IPAddress, Status, StatusDescription, MachineType, Vendor, CPULoad, PercentMemoryUsed, PercentLoss, AvgResponseTime FROM Orion.Nodes WHERE IPAddress = '${ip}'`
    );
    return results[0] || null;
  }

  /**
   * Get device health by IP address — returns transformed health data
   */
  async getDeviceHealth(ip: string): Promise<SWDeviceHealth | null> {
    const node = await this.getNodeByIp(ip);
    if (!node) return null;

    return {
      nodeId: node.NodeID,
      caption: node.Caption,
      ipAddress: node.IPAddress,
      status: this.mapStatus(node.Status),
      statusDescription: node.StatusDescription,
      machineType: node.MachineType,
      vendor: node.Vendor,
      cpuLoad: node.CPULoad,
      memoryUsed: node.PercentMemoryUsed,
      packetLoss: node.PercentLoss,
      avgResponseTime: node.AvgResponseTime,
    };
  }

  /**
   * Get events for a device by IP address
   */
  async getDeviceEvents(ip: string, startTime?: string, endTime?: string, limit: number = 50, signal?: AbortSignal): Promise<SWEvent[]> {
    let swql = `SELECT TOP ${limit} e.EventID, e.EventTime, e.Message, e.EventType, e.NetworkNode, e.NetObjectType, e.NetObjectID FROM Orion.Events e INNER JOIN Orion.Nodes n ON e.NetworkNode = n.NodeID WHERE n.IPAddress = '${ip}'`;

    if (startTime) {
      swql += ` AND e.EventTime >= '${startTime}'`;
    }
    if (endTime) {
      swql += ` AND e.EventTime <= '${endTime}'`;
    }

    swql += ' ORDER BY e.EventTime DESC';

    return this.query<SWEvent>(swql, signal);
  }

  /**
   * Get active alerts for a device by IP address
   */
  async getDeviceAlerts(ip: string, signal?: AbortSignal): Promise<SWActiveAlert[]> {
    const swql = `SELECT TOP 50 aa.AlertActiveID, ao.AlertObjectID, aa.AlertName, ao.Severity, aa.TriggeredDateTime, aa.TriggeredMessage, ao.RelatedNodeCaption, ao.RelatedNodeID FROM Orion.AlertActive aa INNER JOIN Orion.AlertObjects ao ON aa.AlertObjectID = ao.AlertObjectID INNER JOIN Orion.Nodes n ON ao.RelatedNodeID = n.NodeID WHERE n.IPAddress = '${ip}' ORDER BY aa.TriggeredDateTime DESC`;

    return this.query<SWActiveAlert>(swql, signal);
  }

  /**
   * Get alert history for a device by IP address
   */
  async getAlertHistory(ip: string, startTime?: string, endTime?: string, limit: number = 50, signal?: AbortSignal): Promise<SWAlertHistory[]> {
    let swql = `SELECT TOP ${limit} ah.AlertHistoryID, ao.AlertObjectID, ah.AlertName, ah.EventType, ah.Message, ah.TimeStamp, ao.RelatedNodeCaption, ao.RelatedNodeID FROM Orion.AlertHistory ah INNER JOIN Orion.AlertObjects ao ON ah.AlertObjectID = ao.AlertObjectID INNER JOIN Orion.Nodes n ON ao.RelatedNodeID = n.NodeID WHERE n.IPAddress = '${ip}'`;

    if (startTime) {
      swql += ` AND ah.TimeStamp >= '${startTime}'`;
    }
    if (endTime) {
      swql += ` AND ah.TimeStamp <= '${endTime}'`;
    }

    swql += ' ORDER BY ah.TimeStamp DESC';

    return this.query<SWAlertHistory>(swql, signal);
  }

  /**
   * Discover the correct syslog/log entity name in the SolarWinds catalog.
   * SolarWinds stores syslog data under different entities depending on modules:
   *   - Orion.Syslog (Syslog Viewer)
   *   - Orion.OLM.* (Orion Log Manager / Log Viewer)
   *
   * Strategy: query Metadata.Entity for syslog/OLM/log candidates, filter out
   * lookup tables (Severities, Facilities, etc.), then probe each candidate with
   * a SELECT TOP 1 to verify it has DateTime + Message columns.
   * Result is cached for the lifetime of the process.
   */
  async discoverSyslogEntity(): Promise<string | false> {
    return this.discovery.get('syslog', () => this.discover());
  }

  private async discover(): Promise<string | false> {
    const deadline = AbortSignal.timeout(10_000);
    let successfulQuery = false;

    // Lookup/reference tables to skip — these don't contain log messages
    const excludePatterns = ['Severities', 'Facilities', 'Settings', 'Config', 'Rule', 'Filter', 'Parser', 'Tag'];

    // Broad search: syslog, OLM, and log-related entities
    const metadataQueries = [
      "SELECT FullName FROM Metadata.Entity WHERE FullName LIKE '%yslog%'",
      "SELECT FullName FROM Metadata.Entity WHERE FullName LIKE '%OLM%'",
      "SELECT FullName FROM Metadata.Entity WHERE FullName LIKE '%LogMessage%' OR FullName LIKE '%LogEntry%'",
    ];

    // All discovered entity names
    const allEntities: string[] = [];

    for (const mq of metadataQueries) {
      try {
        const results = await this.query<{ FullName: string }>(mq, deadline);
        successfulQuery = true;
        for (const r of results) {
          if (typeof r.FullName === 'string' && /^Orion(?:\.[a-z][a-z0-9_]*)+$/i.test(r.FullName) && !allEntities.includes(r.FullName)) allEntities.push(r.FullName);
        }
      } catch {
        // Metadata query failed, continue
      }
    }


    // Filter out lookup/reference tables
    const messageEntities = allEntities.filter(n =>
      !excludePatterns.some(p => n.includes(p))
    );

    // Known entity names to try (in priority order)
    const candidates = [
      'Orion.Syslog',
      'Orion.SyslogMessage',
      'Orion.OLM.SyslogMessage',
      'Orion.OLM.SysLog',
      'Orion.OLM.LogMessage',
      'Orion.OLM.Message',
      ...messageEntities.slice(0, 12), // Also try any discovered entities
    ];

    // De-duplicate
    const uniqueCandidates = [...new Set(candidates)];

    // Probe each candidate — verify it has DateTime + Message columns
    for (const candidate of uniqueCandidates) {
      try {
        await this.query(`SELECT TOP 1 s.DateTime, s.Message FROM ${candidate} s`, deadline);

        // Discover the actual column names for this entity
        await this.discoverSyslogColumns(candidate, deadline);
        return candidate;
      } catch {
        // Not the right entity
      }
    }

    if (!successfulQuery || deadline.aborted) throw new ApiError(502, 'PROVIDER_UNAVAILABLE', 'SolarWinds syslog discovery failed');
    return false;
  }

  /**
   * Discover available columns on the syslog entity and map to our expected fields.
   * Different SolarWinds modules use different column names (e.g., SysLogID vs LogEntryID,
   * Severity vs Level), so we query Metadata.Property and match against known variants.
   * Also probes severity values to determine if they are string-based (OLM) or numeric (RFC 5424).
   */
  private async discoverSyslogColumns(entity: string, signal: AbortSignal): Promise<void> {
    try {
      const props = await this.query<{ Name: string }>(
        `SELECT Name FROM Metadata.Property WHERE EntityName = '${entity}'`, signal
      );
      const colNames = props.map(p => p.Name);

      // Map known column name variants to our fields
      const findCol = (variants: string[]) => variants.find(v => colNames.includes(v)) || null;

      this.syslogColumns = {
        id: findCol(['SysLogID', 'SyslogID', 'LogEntryID', 'ID', 'RecordID']) || 'LogEntryID',
        dateTime: findCol(['DateTime', 'TimeStamp', 'EventTime']) || 'DateTime',
        message: findCol(['Message', 'MessageText', 'Body']) || 'Message',
        severity: findCol(['Severity', 'Level', 'SeverityCode', 'LogEntryLevel']),
        hostname: findCol(['Hostname', 'HostName', 'Source', 'NodeCaption']),
        nodeId: findCol(['NodeID', 'Node']) || 'NodeID',
        messageType: findCol(['MessageType', 'Type', 'LogEntryType', 'Facility']),
      };


      // Probe severity column to determine if it's string or numeric
      if (this.syslogColumns.severity) {
        try {
          const samples = await this.query<any>(
            `SELECT DISTINCT TOP 5 s.${this.syslogColumns.severity} FROM ${entity} s`, signal
          );
          const firstVal = samples[0]?.[this.syslogColumns.severity];
          this.syslogSeverityType = typeof firstVal === 'string' ? 'string' : 'numeric';
        } catch {
          this.syslogSeverityType = 'string'; // safer default — string IN clause won't crash on numeric
        }
      }
    } catch (err) {
      // Fallback defaults for Orion.OLM.LogEntry
      this.syslogColumns = {
        id: 'LogEntryID',
        dateTime: 'DateTime',
        message: 'Message',
        severity: null,
        hostname: null,
        nodeId: 'NodeID',
        messageType: null,
      };
    }
  }

  /**
   * Build SWQL SELECT parts and base query for syslog.
   * Shared by per-device and recent-all queries.
   */
  private buildSyslogSelect(): { selectParts: string[]; cols: { id: string; dateTime: string; message: string; severity: string | null; hostname: string | null; nodeId: string; messageType: string | null } } | null {
    if (!this.syslogColumns) return null;
    const cols = this.syslogColumns;
    const selectParts: string[] = [
      `s.${cols.id} AS SyslogID`,
      `s.${cols.dateTime} AS DateTime`,
      `s.${cols.message} AS Message`,
      `s.${cols.nodeId} AS NodeID`,
    ];
    if (cols.severity) selectParts.push(`s.${cols.severity} AS Severity`);
    if (cols.hostname) selectParts.push(`s.${cols.hostname} AS Hostname`);
    if (cols.messageType) selectParts.push(`s.${cols.messageType} AS MessageType`);
    return { selectParts, cols };
  }

  /**
   * Add severity filter to SWQL — only Warning, Error, Critical, Alert, Emergency.
   * Handles both string-based severity (OLM: 'Error', 'Warning', etc.)
   * and numeric severity (RFC 5424: 0=Emergency ... 4=Warning).
   */
  private addSeverityFilter(cols: { severity: string | null }): string {
    if (!cols.severity) return '';

    if (this.syslogSeverityType === 'string') {
      return ` AND s.${cols.severity} IN ('Emergency', 'Alert', 'Critical', 'Error', 'Warning')`;
    }
    // Numeric: RFC 5424 severity 0-4
    return ` AND s.${cols.severity} <= 4`;
  }

  /**
   * Map raw row to SWSyslog format with defaults for missing columns
   */
  private mapSyslogRow(r: any): SWSyslog {
    return {
      SyslogID: r.SyslogID || r.LogEntryID || 0,
      DateTime: r.DateTime,
      Message: r.Message || '',
      Severity: r.Severity ?? (this.syslogSeverityType === 'string' ? 'Info' : 6),
      Hostname: r.Hostname || '',
      NodeID: r.NodeID,
      MessageType: r.MessageType || '',
    };
  }

  /**
   * Get syslog messages for a device by IP address.
   * Only returns Warning/Error/Critical severity.
   * Adapts SWQL column names based on discovered entity schema.
   */
  async getDeviceSyslogs(ip: string, startTime?: string, endTime?: string, limit: number = 50, signal?: AbortSignal): Promise<SWSyslog[]> {
    const entity = await this.discoverSyslogEntity();
    if (!entity) return [];
    const parts = this.buildSyslogSelect();
    if (!parts) return [];

    const { selectParts, cols } = parts;

    let swql = `SELECT TOP ${limit} ${selectParts.join(', ')} FROM ${entity} s INNER JOIN Orion.Nodes n ON s.${cols.nodeId} = n.NodeID WHERE n.IPAddress = '${ip}'`;
    swql += this.addSeverityFilter(cols);

    if (startTime) {
      swql += ` AND s.${cols.dateTime} >= '${startTime}'`;
    }
    if (endTime) {
      swql += ` AND s.${cols.dateTime} <= '${endTime}'`;
    }

    swql += ` ORDER BY s.${cols.dateTime} DESC`;

    const rows = await this.query<any>(swql, signal);
    return rows.map(r => this.mapSyslogRow(r));
  }

  /**
   * Get recent syslog messages across all devices (or filtered to inventory IPs).
   * Only returns Warning/Error/Critical severity.
   */
  async getRecentSyslogs(limit: number = 50, startTime?: string, inventoryIps?: string[], signal?: AbortSignal): Promise<(SWLogEntry & { ipAddress: string })[]> {
    const entity = await this.discoverSyslogEntity();
    if (!entity) return [];
    const parts = this.buildSyslogSelect();
    if (!parts) return [];

    const { selectParts, cols } = parts;

    // Add node IP and Caption to the select
    const fullSelect = [...selectParts, 'n.IPAddress', 'n.Caption'];

    const conditions: string[] = [];
    conditions.push(this.addSeverityFilter(cols).replace(' AND ', ''));

    if (startTime) {
      conditions.push(`s.${cols.dateTime} >= '${startTime}'`);
    }
    if (inventoryIps && inventoryIps.length > 0) {
      const ipList = inventoryIps.map(ip => `'${ip}'`).join(',');
      conditions.push(`n.IPAddress IN (${ipList})`);
    }

    // Filter out empty conditions
    const validConditions = conditions.filter(c => c.trim());
    const whereClause = validConditions.length > 0
      ? `WHERE ${validConditions.join(' AND ')}`
      : '';

    const swql = `SELECT TOP ${limit} ${fullSelect.join(', ')} FROM ${entity} s INNER JOIN Orion.Nodes n ON s.${cols.nodeId} = n.NodeID ${whereClause} ORDER BY s.${cols.dateTime} DESC`;

    const rows = await this.query<any>(swql, signal);

    return rows.map(r => ({
      id: `syslog-${r.SyslogID || r.LogEntryID || 0}`,
      type: 'syslog' as const,
      timestamp: r.DateTime,
      message: r.Message || '',
      severity: this.mapSyslogSeverity(r.Severity ?? 6),
      source: `${r.Caption || ''} (${r.IPAddress || ''})`,
      ipAddress: r.IPAddress || '',
    }));
  }

  /**
   * Map syslog severity (string or numeric) to log severity
   */
  private mapSyslogSeverity(severity: string | number): SWLogEntry['severity'] {
    if (typeof severity === 'string') {
      const s = severity.toLowerCase();
      if (['emergency', 'alert', 'critical', 'error'].includes(s)) return 'critical';
      if (['warning', 'notice'].includes(s)) return 'warning';
      return 'info';
    }
    // Numeric RFC 5424
    if (severity <= 3) return 'critical';
    if (severity <= 5) return 'warning';
    return 'info';
  }

  /**
   * Get unified log entries (events + alerts + alert history) for a device
   */
  async getDeviceLogs(ip: string, startTime?: string, endTime?: string, limit: number = 50, signal?: AbortSignal): Promise<SWLogEntry[]> {
    const results = await Promise.allSettled([
      this.getDeviceEvents(ip, startTime, endTime, limit, signal),
      this.getDeviceAlerts(ip, signal),
      this.getAlertHistory(ip, startTime, endTime, limit, signal),
      this.getDeviceSyslogs(ip, startTime, endTime, limit, signal),
    ] as const);
    if (results.slice(0, 3).every(result => result.status === 'rejected')) {
      throw new ApiError(502, 'PROVIDER_UNAVAILABLE', 'SolarWinds device logs unavailable');
    }
    const value = <T>(result: PromiseSettledResult<T[]>): T[] => result.status === 'fulfilled' ? result.value : [];
    const [events, activeAlerts, alertHistory, syslogs] = [value(results[0]), value(results[1]), value(results[2]), value(results[3])];

    const logs: SWLogEntry[] = [];

    // Map events
    for (const e of events) {
      logs.push({
        id: `event-${e.EventID}`,
        type: 'event',
        timestamp: e.EventTime,
        message: e.Message || `Event type ${e.EventType}`,
        severity: 'info',
        source: 'Orion.Events',
      });
    }

    // Map active alerts
    for (const a of activeAlerts) {
      logs.push({
        id: `alert-${a.AlertActiveID}`,
        type: 'alert',
        timestamp: a.TriggeredDateTime,
        message: a.TriggeredMessage || a.AlertName,
        severity: a.Severity != null && a.Severity >= 200 ? 'critical' : 'warning',
        source: a.AlertName,
      });
    }

    // Map alert history
    for (const h of alertHistory) {
      logs.push({
        id: `history-${h.AlertHistoryID}`,
        type: 'alert_history',
        timestamp: h.TimeStamp,
        message: h.Message || h.AlertName,
        severity: 'warning',
        source: h.AlertName,
      });
    }

    // Map syslog messages
    for (const s of syslogs) {
      logs.push({
        id: `syslog-${s.SyslogID}`,
        type: 'syslog',
        timestamp: s.DateTime,
        message: s.Message || `Syslog from ${s.Hostname}`,
        severity: this.mapSyslogSeverity(s.Severity),
        source: s.Hostname || 'Syslog',
      });
    }

    // Sort by timestamp descending
    logs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    return logs;
  }

  /**
   * Bulk-fetch health for all nodes in a single SWQL query (cached 15s)
   */
  async getBulkHealth(): Promise<SWDeviceHealth[]> {
    return this.cache.get('bulk-health', async () => {
      const deadline = AbortSignal.timeout(24_000);
      const result = new Map<number, SWDeviceHealth>();
      const size = 500;
      for (let page = 0; page < MAX_PAGES; page++) {
        const rows = await this.query<SWNode>(
          `SELECT NodeID, Caption, IPAddress, Status, StatusDescription, MachineType, Vendor, CPULoad, PercentMemoryUsed, PercentLoss, AvgResponseTime FROM Orion.Nodes ORDER BY NodeID WITH ROWS ${page * size + 1} TO ${(page + 1) * size}`,
          deadline,
        );
        const oldSize = result.size;
        for (const node of rows) {
          result.set(node.NodeID, {
            nodeId: node.NodeID, caption: node.Caption, ipAddress: node.IPAddress,
            status: this.mapStatus(node.Status), statusDescription: node.StatusDescription,
            machineType: node.MachineType, vendor: node.Vendor, cpuLoad: node.CPULoad,
            memoryUsed: node.PercentMemoryUsed, packetLoss: node.PercentLoss, avgResponseTime: node.AvgResponseTime,
          });
        }
        if (rows.length && oldSize === result.size) throw new ApiError(502, 'INVALID_PROVIDER_RESPONSE', 'SolarWinds pagination did not advance');
        if (rows.length < size) return [...result.values()];
      }
      return pageLimit('SolarWinds');
    });
  }

  /**
   * Get recent events filtered to specific IPs (inventory devices)
   * Uses SWQL IN clause so SolarWinds only returns relevant events
   */
  async getRecentEvents(limit: number = 50, startTime?: string, inventoryIps?: string[], signal?: AbortSignal): Promise<(SWLogEntry & { ipAddress: string })[]> {
    const conditions: string[] = [];

    if (startTime) {
      // Convert UTC ISO string to local time for SWQL (SolarWinds stores local time)
      const d = new Date(startTime);
      const localStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
      conditions.push(`e.EventTime >= '${localStr}'`);
    }
    if (inventoryIps && inventoryIps.length > 0) {
      const ipList = inventoryIps.map(ip => `'${ip}'`).join(',');
      conditions.push(`n.IPAddress IN (${ipList})`);
    }

    const whereClause = conditions.length > 0
      ? `WHERE ${conditions.join(' AND ')}`
      : '';

    const results = await this.query<SWEvent & { IPAddress: string; Caption: string }>(
      `SELECT TOP ${limit} e.EventID, e.EventTime, e.Message, e.EventType, e.NetworkNode, e.NetObjectType, e.NetObjectID, n.IPAddress, n.Caption FROM Orion.Events e INNER JOIN Orion.Nodes n ON e.NetworkNode = n.NodeID ${whereClause} ORDER BY e.EventTime DESC`, signal
    );

    return results.map(e => ({
      id: `event-${e.EventID}`,
      type: 'event' as const,
      timestamp: e.EventTime,
      message: e.Message || `Event type ${e.EventType}`,
      severity: 'info' as const,
      source: `${e.Caption} (${e.IPAddress})`,
      ipAddress: e.IPAddress,
    }));
  }

  /**
   * Test SolarWinds connectivity
   */
  async testConnection(): Promise<boolean> {
    try {
      const results = await this.query<{ Cnt: number }>(
        'SELECT COUNT(NodeID) AS Cnt FROM Orion.Nodes'
      );
      return results.length > 0;
    } catch {
      return false;
    }
  }

  /**
   * Map SolarWinds numeric status to string
   */
  private mapStatus(status: number): SWDeviceHealth['status'] {
    switch (status) {
      case 1: return 'up';
      case 2: return 'down';
      case 3: return 'warning';
      case 9: return 'unmanaged';
      default: return 'unknown';
    }
  }
}

// Export singleton instance
export const solarwindsService = new SolarWindsService();
