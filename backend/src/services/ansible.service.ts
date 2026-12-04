import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const runFile = promisify(execFile);

// Existing playbooks remain available to authorized engineers through the Ansible CLI.
export const ansibleService = {
  async checkAnsible() {
    try {
      await runFile('ansible', ['--version'], {
        env: { PATH: process.env.PATH }, timeout: 3000, maxBuffer: 16_384,
      });
      return { available: true };
    } catch {
      return { available: false };
    }
  },
};
