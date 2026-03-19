/**
 * AgentSessionList — active Field Agent session panel.
 *
 * Shows all currently connected nacc-agent.py sessions. Sessions are updated
 * in real-time via WebSocket events (agent:session-new / agent:session-end).
 * Selecting a session displays its console in the ConsoleTerminal.
 */
import { useState, useEffect } from 'react';
import { PlugZap, Monitor, Clock, Cpu, RefreshCw } from 'lucide-react';
import { useUIStore } from '../../store/uiStore';
import { useAgentSessions } from '../../api/client';

interface AgentSessionListProps {
  selectedId:  string | null;
  onSelect:    (agentId: string) => void;
}

function formatConnectedFor(isoString: string): string {
  const diff = Math.floor((Date.now() - new Date(isoString).getTime()) / 1000);
  if (diff < 60)   return `${diff}s`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  return `${Math.floor(diff / 3600)}h ${Math.floor((diff % 3600) / 60)}m`;
}

export default function AgentSessionList({ selectedId, onSelect }: AgentSessionListProps) {
  const agentSessions = useUIStore(s => s.agentSessions);
  const { data: serverSessions } = useAgentSessions();

  // Seed from server on first load (before WebSocket events arrive)
  const [seeded, setSeeded] = useState(false);
  const addAgentSession = useUIStore(s => s.addAgentSession);
  useEffect(() => {
    if (!seeded && serverSessions) {
      serverSessions.forEach(s => addAgentSession(s));
      setSeeded(true);
    }
  }, [serverSessions, seeded, addAgentSession]);

  // Tick every 10s so "connected for" durations stay fresh
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick(t => t + 1), 10_000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-700/60 flex items-center gap-2">
        <PlugZap className="w-4 h-4 text-blue-400" />
        <span className="text-sm font-semibold text-slate-200">Active Sessions</span>
        {agentSessions.length > 0 && (
          <span className="ml-auto bg-emerald-600 text-white text-xs rounded-full px-2 py-0.5 font-medium">
            {agentSessions.length}
          </span>
        )}
      </div>

      {/* Session list */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
        {agentSessions.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center px-4 py-8">
            <PlugZap className="w-8 h-8 text-slate-600 mb-3" />
            <p className="text-sm text-slate-400 font-medium">No agents connected</p>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Run <span className="font-mono text-slate-400">nacc-agent.py</span> on a laptop
              with a console cable to start a session.
            </p>
          </div>
        ) : (
          agentSessions.map(session => {
            const active = session.agentId === selectedId;
            return (
              <button
                key={session.agentId}
                onClick={() => onSelect(session.agentId)}
                className={`w-full text-left rounded-lg p-3 transition-colors border ${
                  active
                    ? 'bg-blue-900/40 border-blue-500/50 text-white'
                    : 'bg-slate-800/40 border-slate-700/40 text-slate-300 hover:bg-slate-800/70 hover:border-slate-600/60'
                }`}
              >
                {/* Tech name + live dot */}
                <div className="flex items-center gap-2 mb-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 flex-shrink-0 animate-pulse" />
                  <span className="text-sm font-medium truncate">{session.techName}</span>
                </div>
                {/* Metadata */}
                <div className="space-y-0.5 pl-4">
                  <div className="flex items-center gap-1.5 text-xs text-slate-400">
                    <Monitor className="w-3 h-3" />
                    <span className="font-mono">{session.serialPort}</span>
                    <span className="text-slate-600">·</span>
                    <Cpu className="w-3 h-3" />
                    <span>{session.baudRate} baud</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-slate-500">
                    <Clock className="w-3 h-3" />
                    <span>Connected {formatConnectedFor(session.connectedAt)} ago</span>
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>

      {/* How to connect */}
      <div className="border-t border-slate-700/60 p-3">
        <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
          <RefreshCw className="w-3 h-3" /> How to Connect
        </p>
        <div className="bg-slate-900/60 rounded-md p-2 text-xs font-mono text-slate-400 space-y-1 leading-relaxed">
          <p className="text-slate-500"># Install once</p>
          <p>pip install -r requirements-agent.txt</p>
          <p className="mt-1 text-slate-500"># Run on site</p>
          <p>python nacc-agent.py \</p>
          <p className="pl-3">--port /dev/ttyUSB0 \</p>
          <p className="pl-3">--url {window.location.origin} \</p>
          <p className="pl-3">--token &lt;your-token&gt;</p>
        </div>
      </div>
    </div>
  );
}
