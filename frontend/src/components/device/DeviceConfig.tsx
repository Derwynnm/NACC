/**
 * DeviceConfig — Configuration push form for a Cisco IOS device.
 *
 * Lets the user configure interface settings (description, admin state),
 * Layer 2/3 mode (access/trunk/routed), STP (portfast, BPDU guard, root guard),
 * and port security. A live config preview panel shows the exact IOS commands
 * that will be applied. Pressing "Apply" dispatches an Ansible ios_config job
 * via POST /api/automation/config-push.
 *
 * Each configurable field has a "no" toggle button. When active, the field
 * emits a negation command (e.g. "no description") instead of a set command.
 * Negated lines appear red in the config preview.
 */
import { useState, useMemo } from 'react';
import {
  Settings, Terminal, AlertTriangle, CheckCircle,
  XCircle, Loader2, ChevronDown,
} from 'lucide-react';
import { useConfigPush, useJob } from '../../api/client';

interface DeviceConfigProps {
  deviceId: number;
  deviceIp: string;
  deviceName: string;
}

// ─── Form state ──────────────────────────────────────────────────────────────

interface ConfigForm {
  interfaceName: string;
  description: string;
  adminState: 'unchanged' | 'up' | 'down';
  mode: 'unchanged' | 'access' | 'trunk' | 'routed';
  accessVlan: string;
  trunkAllowedVlans: string;
  trunkNativeVlan: string;
  ipAddress: string;
  subnetMask: string;
  portfast: 'unchanged' | 'enabled' | 'trunk' | 'disabled';
  bpduGuard: 'unchanged' | 'enabled' | 'disabled';
  rootGuard: 'unchanged' | 'enabled' | 'disabled';
  portSecurityEnabled: boolean;
  portSecurityMaxMac: string;
  portSecurityViolation: 'protect' | 'restrict' | 'shutdown';
  portSecuritySticky: boolean;
  saveConfig: boolean;
  // Negation flags — emit "no <cmd>" instead of setting a value
  negateDescription: boolean;
  negateAccessVlan: boolean;
  negateAllowedVlans: boolean;
  negateNativeVlan: boolean;
  negateIpAddress: boolean;
  negatePortSecurity: boolean;
}

const DEFAULT_FORM: ConfigForm = {
  interfaceName: '',
  description: '',
  adminState: 'unchanged',
  mode: 'unchanged',
  accessVlan: '',
  trunkAllowedVlans: '',
  trunkNativeVlan: '',
  ipAddress: '',
  subnetMask: '',
  portfast: 'unchanged',
  bpduGuard: 'unchanged',
  rootGuard: 'unchanged',
  portSecurityEnabled: false,
  portSecurityMaxMac: '',
  portSecurityViolation: 'shutdown',
  portSecuritySticky: false,
  saveConfig: false,
  negateDescription: false,
  negateAccessVlan: false,
  negateAllowedVlans: false,
  negateNativeVlan: false,
  negateIpAddress: false,
  negatePortSecurity: false,
};

// ─── Config line generator ────────────────────────────────────────────────────

function generateConfigLines(form: ConfigForm): string[] {
  const lines: string[] = [];

  if (form.negateDescription) {
    lines.push('no description');
  } else if (form.description.trim()) {
    lines.push(`description ${form.description.trim()}`);
  }

  if (form.adminState === 'up')   lines.push('no shutdown');
  if (form.adminState === 'down') lines.push('shutdown');

  if (form.mode === 'routed') {
    lines.push('no switchport');
    if (form.negateIpAddress) {
      lines.push('no ip address');
    } else if (form.ipAddress.trim() && form.subnetMask.trim()) {
      lines.push(`ip address ${form.ipAddress.trim()} ${form.subnetMask.trim()}`);
    }
  } else if (form.mode === 'access') {
    lines.push('switchport mode access');
    if (form.negateAccessVlan) {
      lines.push('no switchport access vlan');
    } else if (form.accessVlan.trim()) {
      lines.push(`switchport access vlan ${form.accessVlan.trim()}`);
    }
  } else if (form.mode === 'trunk') {
    lines.push('switchport mode trunk');
    if (form.negateAllowedVlans) {
      lines.push('no switchport trunk allowed vlan');
    } else if (form.trunkAllowedVlans.trim()) {
      lines.push(`switchport trunk allowed vlan ${form.trunkAllowedVlans.trim()}`);
    }
    if (form.negateNativeVlan) {
      lines.push('no switchport trunk native vlan');
    } else if (form.trunkNativeVlan.trim()) {
      lines.push(`switchport trunk native vlan ${form.trunkNativeVlan.trim()}`);
    }
  }

  if (form.portfast === 'enabled')  lines.push('spanning-tree portfast');
  if (form.portfast === 'trunk')    lines.push('spanning-tree portfast trunk');
  if (form.portfast === 'disabled') lines.push('spanning-tree portfast disable');

  if (form.bpduGuard === 'enabled')  lines.push('spanning-tree bpduguard enable');
  if (form.bpduGuard === 'disabled') lines.push('spanning-tree bpduguard disable');

  if (form.rootGuard === 'enabled')  lines.push('spanning-tree guard root');
  if (form.rootGuard === 'disabled') lines.push('no spanning-tree guard root');

  if (form.negatePortSecurity) {
    lines.push('no switchport port-security');
  } else if (form.portSecurityEnabled) {
    lines.push('switchport port-security');
    if (form.portSecurityMaxMac.trim()) {
      lines.push(`switchport port-security maximum ${form.portSecurityMaxMac.trim()}`);
    }
    lines.push(`switchport port-security violation ${form.portSecurityViolation}`);
    if (form.portSecuritySticky) {
      lines.push('switchport port-security mac-address sticky');
    }
  }

  return lines;
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function SectionHeader({ title }: { title: string }) {
  return (
    <div className="flex items-center gap-2 mb-3">
      <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">{title}</span>
      <div className="flex-1 h-px bg-slate-200" />
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-medium text-slate-600 mb-1">{label}</label>
      {children}
    </div>
  );
}

/** Small "no" toggle button shown alongside negatable fields. Turns red when active. */
function NoButton({ active, onToggle, title }: { active: boolean; onToggle: () => void; title?: string }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      title={title}
      className={`px-2.5 py-1.5 text-xs rounded border font-mono font-semibold transition-colors flex-shrink-0 ${
        active
          ? 'bg-red-100 border-red-300 text-red-700 hover:bg-red-200'
          : 'bg-slate-100 border-slate-200 text-slate-500 hover:bg-slate-200'
      }`}
    >
      no
    </button>
  );
}

const inputCls = 'w-full text-sm border border-slate-300 rounded-md px-3 py-1.5 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent';
const selectCls = `${inputCls} pr-8 appearance-none`;

function SelectWrapper({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative">
      {children}
      <ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function DeviceConfig({ deviceId, deviceName }: DeviceConfigProps) {
  const [form, setForm] = useState<ConfigForm>(DEFAULT_FORM);
  const [jobId, setJobId] = useState<string | null>(null);

  const configPush = useConfigPush();
  const { data: job } = useJob(jobId ?? '');

  const configLines = useMemo(() => generateConfigLines(form), [form]);
  const parentCmd = form.interfaceName.trim()
    ? `interface ${form.interfaceName.trim()}`
    : '';

  const canApply = parentCmd.length > 0 && configLines.length > 0;
  const isRunning = job?.status === 'running' || configPush.isPending;

  function set<K extends keyof ConfigForm>(key: K, value: ConfigForm[K]) {
    setForm(prev => ({ ...prev, [key]: value }));
  }

  async function handleApply() {
    if (!canApply) return;
    const result = await configPush.mutateAsync({
      deviceId,
      configLines,
      parentCmd,
      saveConfig: form.saveConfig,
    });
    setJobId(result?.id ?? null);
  }

  const jobDone = job?.status === 'success' || job?.status === 'failed';

  return (
    <div className="card">
      {/* Header */}
      <div className="card-header">
        <div className="p-2 bg-orange-100 rounded-lg">
          <Settings className="w-5 h-5 text-orange-600" />
        </div>
        <div className="flex-1">
          <h3 className="font-semibold text-slate-800">Configuration Push</h3>
          <p className="text-xs text-slate-500">Generate and apply Cisco IOS interface config — toggle <span className="font-mono bg-slate-100 px-1 rounded">no</span> to remove a setting</p>
        </div>
      </div>

      <div className="p-5 space-y-6">
        {/* Interface Name */}
        <Field label="Interface">
          <input
            type="text"
            value={form.interfaceName}
            onChange={e => set('interfaceName', e.target.value)}
            placeholder="e.g. GigabitEthernet1/0/1"
            className={inputCls}
          />
        </Field>

        {/* ── Interface Settings ──────────────────────────────── */}
        <div>
          <SectionHeader title="Interface Settings" />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <Field label="Description">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={form.description}
                  onChange={e => set('description', e.target.value)}
                  disabled={form.negateDescription}
                  placeholder="e.g. Uplink to Core"
                  className={`${inputCls} ${form.negateDescription ? 'opacity-40' : ''}`}
                />
                <NoButton
                  active={form.negateDescription}
                  onToggle={() => set('negateDescription', !form.negateDescription)}
                  title="Send 'no description' to remove the description"
                />
              </div>
            </Field>
            <Field label="Admin State">
              <div className="flex gap-3 mt-1">
                {(['unchanged', 'up', 'down'] as const).map(s => (
                  <label key={s} className="flex items-center gap-1.5 text-sm cursor-pointer select-none">
                    <input
                      type="radio"
                      name="adminState"
                      value={s}
                      checked={form.adminState === s}
                      onChange={() => set('adminState', s)}
                      className="accent-blue-600"
                    />
                    <span className="capitalize text-slate-700">{s === 'up' ? 'No Shut' : s === 'down' ? 'Shut' : 'Unchanged'}</span>
                  </label>
                ))}
              </div>
            </Field>
          </div>
        </div>

        {/* ── Layer 2 / 3 ────────────────────────────────────── */}
        <div>
          <SectionHeader title="Layer 2 / 3" />
          <div className="space-y-3">
            <Field label="Mode">
              <SelectWrapper>
                <select value={form.mode} onChange={e => set('mode', e.target.value as ConfigForm['mode'])} className={selectCls}>
                  <option value="unchanged">Unchanged</option>
                  <option value="access">Access</option>
                  <option value="trunk">Trunk</option>
                  <option value="routed">Routed (no switchport)</option>
                </select>
              </SelectWrapper>
            </Field>

            {form.mode === 'access' && (
              <Field label="Access VLAN">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={form.accessVlan}
                    onChange={e => set('accessVlan', e.target.value)}
                    disabled={form.negateAccessVlan}
                    placeholder="e.g. 100"
                    className={`${inputCls} ${form.negateAccessVlan ? 'opacity-40' : ''}`}
                  />
                  <NoButton
                    active={form.negateAccessVlan}
                    onToggle={() => set('negateAccessVlan', !form.negateAccessVlan)}
                    title="Send 'no switchport access vlan' to reset to default VLAN"
                  />
                </div>
              </Field>
            )}

            {form.mode === 'trunk' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <Field label="Allowed VLANs">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={form.trunkAllowedVlans}
                      onChange={e => set('trunkAllowedVlans', e.target.value)}
                      disabled={form.negateAllowedVlans}
                      placeholder="e.g. 10,20,100-200"
                      className={`${inputCls} ${form.negateAllowedVlans ? 'opacity-40' : ''}`}
                    />
                    <NoButton
                      active={form.negateAllowedVlans}
                      onToggle={() => set('negateAllowedVlans', !form.negateAllowedVlans)}
                      title="Send 'no switchport trunk allowed vlan' to allow all VLANs"
                    />
                  </div>
                </Field>
                <Field label="Native VLAN">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={form.trunkNativeVlan}
                      onChange={e => set('trunkNativeVlan', e.target.value)}
                      disabled={form.negateNativeVlan}
                      placeholder="e.g. 1"
                      className={`${inputCls} ${form.negateNativeVlan ? 'opacity-40' : ''}`}
                    />
                    <NoButton
                      active={form.negateNativeVlan}
                      onToggle={() => set('negateNativeVlan', !form.negateNativeVlan)}
                      title="Send 'no switchport trunk native vlan' to reset to VLAN 1"
                    />
                  </div>
                </Field>
              </div>
            )}

            {form.mode === 'routed' && (
              <Field label="IP Address / Subnet Mask">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={form.ipAddress}
                    onChange={e => set('ipAddress', e.target.value)}
                    disabled={form.negateIpAddress}
                    placeholder="e.g. 10.0.0.1"
                    className={`${inputCls} ${form.negateIpAddress ? 'opacity-40' : ''}`}
                  />
                  <input
                    type="text"
                    value={form.subnetMask}
                    onChange={e => set('subnetMask', e.target.value)}
                    disabled={form.negateIpAddress}
                    placeholder="e.g. 255.255.255.0"
                    className={`${inputCls} ${form.negateIpAddress ? 'opacity-40' : ''}`}
                  />
                  <NoButton
                    active={form.negateIpAddress}
                    onToggle={() => set('negateIpAddress', !form.negateIpAddress)}
                    title="Send 'no ip address' to remove the IP address"
                  />
                </div>
              </Field>
            )}
          </div>
        </div>

        {/* ── STP ─────────────────────────────────────────────── */}
        <div>
          <SectionHeader title="Spanning Tree (STP)" />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <Field label="PortFast">
              <SelectWrapper>
                <select value={form.portfast} onChange={e => set('portfast', e.target.value as ConfigForm['portfast'])} className={selectCls}>
                  <option value="unchanged">Unchanged</option>
                  <option value="enabled">Enabled</option>
                  <option value="trunk">Enabled (Trunk)</option>
                  <option value="disabled">Disabled</option>
                </select>
              </SelectWrapper>
            </Field>
            <Field label="BPDU Guard">
              <SelectWrapper>
                <select value={form.bpduGuard} onChange={e => set('bpduGuard', e.target.value as ConfigForm['bpduGuard'])} className={selectCls}>
                  <option value="unchanged">Unchanged</option>
                  <option value="enabled">Enabled</option>
                  <option value="disabled">Disabled</option>
                </select>
              </SelectWrapper>
            </Field>
            <Field label="Root Guard">
              <SelectWrapper>
                <select value={form.rootGuard} onChange={e => set('rootGuard', e.target.value as ConfigForm['rootGuard'])} className={selectCls}>
                  <option value="unchanged">Unchanged</option>
                  <option value="enabled">Enabled</option>
                  <option value="disabled">Disabled</option>
                </select>
              </SelectWrapper>
            </Field>
          </div>
        </div>

        {/* ── Port Security ────────────────────────────────────── */}
        <div>
          <SectionHeader title="Port Security" />
          <div className="flex items-center gap-4 mb-3">
            <label className="flex items-center gap-2 text-sm cursor-pointer select-none">
              <input
                type="checkbox"
                checked={form.portSecurityEnabled && !form.negatePortSecurity}
                disabled={form.negatePortSecurity}
                onChange={e => set('portSecurityEnabled', e.target.checked)}
                className="w-4 h-4 accent-blue-600"
              />
              <span className={`text-slate-700 font-medium ${form.negatePortSecurity ? 'opacity-40' : ''}`}>Enable port security</span>
            </label>
            <NoButton
              active={form.negatePortSecurity}
              onToggle={() => {
                const next = !form.negatePortSecurity;
                setForm(prev => ({ ...prev, negatePortSecurity: next, portSecurityEnabled: next ? false : prev.portSecurityEnabled }));
              }}
              title="Send 'no switchport port-security' to remove all port security"
            />
          </div>

          {form.portSecurityEnabled && !form.negatePortSecurity && (
            <div className="pl-6 space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <Field label="Maximum MACs">
                  <input
                    type="number"
                    min="1"
                    max="8192"
                    value={form.portSecurityMaxMac}
                    onChange={e => set('portSecurityMaxMac', e.target.value)}
                    placeholder="e.g. 1"
                    className={inputCls}
                  />
                </Field>
                <Field label="Violation Mode">
                  <SelectWrapper>
                    <select value={form.portSecurityViolation} onChange={e => set('portSecurityViolation', e.target.value as ConfigForm['portSecurityViolation'])} className={selectCls}>
                      <option value="shutdown">Shutdown (default)</option>
                      <option value="restrict">Restrict</option>
                      <option value="protect">Protect</option>
                    </select>
                  </SelectWrapper>
                </Field>
              </div>
              <label className="flex items-center gap-2 text-sm cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={form.portSecuritySticky}
                  onChange={e => set('portSecuritySticky', e.target.checked)}
                  className="w-4 h-4 accent-blue-600"
                />
                <span className="text-slate-700">Sticky MAC learning</span>
              </label>
            </div>
          )}
        </div>

        {/* ── Config Preview ───────────────────────────────────── */}
        <div>
          <SectionHeader title="Generated Config Preview" />
          <div className="bg-slate-900 rounded-lg p-4 font-mono text-sm overflow-x-auto">
            {!parentCmd ? (
              <p className="text-slate-500 italic">Enter an interface name to generate a preview.</p>
            ) : configLines.length === 0 ? (
              <p className="text-slate-500 italic">No changes configured — adjust the settings above.</p>
            ) : (
              <pre className="text-slate-100 whitespace-pre leading-relaxed">
                <span className="text-blue-400">{parentCmd}</span>
                {'\n'}
                {configLines.map((line, i) => (
                  <span key={i} className={line.startsWith('no ') ? 'text-red-400' : 'text-green-300'}>
                    {'  '}{line}{'\n'}
                  </span>
                ))}
                {form.saveConfig && (
                  <span className="text-yellow-400">{'end\nwrite memory\n'}</span>
                )}
              </pre>
            )}
          </div>
        </div>

        {/* ── Footer ──────────────────────────────────────────── */}
        <div className="border-t border-slate-100 pt-4 space-y-3">
          {/* Save config checkbox */}
          <label className="flex items-center gap-2 text-sm cursor-pointer select-none">
            <input
              type="checkbox"
              checked={form.saveConfig}
              onChange={e => set('saveConfig', e.target.checked)}
              className="w-4 h-4 accent-blue-600"
            />
            <span className="text-slate-700 font-medium">Save configuration after apply</span>
            <span className="text-slate-400 text-xs">(write memory)</span>
          </label>

          {/* Job result banner */}
          {jobDone && job && (
            <div className={`flex items-start gap-2 rounded-lg p-3 text-sm ${
              job.status === 'success'
                ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                : 'bg-red-50 border border-red-200 text-red-800'
            }`}>
              {job.status === 'success'
                ? <CheckCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                : <XCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />}
              <div className="min-w-0 flex-1">
                <p className="font-medium">{job.status === 'success' ? 'Configuration applied successfully' : 'Configuration push failed'}</p>
                {job.status === 'failed' && job.output && (
                  <pre className="text-xs mt-2 whitespace-pre-wrap break-all opacity-90 max-h-48 overflow-y-auto font-mono">
                    {job.output}
                  </pre>
                )}
                {job.status === 'failed' && !job.output && job.error && (
                  <p className="text-xs mt-0.5 opacity-80">{job.error}</p>
                )}
              </div>
            </div>
          )}

          {/* Warning + Apply button row */}
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-1.5 text-xs text-amber-600">
              <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
              <span>Changes will be pushed directly to <strong>{deviceName}</strong></span>
            </div>
            <button
              onClick={handleApply}
              disabled={!canApply || isRunning}
              className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {isRunning ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Applying…
                </>
              ) : (
                <>
                  <Terminal className="w-4 h-4" />
                  Apply Config
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
