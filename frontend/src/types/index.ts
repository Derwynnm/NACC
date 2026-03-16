// Site and Device types
export interface SiteNode {
  facilityId: string;
  name: string;
  tenant?: string;       // NetBox tenant — used for school category (e.g. "Elementary", "High School")
  deviceCount: number;
  healthScore?: number;
  status: 'healthy' | 'warning' | 'critical' | 'unknown';
}

export interface DeviceNode {
  id: number;
  name: string;
  ip: string;
  deviceType: string;  // e.g., "C9300-48P"
  role: string;        // e.g., "Access Switch"
  facilityId: string;
  siteName: string;
  status: 'healthy' | 'warning' | 'critical' | 'unknown' | 'offline';
  healthScore?: number;
  issueCount?: number;
}

// SolarWinds types
export interface SWDeviceHealth {
  nodeId: number;
  caption: string;
  ipAddress: string;
  status: 'up' | 'down' | 'warning' | 'unmanaged' | 'unknown';
  statusDescription: string;
  machineType: string;
  vendor: string;
  cpuLoad: number | null;
  memoryUsed: number | null;
  packetLoss: number | null;
  avgResponseTime: number | null;
}

export interface SWLogEntry {
  id: string;
  type: 'event' | 'alert' | 'alert_history' | 'syslog';
  timestamp: string;
  message: string;
  severity: 'info' | 'warning' | 'critical';
  source: string;
}

// Automation types
export interface AutomationJob {
  id: string;
  deviceId: string;
  deviceIp: string;
  deviceName?: string;
  playbook: string;
  status: 'pending' | 'running' | 'success' | 'failed';
  output?: string;
  error?: string;
  triggeredBy?: string;
  startedAt: string;
  completedAt?: string;
}

// Command output history entry
export interface CommandEntry {
  id: string;
  deviceId: number;
  deviceName: string;
  playbook: string;
  status: 'pending' | 'running' | 'success' | 'failed';
  output?: string;
  error?: string;
  timestamp: Date;
}

export interface Playbook {
  name: string;
  description: string;
  readOnly: boolean;
}

// Interface info returned by GET /automation/interfaces/:deviceId
export interface InterfaceInfo {
  name: string;        // "GigabitEthernet1/0/1"
  shortName: string;   // "Gi1/0/1"
  switchNum: number;   // stack member (1, 2, ...)
  description: string;
  status: 'connected' | 'notconnect' | 'disabled' | 'err_disabled';
  vlan: string;
  speed: string;
}

// Restore diff returned by GET /automation/restore-preview/:deviceId
export interface InterfaceChange {
  interfaceName: string;
  addedLines: string[];
  removedLines: string[];
  restoreCommands: string[];
}

export interface GiteaCommit {
  sha: string;
  message: string;
  timestamp: string;
  author: string;
}

export interface RestoreDiff {
  latestCommit: GiteaCommit;
  previousCommit: GiteaCommit;
  changes: InterfaceChange[];
  hasChanges: boolean;
}

// API Response wrapper
export interface ApiResponse<T> {
  success: boolean;
  data: T;
  error?: string;
}

// Dashboard data
export interface DashboardData {
  sites: {
    total: number;
    list: SiteNode[];
  };
  devices: {
    total: number;
    byStatus: {
      healthy: number;
      warning: number;
      critical: number;
      unknown: number;
      offline: number;
    };
  };
  solarwinds: {
    connected: boolean;
  };
}
