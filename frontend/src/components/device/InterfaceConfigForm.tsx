/**
 * InterfaceConfigForm — Shared form body used by both DeviceConfig (single device)
 * and GroupConfigView (bulk push). Contains every configurable Cisco IOS interface-level
 * setting. Common sections are always expanded; less-common sections start collapsed.
 *
 * Props:
 *   form     — current form state
 *   onChange — called with (field, value) to update a single field
 */
import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { ConfigForm } from './configUtils';

// ─── Shared UI primitives ──────────────────────────────────────────────────────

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

/** Collapsible section for less-commonly used settings. */
function CollapsibleSection({
  title,
  defaultOpen = false,
  children,
}: {
  title: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className="flex items-center gap-2 w-full mb-3 group"
      >
        {open
          ? <ChevronDown className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
          : <ChevronRight className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />}
        <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider group-hover:text-slate-700 transition-colors">
          {title}
        </span>
        <div className="flex-1 h-px bg-slate-200" />
      </button>
      {open && children}
    </div>
  );
}

// ─── Main component ────────────────────────────────────────────────────────────

interface InterfaceConfigFormProps {
  form: ConfigForm;
  onChange: (field: keyof ConfigForm, value: ConfigForm[keyof ConfigForm]) => void;
}

export default function InterfaceConfigForm({ form, onChange }: InterfaceConfigFormProps) {
  function set<K extends keyof ConfigForm>(key: K, value: ConfigForm[K]) {
    onChange(key, value);
  }

  return (
    <div className="space-y-6">

      {/* ── Interface Settings ─────────────────────────────────── */}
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
                  <span className="capitalize text-slate-700">
                    {s === 'up' ? 'No Shut' : s === 'down' ? 'Shut' : 'Unchanged'}
                  </span>
                </label>
              ))}
            </div>
          </Field>
        </div>
      </div>

      {/* ── Layer 2 / 3 ────────────────────────────────────────── */}
      <div>
        <SectionHeader title="Layer 2 / 3" />
        <div className="space-y-3">
          <Field label="Mode">
            <SelectWrapper>
              <select
                value={form.mode}
                onChange={e => set('mode', e.target.value as ConfigForm['mode'])}
                className={selectCls}
              >
                <option value="unchanged">Unchanged</option>
                <option value="access">Access</option>
                <option value="trunk">Trunk</option>
                <option value="routed">Routed (no switchport)</option>
              </select>
            </SelectWrapper>
          </Field>

          {/* Access mode fields */}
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

          {/* Trunk mode fields */}
          {form.mode === 'trunk' && (
            <div className="space-y-3">
              <Field label="Trunk Encapsulation">
                <SelectWrapper>
                  <select
                    value={form.trunkEncapsulation}
                    onChange={e => set('trunkEncapsulation', e.target.value as ConfigForm['trunkEncapsulation'])}
                    className={selectCls}
                  >
                    <option value="unchanged">Unchanged</option>
                    <option value="dot1q">802.1Q (dot1q)</option>
                    <option value="negotiate">Negotiate</option>
                  </select>
                </SelectWrapper>
              </Field>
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
                      title="Send 'no switchport trunk allowed vlan'"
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
                      title="Send 'no switchport trunk native vlan'"
                    />
                  </div>
                </Field>
              </div>
            </div>
          )}

          {/* Routed mode fields */}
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

          {/* Nonegotiate (access + trunk) */}
          {(form.mode === 'access' || form.mode === 'trunk') && (
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-2 text-sm cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={form.nonegotiate && !form.negateNonegotiate}
                  disabled={form.negateNonegotiate}
                  onChange={e => set('nonegotiate', e.target.checked)}
                  className="w-4 h-4 accent-blue-600"
                />
                <span className={`text-slate-700 ${form.negateNonegotiate ? 'opacity-40' : ''}`}>
                  Disable DTP negotiation (<span className="font-mono text-xs">switchport nonegotiate</span>)
                </span>
              </label>
              <NoButton
                active={form.negateNonegotiate}
                onToggle={() => {
                  set('negateNonegotiate', !form.negateNonegotiate);
                  if (!form.negateNonegotiate) set('nonegotiate', false);
                }}
                title="Send 'no switchport nonegotiate'"
              />
            </div>
          )}
        </div>
      </div>

      {/* ── Spanning Tree ───────────────────────────────────────── */}
      <div>
        <SectionHeader title="Spanning Tree (STP)" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <Field label="PortFast">
            <SelectWrapper>
              <select
                value={form.portfast}
                onChange={e => set('portfast', e.target.value as ConfigForm['portfast'])}
                className={selectCls}
              >
                <option value="unchanged">Unchanged</option>
                <option value="enabled">Enabled</option>
                <option value="trunk">Enabled (Trunk)</option>
                <option value="disabled">Disabled</option>
              </select>
            </SelectWrapper>
          </Field>
          <Field label="BPDU Guard">
            <SelectWrapper>
              <select
                value={form.bpduGuard}
                onChange={e => set('bpduGuard', e.target.value as ConfigForm['bpduGuard'])}
                className={selectCls}
              >
                <option value="unchanged">Unchanged</option>
                <option value="enabled">Enabled</option>
                <option value="disabled">Disabled</option>
              </select>
            </SelectWrapper>
          </Field>
          <Field label="Root Guard">
            <SelectWrapper>
              <select
                value={form.rootGuard}
                onChange={e => set('rootGuard', e.target.value as ConfigForm['rootGuard'])}
                className={selectCls}
              >
                <option value="unchanged">Unchanged</option>
                <option value="enabled">Enabled</option>
                <option value="disabled">Disabled</option>
              </select>
            </SelectWrapper>
          </Field>
        </div>
      </div>

      {/* ── Port Security ───────────────────────────────────────── */}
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
            <span className={`text-slate-700 font-medium ${form.negatePortSecurity ? 'opacity-40' : ''}`}>
              Enable port security
            </span>
          </label>
          <NoButton
            active={form.negatePortSecurity}
            onToggle={() => {
              const next = !form.negatePortSecurity;
              set('negatePortSecurity', next);
              if (next) set('portSecurityEnabled', false);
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
                  <select
                    value={form.portSecurityViolation}
                    onChange={e => set('portSecurityViolation', e.target.value as ConfigForm['portSecurityViolation'])}
                    className={selectCls}
                  >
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

      {/* ── Voice VLAN ──────────────────────────────────────────── */}
      {form.mode !== 'trunk' && form.mode !== 'routed' && (
        <CollapsibleSection title="Voice VLAN">
          <Field label="Voice VLAN ID">
            <div className="flex gap-2">
              <input
                type="text"
                value={form.voiceVlan}
                onChange={e => set('voiceVlan', e.target.value)}
                disabled={form.negateVoiceVlan}
                placeholder="e.g. 200"
                className={`${inputCls} ${form.negateVoiceVlan ? 'opacity-40' : ''}`}
              />
              <NoButton
                active={form.negateVoiceVlan}
                onToggle={() => {
                  set('negateVoiceVlan', !form.negateVoiceVlan);
                  if (!form.negateVoiceVlan) set('voiceVlan', '');
                }}
                title="Send 'no switchport voice vlan'"
              />
            </div>
          </Field>
        </CollapsibleSection>
      )}

      {/* ── PoE ─────────────────────────────────────────────────── */}
      <CollapsibleSection title="Power over Ethernet (PoE)">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <Field label="Inline Power">
            <SelectWrapper>
              <select
                value={form.poeMode}
                onChange={e => set('poeMode', e.target.value as ConfigForm['poeMode'])}
                className={selectCls}
              >
                <option value="unchanged">Unchanged</option>
                <option value="auto">Auto (default)</option>
                <option value="never">Never (disable PoE)</option>
                <option value="static">Static</option>
              </select>
            </SelectWrapper>
          </Field>
          <Field label="Consumption Override (mW)">
            <div className="flex gap-2">
              <input
                type="text"
                value={form.poeConsumption}
                onChange={e => set('poeConsumption', e.target.value)}
                disabled={form.negatePoeConsumption}
                placeholder="e.g. 15400"
                className={`${inputCls} ${form.negatePoeConsumption ? 'opacity-40' : ''}`}
              />
              <NoButton
                active={form.negatePoeConsumption}
                onToggle={() => {
                  set('negatePoeConsumption', !form.negatePoeConsumption);
                  if (!form.negatePoeConsumption) set('poeConsumption', '');
                }}
                title="Send 'no power inline consumption'"
              />
            </div>
          </Field>
        </div>
      </CollapsibleSection>

      {/* ── Auto QoS ────────────────────────────────────────────── */}
      <CollapsibleSection title="Auto QoS">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-end">
          <Field label="Auto QoS Profile">
            <SelectWrapper>
              <select
                value={form.negateAutoQos ? 'negate' : form.autoQos}
                onChange={e => {
                  if (e.target.value === 'negate') {
                    set('negateAutoQos', true);
                    set('autoQos', 'unchanged');
                  } else {
                    set('negateAutoQos', false);
                    set('autoQos', e.target.value as ConfigForm['autoQos']);
                  }
                }}
                className={selectCls}
              >
                <option value="unchanged">Unchanged</option>
                <option value="voip-phone">VoIP — Cisco IP Phone</option>
                <option value="voip-softphone">VoIP — Cisco Softphone</option>
                <option value="voip-trust">VoIP — Trust</option>
                <option value="negate">Remove (no auto qos voip)</option>
              </select>
            </SelectWrapper>
          </Field>
        </div>
      </CollapsibleSection>

      {/* ── Storm Control ────────────────────────────────────────── */}
      <CollapsibleSection title="Storm Control">
        <div className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <Field label="Broadcast Level (%)">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={form.stormBroadcast}
                  onChange={e => set('stormBroadcast', e.target.value)}
                  disabled={form.negateStormBroadcast}
                  placeholder="e.g. 10.00"
                  className={`${inputCls} ${form.negateStormBroadcast ? 'opacity-40' : ''}`}
                />
                <NoButton
                  active={form.negateStormBroadcast}
                  onToggle={() => {
                    set('negateStormBroadcast', !form.negateStormBroadcast);
                    if (!form.negateStormBroadcast) set('stormBroadcast', '');
                  }}
                  title="Send 'no storm-control broadcast'"
                />
              </div>
            </Field>
            <Field label="Multicast Level (%)">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={form.stormMulticast}
                  onChange={e => set('stormMulticast', e.target.value)}
                  disabled={form.negateStormMulticast}
                  placeholder="e.g. 10.00"
                  className={`${inputCls} ${form.negateStormMulticast ? 'opacity-40' : ''}`}
                />
                <NoButton
                  active={form.negateStormMulticast}
                  onToggle={() => {
                    set('negateStormMulticast', !form.negateStormMulticast);
                    if (!form.negateStormMulticast) set('stormMulticast', '');
                  }}
                  title="Send 'no storm-control multicast'"
                />
              </div>
            </Field>
            <Field label="Unicast Level (%)">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={form.stormUnicast}
                  onChange={e => set('stormUnicast', e.target.value)}
                  disabled={form.negateStormUnicast}
                  placeholder="e.g. 10.00"
                  className={`${inputCls} ${form.negateStormUnicast ? 'opacity-40' : ''}`}
                />
                <NoButton
                  active={form.negateStormUnicast}
                  onToggle={() => {
                    set('negateStormUnicast', !form.negateStormUnicast);
                    if (!form.negateStormUnicast) set('stormUnicast', '');
                  }}
                  title="Send 'no storm-control unicast'"
                />
              </div>
            </Field>
          </div>
          <Field label="Violation Action">
            <SelectWrapper>
              <select
                value={form.stormControlAction}
                onChange={e => set('stormControlAction', e.target.value as ConfigForm['stormControlAction'])}
                className={selectCls}
              >
                <option value="unchanged">Unchanged</option>
                <option value="shutdown">Shutdown port</option>
                <option value="trap">Send SNMP trap</option>
              </select>
            </SelectWrapper>
          </Field>
        </div>
      </CollapsibleSection>

      {/* ── Speed & Duplex ───────────────────────────────────────── */}
      <CollapsibleSection title="Speed & Duplex">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <Field label="Speed">
            <SelectWrapper>
              <select
                value={form.speed}
                onChange={e => set('speed', e.target.value as ConfigForm['speed'])}
                className={selectCls}
              >
                <option value="unchanged">Unchanged</option>
                <option value="auto">Auto</option>
                <option value="10">10 Mbps</option>
                <option value="100">100 Mbps</option>
                <option value="1000">1 Gbps</option>
                <option value="10000">10 Gbps</option>
              </select>
            </SelectWrapper>
          </Field>
          <Field label="Duplex">
            <SelectWrapper>
              <select
                value={form.duplex}
                onChange={e => set('duplex', e.target.value as ConfigForm['duplex'])}
                className={selectCls}
              >
                <option value="unchanged">Unchanged</option>
                <option value="auto">Auto</option>
                <option value="full">Full</option>
                <option value="half">Half</option>
              </select>
            </SelectWrapper>
          </Field>
        </div>
      </CollapsibleSection>

      {/* ── EtherChannel ─────────────────────────────────────────── */}
      <CollapsibleSection title="EtherChannel">
        <div className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <Field label="Channel Group ID">
              <input
                type="text"
                value={form.channelGroupId}
                onChange={e => set('channelGroupId', e.target.value)}
                disabled={form.negateChannelGroup}
                placeholder="e.g. 1"
                className={`${inputCls} ${form.negateChannelGroup ? 'opacity-40' : ''}`}
              />
            </Field>
            <Field label="Mode">
              <SelectWrapper>
                <select
                  value={form.channelGroupMode}
                  onChange={e => set('channelGroupMode', e.target.value as ConfigForm['channelGroupMode'])}
                  disabled={form.negateChannelGroup}
                  className={`${selectCls} ${form.negateChannelGroup ? 'opacity-40' : ''}`}
                >
                  <option value="unchanged">Unchanged</option>
                  <option value="active">Active (LACP)</option>
                  <option value="passive">Passive (LACP)</option>
                  <option value="on">On (static)</option>
                  <option value="desirable">Desirable (PAgP)</option>
                  <option value="auto">Auto (PAgP)</option>
                </select>
              </SelectWrapper>
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm cursor-pointer select-none">
            <input
              type="checkbox"
              checked={form.negateChannelGroup}
              onChange={e => {
                set('negateChannelGroup', e.target.checked);
                if (e.target.checked) {
                  set('channelGroupId', '');
                  set('channelGroupMode', 'unchanged');
                }
              }}
              className="w-4 h-4 accent-red-500"
            />
            <span className="text-slate-700">Remove channel group (<span className="font-mono text-xs">no channel-group</span>)</span>
          </label>
        </div>
      </CollapsibleSection>

      {/* ── Security Hardening ───────────────────────────────────── */}
      <CollapsibleSection title="Security Hardening">
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <Field label="DHCP Snooping Trust">
              <SelectWrapper>
                <select
                  value={form.dhcpSnoopingTrust}
                  onChange={e => set('dhcpSnoopingTrust', e.target.value as ConfigForm['dhcpSnoopingTrust'])}
                  className={selectCls}
                >
                  <option value="unchanged">Unchanged</option>
                  <option value="trusted">Trusted (ip dhcp snooping trust)</option>
                  <option value="untrusted">Untrusted (no ip dhcp snooping trust)</option>
                </select>
              </SelectWrapper>
            </Field>
            <Field label="Dynamic ARP Inspection Trust">
              <SelectWrapper>
                <select
                  value={form.arpInspectionTrust}
                  onChange={e => set('arpInspectionTrust', e.target.value as ConfigForm['arpInspectionTrust'])}
                  className={selectCls}
                >
                  <option value="unchanged">Unchanged</option>
                  <option value="trusted">Trusted (ip arp inspection trust)</option>
                  <option value="untrusted">Untrusted (no ip arp inspection trust)</option>
                </select>
              </SelectWrapper>
            </Field>
            <Field label="IP Source Guard">
              <SelectWrapper>
                <select
                  value={form.ipSourceGuard}
                  onChange={e => set('ipSourceGuard', e.target.value as ConfigForm['ipSourceGuard'])}
                  className={selectCls}
                >
                  <option value="unchanged">Unchanged</option>
                  <option value="enabled">Enabled (ip verify source)</option>
                  <option value="disabled">Disabled (no ip verify source)</option>
                </select>
              </SelectWrapper>
            </Field>
            <Field label="UDLD">
              <SelectWrapper>
                <select
                  value={form.udld}
                  onChange={e => set('udld', e.target.value as ConfigForm['udld'])}
                  className={selectCls}
                >
                  <option value="unchanged">Unchanged</option>
                  <option value="normal">Normal (udld port)</option>
                  <option value="aggressive">Aggressive (udld port aggressive)</option>
                  <option value="disabled">Disabled (no udld port)</option>
                </select>
              </SelectWrapper>
            </Field>
          </div>

          <div>
            <p className="text-xs font-medium text-slate-600 mb-2">CDP / LLDP</p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <Field label="CDP">
                <SelectWrapper>
                  <select
                    value={form.cdp}
                    onChange={e => set('cdp', e.target.value as ConfigForm['cdp'])}
                    className={selectCls}
                  >
                    <option value="unchanged">Unchanged</option>
                    <option value="enabled">Enable (cdp enable)</option>
                    <option value="disabled">Disable (no cdp enable)</option>
                  </select>
                </SelectWrapper>
              </Field>
              <Field label="LLDP Transmit">
                <SelectWrapper>
                  <select
                    value={form.lldpTransmit}
                    onChange={e => set('lldpTransmit', e.target.value as ConfigForm['lldpTransmit'])}
                    className={selectCls}
                  >
                    <option value="unchanged">Unchanged</option>
                    <option value="enabled">Enable</option>
                    <option value="disabled">Disable</option>
                  </select>
                </SelectWrapper>
              </Field>
              <Field label="LLDP Receive">
                <SelectWrapper>
                  <select
                    value={form.lldpReceive}
                    onChange={e => set('lldpReceive', e.target.value as ConfigForm['lldpReceive'])}
                    className={selectCls}
                  >
                    <option value="unchanged">Unchanged</option>
                    <option value="enabled">Enable</option>
                    <option value="disabled">Disable</option>
                  </select>
                </SelectWrapper>
              </Field>
            </div>
          </div>
        </div>
      </CollapsibleSection>

      {/* ── Routing & VRF ───────────────────────────────────────── */}
      {(form.mode === 'routed' || form.mode === 'unchanged') && (
        <CollapsibleSection title="Routing & VRF">
          <div className="space-y-4">

            {/* VRF */}
            <div>
              <p className="text-xs font-medium text-slate-600 mb-2">VRF Assignment</p>
              <Field label="VRF Name">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={form.vrfName}
                    onChange={e => set('vrfName', e.target.value)}
                    disabled={form.negateVrf}
                    placeholder="e.g. MGMT"
                    className={`${inputCls} ${form.negateVrf ? 'opacity-40' : ''}`}
                  />
                  <NoButton
                    active={form.negateVrf}
                    onToggle={() => {
                      set('negateVrf', !form.negateVrf);
                      if (!form.negateVrf) set('vrfName', '');
                    }}
                    title="Send 'no vrf forwarding' to remove VRF assignment"
                  />
                </div>
              </Field>
              <p className="text-xs text-amber-600 mt-1.5 flex items-center gap-1">
                <span className="font-medium">Note:</span> Assigning a VRF removes the IP address — re-apply it in the same push or separately.
              </p>
            </div>

            {/* Routing Protocol selector */}
            <div>
              <Field label="Routing Protocol">
                <SelectWrapper>
                  <select
                    value={form.routingProtocol}
                    onChange={e => {
                      const next = e.target.value as ConfigForm['routingProtocol'];
                      set('routingProtocol', next);
                      set('ospfProcess', ''); set('ospfArea', ''); set('ospfCost', '');
                      set('ospfPriority', ''); set('ospfNetworkType', 'unchanged');
                      set('negateOspf', false); set('negateOspfCost', false);
                      set('eigrpAs', ''); set('eigrpHelloInterval', ''); set('eigrpHoldTime', '');
                      set('eigrpBandwidthPct', ''); set('eigrpSummaryAddress', ''); set('eigrpSummaryMask', '');
                      set('negateEigrpSummary', false);
                      set('isisTag', ''); set('negateIsis', false);
                      set('isisCircuitType', 'unchanged'); set('isisMetric', '');
                    }}
                    className={selectCls}
                  >
                    <option value="none">None</option>
                    <option value="ospf">OSPF</option>
                    <option value="eigrp">EIGRP (Classic)</option>
                    <option value="isis">IS-IS</option>
                  </select>
                </SelectWrapper>
              </Field>
            </div>

            {/* OSPF fields */}
            {form.routingProtocol === 'ospf' && (
              <div className="pl-3 border-l-2 border-blue-100 space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Process ID">
                    <input
                      type="text"
                      value={form.ospfProcess}
                      onChange={e => set('ospfProcess', e.target.value)}
                      disabled={form.negateOspf}
                      placeholder="e.g. 1"
                      className={`${inputCls} ${form.negateOspf ? 'opacity-40' : ''}`}
                    />
                  </Field>
                  <Field label="Area">
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={form.ospfArea}
                        onChange={e => set('ospfArea', e.target.value)}
                        disabled={form.negateOspf}
                        placeholder="e.g. 0"
                        className={`${inputCls} ${form.negateOspf ? 'opacity-40' : ''}`}
                      />
                      <NoButton
                        active={form.negateOspf}
                        onToggle={() => {
                          set('negateOspf', !form.negateOspf);
                          if (!form.negateOspf) { set('ospfProcess', ''); set('ospfArea', ''); }
                        }}
                        title="Send 'no ip ospf <process> area <area>'"
                      />
                    </div>
                  </Field>
                </div>
                <p className="text-xs text-slate-400">Both Process ID and Area are required to emit an OSPF command.</p>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <Field label="Cost">
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={form.ospfCost}
                        onChange={e => set('ospfCost', e.target.value)}
                        disabled={form.negateOspfCost}
                        placeholder="e.g. 100"
                        className={`${inputCls} ${form.negateOspfCost ? 'opacity-40' : ''}`}
                      />
                      <NoButton
                        active={form.negateOspfCost}
                        onToggle={() => {
                          set('negateOspfCost', !form.negateOspfCost);
                          if (!form.negateOspfCost) set('ospfCost', '');
                        }}
                        title="Send 'no ip ospf cost'"
                      />
                    </div>
                  </Field>
                  <Field label="DR Priority (0–255)">
                    <input
                      type="text"
                      value={form.ospfPriority}
                      onChange={e => set('ospfPriority', e.target.value)}
                      placeholder="e.g. 0"
                      className={inputCls}
                    />
                  </Field>
                  <Field label="Network Type">
                    <SelectWrapper>
                      <select
                        value={form.ospfNetworkType}
                        onChange={e => set('ospfNetworkType', e.target.value as ConfigForm['ospfNetworkType'])}
                        className={selectCls}
                      >
                        <option value="unchanged">Unchanged</option>
                        <option value="broadcast">Broadcast</option>
                        <option value="non-broadcast">Non-Broadcast</option>
                        <option value="point-to-point">Point-to-Point</option>
                        <option value="point-to-multipoint">Point-to-Multipoint</option>
                      </select>
                    </SelectWrapper>
                  </Field>
                </div>
              </div>
            )}

            {/* EIGRP fields */}
            {form.routingProtocol === 'eigrp' && (
              <div className="pl-3 border-l-2 border-blue-100 space-y-3">
                <p className="text-xs text-slate-400">
                  EIGRP participation is configured globally via <span className="font-mono">network</span> under{' '}
                  <span className="font-mono">router eigrp</span>; these fields tune per-interface behavior.
                </p>
                <Field label="AS Number (required)">
                  <input
                    type="text"
                    value={form.eigrpAs}
                    onChange={e => set('eigrpAs', e.target.value)}
                    placeholder="e.g. 100"
                    className={inputCls}
                  />
                </Field>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <Field label="Hello Interval (sec)">
                    <input
                      type="text"
                      value={form.eigrpHelloInterval}
                      onChange={e => set('eigrpHelloInterval', e.target.value)}
                      placeholder="e.g. 5"
                      className={inputCls}
                    />
                  </Field>
                  <Field label="Hold Time (sec)">
                    <input
                      type="text"
                      value={form.eigrpHoldTime}
                      onChange={e => set('eigrpHoldTime', e.target.value)}
                      placeholder="e.g. 15"
                      className={inputCls}
                    />
                  </Field>
                  <Field label="Bandwidth Percent (%)">
                    <input
                      type="text"
                      value={form.eigrpBandwidthPct}
                      onChange={e => set('eigrpBandwidthPct', e.target.value)}
                      placeholder="e.g. 50"
                      className={inputCls}
                    />
                  </Field>
                </div>
                <Field label="Summary Address / Mask">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={form.eigrpSummaryAddress}
                      onChange={e => set('eigrpSummaryAddress', e.target.value)}
                      disabled={form.negateEigrpSummary}
                      placeholder="e.g. 192.168.0.0"
                      className={`${inputCls} ${form.negateEigrpSummary ? 'opacity-40' : ''}`}
                    />
                    <input
                      type="text"
                      value={form.eigrpSummaryMask}
                      onChange={e => set('eigrpSummaryMask', e.target.value)}
                      disabled={form.negateEigrpSummary}
                      placeholder="e.g. 255.255.0.0"
                      className={`${inputCls} ${form.negateEigrpSummary ? 'opacity-40' : ''}`}
                    />
                    <NoButton
                      active={form.negateEigrpSummary}
                      onToggle={() => {
                        set('negateEigrpSummary', !form.negateEigrpSummary);
                        if (!form.negateEigrpSummary) { set('eigrpSummaryAddress', ''); set('eigrpSummaryMask', ''); }
                      }}
                      title="Send 'no ip summary-address eigrp <as> <addr> <mask>'"
                    />
                  </div>
                </Field>
              </div>
            )}

            {/* IS-IS fields */}
            {form.routingProtocol === 'isis' && (
              <div className="pl-3 border-l-2 border-blue-100 space-y-3">
                <Field label="Tag (optional)">
                  <input
                    type="text"
                    value={form.isisTag}
                    onChange={e => set('isisTag', e.target.value)}
                    disabled={form.negateIsis}
                    placeholder="leave blank for tagless"
                    className={`${inputCls} ${form.negateIsis ? 'opacity-40' : ''}`}
                  />
                </Field>
                <label className="flex items-center gap-2 text-sm cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={form.negateIsis}
                    onChange={e => set('negateIsis', e.target.checked)}
                    className="w-4 h-4 accent-red-500"
                  />
                  <span className="text-slate-700">
                    Remove IS-IS from interface (<span className="font-mono text-xs">no ip router isis</span>)
                  </span>
                </label>
                <p className="text-xs text-slate-400">
                  <span className="font-mono">ip router isis</span> is emitted automatically when IS-IS is selected
                  and Remove is not checked.
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <Field label="Circuit Type">
                    <SelectWrapper>
                      <select
                        value={form.isisCircuitType}
                        onChange={e => set('isisCircuitType', e.target.value as ConfigForm['isisCircuitType'])}
                        className={selectCls}
                      >
                        <option value="unchanged">Unchanged</option>
                        <option value="level-1">Level-1</option>
                        <option value="level-1-2">Level-1-2 (default)</option>
                        <option value="level-2-only">Level-2-Only</option>
                      </select>
                    </SelectWrapper>
                  </Field>
                  <Field label="Metric">
                    <input
                      type="text"
                      value={form.isisMetric}
                      onChange={e => set('isisMetric', e.target.value)}
                      placeholder="e.g. 10"
                      className={inputCls}
                    />
                  </Field>
                </div>
              </div>
            )}

            {/* IPv6 */}
            <div>
              <p className="text-xs font-medium text-slate-600 mb-2">IPv6</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <Field label="IPv6 Address (prefix/len)">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={form.ipv6Address}
                      onChange={e => set('ipv6Address', e.target.value)}
                      disabled={form.negateIpv6Address}
                      placeholder="e.g. 2001:db8::1/64"
                      className={`${inputCls} ${form.negateIpv6Address ? 'opacity-40' : ''}`}
                    />
                    <NoButton
                      active={form.negateIpv6Address}
                      onToggle={() => {
                        set('negateIpv6Address', !form.negateIpv6Address);
                        if (!form.negateIpv6Address) set('ipv6Address', '');
                      }}
                      title="Send 'no ipv6 address'"
                    />
                  </div>
                </Field>
                <Field label="IPv6 Enable">
                  <SelectWrapper>
                    <select
                      value={form.ipv6Enable}
                      onChange={e => set('ipv6Enable', e.target.value as ConfigForm['ipv6Enable'])}
                      className={selectCls}
                    >
                      <option value="unchanged">Unchanged</option>
                      <option value="enabled">Enable (link-local only)</option>
                      <option value="disabled">Disable (no ipv6 enable)</option>
                    </select>
                  </SelectWrapper>
                </Field>
              </div>
            </div>

          </div>
        </CollapsibleSection>
      )}

      {/* ── Advanced ─────────────────────────────────────────────── */}
      <CollapsibleSection title="Advanced">
        <div className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <Field label="MTU (bytes)">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={form.mtu}
                  onChange={e => set('mtu', e.target.value)}
                  disabled={form.negateMtu}
                  placeholder="e.g. 9000"
                  className={`${inputCls} ${form.negateMtu ? 'opacity-40' : ''}`}
                />
                <NoButton
                  active={form.negateMtu}
                  onToggle={() => {
                    set('negateMtu', !form.negateMtu);
                    if (!form.negateMtu) set('mtu', '');
                  }}
                  title="Send 'no mtu'"
                />
              </div>
            </Field>
            <Field label="Load Interval (seconds)">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={form.loadInterval}
                  onChange={e => set('loadInterval', e.target.value)}
                  disabled={form.negateLoadInterval}
                  placeholder="e.g. 30"
                  className={`${inputCls} ${form.negateLoadInterval ? 'opacity-40' : ''}`}
                />
                <NoButton
                  active={form.negateLoadInterval}
                  onToggle={() => {
                    set('negateLoadInterval', !form.negateLoadInterval);
                    if (!form.negateLoadInterval) set('loadInterval', '');
                  }}
                  title="Send 'no load-interval'"
                />
              </div>
            </Field>
          </div>

          {/* IP Helper — only useful on routed interfaces */}
          {form.mode === 'routed' && (
            <Field label="IP Helper Address (DHCP Relay)">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={form.ipHelper}
                  onChange={e => set('ipHelper', e.target.value)}
                  disabled={form.negateIpHelper}
                  placeholder="e.g. 10.0.0.1"
                  className={`${inputCls} ${form.negateIpHelper ? 'opacity-40' : ''}`}
                />
                <NoButton
                  active={form.negateIpHelper}
                  onToggle={() => {
                    set('negateIpHelper', !form.negateIpHelper);
                    if (!form.negateIpHelper) set('ipHelper', '');
                  }}
                  title="Send 'no ip helper-address'"
                />
              </div>
            </Field>
          )}
        </div>
      </CollapsibleSection>

    </div>
  );
}
