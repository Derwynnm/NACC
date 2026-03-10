import axios, { AxiosInstance } from 'axios';
import https from 'https';
import { config } from '../config/env';
import type { SWISQueryResponse, SWNode, SWDeviceHealth, SWEvent, SWActiveAlert, SWAlertHistory, SWSyslog, SWLogEntry } from '../types';

/**
 * SWIS REST API client for SolarWinds Orion.
 * Queries device health, events, alerts, and syslog via SWQL over HTTPS Basic Auth.
 * Matched to NetBox inventory by IP address.
 */
class SolarWindsService {
  private client: AxiosInstance;
  private bulkHealthCache: { data: SWDeviceHealth[]; timestamp: number } | null = null;
  // 15s cache prevents hammering SolarWinds when the dashboard loads many devices at once
  private readonly CACHE_TTL = 15000;
  // Three-state: null = not yet discovered, false = no syslog entity available, string = discovered entity name
  private syslogEntity: string | null | false = null;
  private syslogColumns: { id: string; dateTime: string; message: string; severity: string | null; hostname: string | null; nodeId: string; messageType: string | null } | null = null;
  private syslogSeverityType: 'string' | 'numeric' | null = null;

  constructor() {
    const credentials = Buffer.from(
      `${config.solarwinds.username}:${config.solarwinds.password}`
    ).toString('base64');

    this.client = axios.create({
      baseURL: config.solarwinds.url,
      httpsAgent: new https.Agent({
        rejectUnauthorized: config.solarwinds.verifySsl,
      }),
      timeout: 60000,
      headers: {
        Authorization: `Basic ${credentials}`,
        'Content-Type': 'application/json',
      },
    });
  }

  /**
   * Validate an IP address before embedding in SWQL.
   * SWIS does not support parameterized queries, so we must sanitize inputs.
   */
  private static validateIp(ip: string): string {
    const ipv4 = /^((25[0-5]|2[0-4]\d|[01]?\d\d?)\.){3}(25[0-5]|2[0-4]\d|[01]?\d\d?)$/;
    const ipv6 = /^[0-9a-fA-F:]{2,39}$/;
    if (!ipv4.test(ip) && !ipv6.test(ip)) {
      throw new Error(`Invalid IP address format`);
    }
    return ip;
  }

  /**
   * Validate a datetime string before embedding in SWQL.
   * Accepts ISO 8601 and SolarWinds local-time format (no timezone suffix).
   */
  private static validateDateTime(dt: string): string {
    const valid = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d+)?Z?)?$/.test(dt);
    if (!valid) {
      throw new Error(`Invalid datetime format`);
    }
    return dt;
  }

  /**
   * Convert a UTC ISO string to a local-time string for SWQL.
   * SolarWinds stores event/syslog datetimes in local server time, not UTC.
   * Embedding an ISO UTC string (with Z) causes time-filter mismatches.
   */
  private static isoToLocalSwqlTime(isoUtc: string): string {
    const d = new Date(isoUtc);
    if (isNaN(d.getTime())) throw new Error('Invalid datetime format');
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
  }

  /**
   * Execute a SWQL query against the SWIS REST API
   */
  async query<T>(swql: string): Promise<T[]> {
    const response = await this.client.get<SWISQueryResponse<T>>(
      '/SolarWinds/InformationService/v3/Json/Query',
      { params: { query: swql } }
    );
    return response.data.results;
  }

  /**
   * Get a SolarWinds node by IP address
   */
  async getNodeByIp(ip: string): Promise<SWNode | null> {
    const safeIp = SolarWindsService.validateIp(ip);
    const results = await this.query<SWNode>(
      `SELECT NodeID, Caption, IPAddress, Status, StatusDescription, MachineType, Vendor, CPULoad, PercentMemoryUsed, PercentLoss, AvgResponseTime FROM Orion.Nodes WHERE IPAddress = '${safeIp}'`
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
  async getDeviceEvents(ip: string, startTime?: string, endTime?: string, limit: number = 50): Promise<SWEvent[]> {
    const safeIp = SolarWindsService.validateIp(ip);
    let swql = `SELECT TOP ${limit} e.EventID, e.EventTime, e.Message, e.EventType, e.NetworkNode, e.NetObjectType, e.NetObjectID FROM Orion.Events e INNER JOIN Orion.Nodes n ON e.NetworkNode = n.NodeID WHERE n.IPAddress = '${safeIp}'`;

    if (startTime) {
      swql += ` AND e.EventTime >= '${SolarWindsService.validateDateTime(startTime)}'`;
    }
    if (endTime) {
      swql += ` AND e.EventTime <= '${SolarWindsService.validateDateTime(endTime)}'`;
    }

    swql += ' ORDER BY e.EventTime DESC';

    return this.query<SWEvent>(swql);
  }

  /**
   * Get active alerts for a device by IP address
   */
  async getDeviceAlerts(ip: string): Promise<SWActiveAlert[]> {
    const safeIp = SolarWindsService.validateIp(ip);
    const swql = `SELECT TOP 50 aa.AlertActiveID, ao.AlertObjectID, aa.AlertName, ao.Severity, aa.TriggeredDateTime, aa.TriggeredMessage, ao.RelatedNodeCaption, ao.RelatedNodeID FROM Orion.AlertActive aa INNER JOIN Orion.AlertObjects ao ON aa.AlertObjectID = ao.AlertObjectID INNER JOIN Orion.Nodes n ON ao.RelatedNodeID = n.NodeID WHERE n.IPAddress = '${safeIp}' ORDER BY aa.TriggeredDateTime DESC`;

    return this.query<SWActiveAlert>(swql);
  }

  /**
   * Get alert history for a device by IP address
   */
  async getAlertHistory(ip: string, startTime?: string, endTime?: string, limit: number = 50): Promise<SWAlertHistory[]> {
    const safeIp = SolarWindsService.validateIp(ip);
    let swql = `SELECT TOP ${limit} ah.AlertHistoryID, ao.AlertObjectID, ah.AlertName, ah.EventType, ah.Message, ah.TimeStamp, ao.RelatedNodeCaption, ao.RelatedNodeID FROM Orion.AlertHistory ah INNER JOIN Orion.AlertObjects ao ON ah.AlertObjectID = ao.AlertObjectID INNER JOIN Orion.Nodes n ON ao.RelatedNodeID = n.NodeID WHERE n.IPAddress = '${safeIp}'`;

    if (startTime) {
      swql += ` AND ah.TimeStamp >= '${SolarWindsService.validateDateTime(startTime)}'`;
    }
    if (endTime) {
      swql += ` AND ah.TimeStamp <= '${SolarWindsService.validateDateTime(endTime)}'`;
    }

    swql += ' ORDER BY ah.TimeStamp DESC';

    return this.query<SWAlertHistory>(swql);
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
    if (this.syslogEntity !== null) return this.syslogEntity;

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
        const results = await this.query<{ FullName: string }>(mq);
        for (const r of results) {
          if (!allEntities.includes(r.FullName)) allEntities.push(r.FullName);
        }
      } catch {
        // Metadata query failed, continue
      }
    }

    if (allEntities.length > 0) {
      console.log('SolarWinds syslog/log entities discovered:', allEntities.join(', '));
    }

    // Filter out lookup/reference tables
    const messageEntities = allEntities.filter(n =>
      !excludePatterns.some(p => n.includes(p))
    );
    if (messageEntities.length > 0) {
      console.log('Candidate message entities:', messageEntities.join(', '));
    }

    // Known entity names to try (in priority order)
    const candidates = [
      'Orion.Syslog',
      'Orion.SyslogMessage',
      'Orion.OLM.SyslogMessage',
      'Orion.OLM.SysLog',
      'Orion.OLM.LogMessage',
      'Orion.OLM.Message',
      ...messageEntities, // Also try any discovered entities
    ];

    // De-duplicate
    const uniqueCandidates = [...new Set(candidates)];

    // Probe each candidate — verify it has DateTime + Message columns
    for (const candidate of uniqueCandidates) {
      try {
        const rows = await this.query<any>(`SELECT TOP 1 s.DateTime, s.Message FROM ${candidate} s`);
        this.syslogEntity = candidate;
        console.log(`Syslog entity found: ${candidate} (has DateTime + Message, ${rows.length > 0 ? 'has data' : 'empty'})`);

        // Discover the actual column names for this entity
        await this.discoverSyslogColumns(candidate);
        return candidate;
      } catch {
        // Not the right entity
      }
    }

    this.syslogEntity = false;
    console.log('SolarWinds: No syslog message entity found after checking:', uniqueCandidates.join(', '));
    return false;
  }

  /**
   * Discover available columns on the syslog entity and map to our expected fields.
   * Different SolarWinds modules use different column names (e.g., SysLogID vs LogEntryID,
   * Severity vs Level), so we query Metadata.Property and match against known variants.
   * Also probes severity values to determine if they are string-based (OLM) or numeric (RFC 5424).
   */
  private async discoverSyslogColumns(entity: string): Promise<void> {
    try {
      const props = await this.query<{ Name: string }>(
        `SELECT Name FROM Metadata.Property WHERE EntityName = '${entity}'`
      );
      const colNames = props.map(p => p.Name);
      console.log(`${entity} columns:`, colNames.join(', '));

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

      console.log('Syslog column mapping:', JSON.stringify(this.syslogColumns));

      // Probe severity column to determine if it's string or numeric
      if (this.syslogColumns.severity) {
        try {
          const samples = await this.query<any>(
            `SELECT DISTINCT TOP 5 s.${this.syslogColumns.severity} FROM ${entity} s`
          );
          const firstVal = samples[0]?.[this.syslogColumns.severity];
          this.syslogSeverityType = typeof firstVal === 'string' ? 'string' : 'numeric';
          console.log(`Syslog severity type: ${this.syslogSeverityType} (sample value: ${JSON.stringify(firstVal)})`);
        } catch {
          this.syslogSeverityType = 'string'; // safer default — string IN clause won't crash on numeric
        }
      }
    } catch (err) {
      console.log('Could not discover syslog columns via metadata, using defaults');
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
   * SWQL clause to suppress high-volume noise messages.
   * Uses NOT (...LIKE...) instead of NOT LIKE for broader SWQL compatibility.
   */
  private noiseFilterSwql(messageCol: string): string {
    return ` AND NOT (s.${messageCol} LIKE '%LINK-3-UPDOWN%')`;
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
  async getDeviceSyslogs(ip: string, startTime?: string, endTime?: string, limit: number = 50): Promise<SWSyslog[]> {
    const entity = await this.discoverSyslogEntity();
    if (!entity) return [];
    const parts = this.buildSyslogSelect();
    if (!parts) return [];

    const { selectParts, cols } = parts;

    const safeIp = SolarWindsService.validateIp(ip);
    let swql = `SELECT TOP ${limit} ${selectParts.join(', ')} FROM ${entity} s INNER JOIN Orion.Nodes n ON s.${cols.nodeId} = n.NodeID WHERE n.IPAddress = '${safeIp}'`;
    swql += this.addSeverityFilter(cols);
    swql += this.noiseFilterSwql(cols.message);

    if (startTime) {
      swql += ` AND s.${cols.dateTime} >= '${SolarWindsService.isoToLocalSwqlTime(startTime)}'`;
    }
    if (endTime) {
      swql += ` AND s.${cols.dateTime} <= '${SolarWindsService.isoToLocalSwqlTime(endTime)}'`;
    }

    swql += ` ORDER BY s.${cols.dateTime} DESC`;

    const rows = await this.query<any>(swql);
    return rows.map(r => this.mapSyslogRow(r));
  }

  /**
   * Get recent syslog messages across all devices (or filtered to inventory IPs).
   * Only returns Warning/Error/Critical severity.
   *
   * Performance notes:
   * - Always enforces a time window (defaults to 24h) to prevent full-table scans on
   *   large SolarWinds syslog tables that can hold millions of rows.
   * - Avoids embedding large IP IN() clauses in SWQL — a list of 50-200 IPs can cause
   *   query plan degradation on SolarWinds. Inventory IP filtering is done in JavaScript
   *   after fetching a wider result set from SWQL.
   */
  async getRecentSyslogs(limit: number = 25, startTime?: string, inventoryIps?: string[]): Promise<(SWLogEntry & { ipAddress: string })[]> {
    const entity = await this.discoverSyslogEntity();
    if (!entity) return [];
    const parts = this.buildSyslogSelect();
    if (!parts) return [];

    const { selectParts, cols } = parts;

    // Add node IP and Caption to the select
    const fullSelect = [...selectParts, 'n.IPAddress', 'n.Caption'];

    const conditions: string[] = [];
    const sevFilter = this.addSeverityFilter(cols).replace(/^ AND /, '');
    if (sevFilter) conditions.push(sevFilter);
    const noiseFilter = this.noiseFilterSwql(cols.message).replace(/^ AND /, '');
    if (noiseFilter) conditions.push(noiseFilter);

    // Always enforce a time window — default to 24h ago when not provided.
    // Without this, SolarWinds must scan the entire syslog table which causes timeouts.
    const effectiveStart = startTime ?? new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    conditions.push(`s.${cols.dateTime} >= '${SolarWindsService.isoToLocalSwqlTime(effectiveStart)}'`);

    // NOTE: inventoryIps are NOT embedded in SWQL. Large IN clauses (50-200+ IPs)
    // can cause SolarWinds query plan issues. Instead, fetch a wider set from SWQL
    // and filter to inventory devices in JavaScript below.
    const whereClause = conditions.length > 0
      ? `WHERE ${conditions.join(' AND ')}`
      : '';

    // Fetch extra rows to have enough after JavaScript IP filtering
    const fetchLimit = Math.min(limit * 4, 200);
    const swql = `SELECT TOP ${fetchLimit} ${fullSelect.join(', ')} FROM ${entity} s INNER JOIN Orion.Nodes n ON s.${cols.nodeId} = n.NodeID ${whereClause} ORDER BY s.${cols.dateTime} DESC`;

    const rows = await this.query<any>(swql);

    // Build a Set of inventory IPs for O(1) lookup per row
    const inventorySet = inventoryIps && inventoryIps.length > 0
      ? new Set(inventoryIps)
      : null; // null = no filter, include all nodes

    return rows
      .filter(r => !inventorySet || inventorySet.has(r.IPAddress))
      .slice(0, limit)
      .map(r => ({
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
  async getDeviceLogs(ip: string, startTime?: string, endTime?: string, limit: number = 50): Promise<SWLogEntry[]> {
    const [events, activeAlerts, alertHistory, syslogs] = await Promise.all([
      this.getDeviceEvents(ip, startTime, endTime, limit).catch(() => []),
      this.getDeviceAlerts(ip).catch(() => []),
      this.getAlertHistory(ip, startTime, endTime, limit).catch(() => []),
      this.getDeviceSyslogs(ip, startTime, endTime, limit).catch(() => []),
    ]);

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
    const now = Date.now();
    if (this.bulkHealthCache && (now - this.bulkHealthCache.timestamp) < this.CACHE_TTL) {
      return this.bulkHealthCache.data;
    }

    const results = await this.query<SWNode>(
      'SELECT NodeID, Caption, IPAddress, Status, StatusDescription, MachineType, Vendor, CPULoad, PercentMemoryUsed, PercentLoss, AvgResponseTime FROM Orion.Nodes'
    );

    const data = results.map(node => ({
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
    }));

    this.bulkHealthCache = { data, timestamp: now };
    return data;
  }

  /**
   * Get recent events filtered to inventory devices.
   *
   * Performance notes:
   * - Always enforces a time window (defaults to 24h) to prevent full-table scans.
   * - Avoids large IP IN() clauses in SWQL; inventory filtering is done in JavaScript.
   */
  async getRecentEvents(limit: number = 25, startTime?: string, inventoryIps?: string[]): Promise<(SWLogEntry & { ipAddress: string })[]> {
    const conditions: string[] = [];

    // Always enforce a time window — default to 24h ago when not provided
    const effectiveStart = startTime ?? new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    conditions.push(`e.EventTime >= '${SolarWindsService.isoToLocalSwqlTime(effectiveStart)}'`);

    // NOTE: inventoryIps are NOT embedded as an IN clause in SWQL.
    // Large IN clauses can degrade SolarWinds query performance.
    // Fetch a wider set and filter to inventory IPs in JavaScript below.
    const whereClause = `WHERE ${conditions.join(' AND ')}`;

    // Fetch extra rows to have enough after JavaScript IP filtering
    const fetchLimit = Math.min(limit * 4, 200);
    const results = await this.query<SWEvent & { IPAddress: string; Caption: string }>(
      `SELECT TOP ${fetchLimit} e.EventID, e.EventTime, e.Message, e.EventType, e.NetworkNode, e.NetObjectType, e.NetObjectID, n.IPAddress, n.Caption FROM Orion.Events e INNER JOIN Orion.Nodes n ON e.NetworkNode = n.NodeID ${whereClause} ORDER BY e.EventTime DESC`
    );

    // Build a Set of inventory IPs for O(1) lookup per row
    const inventorySet = inventoryIps && inventoryIps.length > 0
      ? new Set(inventoryIps)
      : null;

    return results
      .filter(e => !inventorySet || inventorySet.has(e.IPAddress))
      .slice(0, limit)
      .map(e => ({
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
