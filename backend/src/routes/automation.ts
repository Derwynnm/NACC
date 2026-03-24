/**
 * Automation routes — triggers device commands and tracks job status in-memory.
 * Show commands and backup_config are executed via Python scripts.
 * ANSIBLE_COMMANDS is reserved for future config-push operations.
 */
import { Router, Request, Response } from 'express';
import { writeFile, unlink } from 'fs/promises';
import { netboxService } from '../services/netbox.service';
import { ansibleService } from '../services/ansible.service';
import { pythonService } from '../services/python.service';
import { giteaService } from '../services/gitea.service';
import { config } from '../config/env';

const router = Router();

// In-memory job store
interface Job {
  id: string;
  deviceId: string;
  deviceIp: string;
  deviceName: string;
  playbook: string;
  status: 'pending' | 'running' | 'success' | 'failed';
  output?: string;
  error?: string;
  triggeredBy: string;
  startedAt: Date;
  completedAt?: Date;
}

const jobStore = new Map<string, Job>();

// Helper to generate job ID
function generateJobId(): string {
  return `job-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

// Helper to add a job
function addJob(job: Job): void {
  jobStore.set(job.id, job);
  // Clean up old jobs (keep last 100)
  if (jobStore.size > 100) {
    const oldestKey = jobStore.keys().next().value;
    if (oldestKey) jobStore.delete(oldestKey);
  }
}

// Helper to get a job
function getJob(id: string): Job | undefined {
  return jobStore.get(id);
}

// Helper to get all jobs with optional filters
function getJobs(filters?: { deviceId?: string; status?: string }): Job[] {
  let jobs = Array.from(jobStore.values());
  if (filters?.deviceId) {
    jobs = jobs.filter(j => j.deviceId === filters.deviceId);
  }
  if (filters?.status) {
    jobs = jobs.filter(j => j.status === filters.status);
  }
  return jobs.sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
}

// Commands executed via Python scripts (scripts/python/<name>.py)
const PYTHON_COMMANDS = [
  'show_running',
  'show_version',
  'show_interfaces',
  'show_vlan',
  'show_power_inline',
  'backup_config',        // SSH to device → get running config → push to Gitea API
  'parse_running_config', // SSH → running config → pyATS/Genie → structured JSON
];

// Commands executed via Ansible playbooks
const ANSIBLE_COMMANDS: string[] = [
  'config_push', // Push interface config via cisco.ios.ios_config
];

// Combined allow-list used for validation — keeps existing validation logic unchanged
const ALLOWED_PLAYBOOKS = [...PYTHON_COMMANDS, ...ANSIBLE_COMMANDS];

/**
 * Route a command to the correct execution backend.
 * Python commands run scripts/python/<name>.py with the device IP.
 * Ansible commands run ansible/playbooks/<name>.yml via the Ansible service.
 * Both return the same ExecResult shape { success, stdout, stderr, exitCode }.
 */
async function executeCommand(
  command: string,
  deviceIp: string,
  extraVars?: Record<string, string>
): Promise<{ success: boolean; stdout: string; stderr: string; exitCode: number }> {
  if (PYTHON_COMMANDS.includes(command)) {
    console.log(`[Automation] Dispatching '${command}' to Python`);
    if (command === 'backup_config' && extraVars) {
      const extraArgs = [
        extraVars.facility_id || 'unknown',
        extraVars.device_name || 'unknown',
      ];
      return pythonService.runScript(command, deviceIp, extraArgs);
    }
    return pythonService.runScript(command, deviceIp);
  }
  console.log(`[Automation] Dispatching '${command}' to Ansible`);
  return ansibleService.runAnsiblePlaybook(command, deviceIp, extraVars);
}

/**
 * POST /api/automation/run
 * Trigger an Ansible playbook
 */
router.post('/run', async (req: Request, res: Response) => {
  try {
    const { deviceId, playbook, extraVars } = req.body;

    // Validate required fields
    if (!deviceId || !playbook) {
      res.status(400).json({
        success: false,
        error: 'deviceId and playbook are required',
      });
      return;
    }

    // Validate playbook is allowed (PoC safety)
    if (!ALLOWED_PLAYBOOKS.includes(playbook)) {
      res.status(400).json({
        success: false,
        error: `Playbook '${playbook}' not allowed. Allowed playbooks: ${ALLOWED_PLAYBOOKS.join(', ')}`,
      });
      return;
    }

    // Get device from NetBox
    const device = await netboxService.getDeviceById(parseInt(deviceId, 10));
    if (!device) {
      res.status(404).json({
        success: false,
        error: `Device with ID ${deviceId} not found`,
      });
      return;
    }

    // Get device IP
    const deviceIp = device.primary_ip4?.address?.split('/')[0] ||
      device.primary_ip?.address?.split('/')[0];
    if (!deviceIp) {
      res.status(400).json({
        success: false,
        error: `Device ${device.name} has no IP address configured`,
      });
      return;
    }

    // Create job record
    const jobId = generateJobId();
    const triggeredBy = (req as any).user?.username || 'unknown';
    const job: Job = {
      id: jobId,
      deviceId: String(deviceId),
      deviceIp,
      deviceName: device.name || 'Unknown',
      playbook,
      status: 'running',
      triggeredBy,
      startedAt: new Date(),
    };
    addJob(job);

    console.log(`[Automation] Starting job ${jobId}: playbook=${playbook}, device=${device.name} (${deviceIp}), user=${triggeredBy}`);

    // Execute via Python or Ansible depending on command type
    const result = await executeCommand(playbook, deviceIp, extraVars);

    // Update job with results
    if (result.success) {
      job.status = 'success';
      job.output = result.stdout;
      job.completedAt = new Date();
      console.log(`[Automation] Job ${jobId} completed successfully`);
    } else {
      job.status = 'failed';
      job.output = result.stdout;
      job.error = result.stderr || 'Command execution failed';
      job.completedAt = new Date();
      console.error(`[Automation] Job ${jobId} failed: ${job.error}`);
    }

    res.json({
      success: result.success,
      data: {
        id: job.id,
        deviceId: job.deviceId,
        deviceIp: job.deviceIp,
        deviceName: job.deviceName,
        playbook: job.playbook,
        status: job.status,
        output: job.output,
        error: job.error,
        triggeredBy: job.triggeredBy,
        startedAt: job.startedAt,
        completedAt: job.completedAt,
      },
      message: result.success
        ? `Executed ${playbook} on ${device.name} (${deviceIp})`
        : `Failed to execute ${playbook} on ${device.name}`,
    });
  } catch (error) {
    console.error('Failed to trigger automation:', error);
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to trigger automation workflow',
    });
  }
});

/**
 * POST /api/automation/backup/:deviceId
 * Trigger config backup to Gitea via direct SSH
 */
router.post('/backup/:deviceId', async (req: Request, res: Response) => {
  try {
    const { deviceId } = req.params;

    // Get device from NetBox
    const device = await netboxService.getDeviceById(parseInt(deviceId, 10));
    if (!device) {
      res.status(404).json({
        success: false,
        error: `Device with ID ${deviceId} not found`,
      });
      return;
    }

    // Get device IP
    const deviceIp = device.primary_ip4?.address?.split('/')[0] ||
      device.primary_ip?.address?.split('/')[0];
    if (!deviceIp) {
      res.status(400).json({
        success: false,
        error: `Device ${device.name} has no IP address configured`,
      });
      return;
    }

    // Create job record
    const jobId = generateJobId();
    const triggeredBy = (req as any).user?.username || 'unknown';
    const job: Job = {
      id: jobId,
      deviceId: String(deviceId),
      deviceIp,
      deviceName: device.name || 'Unknown',
      playbook: 'backup_config',
      status: 'running',
      triggeredBy,
      startedAt: new Date(),
    };
    addJob(job);

    console.log(`[Automation] Starting backup job ${jobId}: device=${device.name} (${deviceIp}), user=${triggeredBy}`);

    // Execute backup via Python script (SSH to device → push to Gitea API)
    const extraVars = {
      device_name: device.name,
      facility_id: device.site?.facility || device.site?.slug || 'unknown',
    };
    const result = await executeCommand('backup_config', deviceIp, extraVars);

    // Update job with results
    if (result.success) {
      job.status = 'success';
      job.output = result.stdout;
      job.completedAt = new Date();
      console.log(`[Automation] Backup job ${jobId} completed successfully`);
    } else {
      job.status = 'failed';
      job.output = result.stdout;
      job.error = result.stderr || 'Config backup failed';
      job.completedAt = new Date();
      console.error(`[Automation] Backup job ${jobId} failed: ${job.error}`);
    }

    res.json({
      success: result.success,
      data: {
        id: job.id,
        deviceId: job.deviceId,
        deviceIp: job.deviceIp,
        deviceName: job.deviceName,
        playbook: job.playbook,
        status: job.status,
        output: job.output,
        error: job.error,
        triggeredBy: job.triggeredBy,
        startedAt: job.startedAt,
        completedAt: job.completedAt,
      },
      message: result.success
        ? `Config backup completed for ${device.name}`
        : `Config backup failed for ${device.name}`,
    });
  } catch (error) {
    console.error('Failed to trigger backup:', error);
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to trigger config backup',
    });
  }
});

/**
 * POST /api/automation/backup-all
 * Back up running configs for all active NetBox devices in parallel.
 * Responds immediately with a job ID; backup_all.py runs in the background.
 * Poll GET /api/automation/jobs/:id to track progress and final status.
 */
router.post('/backup-all', async (req: Request, res: Response) => {
  try {
    const jobId = generateJobId();
    const triggeredBy = (req as any).user?.username || 'unknown';

    // Fetch NACC's filtered inventory (access-switch + distribution-switch, active only)
    // and build a site facility lookup so facility IDs match what's already in Gitea.
    const [sites, devices] = await Promise.all([
      netboxService.getSites(),
      netboxService.getDevices(),
    ]);
    const siteIdToFacility = new Map<number, string>();
    for (const site of sites) {
      if (site.facility) siteIdToFacility.set(site.id, site.facility);
    }
    const deviceList = devices
      .filter(d => d.primary_ip4?.address || d.primary_ip?.address)
      .map(d => ({
        ip: (d.primary_ip4?.address || d.primary_ip?.address || '').split('/')[0],
        name: d.name,
        facility_id: d.site ? (siteIdToFacility.get(d.site.id) || d.site.slug || 'unknown') : 'unknown',
      }));

    if (deviceList.length === 0) {
      res.status(400).json({ success: false, error: 'No devices with IP addresses found in NACC inventory' });
      return;
    }

    // Write device list to temp file — script reads this instead of querying NetBox directly
    const tmpFile = `/tmp/nacc-backup-${jobId}.json`;
    await writeFile(tmpFile, JSON.stringify(deviceList));

    const job: Job = {
      id: jobId,
      deviceId: 'all',
      deviceIp: 'all',
      deviceName: `All Devices (${deviceList.length})`,
      playbook: 'backup_all',
      status: 'running',
      triggeredBy,
      startedAt: new Date(),
    };
    addJob(job);

    console.log(`[Automation] Starting backup-all job ${jobId}: ${deviceList.length} devices, user=${triggeredBy}`);

    // Respond immediately so the frontend can start polling
    res.json({ success: true, data: job });

    // Run backup_all.py in the background — pass temp file path as argv[1]
    pythonService.runScriptNoArgs('backup_all', [tmpFile]).then((result) => {
      job.status = result.success ? 'success' : 'failed';
      job.output = result.stdout;
      job.completedAt = new Date();
      if (!result.success) {
        job.error = result.stderr || 'backup_all failed';
        console.error(`[Automation] backup-all job ${jobId} failed: ${job.error}`);
      } else {
        console.log(`[Automation] backup-all job ${jobId} completed`);
      }
      unlink(tmpFile).catch(() => {}); // cleanup temp file
    }).catch((err: Error) => {
      job.status = 'failed';
      job.error = err?.message || 'backup_all process error';
      job.completedAt = new Date();
      console.error(`[Automation] backup-all job ${jobId} process error:`, err);
      unlink(tmpFile).catch(() => {}); // cleanup temp file
    });
  } catch (error) {
    console.error('Failed to start backup-all:', error);
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to start backup-all',
    });
  }
});

/**
 * POST /api/automation/config-push
 * Push interface configuration to a device via Ansible ios_config.
 * Responds immediately with a job ID; playbook runs in the background.
 * Body: { deviceId, configLines: string[], parentCmd: string, saveConfig: boolean }
 */
router.post('/config-push', async (req: Request, res: Response) => {
  try {
    const { deviceId, configLines, parentCmd, saveConfig } = req.body;

    if (!deviceId || !Array.isArray(configLines) || configLines.length === 0 || !parentCmd) {
      res.status(400).json({
        success: false,
        error: 'deviceId, configLines (non-empty array), and parentCmd are required',
      });
      return;
    }

    const device = await netboxService.getDeviceById(parseInt(deviceId, 10));
    if (!device) {
      res.status(404).json({ success: false, error: `Device ${deviceId} not found` });
      return;
    }

    const deviceIp = device.primary_ip4?.address?.split('/')[0] ||
      device.primary_ip?.address?.split('/')[0];
    if (!deviceIp) {
      res.status(400).json({ success: false, error: `Device ${device.name} has no IP address` });
      return;
    }

    const jobId = generateJobId();
    const triggeredBy = (req as any).user?.username || 'unknown';
    const job: Job = {
      id: jobId,
      deviceId: String(deviceId),
      deviceIp,
      deviceName: device.name || 'Unknown',
      playbook: 'config_push',
      status: 'running',
      triggeredBy,
      startedAt: new Date(),
    };
    addJob(job);

    console.log(`[Automation] Config-push job ${jobId}: device=${device.name} (${deviceIp}), lines=${configLines.length}, save=${saveConfig}, user=${triggeredBy}`);

    // Respond immediately so the frontend can start polling
    res.json({ success: true, data: job });

    // Run Ansible in the background
    ansibleService.runAnsiblePlaybook('config_push', deviceIp, {
      config_lines: configLines,
      parent_cmd: parentCmd,
      save_config: Boolean(saveConfig),
    }).then((result) => {
      job.status = result.success ? 'success' : 'failed';
      job.output = result.stdout;
      job.completedAt = new Date();
      if (!result.success) {
        job.error = result.stderr || 'config_push failed';
        console.error(`[Automation] Config-push job ${jobId} failed: ${job.error}`);
      } else {
        console.log(`[Automation] Config-push job ${jobId} completed`);
      }
    }).catch((err: Error) => {
      job.status = 'failed';
      job.error = err?.message || 'config_push process error';
      job.completedAt = new Date();
      console.error(`[Automation] Config-push job ${jobId} process error:`, err);
    });
  } catch (error) {
    console.error('Failed to start config-push:', error);
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to start config push',
    });
  }
});

/**
 * GET /api/automation/jobs/:id
 * Get job status
 */
router.get('/jobs/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const job = getJob(id);

    if (!job) {
      res.status(404).json({
        success: false,
        error: `Job ${id} not found`,
      });
      return;
    }

    res.json({ success: true, data: job });
  } catch (error) {
    console.error('Failed to get job:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to get job status',
    });
  }
});

/**
 * GET /api/automation/jobs
 * Get all jobs (optionally filtered)
 */
router.get('/jobs', async (req: Request, res: Response) => {
  try {
    const { deviceId, status } = req.query;
    const jobs = getJobs({
      deviceId: deviceId as string | undefined,
      status: status as string | undefined,
    });

    res.json({ success: true, data: jobs });
  } catch (error) {
    console.error('Failed to get jobs:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to get jobs',
    });
  }
});

/**
 * POST /api/automation/execute
 * Execute an Ansible playbook via Ansible
 */
router.post('/execute', async (req: Request, res: Response) => {
  try {
    const { deviceIp, playbook, jobId, deviceName, facilityId, extraVars } = req.body;

    // Validate required fields
    if (!deviceIp || !playbook) {
      res.status(400).json({
        success: false,
        error: 'deviceIp and playbook are required',
      });
      return;
    }

    // Validate playbook is allowed
    if (!ALLOWED_PLAYBOOKS.includes(playbook)) {
      res.status(400).json({
        success: false,
        error: `Playbook '${playbook}' not allowed`,
      });
      return;
    }

    const currentJobId = jobId || `job-${Date.now()}`;
    console.log(`[Automation] Execute request: playbook=${playbook}, device=${deviceIp}, job=${currentJobId}`);

    // Execute via Python or Ansible depending on command type
    const result = await executeCommand(playbook, deviceIp, extraVars);

    if (result.success) {
      console.log(`[Automation] Job ${currentJobId} completed successfully`);
      res.json({
        success: true,
        data: {
          jobId: currentJobId,
          status: 'completed',
          deviceIp,
          playbook,
          deviceName,
          facilityId,
          exitCode: result.exitCode,
          output: result.stdout,
          stderr: result.stderr,
        },
      });
    } else {
      console.error(`[Automation] Job ${currentJobId} failed: ${result.stderr}`);
      res.status(500).json({
        success: false,
        error: result.stderr || 'Ansible playbook execution failed',
        data: {
          jobId: currentJobId,
          status: 'failed',
          deviceIp,
          playbook,
          deviceName,
          facilityId,
          exitCode: result.exitCode,
          output: result.stdout,
          stderr: result.stderr,
        },
      });
    }
  } catch (error) {
    console.error('Failed to execute automation:', error);
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to execute automation',
    });
  }
});

/**
 * GET /api/automation/ansible/test
 * Test Ansible availability
 */
router.get('/ansible/test', async (_req: Request, res: Response) => {
  try {
    const connected = await ansibleService.testConnection();
    const ansible = await ansibleService.checkAnsible();

    res.json({
      success: connected,
      data: {
        ansibleConnected: connected,
        ansibleAvailable: ansible.available,
        ansibleVersion: ansible.version,
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Failed to test Ansible connection',
    });
  }
});

/**
 * GET /api/automation/playbooks
 * Get list of available playbooks
 */
router.get('/playbooks', async (_req: Request, res: Response) => {
  res.json({
    success: true,
    data: ALLOWED_PLAYBOOKS.map(name => ({
      name,
      description: getPlaybookDescription(name),
      readOnly: !name.includes('backup'), // backup writes to Gitea, not device
      backend: PYTHON_COMMANDS.includes(name) ? 'python' : 'ansible',
    })),
  });
});

/**
 * GET /api/automation/interfaces/:deviceId
 * Run show interfaces status on a device and return a structured interface list.
 * Result is derived from show_interfaces.py output (which includes show interfaces status).
 * Cached for 5 minutes per device in interfaceCache to avoid repeated SSH connections.
 */
const interfaceCache = new Map<string, { data: object[]; expiresAt: number }>();

function parseShowInterfacesStatus(output: string): object[] {
  const interfaces: object[] = [];
  const lines = output.split('\n');
  // Locate the "show interfaces status" table by its column header line.
  // We cannot rely on the command echo because Netmiko strips it; instead we
  // look for the "Port  Name  Status  Vlan  Duplex  Speed  Type" header row.
  let inStatusSection = false;
  for (const line of lines) {
    // The column header marks the start of the status table
    if (/^\s*Port\s+Name\s+Status\s+Vlan/i.test(line)) { inStatusSection = true; continue; }
    if (!inStatusSection) continue;
    // Blank or prompt line ends the section
    if (!line.trim() || line.startsWith('#') || /^[A-Z][\w-]+#/.test(line)) {
      if (interfaces.length > 0) break;
      continue;
    }
    // Parse: Port Name(optional) Status Vlan Duplex Speed Type
    // Cisco output uses fixed-ish columns; split by 2+ spaces for robustness
    const parts = line.trim().split(/\s{2,}/);
    if (parts.length < 3) continue;
    const shortName = parts[0];
    if (!/^[A-Za-z]/.test(shortName)) continue; // skip non-port lines

    // Expand abbreviated port name to full name
    const fullName = shortName
      .replace(/^Gi(\d)/, 'GigabitEthernet$1')
      .replace(/^Te(\d)/, 'TenGigabitEthernet$1')
      .replace(/^Fa(\d)/, 'FastEthernet$1')
      .replace(/^Po(\d)/, 'Port-channel$1')
      .replace(/^Vl(\d)/, 'Vlan$1')
      .replace(/^Tw(\d)/, 'TwoGigabitEthernet$1')
      .replace(/^Hu(\d)/, 'HundredGigE$1')
      .replace(/^Fo(\d)/, 'FortyGigabitEthernet$1');

    // Stack member = first digit in port number (Gi1/0/1 → 1, Gi2/0/1 → 2)
    const stackMatch = shortName.match(/[A-Za-z]+(\d+)\//);
    const switchNum = stackMatch ? parseInt(stackMatch[1], 10) : 1;

    // Determine offset: if description is present, parts shift
    // parts[1] could be name/description or status
    let description = '';
    let statusIdx = 1;
    if (parts.length >= 5 && !/^(connected|notconnect|disabled|err-disabled|sfpAbsent|faulty)$/i.test(parts[1])) {
      description = parts[1];
      statusIdx = 2;
    }
    const status   = (parts[statusIdx]   ?? '').toLowerCase().replace('-', '_');
    const vlan     = parts[statusIdx + 1] ?? '';
    const speed    = parts[statusIdx + 3] ?? parts[statusIdx + 2] ?? '';

    interfaces.push({
      name: fullName,
      shortName,
      switchNum,
      description,
      status: ['connected', 'notconnect', 'disabled', 'err_disabled'].includes(status) ? status : 'notconnect',
      vlan,
      speed: speed.replace('a-', ''),
    });
  }
  return interfaces;
}

router.get('/interfaces/:deviceId', async (req: Request, res: Response) => {
  try {
    const deviceId = parseInt(req.params.deviceId, 10);
    const cacheKey = String(deviceId);
    const now = Date.now();
    // ?refresh=true bypasses the cache and forces a live SSH fetch
    if (req.query.refresh === 'true') {
      interfaceCache.delete(cacheKey);
    }
    const cached = interfaceCache.get(cacheKey);
    // Don't serve a cached empty result — re-fetch if the previous parse returned nothing
    if (cached && cached.expiresAt > now && cached.data.length > 0) {
      res.json({ success: true, data: cached.data });
      return;
    }

    const device = await netboxService.getDeviceById(deviceId);
    if (!device) {
      res.status(404).json({ success: false, error: `Device ${deviceId} not found` });
      return;
    }
    const deviceIp = device.primary_ip4?.address?.split('/')[0] || device.primary_ip?.address?.split('/')[0];
    if (!deviceIp) {
      res.status(400).json({ success: false, error: `Device ${device.name} has no IP` });
      return;
    }

    const result = await pythonService.runScript('show_interfaces', deviceIp);
    if (!result.success) {
      res.status(500).json({ success: false, error: result.stderr || 'Failed to fetch interfaces' });
      return;
    }

    const interfaces = parseShowInterfacesStatus(result.stdout);
    interfaceCache.set(cacheKey, { data: interfaces, expiresAt: now + 5 * 60 * 1000 });
    res.json({ success: true, data: interfaces });
  } catch (error) {
    res.status(500).json({ success: false, error: error instanceof Error ? error.message : 'Failed to fetch interfaces' });
  }
});

/**
 * POST /api/automation/config-push-bulk
 * Push the same interface config to multiple devices in parallel.
 * Body: { deviceIds: number[], configLines: string[], parentCmd: string, saveConfig: boolean }
 * Responds immediately with all job objects; each runs in the background.
 */
router.post('/config-push-bulk', async (req: Request, res: Response) => {
  try {
    const { deviceIds, configLines, parentCmd, saveConfig } = req.body;

    if (!Array.isArray(deviceIds) || deviceIds.length === 0 ||
        !Array.isArray(configLines) || configLines.length === 0 || !parentCmd) {
      res.status(400).json({
        success: false,
        error: 'deviceIds (non-empty array), configLines (non-empty array), and parentCmd are required',
      });
      return;
    }

    const triggeredBy = (req as any).user?.username || 'unknown';

    // Resolve all devices first to validate IPs
    const deviceResolutions = await Promise.all(
      deviceIds.map(async (id: number) => {
        const device = await netboxService.getDeviceById(id);
        if (!device) return null;
        const ip = device.primary_ip4?.address?.split('/')[0] || device.primary_ip?.address?.split('/')[0];
        return { id, device, ip };
      })
    );

    const valid = deviceResolutions.filter((r): r is NonNullable<typeof r> => r !== null && !!r.ip);
    if (valid.length === 0) {
      res.status(400).json({ success: false, error: 'No valid devices with IP addresses found' });
      return;
    }

    // Create a job for each device immediately
    const jobs = valid.map(({ id, device, ip }) => {
      const jobId = generateJobId();
      const job: Job = {
        id: jobId,
        deviceId: String(id),
        deviceIp: ip!,
        deviceName: device.name || 'Unknown',
        playbook: 'config_push',
        status: 'running',
        triggeredBy,
        startedAt: new Date(),
      };
      addJob(job);
      return { job, ip: ip! };
    });

    // Respond immediately with all jobs
    res.json({ success: true, data: { jobs: jobs.map(j => j.job) } });

    // Execute all in parallel, each updating its own job
    await Promise.all(
      jobs.map(({ job, ip }) =>
        ansibleService.runAnsiblePlaybook('config_push', ip, {
          config_lines: configLines,
          parent_cmd: parentCmd,
          save_config: Boolean(saveConfig),
        }).then((result) => {
          job.status = result.success ? 'success' : 'failed';
          job.output = result.stdout;
          job.completedAt = new Date();
          if (!result.success) job.error = result.stderr || 'config_push failed';
        }).catch((err: Error) => {
          job.status = 'failed';
          job.error = err?.message || 'config_push process error';
          job.completedAt = new Date();
        })
      )
    );
  } catch (error) {
    console.error('Failed to start config-push-bulk:', error);
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to start bulk config push',
    });
  }
});

/**
 * GET /api/automation/restore-preview/:deviceId
 * Fetch the diff between the last two Gitea backups for this device.
 * Returns a RestoreDiff showing which interface lines changed and what commands would revert them.
 * Safe — read-only, no device changes.
 */
router.get('/restore-preview/:deviceId', async (req: Request, res: Response) => {
  try {
    const deviceId = parseInt(req.params.deviceId, 10);
    const device = await netboxService.getDeviceById(deviceId);
    if (!device) {
      res.status(404).json({ success: false, error: `Device ${deviceId} not found` });
      return;
    }

    const facilityId  = (device.site as any)?.facility || (device.site as any)?.slug || 'unknown';
    const deviceName  = device.name || 'unknown';

    const diff = await giteaService.getRestoreDiff(facilityId, deviceName);
    res.json({ success: true, data: diff });
  } catch (error) {
    console.error('Failed to get restore preview:', error);
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to fetch restore preview',
    });
  }
});

/**
 * POST /api/automation/restore
 * Execute a diff-based config restore for a device.
 * Verifies password before executing. Pushes inverse commands via Ansible ios_config.
 * Body: { deviceId: number, password: string, saveConfig: boolean }
 */
router.post('/restore', async (req: Request, res: Response) => {
  try {
    const { deviceId, password, saveConfig } = req.body;

    if (!deviceId || !password) {
      res.status(400).json({ success: false, error: 'deviceId and password are required' });
      return;
    }

    // Password check (guards against accidental clicks; RBAC to come)
    if (password !== config.adminPassword) {
      res.status(401).json({ success: false, error: 'Incorrect password' });
      return;
    }

    const device = await netboxService.getDeviceById(parseInt(deviceId, 10));
    if (!device) {
      res.status(404).json({ success: false, error: `Device ${deviceId} not found` });
      return;
    }
    const deviceIp = device.primary_ip4?.address?.split('/')[0] || device.primary_ip?.address?.split('/')[0];
    if (!deviceIp) {
      res.status(400).json({ success: false, error: `Device ${device.name} has no IP` });
      return;
    }

    const facilityId = (device.site as any)?.facility || (device.site as any)?.slug || 'unknown';
    const deviceName = device.name || 'unknown';
    const diff = await giteaService.getRestoreDiff(facilityId, deviceName);

    if (!diff.hasChanges) {
      res.status(400).json({ success: false, error: 'No changes to restore — device config matches previous backup' });
      return;
    }

    const triggeredBy = (req as any).user?.username || 'unknown';

    // Create one job per changed interface
    const jobs: Job[] = diff.changes.map((change) => {
      const job: Job = {
        id: generateJobId(),
        deviceId: String(deviceId),
        deviceIp,
        deviceName: device.name || 'Unknown',
        playbook: 'config_push',
        status: 'running',
        triggeredBy,
        startedAt: new Date(),
      };
      addJob(job);
      return job;
    });

    res.json({ success: true, data: { jobs } });

    // Execute restore sequentially — order matters for IOS config context
    for (let i = 0; i < diff.changes.length; i++) {
      const change = diff.changes[i];
      const job    = jobs[i];
      try {
        const result = await ansibleService.runAnsiblePlaybook('config_push', deviceIp, {
          config_lines: change.restoreCommands,
          parent_cmd: `interface ${change.interfaceName}`,
          save_config: i === diff.changes.length - 1 ? Boolean(saveConfig) : false,
        });
        job.status = result.success ? 'success' : 'failed';
        job.output = result.stdout;
        job.completedAt = new Date();
        if (!result.success) job.error = result.stderr || 'restore failed';
      } catch (err: any) {
        job.status = 'failed';
        job.error = err?.message || 'restore process error';
        job.completedAt = new Date();
      }
    }
  } catch (error) {
    console.error('Failed to execute restore:', error);
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to execute restore',
    });
  }
});

function getPlaybookDescription(name: string): string {
  const descriptions: Record<string, string> = {
    show_running: 'Get device running configuration',
    show_version: 'Get device version and hardware info',
    show_interfaces: 'Get interface status and statistics',
    show_vlan: 'Get VLAN configuration',
    show_power_inline: 'Get PoE power inline status',
    backup_config: 'Backup configuration to Gitea',
    config_push: 'Push interface configuration via Ansible',
  };
  return descriptions[name] || name;
}

export default router;
