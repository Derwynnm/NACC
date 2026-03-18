/**
 * Shared config form types and command generator used by both DeviceConfig and GroupConfigView.
 */

export interface ConfigForm {
  // ── Interface identity ───────────────────────────────────────────────────
  interfaceName: string;

  // ── Interface Settings ───────────────────────────────────────────────────
  description: string;
  adminState:  'unchanged' | 'up' | 'down';

  // ── Layer 2 / 3 ─────────────────────────────────────────────────────────
  mode:               'unchanged' | 'access' | 'trunk' | 'routed';
  accessVlan:         string;
  trunkAllowedVlans:  string;
  trunkNativeVlan:    string;
  trunkEncapsulation: 'unchanged' | 'dot1q' | 'negotiate';
  nonegotiate:        boolean;
  ipAddress:          string;
  subnetMask:         string;

  // ── Voice VLAN ───────────────────────────────────────────────────────────
  voiceVlan: string;

  // ── Spanning Tree ────────────────────────────────────────────────────────
  portfast:  'unchanged' | 'enabled' | 'trunk' | 'disabled';
  bpduGuard: 'unchanged' | 'enabled' | 'disabled';
  rootGuard: 'unchanged' | 'enabled' | 'disabled';

  // ── Port Security ────────────────────────────────────────────────────────
  portSecurityEnabled:   boolean;
  portSecurityMaxMac:    string;
  portSecurityViolation: 'protect' | 'restrict' | 'shutdown';
  portSecuritySticky:    boolean;

  // ── PoE ──────────────────────────────────────────────────────────────────
  poeMode:        'unchanged' | 'auto' | 'never' | 'static';
  poeConsumption: string;

  // ── Auto QoS ─────────────────────────────────────────────────────────────
  autoQos: 'unchanged' | 'voip-phone' | 'voip-softphone' | 'voip-trust';

  // ── Storm Control ────────────────────────────────────────────────────────
  stormBroadcast:     string;
  stormMulticast:     string;
  stormUnicast:       string;
  stormControlAction: 'unchanged' | 'shutdown' | 'trap';

  // ── Speed & Duplex ───────────────────────────────────────────────────────
  speed:  'unchanged' | 'auto' | '10' | '100' | '1000' | '10000';
  duplex: 'unchanged' | 'auto' | 'full' | 'half';

  // ── EtherChannel ─────────────────────────────────────────────────────────
  channelGroupId:   string;
  channelGroupMode: 'unchanged' | 'active' | 'passive' | 'on' | 'desirable' | 'auto';

  // ── Security Hardening ───────────────────────────────────────────────────
  dhcpSnoopingTrust:  'unchanged' | 'trusted' | 'untrusted';
  arpInspectionTrust: 'unchanged' | 'trusted' | 'untrusted';
  ipSourceGuard:      'unchanged' | 'enabled' | 'disabled';
  udld:               'unchanged' | 'normal' | 'aggressive' | 'disabled';
  cdp:                'unchanged' | 'enabled' | 'disabled';
  lldpTransmit:       'unchanged' | 'enabled' | 'disabled';
  lldpReceive:        'unchanged' | 'enabled' | 'disabled';

  // ── Advanced ─────────────────────────────────────────────────────────────
  mtu:          string;
  ipHelper:     string;
  loadInterval: string;

  // ── Routing & VRF ────────────────────────────────────────────────────────
  vrfName:         string;
  routingProtocol: 'none' | 'ospf' | 'eigrp' | 'isis';
  // OSPF
  ospfProcess:    string;
  ospfArea:       string;
  ospfCost:       string;
  ospfPriority:   string;
  ospfNetworkType: 'unchanged' | 'broadcast' | 'non-broadcast' | 'point-to-point' | 'point-to-multipoint';
  // EIGRP
  eigrpAs:             string;
  eigrpHelloInterval:  string;
  eigrpHoldTime:       string;
  eigrpBandwidthPct:   string;
  eigrpSummaryAddress: string;
  eigrpSummaryMask:    string;
  // IS-IS
  isisTag:         string;
  isisCircuitType: 'unchanged' | 'level-1' | 'level-1-2' | 'level-2-only';
  isisMetric:      string;
  // IPv6
  ipv6Address:    string;
  ipv6Enable:     'unchanged' | 'enabled' | 'disabled';

  // ── Save ─────────────────────────────────────────────────────────────────
  saveConfig: boolean;

  // ── Negation flags ───────────────────────────────────────────────────────
  negateDescription:    boolean;
  negateAccessVlan:     boolean;
  negateAllowedVlans:   boolean;
  negateNativeVlan:     boolean;
  negateIpAddress:      boolean;
  negateNonegotiate:    boolean;
  negateVoiceVlan:      boolean;
  negatePortSecurity:   boolean;
  negatePoeConsumption: boolean;
  negateAutoQos:        boolean;
  negateStormBroadcast: boolean;
  negateStormMulticast: boolean;
  negateStormUnicast:   boolean;
  negateChannelGroup:   boolean;
  negateMtu:            boolean;
  negateIpHelper:       boolean;
  negateLoadInterval:   boolean;
  negateVrf:            boolean;
  negateOspf:           boolean;
  negateOspfCost:       boolean;
  negateEigrpSummary:   boolean;
  negateIsis:           boolean;
  negateIpv6Address:    boolean;
}

export const DEFAULT_FORM: ConfigForm = {
  interfaceName: '',

  description: '',
  adminState:  'unchanged',

  mode:               'unchanged',
  accessVlan:         '',
  trunkAllowedVlans:  '',
  trunkNativeVlan:    '',
  trunkEncapsulation: 'unchanged',
  nonegotiate:        false,
  ipAddress:          '',
  subnetMask:         '',

  voiceVlan: '',

  portfast:  'unchanged',
  bpduGuard: 'unchanged',
  rootGuard: 'unchanged',

  portSecurityEnabled:   false,
  portSecurityMaxMac:    '',
  portSecurityViolation: 'shutdown',
  portSecuritySticky:    false,

  poeMode:        'unchanged',
  poeConsumption: '',

  autoQos: 'unchanged',

  stormBroadcast:     '',
  stormMulticast:     '',
  stormUnicast:       '',
  stormControlAction: 'unchanged',

  speed:  'unchanged',
  duplex: 'unchanged',

  channelGroupId:   '',
  channelGroupMode: 'unchanged',

  dhcpSnoopingTrust:  'unchanged',
  arpInspectionTrust: 'unchanged',
  ipSourceGuard:      'unchanged',
  udld:               'unchanged',
  cdp:                'unchanged',
  lldpTransmit:       'unchanged',
  lldpReceive:        'unchanged',

  mtu:          '',
  ipHelper:     '',
  loadInterval: '',

  vrfName:         '',
  routingProtocol: 'none',
  ospfProcess:    '',
  ospfArea:       '',
  ospfCost:       '',
  ospfPriority:   '',
  ospfNetworkType: 'unchanged',
  eigrpAs:             '',
  eigrpHelloInterval:  '',
  eigrpHoldTime:       '',
  eigrpBandwidthPct:   '',
  eigrpSummaryAddress: '',
  eigrpSummaryMask:    '',
  isisTag:         '',
  isisCircuitType: 'unchanged',
  isisMetric:      '',
  ipv6Address:    '',
  ipv6Enable:     'unchanged',

  saveConfig: false,

  negateDescription:    false,
  negateAccessVlan:     false,
  negateAllowedVlans:   false,
  negateNativeVlan:     false,
  negateIpAddress:      false,
  negateNonegotiate:    false,
  negateVoiceVlan:      false,
  negatePortSecurity:   false,
  negatePoeConsumption: false,
  negateAutoQos:        false,
  negateStormBroadcast: false,
  negateStormMulticast: false,
  negateStormUnicast:   false,
  negateChannelGroup:   false,
  negateMtu:            false,
  negateIpHelper:       false,
  negateLoadInterval:   false,
  negateVrf:            false,
  negateOspf:           false,
  negateOspfCost:       false,
  negateEigrpSummary:   false,
  negateIsis:           false,
  negateIpv6Address:    false,
};

export function generateConfigLines(form: ConfigForm): string[] {
  const lines: string[] = [];

  // ── Description ───────────────────────────────────────────────────────────
  if (form.negateDescription) {
    lines.push('no description');
  } else if (form.description.trim()) {
    lines.push(`description ${form.description.trim()}`);
  }

  // ── Admin State ───────────────────────────────────────────────────────────
  if (form.adminState === 'up')   lines.push('no shutdown');
  if (form.adminState === 'down') lines.push('shutdown');

  // ── Layer 2 / 3 mode ─────────────────────────────────────────────────────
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
    if (form.negateVoiceVlan) {
      lines.push('no switchport voice vlan');
    } else if (form.voiceVlan.trim()) {
      lines.push(`switchport voice vlan ${form.voiceVlan.trim()}`);
    }
    if (form.negateNonegotiate) {
      lines.push('no switchport nonegotiate');
    } else if (form.nonegotiate) {
      lines.push('switchport nonegotiate');
    }
  } else if (form.mode === 'trunk') {
    if (form.trunkEncapsulation !== 'unchanged') {
      lines.push(`switchport trunk encapsulation ${form.trunkEncapsulation}`);
    }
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
    if (form.negateNonegotiate) {
      lines.push('no switchport nonegotiate');
    } else if (form.nonegotiate) {
      lines.push('switchport nonegotiate');
    }
  } else {
    // mode === 'unchanged' — voice VLAN can still be set/removed
    if (form.negateVoiceVlan) {
      lines.push('no switchport voice vlan');
    } else if (form.voiceVlan.trim()) {
      lines.push(`switchport voice vlan ${form.voiceVlan.trim()}`);
    }
  }

  // ── Spanning Tree ─────────────────────────────────────────────────────────
  if (form.portfast === 'enabled')  lines.push('spanning-tree portfast');
  if (form.portfast === 'trunk')    lines.push('spanning-tree portfast trunk');
  if (form.portfast === 'disabled') lines.push('spanning-tree portfast disable');

  if (form.bpduGuard === 'enabled')  lines.push('spanning-tree bpduguard enable');
  if (form.bpduGuard === 'disabled') lines.push('spanning-tree bpduguard disable');

  if (form.rootGuard === 'enabled')  lines.push('spanning-tree guard root');
  if (form.rootGuard === 'disabled') lines.push('no spanning-tree guard root');

  // ── Port Security ─────────────────────────────────────────────────────────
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

  // ── PoE ───────────────────────────────────────────────────────────────────
  if (form.poeMode !== 'unchanged') {
    lines.push(`power inline ${form.poeMode}`);
  }
  if (form.negatePoeConsumption) {
    lines.push('no power inline consumption');
  } else if (form.poeConsumption.trim()) {
    lines.push(`power inline consumption ${form.poeConsumption.trim()}`);
  }

  // ── Auto QoS ──────────────────────────────────────────────────────────────
  if (form.negateAutoQos) {
    lines.push('no auto qos voip');
  } else if (form.autoQos === 'voip-phone') {
    lines.push('auto qos voip cisco-phone');
  } else if (form.autoQos === 'voip-softphone') {
    lines.push('auto qos voip cisco-softphone');
  } else if (form.autoQos === 'voip-trust') {
    lines.push('auto qos voip trust');
  }

  // ── Storm Control ─────────────────────────────────────────────────────────
  if (form.negateStormBroadcast) {
    lines.push('no storm-control broadcast');
  } else if (form.stormBroadcast.trim()) {
    lines.push(`storm-control broadcast level ${form.stormBroadcast.trim()}`);
  }
  if (form.negateStormMulticast) {
    lines.push('no storm-control multicast');
  } else if (form.stormMulticast.trim()) {
    lines.push(`storm-control multicast level ${form.stormMulticast.trim()}`);
  }
  if (form.negateStormUnicast) {
    lines.push('no storm-control unicast');
  } else if (form.stormUnicast.trim()) {
    lines.push(`storm-control unicast level ${form.stormUnicast.trim()}`);
  }
  if (form.stormControlAction !== 'unchanged') {
    lines.push(`storm-control action ${form.stormControlAction}`);
  }

  // ── Speed & Duplex ────────────────────────────────────────────────────────
  if (form.speed  !== 'unchanged') lines.push(`speed ${form.speed}`);
  if (form.duplex !== 'unchanged') lines.push(`duplex ${form.duplex}`);

  // ── EtherChannel ──────────────────────────────────────────────────────────
  if (form.negateChannelGroup) {
    lines.push('no channel-group');
  } else if (form.channelGroupId.trim() && form.channelGroupMode !== 'unchanged') {
    lines.push(`channel-group ${form.channelGroupId.trim()} mode ${form.channelGroupMode}`);
  }

  // ── Security Hardening ────────────────────────────────────────────────────
  if (form.dhcpSnoopingTrust === 'trusted')   lines.push('ip dhcp snooping trust');
  if (form.dhcpSnoopingTrust === 'untrusted') lines.push('no ip dhcp snooping trust');

  if (form.arpInspectionTrust === 'trusted')   lines.push('ip arp inspection trust');
  if (form.arpInspectionTrust === 'untrusted') lines.push('no ip arp inspection trust');

  if (form.ipSourceGuard === 'enabled')  lines.push('ip verify source');
  if (form.ipSourceGuard === 'disabled') lines.push('no ip verify source');

  if (form.udld === 'normal')     lines.push('udld port');
  if (form.udld === 'aggressive') lines.push('udld port aggressive');
  if (form.udld === 'disabled')   lines.push('no udld port');

  if (form.cdp === 'enabled')  lines.push('cdp enable');
  if (form.cdp === 'disabled') lines.push('no cdp enable');

  if (form.lldpTransmit === 'enabled')  lines.push('lldp transmit');
  if (form.lldpTransmit === 'disabled') lines.push('no lldp transmit');

  if (form.lldpReceive === 'enabled')  lines.push('lldp receive');
  if (form.lldpReceive === 'disabled') lines.push('no lldp receive');

  // ── Advanced ──────────────────────────────────────────────────────────────
  if (form.negateMtu) {
    lines.push('no mtu');
  } else if (form.mtu.trim()) {
    lines.push(`mtu ${form.mtu.trim()}`);
  }

  if (form.negateIpHelper) {
    const addr = form.ipHelper.trim();
    lines.push(addr ? `no ip helper-address ${addr}` : 'no ip helper-address');
  } else if (form.ipHelper.trim()) {
    lines.push(`ip helper-address ${form.ipHelper.trim()}`);
  }

  if (form.negateLoadInterval) {
    lines.push('no load-interval');
  } else if (form.loadInterval.trim()) {
    lines.push(`load-interval ${form.loadInterval.trim()}`);
  }

  // ── Routing & VRF ─────────────────────────────────────────────────────────
  if (form.negateVrf) {
    lines.push('no vrf forwarding');
  } else if (form.vrfName.trim()) {
    lines.push(`vrf forwarding ${form.vrfName.trim()}`);
  }

  if (form.routingProtocol === 'ospf') {
    if (form.negateOspf && form.ospfProcess.trim() && form.ospfArea.trim()) {
      lines.push(`no ip ospf ${form.ospfProcess.trim()} area ${form.ospfArea.trim()}`);
    } else if (form.ospfProcess.trim() && form.ospfArea.trim()) {
      lines.push(`ip ospf ${form.ospfProcess.trim()} area ${form.ospfArea.trim()}`);
    }
    if (form.negateOspfCost) {
      lines.push('no ip ospf cost');
    } else if (form.ospfCost.trim()) {
      lines.push(`ip ospf cost ${form.ospfCost.trim()}`);
    }
    if (form.ospfPriority.trim()) lines.push(`ip ospf priority ${form.ospfPriority.trim()}`);
    if (form.ospfNetworkType !== 'unchanged') lines.push(`ip ospf network ${form.ospfNetworkType}`);
  }

  if (form.routingProtocol === 'eigrp' && form.eigrpAs.trim()) {
    const as = form.eigrpAs.trim();
    if (form.eigrpHelloInterval.trim())
      lines.push(`ip hello-interval eigrp ${as} ${form.eigrpHelloInterval.trim()}`);
    if (form.eigrpHoldTime.trim())
      lines.push(`ip hold-time eigrp ${as} ${form.eigrpHoldTime.trim()}`);
    if (form.eigrpBandwidthPct.trim())
      lines.push(`ip bandwidth-percent eigrp ${as} ${form.eigrpBandwidthPct.trim()}`);
    if (form.negateEigrpSummary && form.eigrpSummaryAddress.trim() && form.eigrpSummaryMask.trim()) {
      lines.push(`no ip summary-address eigrp ${as} ${form.eigrpSummaryAddress.trim()} ${form.eigrpSummaryMask.trim()}`);
    } else if (form.eigrpSummaryAddress.trim() && form.eigrpSummaryMask.trim()) {
      lines.push(`ip summary-address eigrp ${as} ${form.eigrpSummaryAddress.trim()} ${form.eigrpSummaryMask.trim()}`);
    }
  }

  if (form.routingProtocol === 'isis') {
    const tag = form.isisTag.trim();
    if (form.negateIsis) {
      lines.push(tag ? `no ip router isis ${tag}` : 'no ip router isis');
    } else {
      lines.push(tag ? `ip router isis ${tag}` : 'ip router isis');
    }
    if (form.isisCircuitType !== 'unchanged')
      lines.push(`isis circuit-type ${form.isisCircuitType}`);
    if (form.isisMetric.trim())
      lines.push(`isis metric ${form.isisMetric.trim()}`);
  }

  if (form.negateIpv6Address) {
    lines.push('no ipv6 address');
  } else if (form.ipv6Address.trim()) {
    lines.push(`ipv6 address ${form.ipv6Address.trim()}`);
  }

  if (form.ipv6Enable === 'enabled')  lines.push('ipv6 enable');
  if (form.ipv6Enable === 'disabled') lines.push('no ipv6 enable');

  return lines;
}
