import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { ApiError, positiveId, route } from '../lib/api';
import { redact } from '../lib/redact';
import { requireRole, type Role } from '../middleware/auth';
import { canonicalAddress, managementAddress, netboxService } from '../services/netbox.service';
import { commands, isCommand, pythonService, type Command } from '../services/python.service';
import { config } from '../config/env';
import { ansibleService } from '../services/ansible.service';

const router = Router();
type User = { username: string; role: Role };
type Job = {
  id: string; deviceId: string; deviceName: string; playbook: Command; triggeredBy: string;
  status: 'running' | 'success' | 'failed'; startedAt: Date; completedAt?: Date; output?: string; error?: string;
};

const jobs = new Map<string, Job>();
const active = new Set<number>();

async function run(id: number, command: Command, user: User) {
  if (command === 'backup_config' && user.role !== 'admin') throw new ApiError(403, 'FORBIDDEN', 'Backup requires an administrator');
  const device = await netboxService.getDeviceById(id);
  if (!device) throw new ApiError(404, 'DEVICE_NOT_FOUND', 'Device not found');
  const address = managementAddress(device);
  const manufacturer = device.device_type?.manufacturer;
  if (!address || device.status?.value !== 'active' || !/^cisco(?: systems)?$/i.test(manufacturer?.name ?? '') &&
      manufacturer?.slug !== 'cisco') {
    throw new ApiError(400, 'INVALID_COMMAND_TARGET', 'An active Cisco device with a NetBox management address is required');
  }
  if (active.has(id)) throw new ApiError(409, 'DEVICE_BUSY', 'A job is running for this device');
  if (active.size >= 4) throw new ApiError(429, 'AUTOMATION_BUSY', 'Automation capacity reached');
  const job: Job = {
    id: randomUUID(), deviceId: String(id), deviceName: redact(device.name || 'Unnamed device'), playbook: command,
    triggeredBy: user.username, status: 'running', startedAt: new Date(),
  };
  if (jobs.size >= 100) {
    const oldestComplete = [...jobs.values()].find(item => item.status !== 'running');
    if (oldestComplete) jobs.delete(oldestComplete.id);
  }
  jobs.set(job.id, job);
  active.add(id);
  try {
    const sites = command === 'backup_config' ? await netboxService.getSites() : [];
    const site = sites.find(site => site.id === device.site?.id);
    const result = await pythonService.runScript(command, address, {
      facility: site?.facility || device.site?.facility || device.site?.slug || 'unknown',
      name: device.name || 'unknown',
    });
    job.status = result.success ? 'success' : 'failed';
    job.output = result.output;
    job.error = result.error;
    return job;
  } catch (error) {
    job.status = 'failed';
    job.error = error instanceof ApiError ? error.message : 'Command execution failed';
    throw error;
  } finally {
    job.completedAt = new Date();
    active.delete(id);
    console.info(JSON.stringify({ event: 'job_finished', jobId: job.id, deviceId: id, command, status: job.status }));
  }
}

function visible(job: Job, user: User) {
  return user.role === 'admin' || job.triggeredBy === user.username;
}

function parseCommand(value: unknown): Command {
  if (!isCommand(value)) throw new ApiError(400, 'INVALID_COMMAND', 'Command is not allowlisted');
  return value;
}

router.post('/run', requireRole('operator'), route(async (req, res) => {
  const job = await run(positiveId(req.body?.deviceId), parseCommand(req.body?.playbook), res.locals.user);
  res.json({ success: job.status === 'success', data: job });
}));
router.post('/backup/:deviceId', requireRole('admin'), route(async (req, res) => {
  const job = await run(positiveId(req.params.deviceId), 'backup_config', res.locals.user);
  res.json({ success: job.status === 'success', data: job });
}));
router.post('/execute', requireRole('operator'), route(async (req, res) => {
  const command = parseCommand(req.body?.playbook);
  let id: number;
  if (req.body.deviceId !== undefined) {
    id = positiveId(req.body.deviceId);
  } else {
    // Legacy clients may supply an address. Resolve it once against NetBox inventory.
    const address = canonicalAddress(req.body.deviceIp);
    if (!address) throw new ApiError(400, 'INVALID_COMMAND_TARGET', 'A NetBox device ID is required');
    const matching = (await netboxService.getDeviceNodes()).filter(device => device.ip === address);
    if (matching.length !== 1) throw new ApiError(404, 'DEVICE_NOT_FOUND', 'Device not found');
    id = matching[0].id;
  }
  const job = await run(id, command, res.locals.user);
  const success = job.status === 'success';
  res.json({ success, error: job.error, data: {
    jobId: job.id, status: success ? 'completed' : 'failed', deviceId: job.deviceId,
    playbook: job.playbook, deviceName: job.deviceName, output: job.output, exitCode: success ? 0 : 1,
  } });
}));
router.get('/jobs', route(async (req, res) => {
  const { deviceId, status } = req.query;
  const accessible = [...jobs.values()].reverse().filter(job => visible(job, res.locals.user) &&
    (!deviceId || job.deviceId === deviceId) && (!status || job.status === status));
  res.json({ success: true, data: accessible });
}));
router.get('/jobs/:id', route(async (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job || !visible(job, res.locals.user)) throw new ApiError(404, 'JOB_NOT_FOUND', 'Job not found');
  res.json({ success: true, data: job });
}));
router.get('/playbooks', route(async (_req, res) => {
  const user: User = res.locals.user;
  const available = user.role === 'viewer' ? [] : Object.entries(commands)
    .filter(([name]) => name !== 'backup_config' || user.role === 'admin')
    .map(([name, description]) => ({ name, description, readOnly: name !== 'backup_config', backend: 'python' }));
  res.json({ success: true, data: available });
}));
router.get('/ansible/test', requireRole('admin'), route(async (_req, res) => {
  const check = config.mock ? { available: false } : await ansibleService.checkAnsible();
  res.json({ success: check.available, data: { ansibleConnected: check.available, ansibleAvailable: check.available } });
}));

export default router;
