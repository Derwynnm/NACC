import { useEffect, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { useQueryClient } from '@tanstack/react-query';

export function useSocket() {
  const socketRef = useRef<Socket | null>(null);
  const queryClient = useQueryClient();

  useEffect(() => {
    const socket = io('/', {
      path: '/socket.io',
      transports: ['websocket', 'polling'],
    });

    socketRef.current = socket;

    socket.on('connect', () => {
      console.log('[WebSocket] Connected');
    });

    socket.on('device:status-change', (event) => {
      console.log('[WebSocket] Status change:', event.deviceName, event.previousStatus, '->', event.currentStatus);
      queryClient.invalidateQueries({ queryKey: ['swBulkHealth'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['swDeviceHealth', event.deviceIp] });
    });

    socket.on('device:critical', (event) => {
      console.log('[WebSocket] Critical alert:', event.deviceName);
      queryClient.invalidateQueries({ queryKey: ['swBulkHealth'] });
      queryClient.invalidateQueries({ queryKey: ['swRecentEvents'] });
    });

    socket.on('disconnect', () => {
      console.log('[WebSocket] Disconnected');
    });

    return () => {
      socket.disconnect();
    };
  }, [queryClient]);

  return socketRef.current;
}
