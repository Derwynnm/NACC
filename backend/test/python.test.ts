import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { config } from '../src/config/env';
import { isCommand, PythonService, type Command } from '../src/services/python.service';

test('Netmiko runner passes validated argv, limits child credentials, and strips sensitive output', async () => {
  const folder = await mkdtemp(path.join(tmpdir(), 'nacc-test-'));
  const original = { mock: config.mock, python: config.python, network: config.network };
  const savedToken = process.env.NETBOX_TOKEN;
  try {
    config.mock = false;
    config.python = { scriptsPath: folder, executable: 'python3', knownHosts: '/dev/null' };
    config.network = { username: 'fixture', password: 'only-for-testing', secret: '' };
    process.env.NETBOX_TOKEN = 'must-not-inherit';
    const runner = new PythonService();
    await writeFile(path.join(folder, 'show_version.py'), [
      'import os, sys',
      'assert sys.argv[1:] == ["192.0.2.10"]',
      'assert "NETBOX_TOKEN" not in os.environ and "GITEA_TOKEN" not in os.environ',
      'print("Device 192.0.2.10 is available")',
    ].join('\n'));
    assert.deepEqual(await runner.runScript('show_version', '192.0.2.10'), {
      success: true, output: 'Device [address] is available',
    });
    await writeFile(path.join(folder, 'show_running.py'), [
      'print("interface GigabitEthernet1")',
      'print(" username hidden secret fixture")',
      'print(" ip address 192.0.2.10 255.255.255.0")',
    ].join('\n'));
    assert.deepEqual(await runner.runScript('show_running', '192.0.2.10'), {
      success: true, output: 'interface GigabitEthernet1',
    });
    assert.equal(isCommand('toString'), false);
    await assert.rejects(runner.runScript('unrecognized_command' as Command, '192.0.2.10'), { code: 'INVALID_COMMAND_TARGET' });
    await assert.rejects(runner.runScript('show_version', 'not-an-address'), { code: 'INVALID_COMMAND_TARGET' });
  } finally {
    Object.assign(config, original);
    if (savedToken === undefined) delete process.env.NETBOX_TOKEN;
    else process.env.NETBOX_TOKEN = savedToken;
    await rm(folder, { recursive: true, force: true });
  }
});
