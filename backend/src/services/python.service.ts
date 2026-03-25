/**
 * Python script execution service.
 *
 * Runs Python scripts directly on the Linux host by shelling out via bash.
 * Scripts receive the device IP as their first positional argument and must:
 *   - Print all output to stdout (appears in the frontend terminal)
 *   - Exit 0 on success, non-zero on failure
 *   - Be located in PYTHON_SCRIPTS_PATH (default /opt/nacc/scripts/python)
 *
 * Returns the same ExecResult shape as AnsibleService so the automation
 * router can treat both services interchangeably.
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

class PythonService {
  /**
   * Execute a shell command and capture output.
   * Mirrors the exec pattern from AnsibleService exactly.
   */
  private async exec(command: string): Promise<ExecResult> {
    try {
      console.log(`[Python] Running: ${command}`);

      const { stdout, stderr } = await execAsync(
        `bash -c "${command.replace(/"/g, '\\"')}"`,
        {
          timeout: 120000,            // 2-minute timeout, same as Ansible
          maxBuffer: 10 * 1024 * 1024, // 10MB buffer for large show outputs
        }
      );

      return {
        success: true,
        stdout: stdout.trim(),
        stderr: stderr.trim(),
        exitCode: 0,
      };
    } catch (error: any) {
      console.error(`[Python] Command failed:`, error.message);
      return {
        success: false,
        stdout: error.stdout?.trim() || '',
        stderr: error.stderr?.trim() || error.message,
        exitCode: error.code || 1,
      };
    }
  }

  /**
   * Execute a Python show/backup script.
   * Resolves to PYTHON_SCRIPTS_PATH/<scriptName>.py and passes deviceIp as argv[1].
   * Environment variables from .env (NETWORK_USERNAME, NETWORK_PASSWORD, GITEA_TOKEN, etc.)
   * are automatically inherited by the child process.
   */
  async runScript(scriptName: string, deviceIp: string, extraArgs?: string[]): Promise<ExecResult> {
    const scriptPath = `${config.python.scriptsPath}/${scriptName}.py`;
    const args = extraArgs && extraArgs.length > 0
      ? ' ' + extraArgs.map(a => `"${a.replace(/"/g, '\\"')}"`).join(' ')
      : '';
    return this.exec(`python3 ${scriptPath} ${deviceIp}${args}`);
  }

  /**
   * Execute a Python script that takes no device IP argument (e.g. backup_all.py).
   * Uses a 30-minute timeout to accommodate long-running bulk operations.
   */
  async runScriptNoArgs(scriptName: string, args: string[] = []): Promise<ExecResult> {
    const scriptPath = `${config.python.scriptsPath}/${scriptName}.py`;
    const argsStr = args.map(a => `"${a.replace(/"/g, '\\"')}"`).join(' ');
    const cmd = args.length > 0 ? `python3 ${scriptPath} ${argsStr}` : `python3 ${scriptPath}`;
    try {
      console.log(`[Python] Running: ${cmd}`);
      const { stdout, stderr } = await execAsync(
        `bash -c "${cmd.replace(/"/g, '\\"')}"`,
        { timeout: 30 * 60 * 1000, maxBuffer: 50 * 1024 * 1024 }
      );
      return { success: true, stdout: stdout.trim(), stderr: stderr.trim(), exitCode: 0 };
    } catch (error: any) {
      console.error(`[Python] ${scriptName} failed:`, error.message);
      return {
        success: false,
        stdout: error.stdout?.trim() || '',
        stderr: error.stderr?.trim() || error.message,
        exitCode: error.code || 1,
      };
    }
  }

  /**
   * Execute an arbitrary Python script by absolute path, passing a single file
   * argument.  Used to call backend/lib/config_parser.py directly without
   * requiring it to live in PYTHON_SCRIPTS_PATH.
   * Timeout is short (60 s) because parsing is CPU-only — no SSH involved.
   */
  async runScriptFile(scriptPath: string, filePath: string): Promise<ExecResult> {
    const cmd = `python3 ${scriptPath} ${filePath}`;
    try {
      console.log(`[Python] Running: ${cmd}`);
      const { stdout, stderr } = await execAsync(`bash -c "${cmd.replace(/"/g, '\\"')}"`, {
        timeout: 60_000,
        maxBuffer: 10 * 1024 * 1024,
      });
      return { success: true, stdout: stdout.trim(), stderr: stderr.trim(), exitCode: 0 };
    } catch (error: any) {
      console.error(`[Python] runScriptFile failed:`, error.message);
      return {
        success: false,
        stdout: error.stdout?.trim() || '',
        stderr: error.stderr?.trim() || error.message,
        exitCode: error.code || 1,
      };
    }
  }

  /**
   * Verify python3 is available on the host.
   */
  async checkPython(): Promise<{ available: boolean; version?: string }> {
    const result = await this.exec('python3 --version');
    return {
      available: result.success,
      version: result.stdout || result.stderr,
    };
  }

  /**
   * Verify the scripts directory exists and is readable.
   */
  async checkScriptsPath(): Promise<{ accessible: boolean; path: string }> {
    const scriptsPath = config.python.scriptsPath;
    const result = await this.exec(`test -d ${scriptsPath} && echo "ok"`);
    return {
      accessible: result.success && result.stdout === 'ok',
      path: scriptsPath,
    };
  }
}

// Singleton export, mirroring the ansibleService pattern
export const pythonService = new PythonService();
