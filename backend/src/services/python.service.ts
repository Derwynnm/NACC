import { execFile } from 'node:child_process';
import { isIP } from 'node:net';
import path from 'node:path';
import { promisify } from 'node:util';
import { config } from '../config/env';
import { ApiError } from '../lib/api';
import { redact, runningConfigSummary } from '../lib/redact';

const runFile = promisify(execFile);
export const commands = {
  show_running: 'Get a redacted running configuration summary',
  show_version: 'Get device version and hardware info',
  show_interfaces: 'Get interface status and statistics',
  show_vlan: 'Get VLAN configuration',
  show_power_inline: 'Get PoE power inline status',
  backup_config: 'Back up the running configuration to Gitea',
};

export type Command = keyof typeof commands;
export const isCommand = (name: unknown): name is Command => typeof name === 'string' && Object.hasOwn(commands, name);
type BackupTarget = { facility: string; name: string };
const safeSegment = (value: string) => value.length <= 128 && /^[\w .-]+$/.test(value) && !['.', '..'].includes(value.trim());

function childEnv(backup = false): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    PATH: process.env.PATH,
    LANG: 'C.UTF-8',
    NACC_MANAGED_CHILD: 'true',
    NETWORK_USERNAME: config.network.username,
    NETWORK_PASSWORD: config.network.password,
    NETWORK_SECRET: config.network.secret,
    NETWORK_SSH_KNOWN_HOSTS: config.python.knownHosts,
    REQUESTS_CA_BUNDLE: process.env.REQUESTS_CA_BUNDLE,
    SSL_CERT_FILE: process.env.SSL_CERT_FILE,
  };
  if (backup) {
    env.GITEA_URL = config.gitea.url;
    env.GITEA_TOKEN = config.gitea.token;
    env.GITEA_BACKUP_REPO = config.gitea.backupRepo;
  }
  return env;
}

export class PythonService {
  async available() {
    if (config.mock) return true;
    try {
      await runFile(config.python.executable, ['-I', '-c', 'import netmiko, requests, dotenv'], {
        env: { PATH: process.env.PATH }, timeout: 3000, maxBuffer: 16_384,
      });
      return true;
    } catch {
      return false;
    }
  }

  async runScript(command: Command, address: string, target?: BackupTarget) {
    if (!isCommand(command) || !isIP(address)) {
      throw new ApiError(400, 'INVALID_COMMAND_TARGET', 'Invalid command or device target');
    }
    const backup = command === 'backup_config';
    if (backup && (!target || !safeSegment(target.facility) || !safeSegment(target.name))) {
      throw new ApiError(400, 'INVALID_BACKUP_PATH', 'Inventory does not contain a valid backup destination');
    }
    if (config.mock) return { success: true, output: backup ? 'Mock Gitea backup completed' : `Mock output for ${commands[command]}` };
    if (!config.network.username || !config.network.password || !config.python.knownHosts) {
      throw new ApiError(503, 'AUTOMATION_DISABLED', 'Device access is not configured');
    }
    if (backup && (!config.gitea.url || !config.gitea.token || !/^[\w.-]+\/[\w.-]+$/.test(config.gitea.backupRepo))) {
      throw new ApiError(503, 'BACKUP_DISABLED', 'Gitea backup is not configured');
    }
    const args = ['-I', path.join(config.python.scriptsPath, `${command}.py`), address];
    if (backup && target) args.push(target.facility, target.name);
    try {
      const { stdout } = await runFile(config.python.executable, args, {
        shell: false, env: childEnv(backup), timeout: 120_000, killSignal: 'SIGKILL',
        maxBuffer: 1024 * 1024, cwd: config.python.scriptsPath,
      });
      const output = command === 'show_running' ? runningConfigSummary(stdout) : stdout;
      return { success: true, output: redact(output.trim()).slice(0, 64 * 1024) };
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      return { success: false, error: code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' ? 'Command output limit exceeded' :
        (error as { killed?: boolean }).killed ? 'Command timed out' : 'Command execution failed' };
    }
  }
}

export const pythonService = new PythonService();
