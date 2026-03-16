/**
 * GroupConfigView — Configuration push for a site or school category.
 *
 * Shown when a site or category is selected in SiteTree (instead of the dashboard).
 * Displays a device list with checkboxes, then the same DeviceConfig form below.
 * "Apply" pushes to all checked devices in parallel via POST /api/automation/config-push-bulk.
 *
 * mode="site"     — shows devices at a specific facility (by facilityId)
 * mode="category" — shows all devices across all sites in a school category
 *                   (same categorization logic as SiteTree)
 */
import { useState, useMemo } from 'react';
import {
  Building2, GraduationCap, BookOpen, School, Server,
  CheckSquare, Square, Terminal, Loader2, CheckCircle, XCircle, AlertTriangle,
} from 'lucide-react';
import { useSites, useDevices, useSWBulkHealth, useConfigPushBulk, useJob } from '../../api/client';
import StatusIndicator from '../navigation/StatusIndicator';
import InterfacePicker from '../device/InterfacePicker';
import type { DeviceNode, AutomationJob } from '../../types';
import { generateConfigLines } from '../device/configUtils';
import type { ConfigForm } from '../device/configUtils';

interface GroupConfigViewProps {
  mode: 'site' | 'category';
  id: string; // facilityId or category name
}

// ─── Category helpers (mirrors SiteTree logic) ─────────────────────────────────

function categorizeSite(name: string, tenant?: string): string {
  if (tenant) {
    const t = tenant.toLowerCase();
    if (t === 'elementary')     return 'Elementary Schools';
    if (t === 'middle school')  return 'Middle Schools';
    if (t === 'junior high')    return 'Middle Schools';
    if (t === 'high school')    return 'High Schools';
    if (t === 'administration') return 'Administration';
  }
  const n = name.toLowerCase();
  if (n.includes('junior high'))                                     return 'Middle Schools';
  if (n.includes('high school') || / hs$/.test(n))                  return 'High Schools';
  if (n.includes('middle'))                                          return 'Middle Schools';
  if (n.includes('elementary') || n.includes('pre-k') || n.includes('kindergart')) return 'Elementary Schools';
  return 'Administration';
}

const CATEGORY_ICONS: Record<string, React.ReactNode> = {
  'High Schools':       <GraduationCap className="w-5 h-5" />,
  'Middle Schools':     <BookOpen      className="w-5 h-5" />,
  'Elementary Schools': <School        className="w-5 h-5" />,
  'Administration':     <Building2     className="w-5 h-5" />,
};

// ─── Default form state (duplicated from DeviceConfig to avoid circular dep) ──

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

// ─── Helpers ───────────────────────────────────────────────────────────────────

const inputCls  = 'w-full text-sm border border-slate-300 rounded-md px-3 py-1.5 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent';
const selectCls = `${inputCls} pr-8 appearance-none`;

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

function NoButton({ active, onToggle, title }: { active: boolean; onToggle: () => void; title?: string }) {
  return (
    <button
      type="button" onClick={onToggle} title={title}
      className={`px-2.5 py-1.5 text-xs rounded border font-mono font-semibold transition-colors flex-shrink-0 ${
        active ? 'bg-red-100 border-red-300 text-red-700 hover:bg-red-200' : 'bg-slate-100 border-slate-200 text-slate-500 hover:bg-slate-200'
      }`}
    >no</button>
  );
}

function SelectWrapper({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative">
      {children}
      <svg className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" viewBox="0 0 20 20" fill="currentColor">
        <path fillRule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd" />
      </svg>
    </div>
  );
}

// ─── Per-device job status row ──────────────────────────────────────────────────

function JobRow({ deviceName, job }: { deviceName: string; job?: AutomationJob }) {
  const { data: polled } = useJob(job?.id ?? '');
  const current = polled ?? job;
  if (!current) return null;
  return (
    <div className="flex items-center justify-between py-2 px-3 rounded-lg bg-slate-50 border border-slate-100 text-sm">
      <div className="flex items-center gap-2">
        {current.status === 'running' && <Loader2 className="w-4 h-4 text-blue-500 animate-spin flex-shrink-0" />}
        {current.status === 'success' && <CheckCircle className="w-4 h-4 text-emerald-500 flex-shrink-0" />}
        {current.status === 'failed'  && <XCircle className="w-4 h-4 text-red-500 flex-shrink-0" />}
        {current.status === 'pending' && <Loader2 className="w-4 h-4 text-slate-400 animate-spin flex-shrink-0" />}
        <span className="text-slate-700 font-medium">{deviceName}</span>
        <span className="text-slate-500 text-xs font-mono">{current.deviceIp}</span>
      </div>
      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
        current.status === 'success' ? 'bg-emerald-100 text-emerald-700' :
        current.status === 'failed'  ? 'bg-red-100 text-red-700' :
        current.status === 'running' ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-600'
      }`}>{current.status}</span>
    </div>
  );
}

// ─── Main component ────────────────────────────────────────────────────────────

export default function GroupConfigView({ mode, id }: GroupConfigViewProps) {
  const { data: allSites }   = useSites();
  const { data: allDevices } = useDevices(mode === 'site' ? id : undefined);
  const { data: bulkHealth } = useSWBulkHealth();

  const [checkedIds, setCheckedIds] = useState<Set<number>>(new Set());
  const [form, setForm]             = useState<ConfigForm>(DEFAULT_FORM);
  const [showPicker, setShowPicker] = useState(false);
  const [submittedJobs, setSubmittedJobs] = useState<{ deviceId: number; deviceName: string; job: AutomationJob }[]>([]);

  const configPushBulk = useConfigPushBulk();

  // Resolve the devices for this view
  const devices: DeviceNode[] = useMemo(() => {
    if (!allDevices) return [];
    if (mode === 'site') return allDevices;
    // Category mode — filter all devices by sites in this category
    if (!allSites) return allDevices;
    const sitesInCategory = new Set(
      allSites.filter(s => categorizeSite(s.name, s.tenant) === id).map(s => s.facilityId)
    );
    return allDevices.filter(d => sitesInCategory.has(d.facilityId));
  }, [allDevices, allSites, mode, id]);

  // Title and icon
  const title = mode === 'site'
    ? (allSites?.find(s => s.facilityId === id)?.name ?? id)
    : id;
  const icon = mode === 'site'
    ? <Building2 className="w-5 h-5 text-blue-500" />
    : (CATEGORY_ICONS[id] ?? <Building2 className="w-5 h-5 text-slate-500" />);

  // Status summary
  const statusCounts = devices.reduce<Record<string, number>>((acc, d) => {
    const sw   = d.ip && bulkHealth?.[d.ip];
    const stat = sw ? (sw.status === 'up' ? 'healthy' : sw.status === 'down' ? 'critical' : sw.status === 'warning' ? 'warning' : 'unknown') : d.status;
    acc[stat] = (acc[stat] ?? 0) + 1;
    return acc;
  }, {});

  function toggleDevice(id: number) {
    setCheckedIds(prev => {
      const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n;
    });
  }

  function selectAll()   { setCheckedIds(new Set(devices.map(d => d.id))); }
  function deselectAll() { setCheckedIds(new Set()); }

  function set<K extends keyof ConfigForm>(key: K, value: ConfigForm[K]) {
    setForm(prev => ({ ...prev, [key]: value }));
  }

  const configLines = useMemo(() => generateConfigLines(form), [form]);
  const parentCmd   = form.interfaceName.trim() ? `interface ${form.interfaceName.trim()}` : '';
  const canApply    = checkedIds.size > 0 && parentCmd.length > 0 && configLines.length > 0;
  const isRunning   = configPushBulk.isPending;

  // Reference device for the interface picker (first checked, or first device)
  const referenceDeviceId = checkedIds.size > 0
    ? devices.find(d => checkedIds.has(d.id))?.id ?? null
    : devices[0]?.id ?? null;

  async function handleApply() {
    if (!canApply) return;
    const result = await configPushBulk.mutateAsync({
      deviceIds: [...checkedIds],
      configLines,
      parentCmd,
      saveConfig: form.saveConfig,
    });
    if (result?.jobs) {
      const jobEntries = result.jobs.map(job => ({
        deviceId: Number(job.deviceId),
        deviceName: job.deviceName ?? devices.find(d => String(d.id) === job.deviceId)?.name ?? job.deviceId,
        job,
      }));
      setSubmittedJobs(jobEntries);
    }
  }

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="bg-white rounded-lg shadow-sm border border-slate-200 overflow-hidden">
        <div className="h-1.5 w-full" style={{ background: 'linear-gradient(to right, #1d4ed8, #0ea5e9)' }} />
        <div className="p-6">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-blue-50 rounded-xl border border-blue-100">{icon}</div>
            <div className="flex-1">
              <h2 className="text-2xl font-bold text-slate-800">{title}</h2>
              <p className="text-slate-500 text-sm mt-0.5">
                {devices.length} device{devices.length !== 1 ? 's' : ''}
                {statusCounts.healthy  ? ` · ${statusCounts.healthy} healthy`  : ''}
                {statusCounts.warning  ? ` · ${statusCounts.warning} warning`  : ''}
                {statusCounts.critical ? ` · ${statusCounts.critical} critical` : ''}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Device selection */}
      <div className="bg-white rounded-lg shadow-sm border border-slate-200">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="font-semibold text-slate-800 text-sm">Select Devices</h3>
          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-500">{checkedIds.size} / {devices.length} selected</span>
            <button onClick={selectAll}   className="text-xs text-blue-600 hover:underline">All</button>
            <button onClick={deselectAll} className="text-xs text-slate-500 hover:underline">None</button>
          </div>
        </div>
        <div className="divide-y divide-slate-50 max-h-64 overflow-y-auto">
          {devices.map(device => {
            const sw   = device.ip && bulkHealth?.[device.ip];
            const stat = sw ? (sw.status === 'up' ? 'healthy' : sw.status === 'down' ? 'critical' : sw.status === 'warning' ? 'warning' : 'unknown') : device.status;
            const isChecked = checkedIds.has(device.id);
            return (
              <label key={device.id} className={`flex items-center gap-3 px-5 py-3 cursor-pointer hover:bg-slate-50 transition-colors ${isChecked ? 'bg-blue-50' : ''}`}>
                <div
                  onClick={() => toggleDevice(device.id)}
                  className={`flex-shrink-0 ${isChecked ? 'text-blue-600' : 'text-slate-400'}`}
                >
                  {isChecked ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
                </div>
                <Server className="w-4 h-4 text-slate-400 flex-shrink-0" />
                <span className="font-medium text-slate-700 text-sm flex-1">{device.name}</span>
                <span className="text-xs text-slate-400 font-mono">{device.ip}</span>
                {mode === 'category' && <span className="text-xs text-slate-400 hidden sm:block">{device.siteName}</span>}
                <StatusIndicator status={stat as any} size="sm" />
              </label>
            );
          })}
          {devices.length === 0 && (
            <p className="text-center py-8 text-slate-400 text-sm">No devices found</p>
          )}
        </div>
      </div>

      {/* Config form */}
      <div className="card">
        <div className="card-header">
          <div className="p-2 bg-orange-100 rounded-lg">
            <Terminal className="w-5 h-5 text-orange-600" />
          </div>
          <div className="flex-1">
            <h3 className="font-semibold text-slate-800">Configuration Push</h3>
            <p className="text-xs text-slate-500">
              {checkedIds.size > 0
                ? `Will push to ${checkedIds.size} device${checkedIds.size !== 1 ? 's' : ''}`
                : 'Select devices above, then configure below'}
            </p>
          </div>
        </div>
        <div className="p-5 space-y-6">
          {/* Interface with picker */}
          <Field label="Interface">
            <div className="flex gap-2">
              <input
                type="text"
                value={form.interfaceName}
                onChange={e => set('interfaceName', e.target.value)}
                placeholder="e.g. GigabitEthernet1/0/1"
                className={inputCls}
              />
              <button
                type="button"
                onClick={() => setShowPicker(true)}
                disabled={!referenceDeviceId}
                className="px-3 py-1.5 text-xs bg-slate-100 border border-slate-300 rounded-md text-slate-600 hover:bg-slate-200 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                title={referenceDeviceId ? 'Browse interfaces from first selected device' : 'Select a device first'}
              >
                Browse…
              </button>
            </div>
          </Field>

          {/* Interface Settings */}
          <div>
            <SectionHeader title="Interface Settings" />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <Field label="Description">
                <div className="flex gap-2">
                  <input type="text" value={form.description} onChange={e => set('description', e.target.value)}
                    disabled={form.negateDescription} placeholder="e.g. Uplink to Core"
                    className={`${inputCls} ${form.negateDescription ? 'opacity-40' : ''}`} />
                  <NoButton active={form.negateDescription} onToggle={() => set('negateDescription', !form.negateDescription)} title="no description" />
                </div>
              </Field>
              <Field label="Admin State">
                <div className="flex gap-3 mt-1">
                  {(['unchanged', 'up', 'down'] as const).map(s => (
                    <label key={s} className="flex items-center gap-1.5 text-sm cursor-pointer select-none">
                      <input type="radio" name="bulk-adminState" value={s} checked={form.adminState === s}
                        onChange={() => set('adminState', s)} className="accent-blue-600" />
                      <span className="capitalize text-slate-700">{s === 'up' ? 'No Shut' : s === 'down' ? 'Shut' : 'Unchanged'}</span>
                    </label>
                  ))}
                </div>
              </Field>
            </div>
          </div>

          {/* Layer 2/3 */}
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
                    <input type="text" value={form.accessVlan} onChange={e => set('accessVlan', e.target.value)}
                      disabled={form.negateAccessVlan} placeholder="e.g. 100"
                      className={`${inputCls} ${form.negateAccessVlan ? 'opacity-40' : ''}`} />
                    <NoButton active={form.negateAccessVlan} onToggle={() => set('negateAccessVlan', !form.negateAccessVlan)} title="no switchport access vlan" />
                  </div>
                </Field>
              )}
              {form.mode === 'trunk' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <Field label="Allowed VLANs">
                    <div className="flex gap-2">
                      <input type="text" value={form.trunkAllowedVlans} onChange={e => set('trunkAllowedVlans', e.target.value)}
                        disabled={form.negateAllowedVlans} placeholder="e.g. 10,20,100-200"
                        className={`${inputCls} ${form.negateAllowedVlans ? 'opacity-40' : ''}`} />
                      <NoButton active={form.negateAllowedVlans} onToggle={() => set('negateAllowedVlans', !form.negateAllowedVlans)} title="no switchport trunk allowed vlan" />
                    </div>
                  </Field>
                  <Field label="Native VLAN">
                    <div className="flex gap-2">
                      <input type="text" value={form.trunkNativeVlan} onChange={e => set('trunkNativeVlan', e.target.value)}
                        disabled={form.negateNativeVlan} placeholder="e.g. 1"
                        className={`${inputCls} ${form.negateNativeVlan ? 'opacity-40' : ''}`} />
                      <NoButton active={form.negateNativeVlan} onToggle={() => set('negateNativeVlan', !form.negateNativeVlan)} title="no switchport trunk native vlan" />
                    </div>
                  </Field>
                </div>
              )}
              {form.mode === 'routed' && (
                <Field label="IP Address / Subnet Mask">
                  <div className="flex gap-2">
                    <input type="text" value={form.ipAddress} onChange={e => set('ipAddress', e.target.value)}
                      disabled={form.negateIpAddress} placeholder="e.g. 10.0.0.1"
                      className={`${inputCls} ${form.negateIpAddress ? 'opacity-40' : ''}`} />
                    <input type="text" value={form.subnetMask} onChange={e => set('subnetMask', e.target.value)}
                      disabled={form.negateIpAddress} placeholder="255.255.255.0"
                      className={`${inputCls} ${form.negateIpAddress ? 'opacity-40' : ''}`} />
                    <NoButton active={form.negateIpAddress} onToggle={() => set('negateIpAddress', !form.negateIpAddress)} title="no ip address" />
                  </div>
                </Field>
              )}
            </div>
          </div>

          {/* STP */}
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

          {/* Port Security */}
          <div>
            <SectionHeader title="Port Security" />
            <div className="flex items-center gap-4 mb-3">
              <label className="flex items-center gap-2 text-sm cursor-pointer select-none">
                <input type="checkbox" checked={form.portSecurityEnabled && !form.negatePortSecurity}
                  disabled={form.negatePortSecurity} onChange={e => set('portSecurityEnabled', e.target.checked)}
                  className="w-4 h-4 accent-blue-600" />
                <span className={`text-slate-700 font-medium ${form.negatePortSecurity ? 'opacity-40' : ''}`}>Enable port security</span>
              </label>
              <NoButton active={form.negatePortSecurity}
                onToggle={() => { const n = !form.negatePortSecurity; setForm(p => ({ ...p, negatePortSecurity: n, portSecurityEnabled: n ? false : p.portSecurityEnabled })); }}
                title="no switchport port-security" />
            </div>
            {form.portSecurityEnabled && !form.negatePortSecurity && (
              <div className="pl-6 space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <Field label="Maximum MACs">
                    <input type="number" min="1" max="8192" value={form.portSecurityMaxMac}
                      onChange={e => set('portSecurityMaxMac', e.target.value)} placeholder="e.g. 1" className={inputCls} />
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
                  <input type="checkbox" checked={form.portSecuritySticky} onChange={e => set('portSecuritySticky', e.target.checked)} className="w-4 h-4 accent-blue-600" />
                  <span className="text-slate-700">Sticky MAC learning</span>
                </label>
              </div>
            )}
          </div>

          {/* Config preview */}
          <div>
            <SectionHeader title="Generated Config Preview" />
            <div className="bg-slate-900 rounded-lg p-4 font-mono text-sm overflow-x-auto">
              {!parentCmd ? (
                <p className="text-slate-500 italic">Enter an interface name to generate a preview.</p>
              ) : configLines.length === 0 ? (
                <p className="text-slate-500 italic">No changes configured.</p>
              ) : (
                <pre className="text-slate-100 whitespace-pre leading-relaxed">
                  <span className="text-blue-400">{parentCmd}</span>{'\n'}
                  {configLines.map((line, i) => (
                    <span key={i} className={line.startsWith('no ') ? 'text-red-400' : 'text-green-300'}>{'  '}{line}{'\n'}</span>
                  ))}
                  {form.saveConfig && <span className="text-yellow-400">{'end\nwrite memory\n'}</span>}
                </pre>
              )}
            </div>
          </div>

          {/* Footer */}
          <div className="border-t border-slate-100 pt-4 space-y-3">
            <label className="flex items-center gap-2 text-sm cursor-pointer select-none">
              <input type="checkbox" checked={form.saveConfig} onChange={e => set('saveConfig', e.target.checked)} className="w-4 h-4 accent-blue-600" />
              <span className="text-slate-700 font-medium">Save configuration after apply</span>
              <span className="text-slate-400 text-xs">(write memory)</span>
            </label>

            {/* Job status table */}
            {submittedJobs.length > 0 && (
              <div className="space-y-1.5">
                {submittedJobs.map(({ deviceId, deviceName, job }) => (
                  <JobRow key={deviceId} deviceName={deviceName} job={job} />
                ))}
              </div>
            )}

            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-1.5 text-xs text-amber-600">
                <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                <span>
                  {checkedIds.size > 0
                    ? `Changes will be pushed to ${checkedIds.size} device${checkedIds.size !== 1 ? 's' : ''}`
                    : 'No devices selected'}
                </span>
              </div>
              <button
                onClick={handleApply}
                disabled={!canApply || isRunning}
                className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {isRunning
                  ? <><Loader2 className="w-4 h-4 animate-spin" /> Applying…</>
                  : <><Terminal className="w-4 h-4" /> Apply to {checkedIds.size || 0} Device{checkedIds.size !== 1 ? 's' : ''}</>}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Interface picker modal */}
      {showPicker && referenceDeviceId && (
        <InterfacePicker
          deviceId={referenceDeviceId}
          deviceName={devices.find(d => d.id === referenceDeviceId)?.name ?? ''}
          referenceDevices={devices
            .filter(d => checkedIds.has(d.id))
            .map(d => ({ id: d.id, name: d.name }))}
          onSelect={names => { set('interfaceName', names[0]?.replace(/^interface\s+/i, '') ?? ''); setShowPicker(false); }}
          onClose={() => setShowPicker(false)}
        />
      )}
    </div>
  );
}
