/**
 * FieldAgentPage — Day 0 switch provisioning console.
 *
 * Two-column layout:
 *   Left  (w-64): active agent sessions + connection instructions
 *   Right (flex-1): xterm.js console terminal + Day 0 config push panel
 *
 * Sessions are bridged via Socket.io — each session maps one nacc-agent.py
 * process (on a field tech's laptop) to a serial console cable on an
 * unprogrammed Cisco Catalyst switch.
 */
import { useState } from 'react';
import {
  PlugZap, Terminal, Send, AlertTriangle, CheckCircle,
  Loader2, ChevronDown, ChevronRight,
} from 'lucide-react';
import AgentSessionList from './AgentSessionList';
import ConsoleTerminal from './ConsoleTerminal';
import { usePushDay0Config } from '../../api/client';

// ── Day 0 push panel ─────────────────────────────────────────────────────────

interface PushPanelProps {
  agentId: string;
}

function PushPanel({ agentId }: PushPanelProps) {
  const [open, setOpen]         = useState(false);
  const [configText, setConfig] = useState('');
  const [delayMs, setDelay]     = useState(200);
  const [pushed, setPushed]     = useState(false);
  const pushMutation            = usePushDay0Config();

  async function handlePush() {
    const lines = configText.split('\n').map(l => l.trim()).filter(Boolean);
    if (lines.length === 0) return;
    await pushMutation.mutateAsync({ agentId, lines, delayMs });
    setPushed(true);
  }

  return (
    <div className="border-t border-slate-700/60">
      {/* Collapsible header */}
      <button
        onClick={() => setOpen(o => !o)}
        className="flex items-center gap-2 w-full px-4 py-3 text-left hover:bg-slate-800/40 transition-colors"
      >
        {open ? <ChevronDown className="w-4 h-4 text-slate-400" /> : <ChevronRight className="w-4 h-4 text-slate-400" />}
        <Send className="w-4 h-4 text-blue-400" />
        <span className="text-sm font-semibold text-slate-200">Push Day 0 Config</span>
      </button>

      {open && (
        <div className="px-4 pb-4 space-y-3">
          <p className="text-xs text-slate-400">
            Paste IOS config lines below — each line is sent to the device with a configurable
            delay so it can process them. Lines are sent inside the current CLI context.
          </p>

          <textarea
            value={configText}
            onChange={e => { setConfig(e.target.value); setPushed(false); }}
            placeholder={"hostname SW-SCHOOL-01\nno ip domain lookup\nservice password-encryption\n!"}
            rows={8}
            className="w-full text-xs font-mono bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-slate-300 placeholder-slate-600 resize-none focus:outline-none focus:ring-2 focus:ring-blue-500"
          />

          <div className="flex items-center gap-3">
            <label className="text-xs text-slate-400 flex items-center gap-2 flex-1">
              Delay between lines:
              <input
                type="number"
                value={delayMs}
                onChange={e => setDelay(Number(e.target.value))}
                min={50}
                max={5000}
                step={50}
                className="w-20 text-xs bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-300 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
              <span>ms</span>
            </label>

            <button
              onClick={handlePush}
              disabled={!configText.trim() || pushMutation.isPending}
              className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white text-xs font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {pushMutation.isPending ? (
                <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Pushing…</>
              ) : (
                <><Send className="w-3.5 h-3.5" /> Push to Device</>
              )}
            </button>
          </div>

          {/* Warning */}
          <div className="flex items-start gap-2 p-2.5 bg-amber-900/20 border border-amber-700/40 rounded-md">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400 flex-shrink-0 mt-0.5" />
            <p className="text-xs text-amber-300">
              Commands are sent directly to the device's serial console. Ensure the switch is in
              the correct CLI mode before pushing.
            </p>
          </div>

          {/* Success banner */}
          {pushed && !pushMutation.isPending && !pushMutation.isError && (
            <div className="flex items-center gap-2 p-2.5 bg-emerald-900/20 border border-emerald-700/40 rounded-md">
              <CheckCircle className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
              <p className="text-xs text-emerald-300">
                {configText.split('\n').filter(l => l.trim()).length} lines sent — watch the terminal for output.
              </p>
            </div>
          )}

          {pushMutation.isError && (
            <div className="flex items-center gap-2 p-2.5 bg-red-900/20 border border-red-700/40 rounded-md">
              <AlertTriangle className="w-3.5 h-3.5 text-red-400 flex-shrink-0" />
              <p className="text-xs text-red-300">Push failed — check that the agent is still connected.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}


// ── Main page ─────────────────────────────────────────────────────────────────

export default function FieldAgentPage() {
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);

  return (
    <div className="flex h-full bg-slate-900 overflow-hidden">

      {/* ── Left: session list ──────────────────────────────────────────── */}
      <div
        className="w-64 flex-shrink-0 flex flex-col"
        style={{ borderRight: '1px solid rgba(51,65,85,0.6)' }}
      >
        <AgentSessionList
          selectedId={activeSessionId}
          onSelect={setActiveSessionId}
        />
      </div>

      {/* ── Right: terminal + push panel ───────────────────────────────── */}
      <div className="flex-1 flex flex-col min-w-0">

        {/* Header */}
        <div
          className="px-5 py-3 flex items-center gap-3 flex-shrink-0"
          style={{ borderBottom: '1px solid rgba(51,65,85,0.6)' }}
        >
          <Terminal className="w-5 h-5 text-blue-400" />
          <div>
            <h2 className="text-sm font-semibold text-slate-100">Field Agent Console</h2>
            <p className="text-xs text-slate-400">
              {activeSessionId
                ? 'Live serial console — type directly or push a config below'
                : 'Select an agent session from the left panel'}
            </p>
          </div>
          {activeSessionId && (
            <div className="ml-auto flex items-center gap-1.5 text-xs text-emerald-400">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              Live
            </div>
          )}
        </div>

        {/* Terminal area */}
        <div className="flex-1 min-h-0 p-3">
          {activeSessionId ? (
            <ConsoleTerminal key={activeSessionId} agentId={activeSessionId} />
          ) : (
            <div className="flex flex-col items-center justify-center h-full text-center">
              <PlugZap className="w-12 h-12 text-slate-700 mb-4" />
              <p className="text-slate-500 font-medium">No session selected</p>
              <p className="text-slate-600 text-sm mt-1">
                Connect a field agent and select it from the left panel.
              </p>
            </div>
          )}
        </div>

        {/* Day 0 push panel — only shown when a session is active */}
        {activeSessionId && <PushPanel agentId={activeSessionId} />}
      </div>
    </div>
  );
}
