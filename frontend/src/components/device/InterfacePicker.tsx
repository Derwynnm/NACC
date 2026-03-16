/**
 * InterfacePicker — Two-step modal for selecting Cisco IOS interfaces.
 *
 * Step 1: Choose a stack member (Switch 1, Switch 2, …)
 * Step 2: Select one or more ports via checkboxes; range input available.
 *
 * Calls onSelect(string[]) with full interface names on confirm.
 * Fetches from GET /api/automation/interfaces/:deviceId (cached 5 min server-side).
 */
import { useState } from 'react';
import { X, Loader2, AlertTriangle, ChevronRight, ChevronLeft, CheckSquare, Square, RotateCcw } from 'lucide-react';
import { useDeviceInterfaces } from '../../api/client';
import type { InterfaceInfo } from '../../types';

interface ReferenceDevice {
  id: number;
  name: string;
}

interface InterfacePickerProps {
  deviceId: number;
  deviceName: string;
  /** When browsing interfaces for a bulk push, pass all checked devices so the
   *  user can switch between them to verify port layouts. */
  referenceDevices?: ReferenceDevice[];
  onSelect: (interfaceNames: string[]) => void;
  onClose: () => void;
}

function statusColor(status: string) {
  switch (status) {
    case 'connected':    return 'bg-emerald-400';
    case 'notconnect':   return 'bg-slate-300';
    case 'disabled':     return 'bg-amber-400';
    case 'err_disabled': return 'bg-red-500';
    default:             return 'bg-slate-300';
  }
}

function statusLabel(status: string) {
  return status === 'notconnect' ? 'not connected'
    : status === 'err_disabled' ? 'err-disabled'
    : status;
}

function portSortKey(shortName: string): number[] {
  return (shortName.match(/\d+/g) ?? []).map(Number);
}

function portCompare(a: string, b: string): number {
  const ka = portSortKey(a), kb = portSortKey(b);
  for (let i = 0; i < Math.max(ka.length, kb.length); i++) {
    const d = (ka[i] ?? 0) - (kb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

function expandRange(interfaces: InterfaceInfo[], start: string, end: string): string[] {
  const prefix = (s: string) => s.replace(/\d+$/, '');
  if (prefix(start) !== prefix(end)) return [];
  const startNum = parseInt(start.match(/\d+$/)![0], 10);
  const endNum   = parseInt(end.match(/\d+$/)![0], 10);
  const lo = Math.min(startNum, endNum), hi = Math.max(startNum, endNum);
  return interfaces
    .filter(iface => {
      const m = iface.shortName.match(/\d+$/);
      if (!m) return false;
      return prefix(iface.shortName) === prefix(start) && parseInt(m[0], 10) >= lo && parseInt(m[0], 10) <= hi;
    })
    .map(i => i.shortName);
}

// ─── Step 1: Switch selector ──────────────────────────────────────────────────

interface SwitchCardProps {
  switchNum: number;
  interfaces: InterfaceInfo[];
  onClick: () => void;
}

function SwitchCard({ switchNum, interfaces, onClick }: SwitchCardProps) {
  const connected = interfaces.filter(i => i.status === 'connected').length;
  const total     = interfaces.length;

  return (
    <button
      onClick={onClick}
      className="w-full flex items-center gap-4 p-4 rounded-xl border border-slate-200 bg-white hover:border-blue-400 hover:bg-blue-50 transition-colors text-left group"
    >
      <div className="w-10 h-10 rounded-lg bg-slate-100 group-hover:bg-blue-100 flex items-center justify-center flex-shrink-0 transition-colors">
        <span className="text-sm font-bold text-slate-600 group-hover:text-blue-700">{switchNum}</span>
      </div>
      <div className="flex-1 min-w-0">
        <p className="font-semibold text-slate-800 text-sm">Switch {switchNum}</p>
        <p className="text-xs text-slate-500 mt-0.5">{total} ports · {connected} connected</p>
      </div>
      {/* Mini port-status row */}
      <div className="flex gap-0.5 flex-wrap max-w-[120px] justify-end">
        {interfaces.slice(0, 24).map(iface => (
          <span key={iface.shortName} className={`w-2 h-2 rounded-sm ${statusColor(iface.status)}`} />
        ))}
        {total > 24 && <span className="text-xs text-slate-400 ml-1">+{total - 24}</span>}
      </div>
      <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-blue-500 flex-shrink-0 transition-colors" />
    </button>
  );
}

// ─── Step 2: Port list for a single switch ────────────────────────────────────

interface PortListProps {
  switchNum: number;
  interfaces: InterfaceInfo[];
  selected: Set<string>;
  onToggle: (shortName: string) => void;
  onSelectAll: () => void;
  onDeselectAll: () => void;
}

function PortList({ switchNum, interfaces, selected, onToggle, onSelectAll, onDeselectAll }: PortListProps) {
  const allChecked  = interfaces.every(i => selected.has(i.shortName));
  const someChecked = interfaces.some(i => selected.has(i.shortName));

  return (
    <div className="space-y-0.5">
      {/* Select all row */}
      <div className="flex items-center justify-between px-3 py-1.5 mb-1">
        <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
          Switch {switchNum} — {interfaces.length} ports
        </span>
        <div className="flex gap-2">
          <button
            onClick={onSelectAll}
            disabled={allChecked}
            className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <CheckSquare className="w-3.5 h-3.5" />
            All
          </button>
          <button
            onClick={onDeselectAll}
            disabled={!someChecked}
            className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Square className="w-3.5 h-3.5" />
            None
          </button>
        </div>
      </div>

      {interfaces.map(iface => {
        const isChecked = selected.has(iface.shortName);
        return (
          <button
            key={iface.shortName}
            onClick={() => onToggle(iface.shortName)}
            className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-left text-sm transition-colors ${
              isChecked ? 'bg-blue-600 text-white' : 'hover:bg-slate-50 text-slate-700'
            }`}
          >
            {/* Checkbox indicator */}
            <span className={`w-4 h-4 rounded border-2 flex items-center justify-center flex-shrink-0 transition-colors ${
              isChecked ? 'bg-white border-white' : 'border-slate-300'
            }`}>
              {isChecked && (
                <svg className="w-2.5 h-2.5 text-blue-600" viewBox="0 0 10 8" fill="none">
                  <path d="M1 4l3 3 5-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              )}
            </span>

            <span className={`w-2 h-2 rounded-full flex-shrink-0 ${statusColor(iface.status)}`} />

            <span className={`font-mono font-semibold w-20 flex-shrink-0 text-sm ${isChecked ? 'text-white' : 'text-slate-800'}`}>
              {iface.shortName}
            </span>

            <span className={`flex-1 truncate text-xs ${isChecked ? 'text-blue-100' : 'text-slate-500'}`}>
              {iface.description || <em className={isChecked ? 'text-blue-200' : 'text-slate-300'}>no description</em>}
            </span>

            <span className={`text-xs flex-shrink-0 ${isChecked ? 'text-blue-200' : 'text-slate-400'}`}>
              {iface.vlan !== '1' && iface.vlan ? `vlan ${iface.vlan}` : ''}
            </span>

            <span className={`text-xs w-20 text-right flex-shrink-0 ${isChecked ? 'text-blue-200' : 'text-slate-400'}`}>
              {statusLabel(iface.status)}
            </span>

            <span className={`text-xs w-10 text-right flex-shrink-0 font-mono ${isChecked ? 'text-blue-200' : 'text-slate-400'}`}>
              {iface.speed}
            </span>
          </button>
        );
      })}
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function InterfacePicker({ deviceId, deviceName, referenceDevices, onSelect, onClose }: InterfacePickerProps) {
  // The device whose interfaces are currently being browsed
  const [activeDeviceId,   setActiveDeviceId]   = useState(deviceId);
  const [activeDeviceName, setActiveDeviceName] = useState(deviceName);

  // Unique per mount → always fetches fresh on open; each refresh/device-switch increments to bypass both caches
  const [refreshCounter, setRefreshCounter] = useState(() => Date.now());
  const { data: interfaces, isLoading, error } = useDeviceInterfaces(activeDeviceId, refreshCounter);

  // Step tracking
  const [activeSwitchNum, setActiveSwitchNum] = useState<number | null>(null);

  // Selected short names (across all switches)
  const [selected, setSelected] = useState<Set<string>>(new Set());

  // Range inputs
  const [rangeStart, setRangeStart] = useState('');
  const [rangeEnd,   setRangeEnd]   = useState('');
  const [rangeError, setRangeError] = useState('');

  // Show device tabs when multiple reference devices are provided
  const showDeviceTabs = referenceDevices && referenceDevices.length > 1;

  function handleRefresh() {
    setActiveSwitchNum(null);
    setSelected(new Set());
    setRangeStart('');
    setRangeEnd('');
    setRangeError('');
    setRefreshCounter(Date.now());
  }

  function handleSwitchDevice(dev: ReferenceDevice) {
    if (dev.id === activeDeviceId) return;
    setActiveDeviceId(dev.id);
    setActiveDeviceName(dev.name);
    setActiveSwitchNum(null);
    setSelected(new Set());
    setRangeStart('');
    setRangeEnd('');
    setRangeError('');
    setRefreshCounter(Date.now()); // always fetch fresh when switching devices
  }

  // Group and sort interfaces by switch number
  const bySwitch = (interfaces ?? []).reduce<Record<number, InterfaceInfo[]>>((acc, iface) => {
    if (!acc[iface.switchNum]) acc[iface.switchNum] = [];
    acc[iface.switchNum].push(iface);
    return acc;
  }, {});
  for (const group of Object.values(bySwitch)) {
    group.sort((a, b) => portCompare(a.shortName, b.shortName));
  }
  const switchNums = Object.keys(bySwitch).map(Number).sort((a, b) => a - b);

  const activePorts = activeSwitchNum !== null ? (bySwitch[activeSwitchNum] ?? []) : [];

  function toggle(shortName: string) {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(shortName)) next.delete(shortName);
      else next.add(shortName);
      return next;
    });
  }

  function selectAll() {
    setSelected(prev => {
      const next = new Set(prev);
      for (const iface of activePorts) next.add(iface.shortName);
      return next;
    });
  }

  function deselectAll() {
    setSelected(prev => {
      const next = new Set(prev);
      for (const iface of activePorts) next.delete(iface.shortName);
      return next;
    });
  }

  function handleSelectRange() {
    if (!interfaces) return;
    if (!rangeStart.trim() || !rangeEnd.trim()) {
      setRangeError('Enter both start and end ports');
      return;
    }
    const names = expandRange(interfaces, rangeStart.trim(), rangeEnd.trim());
    if (names.length === 0) {
      setRangeError('No interfaces found — check that both ports are on the same module');
      return;
    }
    setRangeError('');
    setSelected(prev => {
      const next = new Set(prev);
      for (const n of names) next.add(n);
      return next;
    });
  }

  function handleConfirm() {
    if (selected.size === 0) return;
    const fullNames = [...selected].map(sn => {
      return interfaces?.find(i => i.shortName === sn)?.name ?? sn;
    });
    onSelect(fullNames);
  }

  const selectedCount = selected.size;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,0.5)' }}>
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col">

        {/* Header */}
        <div className="border-b border-slate-200">
          <div className="flex items-center justify-between px-5 py-4">
            <div className="flex items-center gap-2">
              {activeSwitchNum !== null && (
                <button
                  onClick={() => setActiveSwitchNum(null)}
                  className="p-1 text-slate-400 hover:text-slate-700 rounded transition-colors mr-1"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              )}
              <div>
                <h3 className="font-semibold text-slate-800">
                  {activeSwitchNum !== null ? `Switch ${activeSwitchNum}` : 'Select Interface'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {activeSwitchNum !== null
                    ? `${activeDeviceName} · click ports to select`
                    : activeDeviceName}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={handleRefresh}
                disabled={isLoading}
                title="Refresh interface list from device"
                className="p-1 text-slate-400 hover:text-slate-700 rounded transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <RotateCcw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
              </button>
              <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700 rounded transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Device tab strip — only shown when browsing on behalf of multiple devices */}
          {showDeviceTabs && (
            <div className="flex gap-1 overflow-x-auto px-4 pb-3 scrollbar-hide">
              {referenceDevices!.map(dev => (
                <button
                  key={dev.id}
                  onClick={() => handleSwitchDevice(dev)}
                  className={`flex-shrink-0 px-3 py-1 rounded-full text-xs font-medium transition-colors border ${
                    dev.id === activeDeviceId
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-600 border-slate-300 hover:border-blue-400 hover:text-blue-600'
                  }`}
                >
                  {dev.name}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Loading / Error */}
        {isLoading && (
          <div className="flex items-center justify-center gap-2 py-12 text-slate-500 text-sm">
            <Loader2 className="w-5 h-5 animate-spin text-blue-500" />
            Fetching interfaces from {activeDeviceName}…
          </div>
        )}

        {error && (
          <div className="flex items-center gap-2 m-4 p-4 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
            <AlertTriangle className="w-4 h-4 flex-shrink-0" />
            Failed to fetch interfaces from {activeDeviceName} — ensure the device is reachable.
          </div>
        )}

        {interfaces && !isLoading && (
          <>
            <div className="flex-1 overflow-y-auto px-4 py-4">

              {/* Step 1 — Switch cards */}
              {activeSwitchNum === null && (
                <div className="space-y-3">
                  {switchNums.map(sw => (
                    <SwitchCard
                      key={sw}
                      switchNum={sw}
                      interfaces={bySwitch[sw]}
                      onClick={() => setActiveSwitchNum(sw)}
                    />
                  ))}
                  {switchNums.length === 0 && (
                    <p className="text-center py-8 text-slate-400 text-sm">No interfaces found on {activeDeviceName}</p>
                  )}
                </div>
              )}

              {/* Step 2 — Port list */}
              {activeSwitchNum !== null && (
                <>
                  <PortList
                    switchNum={activeSwitchNum}
                    interfaces={activePorts}
                    selected={selected}
                    onToggle={toggle}
                    onSelectAll={selectAll}
                    onDeselectAll={deselectAll}
                  />
                </>
              )}
            </div>

            {/* Range selector (only visible in port step) */}
            {activeSwitchNum !== null && (
              <div className="px-4 py-3 border-t border-slate-100 bg-slate-50">
                <p className="text-xs font-medium text-slate-600 mb-2">Select Range</p>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={rangeStart}
                    onChange={e => setRangeStart(e.target.value)}
                    placeholder={`e.g. Gi${activeSwitchNum}/0/1`}
                    className="flex-1 text-xs border border-slate-300 rounded px-2 py-1.5 font-mono focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                  <span className="text-slate-400 text-sm">–</span>
                  <input
                    type="text"
                    value={rangeEnd}
                    onChange={e => setRangeEnd(e.target.value)}
                    placeholder={`e.g. Gi${activeSwitchNum}/0/24`}
                    className="flex-1 text-xs border border-slate-300 rounded px-2 py-1.5 font-mono focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                  <button
                    onClick={handleSelectRange}
                    className="px-3 py-1.5 bg-slate-700 text-white text-xs rounded hover:bg-slate-800 transition-colors"
                  >
                    Select Range
                  </button>
                </div>
                {rangeError && <p className="text-xs text-red-600 mt-1">{rangeError}</p>}
              </div>
            )}
          </>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between px-5 py-3 border-t border-slate-200">
          <span className="text-xs text-slate-500">
            {selectedCount === 0
              ? 'No ports selected'
              : `${selectedCount} port${selectedCount !== 1 ? 's' : ''} selected`}
          </span>
          <div className="flex gap-2">
            <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 hover:text-slate-800 transition-colors">
              Cancel
            </button>
            <button
              onClick={handleConfirm}
              disabled={selectedCount === 0}
              className="px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              Use {selectedCount > 0 ? `${selectedCount} port${selectedCount !== 1 ? 's' : ''}` : '…'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
