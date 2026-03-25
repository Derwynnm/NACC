/**
 * SwitchPanel — visual faceplate representation of a switch's physical ports.
 *
 * Fetches the parsed config from the Gitea backup (GET /api/automation/parsed-config/:id),
 * groups physical ports by stack member, and renders a tile grid that looks like
 * a physical switch faceplate.
 *
 * Clicking a port opens the PortEditPanel slide-out for in-place editing.
 * The EnforceStatePanel is rendered below for full desired-state enforcement.
 */
import { useState } from 'react';
import { RefreshCw, Loader2, AlertTriangle, Network } from 'lucide-react';
import { useParsedConfig } from '../../api/client';
import type { ParsedInterface } from '../../types';
import PortEditPanel from './PortEditPanel';
import EnforceStatePanel from './EnforceStatePanel';

interface SwitchPanelProps {
  deviceId: number;
  deviceName: string;
  facilityId: string;
}

// Interfaces that represent logical/management entities — not physical ports
const SKIP_PREFIXES = ['Vlan', 'Loopback', 'Port-channel', 'Tunnel', 'Null', 'Management'];

function isPhysicalPort(name: string): boolean {
  return !SKIP_PREFIXES.some(p => name.startsWith(p));
}

/** Extract stack member number from interface name (Gi1/0/1 → 1, Te2/0/1 → 2) */
function stackMember(name: string): number {
  const m = name.match(/[A-Za-z]+(\d+)\//);
  return m ? parseInt(m[1], 10) : 1;
}

/** Short display name: GigabitEthernet1/0/5 → Gi1/0/5 */
function shortName(name: string): string {
  return name
    .replace('GigabitEthernet',   'Gi')
    .replace('TenGigabitEthernet','Te')
    .replace('FastEthernet',      'Fa')
    .replace('TwoGigabitEthernet','Tw')
    .replace('HundredGigE',       'Hu')
    .replace('FortyGigabitEthernet','Fo');
}

/**
 * Port label within stack member.
 * For 3-segment names (Gi1/0/1) returns "0/1" (module/port) so uplinks
 * (Te1/1/1 → "1/1") are visually distinct from access ports (Gi1/0/1 → "0/1").
 * For 2-segment names returns just the port number.
 */
function portLabel(name: string): string {
  const parts = name.split('/');
  if (parts.length >= 3) {
    return `${parts[parts.length - 2]}/${parts[parts.length - 1]}`;
  }
  return parts[parts.length - 1] ?? name;
}

// ── Port status colour helpers ─────────────────────────────────────────────

type PortStatus = 'connected' | 'disabled' | 'notconnect' | 'unknown';

function getPortStatus(iface: ParsedInterface): PortStatus {
  if (!iface.enabled) return 'disabled';
  // We don't have live status from the backup config — use enabled as proxy
  return 'unknown';
}

const STATUS_CLASSES: Record<PortStatus, string> = {
  connected:  'bg-green-500',
  disabled:   'bg-slate-400',
  notconnect: 'bg-red-400',
  unknown:    'bg-slate-300',
};

const STATUS_RING: Record<PortStatus, string> = {
  connected:  'ring-green-300',
  disabled:   'ring-slate-300',
  notconnect: 'ring-red-300',
  unknown:    'ring-slate-200',
};

const MODE_BADGE: Record<string, { label: string; cls: string }> = {
  access:  { label: 'A', cls: 'bg-blue-100 text-blue-700' },
  trunk:   { label: 'T', cls: 'bg-purple-100 text-purple-700' },
  routed:  { label: 'R', cls: 'bg-orange-100 text-orange-700' },
  unknown: { label: '?', cls: 'bg-slate-100 text-slate-500' },
};

// ── Port tile ──────────────────────────────────────────────────────────────

interface PortTileProps {
  iface: ParsedInterface;
  onClick: () => void;
}

function PortTile({ iface, onClick }: PortTileProps) {
  const status    = getPortStatus(iface);
  const badge     = MODE_BADGE[iface.mode] ?? MODE_BADGE.unknown;
  const vlanLabel = iface.mode === 'access' && iface.access_vlan
    ? `V${iface.access_vlan}`
    : iface.mode === 'trunk'
      ? 'trunk'
      : '';

  return (
    <button
      onClick={onClick}
      title={`${iface.name}${iface.description ? ` — ${iface.description}` : ''}`}
      className={`
        group relative w-14 flex flex-col items-center gap-0.5 p-1.5 rounded-lg border
        border-slate-200 hover:border-blue-400 hover:shadow-md transition-all bg-white
        ring-2 ${STATUS_RING[status]}
      `}
    >
      {/* Status dot */}
      <span className={`w-3 h-3 rounded-full ${STATUS_CLASSES[status]} shadow-sm`} />

      {/* Port label (module/port for 3-segment names, e.g. "0/1" or "1/1") */}
      <span className="text-[10px] font-bold text-slate-700 leading-none">{portLabel(iface.name)}</span>

      {/* Mode badge */}
      <span className={`text-[9px] font-bold px-0.5 rounded ${badge.cls}`}>{badge.label}</span>

      {/* VLAN */}
      {vlanLabel && (
        <span className="text-[9px] text-slate-400 leading-none truncate max-w-full">{vlanLabel}</span>
      )}

      {/* Description tooltip preview on hover */}
      {iface.description && (
        <span className="
          absolute bottom-full left-1/2 -translate-x-1/2 mb-1 px-2 py-1 text-xs bg-slate-800
          text-white rounded whitespace-nowrap opacity-0 group-hover:opacity-100 pointer-events-none
          transition-opacity z-10 shadow-lg max-w-[200px] truncate
        ">
          {iface.description}
        </span>
      )}
    </button>
  );
}

// ── Main component ─────────────────────────────────────────────────────────

export default function SwitchPanel({ deviceId, deviceName, facilityId: _facilityId }: SwitchPanelProps) {
  const [refreshKey, setRefreshKey]           = useState(0);
  const [selectedIface, setSelectedIface]     = useState<ParsedInterface | null>(null);
  const [selectedStack, setSelectedStack]     = useState<number>(1);

  const { data: parsedConfig, isLoading, isError, refetch } = useParsedConfig(deviceId);

  // Refresh helper — invalidates parsedConfig query
  function handleRefresh() {
    setRefreshKey(k => k + 1);
    refetch();
  }

  if (isLoading) {
    return (
      <div className="flex items-center gap-3 p-8 justify-center text-slate-500">
        <Loader2 className="w-5 h-5 animate-spin" />
        <span className="text-sm">Loading switch configuration from Gitea…</span>
      </div>
    );
  }

  if (isError || !parsedConfig) {
    return (
      <div className="flex items-start gap-3 p-6 bg-red-50 border border-red-200 rounded-lg">
        <AlertTriangle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
        <div>
          <p className="text-sm font-medium text-red-700">Failed to load switch panel</p>
          <p className="text-xs text-red-500 mt-0.5">
            No Gitea backup found or config_parser.py failed. Run a backup first.
          </p>
        </div>
      </div>
    );
  }

  const physicalInterfaces = (parsedConfig.interfaces ?? []).filter(i => isPhysicalPort(i.name));

  // Group by stack member
  const stacks = new Map<number, ParsedInterface[]>();
  for (const iface of physicalInterfaces) {
    const member = stackMember(iface.name);
    if (!stacks.has(member)) stacks.set(member, []);
    stacks.get(member)!.push(iface);
  }
  const stackNums = [...stacks.keys()].sort((a, b) => a - b);

  // Sort ports within each stack member: module first, then port number
  for (const [, ports] of stacks) {
    ports.sort((a, b) => {
      const pa = a.name.split('/');
      const pb = b.name.split('/');
      const modA = parseInt(pa[pa.length - 2] ?? '0', 10);
      const modB = parseInt(pb[pb.length - 2] ?? '0', 10);
      const portA = parseInt(pa[pa.length - 1] ?? '0', 10);
      const portB = parseInt(pb[pb.length - 1] ?? '0', 10);
      return modA !== modB ? modA - modB : portA - portB;
    });
  }

  const currentStack = stacks.get(selectedStack) ?? stacks.get(stackNums[0]) ?? [];

  return (
    <div className="space-y-4">
      {/* ── Toolbar ──────────────────────────────────────────────────────── */}
      <div className="flex items-center gap-3 flex-wrap">
        <div className="flex items-center gap-2 text-slate-700">
          <Network className="w-4 h-4 text-blue-600" />
          <span className="text-sm font-semibold">Switch Panel</span>
          <span className="text-xs text-slate-400">({physicalInterfaces.length} ports)</span>
        </div>

        {/* Stack selector */}
        {stackNums.length > 1 && (
          <select
            value={selectedStack}
            onChange={e => setSelectedStack(parseInt(e.target.value, 10))}
            className="text-sm border border-slate-300 rounded-lg px-2 py-1 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            {stackNums.map(n => (
              <option key={n} value={n}>Stack {n}</option>
            ))}
          </select>
        )}

        <button
          onClick={handleRefresh}
          className="flex items-center gap-1.5 text-sm text-slate-500 hover:text-blue-600 border border-slate-300 rounded-lg px-3 py-1 hover:border-blue-400 transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </button>

        {/* Legend */}
        <div className="ml-auto flex items-center gap-3 text-xs text-slate-500">
          <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-green-500" />Enabled</span>
          <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-slate-400" />Disabled</span>
          <span className="flex items-center gap-1"><span className="inline-block px-1 rounded bg-blue-100 text-blue-700 font-bold">A</span>Access</span>
          <span className="flex items-center gap-1"><span className="inline-block px-1 rounded bg-purple-100 text-purple-700 font-bold">T</span>Trunk</span>
        </div>
      </div>

      {/* ── Faceplate grid ───────────────────────────────────────────────── */}
      <div className="bg-slate-800 rounded-xl p-4 shadow-inner">
        <div className="flex items-center gap-1 mb-3">
          <span className="w-3 h-3 rounded-full bg-green-400 shadow-sm shadow-green-400/50" />
          <span className="w-3 h-3 rounded-full bg-amber-400 shadow-sm shadow-amber-400/50" />
          <span className="text-xs text-slate-400 ml-2 font-mono">{deviceName}</span>
          {stackNums.length > 1 && (
            <span className="text-xs text-slate-500 ml-1">— Stack {selectedStack}</span>
          )}
        </div>

        {currentStack.length === 0 ? (
          <p className="text-slate-400 text-sm text-center py-4">No physical ports found</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {currentStack.map(iface => (
              <PortTile
                key={iface.name}
                iface={iface}
                onClick={() => setSelectedIface(iface)}
              />
            ))}
          </div>
        )}
      </div>

      {/* ── VLAN summary ─────────────────────────────────────────────────── */}
      {parsedConfig.vlans && parsedConfig.vlans.length > 0 && (
        <div className="border border-slate-200 rounded-lg p-3">
          <p className="text-xs font-semibold text-slate-600 mb-2">VLANs ({parsedConfig.vlans.length})</p>
          <div className="flex flex-wrap gap-1.5">
            {parsedConfig.vlans.map(v => (
              <span
                key={v.id}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-blue-50 text-blue-700 border border-blue-100"
              >
                <strong>{v.id}</strong>
                {v.name && <span className="text-blue-500">{v.name}</span>}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* ── Enforce State Panel ───────────────────────────────────────────── */}
      <EnforceStatePanel deviceId={deviceId} deviceName={deviceName} />

      {/* ── Port edit slide-out ───────────────────────────────────────────── */}
      {selectedIface && (
        <PortEditPanel
          key={`${selectedIface.name}-${refreshKey}`}
          deviceId={deviceId}
          iface={selectedIface}
          onClose={() => setSelectedIface(null)}
          onApplied={() => { setSelectedIface(null); handleRefresh(); }}
        />
      )}
    </div>
  );
}
