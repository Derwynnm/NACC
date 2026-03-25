/**
 * PortEditPanel — slide-out panel for editing a single switch port.
 * Opens from the right when the user clicks a port tile in SwitchPanel.
 *
 * Generates a targeted Ansible playbook via POST /api/automation/port-update/:deviceId
 * with state: replaced, scoped to the selected interface.
 * Shows a --diff preview before applying.
 */
import { useState, useEffect } from 'react';
import { X, AlertTriangle, CheckCircle, Loader2, Eye, Send } from 'lucide-react';
import { usePortUpdate } from '../../api/client';
import type { ParsedInterface } from '../../types';

interface PortEditPanelProps {
  deviceId: number;
  iface: ParsedInterface;
  onClose: () => void;
  onApplied: () => void;
}

export default function PortEditPanel({ deviceId, iface, onClose, onApplied }: PortEditPanelProps) {
  const [description, setDescription] = useState(iface.description);
  const [enabled, setEnabled]         = useState(iface.enabled);
  const [mode, setMode]               = useState<'access' | 'trunk'>(
    iface.mode === 'trunk' ? 'trunk' : 'access'
  );
  const [accessVlan, setAccessVlan]   = useState<string>(String(iface.access_vlan ?? ''));
  const [trunkVlans, setTrunkVlans]   = useState<string>(
    iface.trunk_allowed_vlans.join(',')
  );
  const [psEnabled, setPsEnabled]     = useState(iface.port_security.enabled);
  const [psMax, setPsMax]             = useState<string>(
    String(iface.port_security.maximum ?? '')
  );
  const [psViolation, setPsViolation] = useState(iface.port_security.violation ?? 'restrict');

  const [diffOutput, setDiffOutput]   = useState<string | null>(null);
  const [previewDone, setPreviewDone] = useState(false);
  const [applySuccess, setApplySuccess] = useState(false);

  // Reset preview whenever the form changes
  useEffect(() => {
    setPreviewDone(false);
    setDiffOutput(null);
  }, [description, enabled, mode, accessVlan, trunkVlans, psEnabled, psMax, psViolation]);

  const portUpdate = usePortUpdate();

  function buildPayload(phase: 'check' | 'apply') {
    return {
      deviceId,
      payload: {
        interface: iface.name,
        description,
        mode,
        accessVlan:  mode === 'access' ? (parseInt(accessVlan, 10) || null) : null,
        trunkVlans:  mode === 'trunk'
          ? trunkVlans.split(',').map(s => parseInt(s.trim(), 10)).filter(n => !isNaN(n))
          : [],
        enabled,
        portSecurity: {
          enabled: psEnabled,
          maximum:   psEnabled ? (parseInt(psMax, 10) || undefined) : undefined,
          violation: psEnabled ? psViolation : undefined,
        },
        phase,
      },
    };
  }

  async function handlePreview() {
    const result = await portUpdate.mutateAsync(buildPayload('check'));
    setDiffOutput(result?.output ?? '(no diff output)');
    setPreviewDone(true);
  }

  async function handleApply() {
    await portUpdate.mutateAsync(buildPayload('apply'));
    setApplySuccess(true);
    setTimeout(() => { onApplied(); onClose(); }, 1500);
  }

  const isLoading = portUpdate.isPending;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={onClose} />

      {/* Panel */}
      <div className="relative w-full max-w-md bg-white shadow-2xl flex flex-col h-full overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-slate-50">
          <div>
            <h2 className="text-base font-semibold text-slate-800">{iface.name}</h2>
            <p className="text-xs text-slate-500 mt-0.5">Edit port configuration</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-200 transition-colors">
            <X className="w-4 h-4 text-slate-500" />
          </button>
        </div>

        {/* Form */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">

          {/* Description */}
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Description</label>
            <input
              type="text"
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="Port description"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* Admin State */}
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-slate-600">Admin State</p>
              <p className="text-xs text-slate-400">{enabled ? 'no shutdown' : 'shutdown'}</p>
            </div>
            <button
              onClick={() => setEnabled(v => !v)}
              className={`relative inline-flex h-6 w-11 rounded-full transition-colors ${
                enabled ? 'bg-green-500' : 'bg-slate-300'
              }`}
            >
              <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform mt-0.5 ${
                enabled ? 'translate-x-5' : 'translate-x-0.5'
              }`} />
            </button>
          </div>

          {/* Mode */}
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-2">Mode</label>
            <div className="flex gap-2">
              {(['access', 'trunk'] as const).map(m => (
                <button
                  key={m}
                  onClick={() => setMode(m)}
                  className={`flex-1 py-2 text-sm font-medium rounded-lg border transition-colors ${
                    mode === m
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-600 border-slate-300 hover:border-blue-400'
                  }`}
                >
                  {m.charAt(0).toUpperCase() + m.slice(1)}
                </button>
              ))}
            </div>
          </div>

          {/* VLAN (mode-dependent) */}
          {mode === 'access' && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Access VLAN</label>
              <input
                type="number"
                value={accessVlan}
                onChange={e => setAccessVlan(e.target.value)}
                min={1} max={4094}
                placeholder="e.g. 10"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          )}
          {mode === 'trunk' && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Allowed VLANs</label>
              <input
                type="text"
                value={trunkVlans}
                onChange={e => setTrunkVlans(e.target.value)}
                placeholder="e.g. 10,20-30,40"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <p className="text-xs text-slate-400 mt-1">Comma-separated, ranges supported (10-20)</p>
            </div>
          )}

          {/* Port Security */}
          <div className="border border-slate-200 rounded-lg p-3 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-600">Port Security</p>
              <button
                onClick={() => setPsEnabled(v => !v)}
                className={`relative inline-flex h-5 w-9 rounded-full transition-colors ${
                  psEnabled ? 'bg-blue-500' : 'bg-slate-300'
                }`}
              >
                <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform mt-0.5 ${
                  psEnabled ? 'translate-x-4' : 'translate-x-0.5'
                }`} />
              </button>
            </div>
            {psEnabled && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Max MAC addresses</label>
                  <input
                    type="number"
                    value={psMax}
                    onChange={e => setPsMax(e.target.value)}
                    min={1} max={132}
                    placeholder="1"
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Violation mode</label>
                  <select
                    value={psViolation}
                    onChange={e => setPsViolation(e.target.value)}
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="restrict">restrict</option>
                    <option value="protect">protect</option>
                    <option value="shutdown">shutdown</option>
                  </select>
                </div>
              </>
            )}
          </div>

          {/* Diff output */}
          {diffOutput !== null && (
            <div>
              <p className="text-xs font-medium text-slate-600 mb-1">Change Preview</p>
              <pre className="bg-slate-900 text-slate-100 text-xs p-3 rounded-lg overflow-x-auto max-h-56 whitespace-pre-wrap font-mono leading-5">
                {diffOutput || '(no changes detected)'}
              </pre>
            </div>
          )}

          {applySuccess && (
            <div className="flex items-center gap-2 text-green-700 bg-green-50 border border-green-200 rounded-lg px-3 py-2">
              <CheckCircle className="w-4 h-4 flex-shrink-0" />
              <span className="text-sm font-medium">Changes applied successfully</span>
            </div>
          )}

          {portUpdate.isError && (
            <div className="flex items-start gap-2 text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span className="text-sm">{(portUpdate.error as Error)?.message || 'Operation failed'}</span>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="px-5 py-4 border-t border-slate-200 bg-slate-50 flex gap-3">
          <button
            onClick={handlePreview}
            disabled={isLoading}
            className="flex-1 flex items-center justify-center gap-2 py-2 text-sm font-medium border border-blue-600 text-blue-600 rounded-lg hover:bg-blue-50 disabled:opacity-50 transition-colors"
          >
            {isLoading && !previewDone ? <Loader2 className="w-4 h-4 animate-spin" /> : <Eye className="w-4 h-4" />}
            Preview
          </button>
          <button
            onClick={handleApply}
            disabled={isLoading || !previewDone}
            className="flex-1 flex items-center justify-center gap-2 py-2 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-40 transition-colors"
          >
            {isLoading && previewDone ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            Apply
          </button>
        </div>
      </div>
    </div>
  );
}
