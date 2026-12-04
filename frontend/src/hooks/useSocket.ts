import { useEffect } from 'react';
import { io } from 'socket.io-client';
import { useQueryClient } from '@tanstack/react-query';

export function useSocket() {
  const queryClient = useQueryClient();

  useEffect(() => {
    const socket = io({ path: '/socket.io', transports: ['websocket', 'polling'], withCredentials: true });
    socket.on('device:status-change', ({ deviceId }) => {
      for (const queryKey of [['dashboard'], ['devices'], ['device', deviceId], ['swDeviceHealth', deviceId]]) {
        queryClient.invalidateQueries({ queryKey });
      }
    });
    socket.on('device:critical', () => queryClient.invalidateQueries({ queryKey: ['swRecentEvents'] }));
    return () => { socket.disconnect(); };
  }, [queryClient]);
}
