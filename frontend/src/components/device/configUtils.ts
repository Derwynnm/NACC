/**
 * Shared config form types and command generator used by both DeviceConfig and GroupConfigView.
 */

export interface ConfigForm {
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

export const DEFAULT_FORM: ConfigForm = {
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

export function generateConfigLines(form: ConfigForm): string[] {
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
