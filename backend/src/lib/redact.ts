import { isIP } from 'node:net';
import { config } from '../config/env';

export function redact(text: string): string {
  const secrets = [config.network.password, config.network.secret, config.netbox.token, config.catalyst.password,
    config.solarwinds.password, config.gitea.token, config.adminPassword];
  for (const secret of secrets) {
    if (secret) text = text.replaceAll(secret, '[redacted]');
  }
  return text
    .replace(/\b(?:https?|ssh):\/\/[^\s<>"']+/gi, '[url]')
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[address]')
    .replace(/[\da-f:.]*:[\da-f:.]+/gi, candidate => isIP(candidate) === 6 ? '[address]' : candidate);
}

// Running configs can contain credentials in vendor-specific commands. Expose only
// structural lines and simple interface settings, with the complete config kept in Gitea.
export function runningConfigSummary(output: string): string {
  return output.split(/\r?\n/).filter(line =>
    /^(?:!|end|interface [\w./-]+| switchport(?: (?:mode (?:access|trunk)|access vlan \d+|trunk native vlan \d+))?| (?:no )?shutdown|vlan \d+)\s*$/.test(line)
  ).join('\n');
}
