import { useEffect, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { useQueryClient } from '@tanstack/react-query';
import { useUIStore } from '../store/uiStore';
import type { AgentSessionInfo } from '../store/uiStore';

export function useSocket() {
  const socketRef = useRef<Socket | null>(null);
  const queryClient = useQueryClient();
  const addAgentSession    = useUIStore(s => s.addAgentSession);
  const removeAgentSession = useUIStore(s => s.removeAgentSession);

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

    // ── Field Agent events ─────────────────────────────────────────────────
    socket.on('agent:session-new', (session: AgentSessionInfo) => {
      console.log('[Agent] New session:', session.agentId, session.techName);
      addAgentSession(session);
      queryClient.invalidateQueries({ queryKey: ['agentSessions'] });
    });

    socket.on('agent:session-end', ({ agentId }: { agentId: string }) => {
      console.log('[Agent] Session ended:', agentId);
      removeAgentSession(agentId);
      queryClient.invalidateQueries({ queryKey: ['agentSessions'] });
    });

    socket.on('disconnect', () => {
      console.log('[WebSocket] Disconnected');
    });

    return () => {
      socket.disconnect();
    };
  }, [queryClient, addAgentSession, removeAgentSession]);

  return socketRef.current;
}
