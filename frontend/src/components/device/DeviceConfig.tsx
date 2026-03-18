/**
 * DeviceConfig — Configuration push form for a single Cisco IOS device.
 *
 * Contains the interface picker and apply/job-status logic. The actual form
 * fields are rendered by InterfaceConfigForm (shared with GroupConfigView).
 */
import { useState, useMemo } from 'react';
import {
  Settings, Terminal, AlertTriangle, CheckCircle,
  XCircle, Loader2, Search, X as XIcon,
} from 'lucide-react';
import { useConfigPush, useJob } from '../../api/client';
import { ConfigForm, DEFAULT_FORM, generateConfigLines } from './configUtils';
import InterfaceConfigForm from './InterfaceConfigForm';
import InterfacePicker from './InterfacePicker';

interface DeviceConfigProps {
  deviceId: number;
  deviceIp: string;
  deviceName: string;
}

const inputCls = 'w-full text-sm border border-slate-300 rounded-md px-3 py-1.5 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent';

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-medium text-slate-600 mb-1">{label}</label>
      {children}
    </div>
  );
}

function SectionHeader({ title }: { title: string }) {
  return (
    <div className="flex items-center gap-2 mb-3">
      <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">{title}</span>
      <div className="flex-1 h-px bg-slate-200" />
    </div>
  );
}

export default function DeviceConfig({ deviceId, deviceName }: DeviceConfigProps) {
  const [form, setForm] = useState<ConfigForm>(DEFAULT_FORM);
  const [pickedInterfaces, setPickedInterfaces] = useState<string[]>([]);
  const [jobIds, setJobIds] = useState<string[]>([]);
  const [showPicker, setShowPicker] = useState(false);

  const configPush = useConfigPush();
  const lastJobId = jobIds[jobIds.length - 1] ?? '';
  const { data: job } = useJob(lastJobId);

  const configLines = useMemo(() => generateConfigLines(form), [form]);

  const effectiveInterfaces = pickedInterfaces.length > 0
    ? pickedInterfaces
    : form.interfaceName.trim() ? [form.interfaceName.trim()] : [];

  const canApply = effectiveInterfaces.length > 0 && configLines.length > 0;
  const isRunning = job?.status === 'running' || configPush.isPending;
  const jobDone = job?.status === 'success' || job?.status === 'failed';

  function set<K extends keyof ConfigForm>(key: K, value: ConfigForm[K]) {
    setForm(prev => ({ ...prev, [key]: value }));
  }

  function handlePickerSelect(names: string[]) {
    setPickedInterfaces(names);
    if (names.length === 1) set('interfaceName', names[0]);
    setShowPicker(false);
  }

  function removePicked(name: string) {
    setPickedInterfaces(prev => prev.filter(n => n !== name));
  }

  async function handleApply() {
    if (!canApply) return;
    const ids: string[] = [];
    for (const iface of effectiveInterfaces) {
      const parentCmd = `interface ${iface}`;
      const result = await configPush.mutateAsync({
        deviceId,
        configLines,
        parentCmd,
        saveConfig: form.saveConfig,
      });
      if (result?.id) ids.push(result.id);
    }
    setJobIds(ids);
  }

  return (
    <div className="card">
      {/* Header */}
      <div className="card-header">
        <div className="p-2 bg-orange-100 rounded-lg">
          <Settings className="w-5 h-5 text-orange-600" />
        </div>
        <div className="flex-1">
          <h3 className="font-semibold text-slate-800">Configuration Push</h3>
          <p className="text-xs text-slate-500">
            Generate and apply Cisco IOS interface config — toggle{' '}
            <span className="font-mono bg-slate-100 px-1 rounded">no</span> to remove a setting
          </p>
        </div>
      </div>

      <div className="p-5 space-y-6">

        {/* Interface field */}
        <Field label="Interface">
          {pickedInterfaces.length > 1 ? (
            <div>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {pickedInterfaces.map(name => (
                  <span key={name} className="inline-flex items-center gap-1 px-2 py-1 bg-blue-100 text-blue-800 text-xs font-mono rounded-md border border-blue-200">
                    {name}
                    <button type="button" onClick={() => removePicked(name)} className="text-blue-400 hover:text-blue-700 ml-0.5">
                      <XIcon className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setShowPicker(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 border border-slate-300 rounded-md hover:bg-slate-200 transition-colors"
              >
                <Search className="w-3.5 h-3.5" />
                Change selection
              </button>
            </div>
          ) : (
            <div className="flex gap-2">
              <input
                type="text"
                value={form.interfaceName}
                onChange={e => { set('interfaceName', e.target.value); setPickedInterfaces([]); }}
                placeholder="e.g. GigabitEthernet1/0/1"
                className={inputCls}
              />
              <button
                type="button"
                onClick={() => setShowPicker(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 border border-slate-300 rounded-md hover:bg-slate-200 transition-colors flex-shrink-0"
              >
                <Search className="w-3.5 h-3.5" />
                Browse
              </button>
            </div>
          )}
        </Field>

        {showPicker && (
          <InterfacePicker
            deviceId={deviceId}
            deviceName={deviceName}
            onSelect={handlePickerSelect}
            onClose={() => setShowPicker(false)}
          />
        )}

        {/* Shared form fields */}
        <InterfaceConfigForm form={form} onChange={set} />

        {/* Config preview */}
        <div>
          <SectionHeader title="Generated Config Preview" />
          <div className="bg-slate-900 rounded-lg p-4 font-mono text-sm overflow-x-auto">
            {effectiveInterfaces.length === 0 ? (
              <p className="text-slate-500 italic">Enter an interface name to generate a preview.</p>
            ) : configLines.length === 0 ? (
              <p className="text-slate-500 italic">No changes configured — adjust the settings above.</p>
            ) : (
              <pre className="text-slate-100 whitespace-pre leading-relaxed">
                {effectiveInterfaces.map((iface, ifIdx) => (
                  <span key={iface}>
                    <span className="text-blue-400">interface {iface}</span>
                    {'\n'}
                    {configLines.map((line, i) => (
                      <span key={i} className={line.startsWith('no ') ? 'text-red-400' : 'text-green-300'}>
                        {'  '}{line}{'\n'}
                      </span>
                    ))}
                    {ifIdx < effectiveInterfaces.length - 1 && '\n'}
                  </span>
                ))}
                {form.saveConfig && (
                  <span className="text-yellow-400">{'end\nwrite memory\n'}</span>
                )}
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
                <p className="font-medium">
                  {job.status === 'success' ? 'Configuration applied successfully' : 'Configuration push failed'}
                </p>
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

          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-1.5 text-xs text-amber-600">
              <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
              <span>
                Changes will be pushed to <strong>{effectiveInterfaces.length}</strong>{' '}
                interface{effectiveInterfaces.length !== 1 ? 's' : ''} on <strong>{deviceName}</strong>
              </span>
            </div>
            <button
              onClick={handleApply}
              disabled={!canApply || isRunning}
              className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {isRunning ? (
                <><Loader2 className="w-4 h-4 animate-spin" /> Applying…</>
              ) : (
                <><Terminal className="w-4 h-4" /> Apply Config</>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
