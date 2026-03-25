/**
 * GlobalConfig — device-level global settings editor.
 *
 * Replaces the per-interface DeviceConfig form on the Configuration tab.
 * Fetches current values from the Gitea backup (via useParsedConfig) to
 * pre-populate the form, then pushes changes via POST /api/automation/global-config/:id.
 *
 * Supports a two-step check/apply flow:
 *   1. "Preview Changes" → --check --diff, shows what Ansible would do
 *   2. "Apply Config"   → applies and triggers a Gitea backup
 */
import { useState, useEffect } from 'react';
import {
  Globe, Eye, Send, Loader2, AlertTriangle,
  CheckCircle, XCircle, ChevronDown, ChevronUp,
} from 'lucide-react';
import { useParsedConfig, useGlobalConfigPush } from '../../api/client';
import type { GlobalConfigForm, ParsedConfig } from '../../types';

interface GlobalConfigProps {
  deviceId: number;
  deviceName: string;
}

const DEFAULT_FORM: GlobalConfigForm = {
  hostname: '',
  ntpServers: '',
  ntpSource: '',
  snmpLocation: '',
  snmpContact: '',
  snmpCommunities: '',
  loggingHosts: '',
  loggingBuffered: '',
  stpMode: '',
  stpPortfastDefault: false,
  stpBpduguardDefault: false,
  vtpMode: '',
  vtpDomain: '',
  saveConfig: true,
};

function seedFromParsed(p: ParsedConfig): GlobalConfigForm {
  return {
    hostname: p.hostname ?? '',
    ntpServers: (p.globals?.ntp_servers ?? []).join('\n'),
    ntpSource: p.globals?.ntp_source ?? '',
    snmpLocation: p.snmp?.location ?? '',
    snmpContact: p.snmp?.contact ?? '',
    snmpCommunities: (p.snmp?.communities ?? []).map(c => `${c} RO`).join('\n'),
    loggingHosts: (p.logging?.hosts ?? []).join('\n'),
    loggingBuffered: p.logging?.buffered != null ? String(p.logging.buffered) : '',
    stpMode: p.globals?.spanning_tree_mode ?? '',
    stpPortfastDefault: p.globals?.spanning_tree_portfast_default ?? false,
    stpBpduguardDefault: p.globals?.spanning_tree_bpduguard_default ?? false,
    vtpMode: p.globals?.vtp_mode ?? '',
    vtpDomain: p.globals?.vtp_domain ?? '',
    saveConfig: true,
  };
}

/** Parse a multi-line / comma-separated string into a trimmed string array. */
function parseList(raw: string): string[] {
  return raw
    .split(/[\n,]+/)
    .map(s => s.trim())
    .filter(Boolean);
}

/** Build the preview text shown in the CLI preview box. */
function buildPreviewLines(form: GlobalConfigForm): string[] {
  const lines: string[] = [];
  if (form.hostname.trim())     lines.push(`hostname ${form.hostname.trim()}`);
  for (const s of parseList(form.ntpServers)) lines.push(`ntp server ${s}`);
  if (form.ntpSource.trim())    lines.push(`ntp source ${form.ntpSource.trim()}`);
  if (form.snmpLocation.trim()) lines.push(`snmp-server location ${form.snmpLocation.trim()}`);
  if (form.snmpContact.trim())  lines.push(`snmp-server contact ${form.snmpContact.trim()}`);
  for (const c of parseList(form.snmpCommunities)) {
    const [name, perm = 'RO'] = c.split(/\s+/);
    if (name) lines.push(`snmp-server community ${name} ${perm}`);
  }
  for (const h of parseList(form.loggingHosts)) lines.push(`logging host ${h}`);
  if (form.loggingBuffered.trim()) lines.push(`logging buffered ${form.loggingBuffered.trim()}`);
  if (form.stpMode.trim())      lines.push(`spanning-tree mode ${form.stpMode.trim()}`);
  if (form.stpPortfastDefault)  lines.push('spanning-tree portfast default');
  if (form.stpBpduguardDefault) lines.push('spanning-tree portfast bpduguard default');
  if (form.vtpMode.trim())      lines.push(`vtp mode ${form.vtpMode.trim()}`);
  if (form.vtpDomain.trim())    lines.push(`vtp domain ${form.vtpDomain.trim()}`);
  if (form.saveConfig)          lines.push('! (write memory after apply)');
  return lines;
}

function buildPayload(form: GlobalConfigForm, phase: 'check' | 'apply'): Record<string, unknown> {
  const communities = parseList(form.snmpCommunities).map(c => {
    const [name, perm = 'RO'] = c.split(/\s+/);
    return { name, permission: perm as 'RO' | 'RW' };
  });
  return {
    hostname:          form.hostname.trim() || undefined,
    ntpServers:        parseList(form.ntpServers),
    ntpSource:         form.ntpSource.trim() || undefined,
    snmpLocation:      form.snmpLocation.trim() || undefined,
    snmpContact:       form.snmpContact.trim() || undefined,
    snmpCommunities:   communities.length ? communities : undefined,
    loggingHosts:      parseList(form.loggingHosts),
    loggingBuffered:   form.loggingBuffered.trim() ? parseInt(form.loggingBuffered, 10) : undefined,
    stpMode:           form.stpMode.trim() || undefined,
    stpPortfastDefault:  form.stpPortfastDefault,
    stpBpduguardDefault: form.stpBpduguardDefault,
    vtpMode:           form.vtpMode.trim() || undefined,
    vtpDomain:         form.vtpDomain.trim() || undefined,
    saveConfig:        form.saveConfig,
    phase,
  };
}

// ── Sub-components ─────────────────────────────────────────────────────────

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-medium text-slate-600 mb-1">{label}</label>
      {hint && <p className="text-[10px] text-slate-400 mb-1">{hint}</p>}
      {children}
    </div>
  );
}

function Toggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 rounded-full transition-colors ${checked ? 'bg-blue-500' : 'bg-slate-300'}`}
    >
      <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform mt-0.5 ${checked ? 'translate-x-4' : 'translate-x-0.5'}`} />
    </button>
  );
}

const inputCls = 'w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500';
const textareaCls = 'w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none font-mono';

interface SectionProps { title: string; children: React.ReactNode; defaultOpen?: boolean }
function Section({ title, children, defaultOpen = true }: SectionProps) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border border-slate-200 rounded-lg overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        className="w-full flex items-center justify-between px-4 py-2.5 bg-slate-50 hover:bg-slate-100 text-left transition-colors"
      >
        <span className="text-xs font-semibold text-slate-600 uppercase tracking-wider">{title}</span>
        {open ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
      </button>
      {open && <div className="px-4 py-4 space-y-4 bg-white">{children}</div>}
    </div>
  );
}

// ── Main component ─────────────────────────────────────────────────────────

export default function GlobalConfig({ deviceId, deviceName }: GlobalConfigProps) {
  const { data: parsedConfig, isLoading: configLoading } = useParsedConfig(deviceId);
  const [form, setForm] = useState<GlobalConfigForm>(DEFAULT_FORM);
  const [seeded, setSeeded] = useState(false);

  const [diffOutput, setDiffOutput]   = useState<string | null>(null);
  const [previewDone, setPreviewDone] = useState(false);
  const [applySuccess, setApplySuccess] = useState(false);

  const globalConfigPush = useGlobalConfigPush();
  const isLoading = globalConfigPush.isPending;

  // Pre-populate form once parsed config arrives
  useEffect(() => {
    if (parsedConfig && !seeded) {
      setForm(seedFromParsed(parsedConfig));
      setSeeded(true);
    }
  }, [parsedConfig, seeded]);

  // Reset preview when form changes
  useEffect(() => {
    setPreviewDone(false);
    setDiffOutput(null);
  }, [form]);

  function set<K extends keyof GlobalConfigForm>(key: K, value: GlobalConfigForm[K]) {
    setForm(prev => ({ ...prev, [key]: value }));
  }

  async function handlePreview() {
    setApplySuccess(false);
    const result = await globalConfigPush.mutateAsync({ deviceId, payload: buildPayload(form, 'check') });
    setDiffOutput(result?.output ?? '(no diff output)');
    setPreviewDone(true);
  }

  async function handleApply() {
    const result = await globalConfigPush.mutateAsync({ deviceId, payload: buildPayload(form, 'apply') });
    setDiffOutput(result?.output ?? '(no output)');
    setApplySuccess(true);
    setPreviewDone(false);
  }

  const previewLines = buildPreviewLines(form);

  return (
    <div className="space-y-4">
      {/* Header card */}
      <div className="bg-white rounded-lg border border-slate-200 shadow-sm">
        <div className="flex items-center gap-3 p-4 border-b border-slate-100">
          <div className="p-2 bg-blue-50 rounded-lg border border-blue-100">
            <Globe className="w-5 h-5 text-blue-600" />
          </div>
          <div>
            <h3 className="font-semibold text-slate-800">Global Configuration</h3>
            <p className="text-xs text-slate-500">
              Device-level settings for <strong>{deviceName}</strong>
              {configLoading ? ' — loading from Gitea backup…' : parsedConfig ? ' — pre-populated from Gitea backup' : ''}
            </p>
          </div>
        </div>

        <div className="p-4 space-y-4">

          {/* Identity */}
          <Section title="Identity">
            <Field label="Hostname">
              <input type="text" value={form.hostname} onChange={e => set('hostname', e.target.value)}
                placeholder="e.g. SW-PDC-01" className={inputCls} />
            </Field>
          </Section>

          {/* NTP */}
          <Section title="NTP">
            <Field label="NTP Servers" hint="One per line or comma-separated">
              <textarea rows={3} value={form.ntpServers} onChange={e => set('ntpServers', e.target.value)}
                placeholder={"10.1.1.1\n10.1.1.2"} className={textareaCls} />
            </Field>
            <Field label="NTP Source Interface">
              <input type="text" value={form.ntpSource} onChange={e => set('ntpSource', e.target.value)}
                placeholder="e.g. Vlan1" className={inputCls} />
            </Field>
          </Section>

          {/* SNMP */}
          <Section title="SNMP">
            <Field label="Location">
              <input type="text" value={form.snmpLocation} onChange={e => set('snmpLocation', e.target.value)}
                placeholder="e.g. Building A, Room 101" className={inputCls} />
            </Field>
            <Field label="Contact">
              <input type="text" value={form.snmpContact} onChange={e => set('snmpContact', e.target.value)}
                placeholder="e.g. noc@example.com" className={inputCls} />
            </Field>
            <Field label="Communities" hint="One per line: NAME PERMISSION (e.g. PUBLIC RO)">
              <textarea rows={3} value={form.snmpCommunities} onChange={e => set('snmpCommunities', e.target.value)}
                placeholder={"PUBLIC RO\nSECRET RW"} className={textareaCls} />
            </Field>
          </Section>

          {/* Logging */}
          <Section title="Logging">
            <Field label="Syslog Hosts" hint="One per line or comma-separated">
              <textarea rows={2} value={form.loggingHosts} onChange={e => set('loggingHosts', e.target.value)}
                placeholder={"10.1.1.5\n10.1.1.6"} className={textareaCls} />
            </Field>
            <Field label="Buffered Size (bytes)">
              <input type="number" value={form.loggingBuffered} onChange={e => set('loggingBuffered', e.target.value)}
                placeholder="e.g. 16384" min={0} className={inputCls} />
            </Field>
          </Section>

          {/* Spanning-Tree */}
          <Section title="Spanning-Tree" defaultOpen={false}>
            <Field label="Mode">
              <select value={form.stpMode} onChange={e => set('stpMode', e.target.value)} className={inputCls}>
                <option value="">(unchanged)</option>
                <option value="rapid-pvst">rapid-pvst</option>
                <option value="pvst">pvst</option>
                <option value="mst">mst</option>
              </select>
            </Field>
            <div className="flex items-center justify-between py-1">
              <div>
                <p className="text-xs font-medium text-slate-600">PortFast Default</p>
                <p className="text-xs text-slate-400">spanning-tree portfast default</p>
              </div>
              <Toggle checked={form.stpPortfastDefault} onChange={v => set('stpPortfastDefault', v)} />
            </div>
            <div className="flex items-center justify-between py-1">
              <div>
                <p className="text-xs font-medium text-slate-600">BPDU Guard Default</p>
                <p className="text-xs text-slate-400">spanning-tree portfast bpduguard default</p>
              </div>
              <Toggle checked={form.stpBpduguardDefault} onChange={v => set('stpBpduguardDefault', v)} />
            </div>
          </Section>

          {/* VTP */}
          <Section title="VTP" defaultOpen={false}>
            <Field label="Mode">
              <select value={form.vtpMode} onChange={e => set('vtpMode', e.target.value)} className={inputCls}>
                <option value="">(unchanged)</option>
                <option value="server">server</option>
                <option value="client">client</option>
                <option value="transparent">transparent</option>
                <option value="off">off</option>
              </select>
            </Field>
            <Field label="Domain">
              <input type="text" value={form.vtpDomain} onChange={e => set('vtpDomain', e.target.value)}
                placeholder="e.g. NACC" className={inputCls} />
            </Field>
          </Section>

          {/* CLI Preview */}
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
              Generated CLI Preview
            </p>
            <div className="bg-slate-900 rounded-lg p-4 font-mono text-sm overflow-x-auto min-h-[80px]">
              {previewLines.length === 0 ? (
                <p className="text-slate-500 italic">No changes configured — edit settings above</p>
              ) : (
                <pre className="text-slate-100 whitespace-pre leading-relaxed">
                  {previewLines.map((line, i) => (
                    <span key={i} className={
                      line.startsWith('no ') ? 'text-red-400' :
                      line.startsWith('!') ? 'text-slate-500 italic' :
                      'text-green-300'
                    }>
                      {line}{'\n'}
                    </span>
                  ))}
                </pre>
              )}
            </div>
          </div>

          {/* Diff output */}
          {diffOutput !== null && (
            <div>
              <p className="text-xs font-medium text-slate-600 mb-1">
                {applySuccess ? 'Apply Output' : 'Change Preview (--check --diff)'}
              </p>
              <pre className="bg-slate-900 text-slate-100 text-xs p-3 rounded-lg overflow-auto max-h-72 whitespace-pre-wrap font-mono leading-5">
                {diffOutput || '(no changes detected — device already matches desired config)'}
              </pre>
            </div>
          )}

          {applySuccess && (
            <div className="flex items-center gap-2 text-green-700 bg-green-50 border border-green-200 rounded-lg px-3 py-2">
              <CheckCircle className="w-4 h-4 flex-shrink-0" />
              <span className="text-sm font-medium">Global configuration applied. Gitea backup triggered.</span>
            </div>
          )}

          {globalConfigPush.isError && (
            <div className="flex items-start gap-2 text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span className="text-sm">{(globalConfigPush.error as Error)?.message || 'Push failed'}</span>
            </div>
          )}

          {/* Actions */}
          <div className="border-t border-slate-100 pt-4 space-y-3">
            <label className="flex items-center gap-2 text-sm cursor-pointer select-none">
              <input type="checkbox" checked={form.saveConfig} onChange={e => set('saveConfig', e.target.checked)}
                className="w-4 h-4 accent-blue-600" />
              <span className="text-slate-700 font-medium">Save after apply</span>
              <span className="text-slate-400 text-xs">(write memory)</span>
            </label>

            <div className="flex items-center gap-3 flex-wrap">
              <div className="flex items-center gap-1.5 text-xs text-amber-600 flex-1">
                <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                <span>Changes will be applied globally to <strong>{deviceName}</strong></span>
              </div>

              <button
                onClick={handlePreview}
                disabled={isLoading || previewLines.filter(l => !l.startsWith('!')).length === 0}
                className="flex items-center gap-2 px-4 py-2 text-sm font-medium border border-blue-600 text-blue-600 rounded-lg hover:bg-blue-50 disabled:opacity-50 transition-colors"
              >
                {isLoading && !previewDone ? <Loader2 className="w-4 h-4 animate-spin" /> : <Eye className="w-4 h-4" />}
                Preview Changes
              </button>

              <button
                onClick={handleApply}
                disabled={isLoading || !previewDone}
                className="flex items-center gap-2 px-4 py-2 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-40 transition-colors"
              >
                {isLoading && previewDone ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                Apply Config
              </button>

              {(applySuccess || globalConfigPush.isError) && (
                <button
                  onClick={() => { setApplySuccess(false); globalConfigPush.reset(); setDiffOutput(null); setPreviewDone(false); }}
                  className="flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-700 border border-slate-300 rounded-lg px-3 py-2 transition-colors"
                >
                  <XCircle className="w-4 h-4" /> Reset
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
