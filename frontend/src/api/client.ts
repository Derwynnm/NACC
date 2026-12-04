import axios from 'axios';
import { useAuthStore } from '../store/authStore';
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
} from '../types';

const api = axios.create({
  baseURL: '/api',
  timeout: 30_000,
});

api.interceptors.response.use(
  response => response,
  error => {
    if (error.response?.status === 401) useAuthStore.getState().clearSession();
    return Promise.reject(error);
  },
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

// SolarWinds Device Health
export function useSWDeviceHealth(deviceId: number) {
  return useQuery({
    queryKey: ['swDeviceHealth', deviceId],
    queryFn: async () => {
      const { data } = await api.get<ApiResponse<SWDeviceHealth>>(`/solarwinds/devices/${deviceId}/health`);
      return data.data;
    },
    enabled: !!deviceId,
    refetchInterval: 30000,
  });
}

// SolarWinds Device Logs (unified events + alerts)
export function useSWDeviceLogs(deviceId: number, startTime?: string, endTime?: string, limit?: number) {
  return useQuery({
    queryKey: ['swDeviceLogs', deviceId, startTime, endTime, limit],
    queryFn: async () => {
      const params: Record<string, string | number> = {};
      if (startTime) params.startTime = startTime;
      if (endTime) params.endTime = endTime;
      if (limit) params.limit = limit;
      const { data } = await api.get<ApiResponse<SWLogEntry[]>>(`/solarwinds/devices/${deviceId}/logs`, { params });
      return data.data;
    },
    enabled: !!deviceId,
    refetchInterval: 60000,
  });
}

// SolarWinds Device Syslogs
export function useSWDeviceSyslogs(deviceId: number, startTime?: string, endTime?: string, limit?: number) {
  return useQuery({
    queryKey: ['swDeviceSyslogs', deviceId, startTime, endTime, limit],
    queryFn: async () => {
      const params: Record<string, string | number> = {};
      if (startTime) params.startTime = startTime;
      if (endTime) params.endTime = endTime;
      if (limit) params.limit = limit;
      const { data } = await api.get<ApiResponse<SWLogEntry[]>>(`/solarwinds/devices/${deviceId}/syslogs`, { params });
      return data.data;
    },
    enabled: !!deviceId,
    refetchInterval: 60000,
  });
}

// SolarWinds Recent Events (global, inventory devices only)
export function useSWRecentEvents(limit?: number, startTime?: string, enabled = true) {
  return useQuery({
    queryKey: ['swRecentEvents', limit, startTime],
    queryFn: async () => {
      const params: Record<string, string | number> = {};
      if (limit) params.limit = limit;
      if (startTime) params.startTime = startTime;
      const { data } = await api.get<ApiResponse<SWLogEntry[]>>('/solarwinds/events/recent', { params });
      return data.data;
    },
    enabled: enabled,
    refetchInterval: 60000,
  });
}

// SolarWinds Recent Syslogs (Warning+ across all inventory devices)
export function useSWRecentSyslogs(limit?: number, startTime?: string, enabled = true) {
  return useQuery({
    queryKey: ['swRecentSyslogs', limit, startTime],
    queryFn: async () => {
      const params: Record<string, string | number> = {};
      if (limit) params.limit = limit;
      if (startTime) params.startTime = startTime;
      const { data } = await api.get<ApiResponse<SWLogEntry[]>>('/solarwinds/syslogs/recent', { params });
      return data.data;
    },
    enabled: enabled,
    refetchInterval: 60000,
  });
}

// SolarWinds Site Events (aggregated for a facility)
export function useSWSiteEvents(facilityId: string | null, startTime?: string, limit?: number, enabled = true) {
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
    enabled: enabled && !!facilityId,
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

export function useRunPlaybook() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ deviceId, playbook }: { deviceId: number; playbook: string }) => {
      const { data } = await api.post<ApiResponse<AutomationJob>>('/automation/run', {
        deviceId,
        playbook,
      }, { timeout: 150_000 });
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
      const { data } = await api.post<ApiResponse<AutomationJob>>(`/automation/backup/${deviceId}`, undefined, { timeout: 150_000 });
      return data.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['jobs'] });
    },
  });
}

// Health check
export function useHealthCheck() {
  return useQuery({
    queryKey: ['health'],
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data } = await api.get('/status');
      return data;
    },
  });
}
