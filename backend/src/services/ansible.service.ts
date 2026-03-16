/**
 * Ansible execution service.
 *
 * Runs Ansible playbooks directly on the Linux host by shelling out
 * via `bash -c "..."`.
 *
 * Key details:
 *  - Uses dynamic inventory: passes the target device IP directly with a
 *    trailing comma (`-i '10.1.2.3,'`) so Ansible treats it as a one-item list.
 *  - Network device credentials (NETWORK_USERNAME/PASSWORD from .env) are
 *    injected as Ansible extra vars for Cisco IOS SSH connections.
 *  - Commands have a 2-minute timeout and 10MB output buffer for large configs.
 *  - The Ansible project directory (containing ansible.cfg, playbooks/, inventory/)
 *    is set via ANSIBLE_PLAYBOOK_PATH in .env.
 */
import { exec } from 'child_process';
import { promisify } from 'util';
import { config } from '../config/env';

const execAsync = promisify(exec);

interface ExecResult {
  success: boolean;
  stdout: string;
  stderr: string;
  exitCode: number;
}

class AnsibleService {
  /**
   * Execute a command via bash
   */
  async exec(command: string): Promise<ExecResult> {
    try {
      console.log(`[Ansible] Running: ${command}`);

      const { stdout, stderr } = await execAsync(`bash -c "${command.replace(/"/g, '\\"')}"`, {
        timeout: 120000, // 2 minute timeout
        maxBuffer: 10 * 1024 * 1024, // 10MB buffer for large outputs
      });

      return {
        success: true,
        stdout: stdout.trim(),
        stderr: stderr.trim(),
        exitCode: 0,
      };
    } catch (error: any) {
      console.error(`[Ansible] Command failed:`, error.message);
      if (error.stdout) console.error(`[Ansible] stdout:`, error.stdout.trim());
      if (error.stderr) console.error(`[Ansible] stderr:`, error.stderr.trim());
      return {
        success: false,
        stdout: error.stdout?.trim() || '',
        stderr: error.stderr?.trim() || error.message,
        exitCode: error.code || 1,
      };
    }
  }

  /**
   * Execute an Ansible playbook
   * Uses dynamic inventory - passes device IP directly with connection params
   */
  async runAnsiblePlaybook(
    playbook: string,
    deviceIp: string,
    extraVars?: Record<string, string | string[] | boolean>
  ): Promise<ExecResult> {
    const playbookPath = `${config.ansible.playbookPath}/${playbook}.yml`;

    // Build extra vars with connection parameters for Cisco IOS
    const vars = {
      ...extraVars,
      target_host: deviceIp,
      ansible_host: deviceIp,
      ansible_network_os: 'cisco.ios.ios',
      ansible_connection: 'ansible.netcommon.network_cli',
      ansible_become: 'yes',
      ansible_become_method: 'enable',
      // Network device credentials
      ansible_user: config.network.username,
      ansible_password: config.network.password,
      ansible_become_password: config.network.secret || config.network.password,
      // Disable host key checking for paramiko (used by network_cli)
      ansible_host_key_checking: 'false',
      ansible_paramiko_host_key_checking: 'false',
    };
    const varsJson = JSON.stringify(vars).replace(/'/g, "'\\''");

    // Change to Ansible project directory to pick up ansible.cfg, then run playbook.
    // The trailing comma after the IP makes Ansible treat it as a one-item inventory list
    // instead of looking for a file named after the IP address.
    const command = `cd ${config.ansible.playbookPath}/.. && ANSIBLE_HOST_KEY_CHECKING=False ansible-playbook -i '${deviceIp},' ${playbookPath} --extra-vars '${varsJson}'`;

    console.log(`[Ansible] Running playbook: ${command}`);
    return this.exec(command);
  }

  /**
   * Test connectivity (verifies bash and basic execution work)
   */
  async testConnection(): Promise<boolean> {
    try {
      const result = await this.exec('echo "Ansible connection successful"');
      return result.success && result.stdout.includes('Ansible connection successful');
    } catch (error) {
      console.error('[Ansible] Connection test failed:', error);
      return false;
    }
  }

  /**
   * Check if Ansible is available
   */
  async checkAnsible(): Promise<{ available: boolean; version?: string }> {
    try {
      const result = await this.exec('ansible --version | head -1');
      if (result.success) {
        return {
          available: true,
          version: result.stdout,
        };
      }
      return { available: false };
    } catch (error) {
      return { available: false };
    }
  }
}

// Export singleton instance
export const ansibleService = new AnsibleService();
