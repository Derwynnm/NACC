// Site and Device types
export interface SiteNode {
  facilityId: string;
  name: string;
  deviceCount: number;
  healthScore?: number;
  status: 'healthy' | 'warning' | 'critical' | 'unknown';
}

export interface DeviceNode {
  id: number;
  name: string;
  healthSource: 'catalyst' | 'solarwinds' | null;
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

// API Response wrapper
export interface ApiResponse<T> {
  success: boolean;
  data: T;
  error?: string;
}

// Dashboard data
export interface CatalystHealth {
  score: number | null;
  observedAt: string | null;
  monitored: number | null;
  healthy: number | null;
  unhealthy: number | null;
  trend: { score: number | null; observedAt: string | null }[];
}

export interface CatalystMetric {
  id: string;
  name: string;
  score: number | null;
  status: DeviceNode['status'];
  cpu: number | null;
  memory: number | null;
  observedAt: string | null;
}

export interface AssuranceIssue {
  id: string;
  title: string;
  priority: string | null;
  severity: string | null;
  site: string | null;
  lastSeen: string | null;
  deviceId: string | null;
}

export interface DashboardData {
  mode: 'mock' | 'live';
  inventoryAvailable: boolean;
  catalyst: {
    enabled: boolean;
    health: CatalystHealth | null;
    metrics: CatalystMetric[] | null;
    issues: AssuranceIssue[] | null;
  };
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
    enabled: boolean;
    connected: boolean;
  };
}
