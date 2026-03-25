/**
 * Axios HTTP client with auth interceptor and React Query hooks for all API endpoints.
 * Hooks are organized by domain: Dashboard, Sites, Devices, SolarWinds, Automation, Health.
 *
 * Auth tokens are read from localStorage ('nacc-auth') and injected via request interceptor.
 * A 401 response interceptor clears auth and forces re-login.
 */
import axios from 'axios';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type {
  ApiResponse,
  SiteNode,
  DeviceNode,
  SWDeviceHealth,
  SWLogEntry,
  DashboardData,
  AutomationJob,
  Playbook,
  InterfaceInfo,
  RestoreDiff,
  ParsedConfig,
  PortUpdatePayload,
  DriftReport,
} from '../types';

const api = axios.create({
  baseURL: '/api',
  timeout: 30000,
});

// Add auth token to requests
api.interceptors.request.use((config) => {
  const authData = localStorage.getItem('nacc-auth');
  if (authData) {
    try {
      const { state } = JSON.parse(authData);
      if (state?.token) {
        config.headers.Authorization = `Bearer ${state.token}`;
      }
    } catch (e) {
      // Invalid auth data
    }
  }
  return config;
});

// Handle 401 responses
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      // Clear auth and reload to show login
      localStorage.removeItem('nacc-auth');
      window.location.reload();
    }
    return Promise.reject(error);
  }
);

// Dashboard
export function useDashboard() {
  return useQuery({
    queryKey: ['dashboard'],
    queryFn: async () => {
      const { data } = await api.get<ApiResponse<DashboardData>>('/dashboard');
      return data.data;
    },
    refetchInterval: 30000,
  });
}

// Sites
export function useSites() {
  return useQuery({
    queryKey: ['sites'],
    queryFn: async () => {
      const { data } = await api.get<ApiResponse<SiteNode[]>>('/netbox/sites');
      return data.data;
    },
    refetchInterval: 60000,
  });
}

// Devices
export function useDevices(facilityId?: string) {
  return useQuery({
    queryKey: ['devices', facilityId],
    queryFn: async () => {
      const params = facilityId ? { facility: facilityId } : {};
      const { data } = await api.get<ApiResponse<DeviceNode[]>>('/netbox/devices', { params });
      return data.data;
    },
    refetchInterval: 60000,
  });
}

export function useDevice(id: number) {
  return useQuery({
    queryKey: ['device', id],
    queryFn: async () => {
      const { data } = await api.get<ApiResponse<DeviceNode>>(`/netbox/devices/${id}`);
      return data.data;
    },
    enabled: !!id,
  });
}

// SolarWinds Bulk Health (all devices, IP-keyed map)
export function useSWBulkHealth() {
  return useQuery({
    queryKey: ['swBulkHealth'],
    queryFn: async () => {
      const { data } = await api.get<ApiResponse<SWDeviceHealth[]>>('/solarwinds/health/bulk');
      const map: Record<string, SWDeviceHealth> = {};
      if (data.data) {
        for (const h of data.data) {
          map[h.ipAddress] = h;
        }
      }
      return map;
    },
    refetchInterval: 30000,
  });
}

// SolarWinds Device Health
export function useSWDeviceHealth(ip: string) {
  return useQuery({
    queryKey: ['swDeviceHealth', ip],
    queryFn: async () => {
      const { data } = await api.get<ApiResponse<SWDeviceHealth>>(`/solarwinds/devices/${ip}/health`);
      return data.data;
    },
    enabled: !!ip,
    refetchInterval: 30000,
  });
}

// SolarWinds Device Logs (unified events + alerts)
export function useSWDeviceLogs(ip: string, startTime?: string, endTime?: string, limit?: number) {
  return useQuery({
    queryKey: ['swDeviceLogs', ip, startTime, endTime, limit],
    queryFn: async () => {
      const params: Record<string, string | number> = {};
      if (startTime) params.startTime = startTime;
      if (endTime) params.endTime = endTime;
      if (limit) params.limit = limit;
      const { data } = await api.get<ApiResponse<SWLogEntry[]>>(`/solarwinds/devices/${ip}/logs`, { params });
      return data.data;
    },
    enabled: !!ip,
    refetchInterval: 60000,
  });
}

// SolarWinds Device Syslogs
export function useSWDeviceSyslogs(ip: string, startTime?: string, endTime?: string, limit?: number) {
  return useQuery({
    queryKey: ['swDeviceSyslogs', ip, startTime, endTime, limit],
    queryFn: async () => {
      const params: Record<string, string | number> = {};
      if (startTime) params.startTime = startTime;
      if (endTime) params.endTime = endTime;
      if (limit) params.limit = limit;
      const { data } = await api.get<ApiResponse<SWLogEntry[]>>(`/solarwinds/devices/${ip}/syslogs`, { params });
      return data.data;
    },
    enabled: !!ip,
    refetchInterval: 60000,
  });
}

// SolarWinds Recent Events (global, inventory devices only)
export function useSWRecentEvents(limit?: number, startTime?: string) {
  return useQuery({
    queryKey: ['swRecentEvents', limit, startTime],
    queryFn: async () => {
      const params: Record<string, string | number> = {};
      if (limit) params.limit = limit;
      if (startTime) params.startTime = startTime;
      const { data } = await api.get<ApiResponse<SWLogEntry[]>>('/solarwinds/events/recent', { params });
      return data.data;
    },
    refetchInterval: 60000,
  });
}

// SolarWinds Recent Syslogs (Warning+ across all inventory devices)
export function useSWRecentSyslogs(limit?: number, startTime?: string) {
  return useQuery({
    queryKey: ['swRecentSyslogs', limit, startTime],
    queryFn: async () => {
      const params: Record<string, string | number> = {};
      if (limit) params.limit = limit;
      if (startTime) params.startTime = startTime;
      const { data } = await api.get<ApiResponse<SWLogEntry[]>>('/solarwinds/syslogs/recent', { params });
      return data.data;
    },
    refetchInterval: 60000,
  });
}

// SolarWinds Site Syslogs (aggregated Warning+ syslog for a facility)
export function useSWSiteSyslogs(facilityId: string | null, startTime?: string, limit?: number) {
  return useQuery({
    queryKey: ['swSiteSyslogs', facilityId, startTime, limit],
    queryFn: async () => {
      const params: Record<string, string | number> = {};
      if (startTime) params.startTime = startTime;
      if (limit) params.limit = limit;
      const { data } = await api.get<ApiResponse<SWLogEntry[]>>(
        `/solarwinds/sites/${facilityId}/syslogs`,
        { params }
      );
      return data.data;
    },
    enabled: !!facilityId,
    refetchInterval: 60000,
  });
}

// SolarWinds Site Events (aggregated for a facility)
export function useSWSiteEvents(facilityId: string | null, startTime?: string, limit?: number) {
  return useQuery({
    queryKey: ['swSiteEvents', facilityId, startTime, limit],
    queryFn: async () => {
      const params: Record<string, string | number> = {};
      if (startTime) params.startTime = startTime;
      if (limit) params.limit = limit;
      const { data } = await api.get<ApiResponse<SWLogEntry[]>>(
        `/solarwinds/sites/${facilityId}/events`,
        { params }
      );
      return data.data;
    },
    enabled: !!facilityId,
    refetchInterval: 60000,
  });
}

// Automation
export function usePlaybooks() {
  return useQuery({
    queryKey: ['playbooks'],
    queryFn: async () => {
      const { data } = await api.get<ApiResponse<Playbook[]>>('/automation/playbooks');
      return data.data;
    },
  });
}

export function useJobs(deviceId?: string) {
  return useQuery({
    queryKey: ['jobs', deviceId],
    queryFn: async () => {
      const params = deviceId ? { deviceId } : {};
      const { data } = await api.get<ApiResponse<AutomationJob[]>>('/automation/jobs', { params });
      return data.data;
    },
    refetchInterval: 5000, // Poll every 5 seconds for running jobs
  });
}

export function useJob(jobId: string) {
  return useQuery({
    queryKey: ['job', jobId],
    queryFn: async () => {
      const { data } = await api.get<ApiResponse<AutomationJob>>(`/automation/jobs/${jobId}`);
      return data.data;
    },
    enabled: !!jobId,
    refetchInterval: (query) => {
      // Stop polling when job is complete
      if (query.state.data?.status === 'success' || query.state.data?.status === 'failed') {
        return false;
      }
      return 2000; // Poll every 2 seconds while running
    },
  });
}

export function useRunPlaybook() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ deviceId, playbook }: { deviceId: number; playbook: string }) => {
      const { data } = await api.post<ApiResponse<AutomationJob>>('/automation/run', {
        deviceId,
        playbook,
      });
      return data.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['jobs'] });
    },
  });
}

export function useBackupConfig() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (deviceId: number) => {
      const { data } = await api.post<ApiResponse<AutomationJob>>(`/automation/backup/${deviceId}`);
      return data.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['jobs'] });
    },
  });
}

export function useBackupAll() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      const { data } = await api.post<ApiResponse<AutomationJob>>('/automation/backup-all');
      return data.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['jobs'] });
    },
  });
}

export function useConfigPush() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: {
      deviceId: number;
      configLines: string[];
      parentCmd: string;
      saveConfig: boolean;
    }) => {
      const { data } = await api.post<ApiResponse<AutomationJob>>('/automation/config-push', payload);
      return data.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['jobs'] });
    },
  });
}

// Device interface list (live from device, cached 5 min backend-side)
// refreshCounter: each unique value is a separate React Query cache entry.
// When > 0, appends ?refresh=true to bypass the backend cache as well.
export function useDeviceInterfaces(deviceId: number | null, refreshCounter = 0) {
  return useQuery({
    queryKey: ['deviceInterfaces', deviceId, refreshCounter],
    queryFn: async () => {
      const url = refreshCounter > 0
        ? `/automation/interfaces/${deviceId}?refresh=true`
        : `/automation/interfaces/${deviceId}`;
      const { data } = await api.get<ApiResponse<InterfaceInfo[]>>(url);
      return data.data;
    },
    enabled: !!deviceId,
    staleTime: 5 * 60 * 1000,
  });
}

// Bulk config push — same config to multiple devices
export function useConfigPushBulk() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: {
      deviceIds: number[];
      configLines: string[];
      parentCmd: string;
      saveConfig: boolean;
    }) => {
      const { data } = await api.post<ApiResponse<{ jobs: AutomationJob[] }>>('/automation/config-push-bulk', payload);
      return data.data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['jobs'] }),
  });
}

// Restore preview — diff between last 2 Gitea backups
export function useRestorePreview(deviceId: number | null) {
  return useQuery({
    queryKey: ['restorePreview', deviceId],
    queryFn: async () => {
      const { data } = await api.get<ApiResponse<RestoreDiff>>(`/automation/restore-preview/${deviceId}`);
      return data.data;
    },
    enabled: !!deviceId,
    staleTime: 60 * 1000,
    retry: false,
  });
}

// Execute restore
export function useRestoreConfig() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: { deviceId: number; password: string; saveConfig: boolean }) => {
      const { data } = await api.post<ApiResponse<{ jobs: AutomationJob[] }>>('/automation/restore', payload);
      return data.data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['jobs'] }),
  });
}

// ── Parsed config (Gitea backup parsed with ciscoconfparse2) ──────────────────

export function useParsedConfig(deviceId: number | null) {
  return useQuery({
    queryKey: ['parsedConfig', deviceId],
    queryFn: async () => {
      const { data } = await api.get<ApiResponse<ParsedConfig>>(`/automation/parsed-config/${deviceId}`);
      return data.data;
    },
    enabled: !!deviceId,
    staleTime: 60_000,
    retry: false,
  });
}

// Enforce desired state (check or apply)
export function useEnforceState() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ deviceId, phase }: { deviceId: number; phase: 'check' | 'apply' }) => {
      const { data } = await api.post<ApiResponse<AutomationJob>>(
        `/automation/enforce-state/${deviceId}`,
        { phase },
        { timeout: 180_000 }
      );
      return data.data;
    },
    onSuccess: (_data, { deviceId }) => {
      queryClient.invalidateQueries({ queryKey: ['jobs'] });
      queryClient.invalidateQueries({ queryKey: ['parsedConfig', deviceId] });
      queryClient.invalidateQueries({ queryKey: ['drift', deviceId] });
    },
  });
}

// Update a single port (check or apply)
export function usePortUpdate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ deviceId, payload }: { deviceId: number; payload: PortUpdatePayload }) => {
      const { data } = await api.post<ApiResponse<AutomationJob>>(
        `/automation/port-update/${deviceId}`,
        payload,
        { timeout: 180_000 }
      );
      return data.data;
    },
    onSuccess: (_data, { deviceId }) => {
      queryClient.invalidateQueries({ queryKey: ['jobs'] });
      queryClient.invalidateQueries({ queryKey: ['parsedConfig', deviceId] });
      queryClient.invalidateQueries({ queryKey: ['drift', deviceId] });
    },
  });
}

// Push global (device-level) configuration
export function useGlobalConfigPush() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      deviceId,
      payload,
    }: {
      deviceId: number;
      payload: Record<string, unknown>;
    }) => {
      const { data } = await api.post<ApiResponse<AutomationJob>>(
        `/automation/global-config/${deviceId}`,
        payload,
        { timeout: 180_000 }
      );
      return data.data;
    },
    onSuccess: (_data, { deviceId }) => {
      queryClient.invalidateQueries({ queryKey: ['jobs'] });
      queryClient.invalidateQueries({ queryKey: ['parsedConfig', deviceId] });
      queryClient.invalidateQueries({ queryKey: ['drift', deviceId] });
    },
  });
}

// ── Drift detection ───────────────────────────────────────────────────────────

export function useDrift(deviceId: number | null) {
  return useQuery({
    queryKey: ['drift', deviceId],
    queryFn: async () => {
      const { data } = await api.get<ApiResponse<DriftReport>>(
        `/automation/drift/${deviceId}`,
        { timeout: 60_000 }
      );
      return data.data;
    },
    enabled: !!deviceId,
    staleTime: 5 * 60_000,
    retry: false,
  });
}

// Health check
export function useHealthCheck() {
  return useQuery({
    queryKey: ['health'],
    queryFn: async () => {
      const { data } = await api.get('/health');
      return data;
    },
  });
}

// ── Field Agent ───────────────────────────────────────────────────────────────

export interface AgentSessionSummary {
  agentId:     string;
  techName:    string;
  serialPort:  string;
  baudRate:    number;
  connectedAt: string;
}

export function useAgentSessions() {
  return useQuery({
    queryKey: ['agentSessions'],
    queryFn: async () => {
      const { data } = await api.get<ApiResponse<AgentSessionSummary[]>>('/agent/sessions');
      return data.data;
    },
    refetchInterval: 10_000, // poll every 10s as a fallback behind WebSocket updates
  });
}

export function usePushDay0Config() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ agentId, lines, delayMs = 200 }: {
      agentId: string;
      lines: string[];
      delayMs?: number;
    }) => {
      const { data } = await api.post<ApiResponse<{ lineCount: number; agentId: string }>>(
        `/agent/sessions/${agentId}/push`,
        { lines, delayMs },
      );
      return data.data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['agentSessions'] }),
  });
}
