/**
 * InterfacePicker — Modal for selecting a Cisco IOS interface from a live device list.
 *
 * Fetches interfaces from GET /api/automation/interfaces/:deviceId (runs show interfaces status,
 * cached 5 min server-side). Groups results by stack member (Gi1/... = Switch 1, etc.).
 * Supports individual selection and range selection (e.g. Gi1/0/1 – Gi1/0/24).
 */
import { useState } from 'react';
import { X, Loader2, AlertTriangle, Search } from 'lucide-react';
import { useDeviceInterfaces } from '../../api/client';
import type { InterfaceInfo } from '../../types';

interface InterfacePickerProps {
  deviceId: number;
  deviceName: string;
  onSelect: (interfaceName: string) => void;
  onClose: () => void;
}

function statusColor(status: string) {
  switch (status) {
    case 'connected':    return 'bg-emerald-400';
    case 'notconnect':   return 'bg-slate-400';
    case 'disabled':     return 'bg-amber-400';
    case 'err_disabled': return 'bg-red-500';
    default:             return 'bg-slate-400';
  }
}

function statusLabel(status: string) {
  return status === 'notconnect' ? 'not connected'
    : status === 'err_disabled' ? 'err-disabled'
    : status;
}

/** Parse a Cisco port shortname into sortable numeric key: Gi1/0/3 → [1, 0, 3] */
function portSortKey(shortName: string): number[] {
  return (shortName.match(/\d+/g) ?? []).map(Number);
}

/** Compare two port names numerically for sorting */
function portCompare(a: string, b: string): number {
  const ka = portSortKey(a), kb = portSortKey(b);
  for (let i = 0; i < Math.max(ka.length, kb.length); i++) {
    const d = (ka[i] ?? 0) - (kb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** Select all interfaces in a numeric range on the same switch/module */
function selectRange(interfaces: InterfaceInfo[], start: string, end: string): string[] {
  // Both ports must be on the same switch/module (same prefix up to last segment)
  const prefix = (s: string) => s.replace(/\d+$/, '');
  if (prefix(start) !== prefix(end)) return [];
  const startNum = parseInt(start.match(/\d+$/)![0], 10);
  const endNum   = parseInt(end.match(/\d+$/)![0], 10);
  const lo = Math.min(startNum, endNum), hi = Math.max(startNum, endNum);
  return interfaces
    .filter(iface => {
      const m = iface.shortName.match(/\d+$/);
      if (!m) return false;
      const n = parseInt(m[0], 10);
      return prefix(iface.shortName) === prefix(start) && n >= lo && n <= hi;
    })
    .map(i => i.shortName);
}

export default function InterfacePicker({ deviceId, deviceName, onSelect, onClose }: InterfacePickerProps) {
  const { data: interfaces, isLoading, error } = useDeviceInterfaces(deviceId);
  const [selected, setSelected] = useState<string | null>(null);
  const [rangeStart, setRangeStart] = useState('');
  const [rangeEnd, setRangeEnd] = useState('');
  const [rangeError, setRangeError] = useState('');
  const [searchTerm, setSearchTerm] = useState('');

  const filteredIfaces = (interfaces ?? []).filter(iface => {
    if (!searchTerm) return true;
    const t = searchTerm.toLowerCase();
    return iface.shortName.toLowerCase().includes(t) ||
           iface.name.toLowerCase().includes(t) ||
           iface.description.toLowerCase().includes(t);
  });

  // Group by switch number
  const bySwitch = filteredIfaces.reduce<Record<number, InterfaceInfo[]>>((acc, iface) => {
    if (!acc[iface.switchNum]) acc[iface.switchNum] = [];
    acc[iface.switchNum].push(iface);
    return acc;
  }, {});
  // Sort each group numerically
  for (const group of Object.values(bySwitch)) {
    group.sort((a, b) => portCompare(a.shortName, b.shortName));
  }
  const switchNums = Object.keys(bySwitch).map(Number).sort((a, b) => a - b);

  function handleSelectRange() {
    if (!interfaces) return;
    if (!rangeStart.trim() || !rangeEnd.trim()) {
      setRangeError('Enter both start and end ports');
      return;
    }
    const names = selectRange(interfaces, rangeStart.trim(), rangeEnd.trim());
    if (names.length === 0) {
      setRangeError('No interfaces found in that range — check that both ports are on the same module');
      return;
    }
    setRangeError('');
    // For now use the first in range as the selected interface
    // (multi-interface push is a future enhancement)
    setSelected(names[0]);
  }

  function handleConfirm() {
    if (selected) {
      // Use full name if available, otherwise short name
      const iface = interfaces?.find(i => i.shortName === selected);
      onSelect(iface?.name ?? selected);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,0.5)' }}>
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[80vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div>
            <h3 className="font-semibold text-slate-800">Select Interface</h3>
            <p className="text-xs text-slate-500 mt-0.5">{deviceName}</p>
          </div>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700 rounded transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Loading / Error */}
        {isLoading && (
          <div className="flex items-center justify-center gap-2 py-12 text-slate-500 text-sm">
            <Loader2 className="w-5 h-5 animate-spin text-blue-500" />
            Fetching interfaces from device…
          </div>
        )}

        {error && (
          <div className="flex items-center gap-2 m-4 p-4 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
            <AlertTriangle className="w-4 h-4 flex-shrink-0" />
            Failed to fetch interfaces — ensure the device is reachable.
          </div>
        )}

        {interfaces && !isLoading && (
          <>
            {/* Search */}
            <div className="px-4 pt-3">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={e => setSearchTerm(e.target.value)}
                  placeholder="Search port name or description…"
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            {/* Interface list */}
            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
              {switchNums.map(sw => (
                <div key={sw}>
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Switch {sw}</span>
                    <div className="flex-1 h-px bg-slate-200" />
                    <span className="text-xs text-slate-400">{bySwitch[sw].length} ports</span>
                  </div>
                  <div className="space-y-0.5">
                    {bySwitch[sw].map(iface => {
                      const isSelected = selected === iface.shortName;
                      return (
                        <button
                          key={iface.shortName}
                          onClick={() => setSelected(isSelected ? null : iface.shortName)}
                          className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-left text-sm transition-colors ${
                            isSelected
                              ? 'bg-blue-600 text-white'
                              : 'hover:bg-slate-50 text-slate-700'
                          }`}
                        >
                          <span className={`w-2 h-2 rounded-full flex-shrink-0 ${statusColor(iface.status)}`} />
                          <span className={`font-mono font-semibold w-24 flex-shrink-0 ${isSelected ? 'text-white' : 'text-slate-800'}`}>
                            {iface.shortName}
                          </span>
                          <span className={`flex-1 truncate text-xs ${isSelected ? 'text-blue-100' : 'text-slate-500'}`}>
                            {iface.description || <em className={isSelected ? 'text-blue-200' : 'text-slate-300'}>no description</em>}
                          </span>
                          <span className={`text-xs flex-shrink-0 ${isSelected ? 'text-blue-200' : 'text-slate-400'}`}>
                            {iface.vlan !== '1' && iface.vlan ? `vlan ${iface.vlan}` : ''}
                          </span>
                          <span className={`text-xs w-20 text-right flex-shrink-0 ${isSelected ? 'text-blue-200' : 'text-slate-400'}`}>
                            {statusLabel(iface.status)}
                          </span>
                          <span className={`text-xs w-10 text-right flex-shrink-0 font-mono ${isSelected ? 'text-blue-200' : 'text-slate-400'}`}>
                            {iface.speed}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
              {filteredIfaces.length === 0 && (
                <p className="text-center py-8 text-slate-400 text-sm">No interfaces match your search</p>
              )}
            </div>

            {/* Range selector */}
            <div className="px-4 py-3 border-t border-slate-100 bg-slate-50">
              <p className="text-xs font-medium text-slate-600 mb-2">Select Range</p>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={rangeStart}
                  onChange={e => setRangeStart(e.target.value)}
                  placeholder="e.g. Gi1/0/1"
                  className="flex-1 text-xs border border-slate-300 rounded px-2 py-1.5 font-mono focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
                <span className="text-slate-400 text-sm">–</span>
                <input
                  type="text"
                  value={rangeEnd}
                  onChange={e => setRangeEnd(e.target.value)}
                  placeholder="e.g. Gi1/0/24"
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
          </>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between px-5 py-3 border-t border-slate-200">
          <span className="text-xs text-slate-500">
            {selected ? `Selected: ${selected}` : 'No interface selected'}
          </span>
          <div className="flex gap-2">
            <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 hover:text-slate-800 transition-colors">
              Cancel
            </button>
            <button
              onClick={handleConfirm}
              disabled={!selected}
              className="px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              Use {selected ?? '…'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
