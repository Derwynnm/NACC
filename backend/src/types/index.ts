// NetBox Types
export interface NetBoxSite {
  id: number;
  name: string;
  slug: string;
  facility: string; // 3-letter facility ID (PDC, HVL, etc.)
  status: {
    value: string;
    label: string;
  };
  region?: {
    id: number;
    name: string;
    slug: string;
  };
  tenant?: {
    id: number;
    name: string;
    slug: string;
  } | null;
  description: string;
  custom_fields?: Record<string, unknown>;
}

export interface NetBoxDevice {
  id: number;
  name: string;
  display: string;
  device_type: {
    id: number;
    model: string;
    manufacturer: {
      name: string;
      slug: string;
    };
  };
  role: {
    id: number;
    name: string;
    slug: string;
  };
  site: {
    id: number;
    name: string;
    slug: string;
    facility: string;
  };
  location?: {
    id: number;
    name: string;
  };
  rack?: {
    id: number;
    name: string;
  };
  position?: number;
  status: {
    value: string;
    label: string;
  };
  primary_ip?: {
    id: number;
    address: string;
  };
  primary_ip4?: {
    id: number;
    address: string;
  };
  serial: string;
  custom_fields?: Record<string, unknown>;
}

// SolarWinds Types

// SWIS Query response wrapper
export interface SWISQueryResponse<T> {
  results: T[];
}

// Raw Orion.Nodes fields
export interface SWNode {
  NodeID: number;
  Caption: string;
  IPAddress: string;
  Status: number; // 1=Up, 2=Down, 3=Warning, 9=Unmanaged
  StatusDescription: string;
  MachineType: string;
  Vendor: string;
  CPULoad: number | null;
  PercentMemoryUsed: number | null;
  PercentLoss: number | null;
  AvgResponseTime: number | null;
}

// Transformed device health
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

// Raw Orion.Events fields
export interface SWEvent {
  EventID: number;
  EventTime: string;
  Message: string;
  EventType: number;
  NetworkNode: number;
  NetObjectType: string;
  NetObjectID: number;
}

// AlertActive joined with AlertObjects
export interface SWActiveAlert {
  AlertActiveID: number;
  AlertObjectID: number;
  AlertName: string;
  Severity: number;
  TriggeredDateTime: string;
  TriggeredMessage: string;
  RelatedNodeCaption: string;
  RelatedNodeID: number;
}

// AlertHistory joined with AlertObjects
export interface SWAlertHistory {
  AlertHistoryID: number;
  AlertObjectID: number;
  AlertName: string;
  EventType: number;
  Message: string;
  TimeStamp: string;
  RelatedNodeCaption: string;
  RelatedNodeID: number;
}

// Raw Orion.Syslog fields
export interface SWSyslog {
  SyslogID: number;
  DateTime: string;
  Message: string;
  Severity: number | string; // Numeric (RFC 5424: 0-7) or string ('Error', 'Warning', etc.) depending on SolarWinds module
  Hostname: string;
  NodeID: number;
  MessageType: string;
}

// Unified log entry for frontend consumption
export interface SWLogEntry {
  id: string;
  type: 'event' | 'alert' | 'alert_history' | 'syslog';
  timestamp: string;
  message: string;
  severity: 'info' | 'warning' | 'critical';
  source: string;
}

// Application Types
export interface SiteNode {
  facilityId: string;
  name: string;
  tenant?: string;       // NetBox tenant name — used for school category (e.g. "Elementary", "High School")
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
  startedAt: Date;
  completedAt?: Date;
}
