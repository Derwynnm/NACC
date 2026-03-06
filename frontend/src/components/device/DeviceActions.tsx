import { useState, useEffect, useRef } from 'react';
import { Download, Terminal, Loader2, AlertTriangle, Zap, Play } from 'lucide-react';
import { useRunPlaybook, useBackupConfig, useJob } from '../../api/client';
import { useCommandStore } from '../../store/commandStore';
import type { DeviceNode } from '../../types';

interface DeviceActionsProps {
  device: DeviceNode;
}

export default function DeviceActions({ device }: DeviceActionsProps) {
  const runPlaybook  = useRunPlaybook();
  const backupConfig = useBackupConfig();
  const [activeJob,       setActiveJob]       = useState<string | null>(null);
  const [activeCommandId, setActiveCommandId] = useState<string | null>(null);
  const prevJobStatus = useRef<string | null>(null);

  const { data: jobData }              = useJob(activeJob || '');
  const { addCommand, updateCommand }  = useCommandStore();

  useEffect(() => {
    if (jobData && activeCommandId && jobData.status !== prevJobStatus.current) {
      prevJobStatus.current = jobData.status;
      updateCommand(activeCommandId, {
        status: jobData.status,
        output: jobData.output,
        error:  jobData.error,
      });
      if (jobData.status === 'success' || jobData.status === 'failed') {
        setTimeout(() => {
          setActiveJob(null);
          setActiveCommandId(null);
          prevJobStatus.current = null;
        }, 1000);
      }
    }
  }, [jobData, activeCommandId, updateCommand]);

  const handleRunPlaybook = async (playbookName: string) => {
    const cmdId = addCommand({
      deviceId:   device.id,
      deviceName: device.name,
      playbook:   playbookName,
      status:     'pending',
    });
    setActiveCommandId(cmdId);
    try {
      const result = await runPlaybook.mutateAsync({ deviceId: device.id, playbook: playbookName });
      setActiveJob(result.id);
    } catch (error) {
      updateCommand(cmdId, {
        status: 'failed',
        error:  error instanceof Error ? error.message : 'Failed to start playbook',
      });
    }
  };

  const handleBackup = async () => {
    const cmdId = addCommand({
      deviceId:   device.id,
      deviceName: device.name,
      playbook:   'backup_config',
      status:     'pending',
    });
    setActiveCommandId(cmdId);
    try {
      const result = await backupConfig.mutateAsync(device.id);
      setActiveJob(result.id);
    } catch (error) {
      updateCommand(cmdId, {
        status: 'failed',
        error:  error instanceof Error ? error.message : 'Failed to start backup',
      });
    }
  };

  const isRunning = runPlaybook.isPending || backupConfig.isPending;

  return (
    <div className="card">
      {/* Header */}
      <div className="card-header">
        <div className="p-2 bg-blue-100 rounded-lg">
          <Terminal className="w-5 h-5 text-blue-600" />
        </div>
        <div>
          <h3 className="font-semibold text-slate-800">Automation Actions</h3>
          <p className="text-xs text-slate-500">Execute read-only commands via Ansible</p>
        </div>
      </div>

      <div className="p-5 space-y-4">
        {/* Safety notice */}
        <div className="flex items-start gap-2 p-3 bg-blue-50 border border-blue-200 rounded-lg">
          <AlertTriangle className="w-4 h-4 text-blue-600 mt-0.5 flex-shrink-0" />
          <p className="text-sm text-blue-700">
            <strong>PoC Mode:</strong> Only read-only commands are available.
            No configuration changes will be made to devices.
          </p>
        </div>

        {/* Action grid */}
        <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5">
          <ActionButton icon={<Play    className="w-4 h-4" />} label="Show Version"    description="Device info"       onClick={() => handleRunPlaybook('show_version')}       disabled={isRunning} />
          <ActionButton icon={<Play    className="w-4 h-4" />} label="Show Interfaces" description="Interface status"  onClick={() => handleRunPlaybook('show_interfaces')}    disabled={isRunning} />
          <ActionButton icon={<Play    className="w-4 h-4" />} label="Show VLANs"      description="VLAN config"       onClick={() => handleRunPlaybook('show_vlan')}          disabled={isRunning} />
          <ActionButton icon={<Play    className="w-4 h-4" />} label="Show Running"    description="Full config"       onClick={() => handleRunPlaybook('show_running')}       disabled={isRunning} />
          <ActionButton icon={<Zap     className="w-4 h-4" />} label="Show PoE"        description="Power inline"      onClick={() => handleRunPlaybook('show_power_inline')}  disabled={isRunning} />
          <ActionButton icon={<Download className="w-4 h-4"/>} label="Backup to Gitea" description="Save config"       onClick={handleBackup}                                  disabled={isRunning} variant="secondary" />
        </div>

        {/* Running indicator */}
        {activeJob && jobData && (jobData.status === 'pending' || jobData.status === 'running') && (
          <div className="flex items-center gap-2 text-sm text-blue-700 bg-blue-50 border border-blue-200 rounded-lg p-3">
            <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
            <span>Running <strong>{jobData.playbook.replace(/_/g, ' ')}</strong>…</span>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── ActionButton ─────────────────────────────────────────────────────────────

function ActionButton({
  icon, label, description, onClick, disabled, variant = 'primary',
}: {
  icon: React.ReactNode;
  label: string;
  description: string;
  onClick: () => void;
  disabled?: boolean;
  variant?: 'primary' | 'secondary';
}) {
  const base    = 'flex flex-col items-center justify-center gap-1.5 p-4 rounded-lg border transition-all text-center';
  const primary = 'bg-white border-slate-200 hover:bg-blue-50 hover:border-blue-300 hover:shadow-sm';
  const secondary = 'bg-blue-50 border-blue-200 hover:bg-blue-100 hover:border-blue-300 hover:shadow-sm';

  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`${base} ${variant === 'secondary' ? secondary : primary} ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
    >
      <div className={variant === 'secondary' ? 'text-blue-600' : 'text-slate-500'}>{icon}</div>
      <p className="text-sm font-semibold text-slate-700">{label}</p>
      <p className="text-xs text-slate-400">{description}</p>
    </button>
  );
}
