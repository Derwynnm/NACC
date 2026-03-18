/**
 * GroupConfigView — Configuration push for a site or school category.
 *
 * Shown when a site or category is selected in SiteTree (instead of the dashboard).
 * Displays a device list with checkboxes, then the full InterfaceConfigForm below.
 * "Apply" pushes to all checked devices in parallel via POST /api/automation/config-push-bulk.
 *
 * mode="site"     — shows devices at a specific facility (by facilityId)
 * mode="category" — shows all devices across all sites in a school category
 */
import { useState, useMemo } from 'react';
import {
  Building2, GraduationCap, BookOpen, School, Server,
  CheckSquare, Square, Terminal, Loader2, CheckCircle, XCircle, AlertTriangle,
} from 'lucide-react';
import { useSites, useDevices, useSWBulkHealth, useConfigPushBulk, useJob } from '../../api/client';
import StatusIndicator from '../navigation/StatusIndicator';
import InterfacePicker from '../device/InterfacePicker';
import InterfaceConfigForm from '../device/InterfaceConfigForm';
import type { DeviceNode, AutomationJob } from '../../types';
import { ConfigForm, DEFAULT_FORM, generateConfigLines } from '../device/configUtils';

interface GroupConfigViewProps {
  mode: 'site' | 'category';
  id: string;
}

// ─── Category helpers ──────────────────────────────────────────────────────────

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
  if (n.includes('junior high'))                                               return 'Middle Schools';
  if (n.includes('high school') || / hs$/.test(n))                            return 'High Schools';
  if (n.includes('middle'))                                                    return 'Middle Schools';
  if (n.includes('elementary') || n.includes('pre-k') || n.includes('kindergart')) return 'Elementary Schools';
  return 'Administration';
}

const CATEGORY_ICONS: Record<string, React.ReactNode> = {
  'High Schools':       <GraduationCap className="w-5 h-5" />,
  'Middle Schools':     <BookOpen      className="w-5 h-5" />,
  'Elementary Schools': <School        className="w-5 h-5" />,
  'Administration':     <Building2     className="w-5 h-5" />,
};

const inputCls = 'w-full text-sm border border-slate-300 rounded-md px-3 py-1.5 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent';

function SectionHeader({ title }: { title: string }) {
  return (
    <div className="flex items-center gap-2 mb-3">
      <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">{title}</span>
      <div className="flex-1 h-px bg-slate-200" />
    </div>
  );
}

// ─── Per-device job status row ─────────────────────────────────────────────────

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

  const [checkedIds, setCheckedIds]     = useState<Set<number>>(new Set());
  const [form, setForm]                 = useState<ConfigForm>(DEFAULT_FORM);
  const [showPicker, setShowPicker]     = useState(false);
  const [submittedJobs, setSubmittedJobs] = useState<{ deviceId: number; deviceName: string; job: AutomationJob }[]>([]);

  const configPushBulk = useConfigPushBulk();

  const devices: DeviceNode[] = useMemo(() => {
    if (!allDevices) return [];
    if (mode === 'site') return allDevices;
    if (!allSites) return allDevices;
    const sitesInCategory = new Set(
      allSites.filter(s => categorizeSite(s.name, s.tenant) === id).map(s => s.facilityId)
    );
    return allDevices.filter(d => sitesInCategory.has(d.facilityId));
  }, [allDevices, allSites, mode, id]);

  const title = mode === 'site'
    ? (allSites?.find(s => s.facilityId === id)?.name ?? id)
    : id;
  const icon = mode === 'site'
    ? <Building2 className="w-5 h-5 text-blue-500" />
    : (CATEGORY_ICONS[id] ?? <Building2 className="w-5 h-5 text-slate-500" />);

  const statusCounts = devices.reduce<Record<string, number>>((acc, d) => {
    const sw   = d.ip && bulkHealth?.[d.ip];
    const stat = sw ? (sw.status === 'up' ? 'healthy' : sw.status === 'down' ? 'critical' : sw.status === 'warning' ? 'warning' : 'unknown') : d.status;
    acc[stat] = (acc[stat] ?? 0) + 1;
    return acc;
  }, {});

  function toggleDevice(deviceId: number) {
    setCheckedIds(prev => { const n = new Set(prev); n.has(deviceId) ? n.delete(deviceId) : n.add(deviceId); return n; });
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
      setSubmittedJobs(result.jobs.map(job => ({
        deviceId: Number(job.deviceId),
        deviceName: job.deviceName ?? devices.find(d => String(d.id) === job.deviceId)?.name ?? job.deviceId,
        job,
      })));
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
            const sw        = device.ip && bulkHealth?.[device.ip];
            const stat      = sw ? (sw.status === 'up' ? 'healthy' : sw.status === 'down' ? 'critical' : sw.status === 'warning' ? 'warning' : 'unknown') : device.status;
            const isChecked = checkedIds.has(device.id);
            return (
              <label key={device.id} className={`flex items-center gap-3 px-5 py-3 cursor-pointer hover:bg-slate-50 transition-colors ${isChecked ? 'bg-blue-50' : ''}`}>
                <div onClick={() => toggleDevice(device.id)} className={`flex-shrink-0 ${isChecked ? 'text-blue-600' : 'text-slate-400'}`}>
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
          {devices.length === 0 && <p className="text-center py-8 text-slate-400 text-sm">No devices found</p>}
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
          {/* Interface field */}
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Interface</label>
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
                title={referenceDeviceId ? 'Browse interfaces from selected device' : 'Select a device first'}
              >
                Browse…
              </button>
            </div>
          </div>

          {/* Shared form fields */}
          <InterfaceConfigForm form={form} onChange={set} />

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
                    <span key={i} className={line.startsWith('no ') ? 'text-red-400' : 'text-green-300'}>
                      {'  '}{line}{'\n'}
                    </span>
                  ))}
                  {form.saveConfig && <span className="text-yellow-400">{'end\nwrite memory\n'}</span>}
                </pre>
              )}
            </div>
          </div>

          {/* Footer */}
          <div className="border-t border-slate-100 pt-4 space-y-3">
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

      {/* Interface picker */}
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
