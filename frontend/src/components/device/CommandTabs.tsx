/**
 * CommandTabs — Tabbed, structured view of show command output.
 *
 * Replaces CommandOutput's collapsed-list UI with a tab bar:
 *   [All] [Show Version] [Interfaces] [VLANs] [Running Config] [PoE] …
 *
 * Each tab shows the most recent successful run of that command, rendered as
 * a formatted table where possible. Raw text fallback if parsing fails.
 */
import { useState } from 'react';
import { Terminal, Trash2, Loader2, Clock, XCircle, ChevronDown, ChevronRight } from 'lucide-react';
import { useDeviceCommands, useCommandStore } from '../../store/commandStore';
import type { CommandEntry } from '../../types';

interface CommandTabsProps {
  deviceId: number;
}

// ─── Output parsers ────────────────────────────────────────────────────────────

interface InterfaceRow {
  port: string; description: string; status: string; vlan: string; speed: string;
}

function parseShowInterfaces(raw: string): InterfaceRow[] | null {
  const rows: InterfaceRow[] = [];
  const lines = raw.split('\n');
  let inSection = false;
  for (const line of lines) {
    if (/show (ip )?interfaces? status/i.test(line)) { inSection = true; continue; }
    if (!inSection) continue;
    if (/^\s*Port\s/i.test(line)) continue;
    if (!line.trim() || /^[A-Z][\w-]+[>#]/.test(line)) { if (rows.length) break; continue; }
    const parts = line.trim().split(/\s{2,}/);
    if (parts.length < 3 || !/^[A-Za-z]/.test(parts[0])) continue;
    let desc = '', statusIdx = 1;
    if (parts.length >= 5 && !/^(connected|notconnect|disabled|err-disabled)/i.test(parts[1])) {
      desc = parts[1]; statusIdx = 2;
    }
    rows.push({
      port: parts[0],
      description: desc,
      status: parts[statusIdx] ?? '',
      vlan: parts[statusIdx + 1] ?? '',
      speed: (parts[statusIdx + 3] ?? parts[statusIdx + 2] ?? '').replace('a-', ''),
    });
  }
  return rows.length ? rows : null;
}

interface VersionInfo {
  hostname: string; model: string; iosVersion: string; uptime: string; serial: string;
}

function parseShowVersion(raw: string): VersionInfo | null {
  const get = (pattern: RegExp) => { const m = raw.match(pattern); return m ? m[1].trim() : ''; };
  const hostname  = get(/^(\S+)\s+uptime/m) || get(/hostname\s+(\S+)/im);
  const model     = get(/[Cc]isco\s+([\w-]+)\s+(?:processor|chassis|switch)/m);
  const iosVersion= get(/[Vv]ersion\s+([\d.()A-Za-z]+)/);
  const uptime    = get(/uptime is\s+(.+)/i);
  const serial    = get(/[Pp]rocessor board ID\s+(\S+)/);
  if (!hostname && !model && !iosVersion) return null;
  return { hostname, model, iosVersion, uptime, serial };
}

interface VlanRow { id: string; name: string; status: string; ports: string; }

function parseShowVlan(raw: string): VlanRow[] | null {
  const rows: VlanRow[] = [];
  const lines = raw.split('\n');
  let inTable = false;
  for (const line of lines) {
    if (/^VLAN\s+Name/i.test(line)) { inTable = true; continue; }
    if (!inTable) continue;
    if (/^----/.test(line)) continue;
    if (!line.trim() || /^[A-Z][\w-]+[>#]/.test(line)) { if (rows.length) break; continue; }
    const m = line.match(/^(\d+)\s+(\S+)\s+(\w+)\s*(.*)/);
    if (!m) continue;
    rows.push({ id: m[1], name: m[2], status: m[3], ports: m[4].trim() });
  }
  return rows.length ? rows : null;
}

interface PoERow { iface: string; adminState: string; operState: string; power: string; device: string; }

function parseShowPowerInline(raw: string): PoERow[] | null {
  const rows: PoERow[] = [];
  const lines = raw.split('\n');
  let inTable = false;
  for (const line of lines) {
    if (/Interface\s+Admin/i.test(line)) { inTable = true; continue; }
    if (!inTable) continue;
    if (/^-+/.test(line.trim())) continue;
    if (!line.trim() || /^[A-Z][\w-]+[>#]/.test(line)) { if (rows.length) break; continue; }
    const parts = line.trim().split(/\s+/);
    if (parts.length < 3 || !/^[A-Za-z]/.test(parts[0])) continue;
    rows.push({
      iface: parts[0], adminState: parts[1] ?? '', operState: parts[2] ?? '',
      power: parts[3] ?? '', device: parts.slice(4).join(' '),
    });
  }
  return rows.length ? rows : null;
}

// ─── Tab label map ─────────────────────────────────────────────────────────────

const PLAYBOOK_LABELS: Record<string, string> = {
  show_version:      'Version',
  show_interfaces:   'Interfaces',
  show_vlan:         'VLANs',
  show_running:      'Running Config',
  show_power_inline: 'PoE',
  backup_config:     'Backup',
};

function tabLabel(playbook: string) {
  return PLAYBOOK_LABELS[playbook] ?? playbook.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

// ─── Structured renderers ──────────────────────────────────────────────────────

function StatusBadge({ status }: { status: string }) {
  const s = status.toLowerCase();
  const cls = s.includes('connect') && !s.includes('not')
    ? 'bg-emerald-100 text-emerald-700'
    : s.includes('notconnect') || s.includes('disabled')
    ? 'bg-slate-100 text-slate-500'
    : s.includes('err')
    ? 'bg-red-100 text-red-700'
    : 'bg-slate-100 text-slate-500';
  return <span className={`px-1.5 py-0.5 rounded text-xs font-medium ${cls}`}>{status}</span>;
}

function InterfaceTable({ rows }: { rows: InterfaceRow[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs border-collapse">
        <thead>
          <tr className="border-b border-slate-200 text-left text-slate-500">
            <th className="px-3 py-2 font-medium">Port</th>
            <th className="px-3 py-2 font-medium">Description</th>
            <th className="px-3 py-2 font-medium">Status</th>
            <th className="px-3 py-2 font-medium">VLAN</th>
            <th className="px-3 py-2 font-medium">Speed</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-slate-100 hover:bg-slate-50">
              <td className="px-3 py-1.5 font-mono text-slate-700 whitespace-nowrap">{r.port}</td>
              <td className="px-3 py-1.5 text-slate-500 max-w-[180px] truncate">{r.description || <span className="text-slate-300">—</span>}</td>
              <td className="px-3 py-1.5"><StatusBadge status={r.status} /></td>
              <td className="px-3 py-1.5 text-slate-600">{r.vlan}</td>
              <td className="px-3 py-1.5 text-slate-600">{r.speed}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function VersionCard({ info }: { info: VersionInfo }) {
  const rows = [
    { label: 'Hostname',    value: info.hostname },
    { label: 'Model',       value: info.model },
    { label: 'IOS Version', value: info.iosVersion },
    { label: 'Uptime',      value: info.uptime },
    { label: 'Serial',      value: info.serial },
  ].filter(r => r.value);
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4">
      {rows.map(({ label, value }) => (
        <div key={label} className="bg-slate-50 rounded-lg px-4 py-3 border border-slate-100">
          <p className="text-xs text-slate-500 mb-0.5">{label}</p>
          <p className="text-sm font-semibold text-slate-700 font-mono">{value}</p>
        </div>
      ))}
    </div>
  );
}

function VlanTable({ rows }: { rows: VlanRow[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs border-collapse">
        <thead>
          <tr className="border-b border-slate-200 text-left text-slate-500">
            <th className="px-3 py-2 font-medium">VLAN</th>
            <th className="px-3 py-2 font-medium">Name</th>
            <th className="px-3 py-2 font-medium">Status</th>
            <th className="px-3 py-2 font-medium">Ports</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-slate-100 hover:bg-slate-50">
              <td className="px-3 py-1.5 font-mono font-semibold text-slate-700">{r.id}</td>
              <td className="px-3 py-1.5 text-slate-600">{r.name}</td>
              <td className="px-3 py-1.5"><span className={`px-1.5 py-0.5 rounded text-xs font-medium ${r.status === 'active' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>{r.status}</span></td>
              <td className="px-3 py-1.5 text-slate-500 font-mono text-xs max-w-[240px] truncate">{r.ports}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PoETable({ rows }: { rows: PoERow[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs border-collapse">
        <thead>
          <tr className="border-b border-slate-200 text-left text-slate-500">
            <th className="px-3 py-2 font-medium">Interface</th>
            <th className="px-3 py-2 font-medium">Admin</th>
            <th className="px-3 py-2 font-medium">Oper</th>
            <th className="px-3 py-2 font-medium">Power (W)</th>
            <th className="px-3 py-2 font-medium">Device</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-slate-100 hover:bg-slate-50">
              <td className="px-3 py-1.5 font-mono text-slate-700">{r.iface}</td>
              <td className="px-3 py-1.5 text-slate-600">{r.adminState}</td>
              <td className="px-3 py-1.5 text-slate-600">{r.operState}</td>
              <td className="px-3 py-1.5 text-slate-600">{r.power}</td>
              <td className="px-3 py-1.5 text-slate-500 max-w-[160px] truncate">{r.device}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RawOutput({ text }: { text: string }) {
  return (
    <pre className="bg-slate-900 text-green-400 p-4 text-xs font-mono overflow-x-auto max-h-[36rem] overflow-y-auto whitespace-pre leading-relaxed">
      {text.replace(/\\n/g, '\n')}
    </pre>
  );
}

function CommandContent({ cmd }: { cmd: CommandEntry }) {
  if (!cmd.output) {
    return cmd.error
      ? <pre className="bg-red-50 text-red-700 p-4 text-xs font-mono rounded border border-red-200 m-4">{cmd.error}</pre>
      : null;
  }
  const raw = cmd.output.replace(/\\n/g, '\n');
  try {
    switch (cmd.playbook) {
      case 'show_interfaces': {
        const rows = parseShowInterfaces(raw);
        if (rows) return <InterfaceTable rows={rows} />;
        break;
      }
      case 'show_version': {
        const info = parseShowVersion(raw);
        if (info) return <VersionCard info={info} />;
        break;
      }
      case 'show_vlan': {
        const rows = parseShowVlan(raw);
        if (rows) return <VlanTable rows={rows} />;
        break;
      }
      case 'show_power_inline': {
        const rows = parseShowPowerInline(raw);
        if (rows) return <PoETable rows={rows} />;
        break;
      }
    }
  } catch { /* fall through to raw */ }
  return <RawOutput text={raw} />;
}

// ─── "All" tab — chronological list (original CommandOutput style) ─────────────

function AllTab({ commands, deviceId }: { commands: CommandEntry[]; deviceId: number }) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const toggle = (id: string) => setExpanded(prev => {
    const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n;
  });

  return (
    <div className="divide-y divide-slate-100">
      {commands.map(cmd => {
        const isOpen = cmd.status === 'running' || cmd.status === 'pending' || expanded.has(cmd.id);
        const canExpand = cmd.status !== 'pending' && (cmd.output || cmd.error);
        return (
          <div key={cmd.id} className={cmd.status === 'running' ? 'bg-blue-50' : cmd.status === 'failed' ? 'bg-red-50' : ''}>
            <button
              onClick={() => canExpand && toggle(cmd.id)}
              disabled={!canExpand}
              className={`w-full px-4 py-3 flex items-center gap-3 text-left ${canExpand ? 'hover:bg-slate-50' : 'cursor-default'}`}
            >
              {canExpand
                ? isOpen ? <ChevronDown className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                : <div className="w-3.5" />}
              {cmd.status === 'pending'  && <Clock    className="w-4 h-4 text-slate-400 flex-shrink-0" />}
              {cmd.status === 'running'  && <Loader2  className="w-4 h-4 text-blue-500 animate-spin flex-shrink-0" />}
              {cmd.status === 'success'  && <span className="w-4 h-4 flex-shrink-0 text-emerald-500">✓</span>}
              {cmd.status === 'failed'   && <XCircle  className="w-4 h-4 text-red-500 flex-shrink-0" />}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-slate-700">{tabLabel(cmd.playbook)}</p>
                <p className="text-xs text-slate-500">{new Date(cmd.timestamp).toLocaleTimeString()}</p>
              </div>
              <span className={`text-xs px-2 py-0.5 rounded-full font-medium flex-shrink-0 ${
                cmd.status === 'success' ? 'bg-emerald-100 text-emerald-700' :
                cmd.status === 'failed'  ? 'bg-red-100 text-red-700' :
                cmd.status === 'running' ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-600'
              }`}>{cmd.status}</span>
            </button>
            {isOpen && canExpand && (
              <div className="pb-2">
                <CommandContent cmd={cmd} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ─── Main component ────────────────────────────────────────────────────────────

export default function CommandTabs({ deviceId }: CommandTabsProps) {
  const commands = useDeviceCommands(deviceId);
  const clearDeviceCommands = useCommandStore(s => s.clearDeviceCommands);
  const [activeTab, setActiveTab] = useState<string>('all');

  if (commands.length === 0) return null;

  // Build tab list: "All" + one per unique playbook that has output
  const playbooksSeen = [...new Set(commands.map(c => c.playbook))];
  const tabs = ['all', ...playbooksSeen];

  // Most recent successful (or latest) run for each playbook
  const latestByPlaybook = new Map<string, CommandEntry>();
  for (const cmd of [...commands].reverse()) {
    if (!latestByPlaybook.has(cmd.playbook)) latestByPlaybook.set(cmd.playbook, cmd);
  }

  const activeCmd = activeTab !== 'all' ? latestByPlaybook.get(activeTab) : null;

  return (
    <div className="bg-white rounded-lg shadow-sm border border-slate-200">
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-slate-800 rounded-lg">
            <Terminal className="w-5 h-5 text-green-400" />
          </div>
          <div>
            <h3 className="font-semibold text-slate-800">Command Output</h3>
            <p className="text-xs text-slate-500">{commands.length} command{commands.length !== 1 ? 's' : ''} this session</p>
          </div>
        </div>
        <button
          onClick={() => { clearDeviceCommands(deviceId); setActiveTab('all'); }}
          className="text-xs text-slate-500 hover:text-slate-700 flex items-center gap-1"
        >
          <Trash2 className="w-3 h-3" />
          Clear
        </button>
      </div>

      {/* Tab bar */}
      <div className="flex gap-0.5 px-3 pt-2 border-b border-slate-100 overflow-x-auto">
        {tabs.map(tab => {
          const cmd = tab !== 'all' ? latestByPlaybook.get(tab) : null;
          const isRunning = cmd?.status === 'running';
          return (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`flex items-center gap-1.5 px-3 py-2 text-xs font-medium whitespace-nowrap border-b-2 -mb-px transition-colors ${
                activeTab === tab
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
              }`}
            >
              {isRunning && <Loader2 className="w-3 h-3 animate-spin" />}
              {tab === 'all' ? 'All' : tabLabel(tab)}
            </button>
          );
        })}
      </div>

      {/* Tab content */}
      <div className="max-h-[40rem] overflow-y-auto">
        {activeTab === 'all' ? (
          <AllTab commands={commands} deviceId={deviceId} />
        ) : activeCmd ? (
          <div>
            <div className="px-4 py-2 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
              <span className="text-xs text-slate-500">
                {new Date(activeCmd.timestamp).toLocaleString()} · {activeCmd.deviceName}
              </span>
              <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                activeCmd.status === 'success' ? 'bg-emerald-100 text-emerald-700' :
                activeCmd.status === 'failed'  ? 'bg-red-100 text-red-700' :
                activeCmd.status === 'running' ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-600'
              }`}>{activeCmd.status}</span>
            </div>
            {activeCmd.status === 'running'
              ? <div className="flex items-center gap-2 p-6 text-sm text-slate-500"><Loader2 className="w-4 h-4 animate-spin text-blue-500" /> Running…</div>
              : <CommandContent cmd={activeCmd} />}
          </div>
        ) : null}
      </div>
    </div>
  );
}
