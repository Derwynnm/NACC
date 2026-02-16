import { useState, useEffect, useRef } from 'react';
import { Download, Terminal, Loader2, AlertTriangle, Zap } from 'lucide-react';
import { useRunPlaybook, useBackupConfig, useJob } from '../../api/client';
import { useCommandStore } from '../../store/commandStore';
import type { DeviceNode } from '../../types';

interface DeviceActionsProps {
  device: DeviceNode;
}

export default function DeviceActions({ device }: DeviceActionsProps) {
  const runPlaybook = useRunPlaybook();
  const backupConfig = useBackupConfig();
  const [activeJob, setActiveJob] = useState<string | null>(null);
  const [activeCommandId, setActiveCommandId] = useState<string | null>(null);
  const prevJobStatus = useRef<string | null>(null);

  const { data: jobData } = useJob(activeJob || '');
  const { addCommand, updateCommand } = useCommandStore();

  // Update command store when job status changes
  useEffect(() => {
    if (jobData && activeCommandId && jobData.status !== prevJobStatus.current) {
      prevJobStatus.current = jobData.status;
      updateCommand(activeCommandId, {
        status: jobData.status,
        output: jobData.output,
        error: jobData.error,
      });

      // Clear active job when complete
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
    // Add command to store immediately
    const cmdId = addCommand({
      deviceId: device.id,
      deviceName: device.name,
      playbook: playbookName,
      status: 'pending',
    });
    setActiveCommandId(cmdId);

    try {
      const result = await runPlaybook.mutateAsync({
        deviceId: device.id,
        playbook: playbookName,
      });
      setActiveJob(result.id);
    } catch (error) {
      console.error('Failed to run playbook:', error);
      updateCommand(cmdId, {
        status: 'failed',
        error: error instanceof Error ? error.message : 'Failed to start playbook',
      });
    }
  };

  const handleBackup = async () => {
    // Add command to store immediately
    const cmdId = addCommand({
      deviceId: device.id,
      deviceName: device.name,
      playbook: 'backup_config',
      status: 'pending',
    });
    setActiveCommandId(cmdId);

    try {
      const result = await backupConfig.mutateAsync(device.id);
      setActiveJob(result.id);
    } catch (error) {
      console.error('Failed to trigger backup:', error);
      updateCommand(cmdId, {
        status: 'failed',
        error: error instanceof Error ? error.message : 'Failed to start backup',
      });
    }
  };

  return (
    <div className="bg-white rounded-lg shadow-sm border border-slate-200">
      {/* Header */}
      <div className="px-6 py-4 border-b border-slate-200 flex items-center gap-3">
        <div className="p-2 bg-green-100 rounded-lg">
          <Terminal className="w-5 h-5 text-green-600" />
        </div>
        <div>
          <h3 className="font-semibold text-slate-800">Automation Actions</h3>
          <p className="text-xs text-slate-500">Execute read-only commands via Ansible</p>
        </div>
      </div>

      <div className="p-6 space-y-4">
        {/* Safety Warning */}
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-blue-600 mt-0.5 flex-shrink-0" />
          <div className="text-sm text-blue-700">
            <strong>PoC Mode:</strong> Only read-only commands are available.
            No configuration changes will be made to devices.
          </div>
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          {/* Quick Actions */}
          <ActionButton
            icon={<Terminal className="w-4 h-4" />}
            label="Show Version"
            description="Device info"
            onClick={() => handleRunPlaybook('show_version')}
            disabled={runPlaybook.isPending}
          />
          <ActionButton
            icon={<Terminal className="w-4 h-4" />}
            label="Show Interfaces"
            description="Interface status"
            onClick={() => handleRunPlaybook('show_interfaces')}
            disabled={runPlaybook.isPending}
          />
          <ActionButton
            icon={<Terminal className="w-4 h-4" />}
            label="Show VLANs"
            description="VLAN config"
            onClick={() => handleRunPlaybook('show_vlan')}
            disabled={runPlaybook.isPending}
          />
          <ActionButton
            icon={<Terminal className="w-4 h-4" />}
            label="Show Running"
            description="Full config"
            onClick={() => handleRunPlaybook('show_running')}
            disabled={runPlaybook.isPending}
          />
          <ActionButton
            icon={<Zap className="w-4 h-4" />}
            label="Show PoE"
            description="Power inline"
            onClick={() => handleRunPlaybook('show_power_inline')}
            disabled={runPlaybook.isPending}
          />
          <ActionButton
            icon={<Download className="w-4 h-4" />}
            label="Backup to Gitea"
            description="Save config"
            onClick={handleBackup}
            disabled={backupConfig.isPending}
            variant="secondary"
          />
        </div>

        {/* Running Indicator */}
        {activeJob && jobData && (jobData.status === 'pending' || jobData.status === 'running') && (
          <div className="flex items-center gap-2 text-sm text-blue-600 bg-blue-50 rounded-lg p-3">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>
              Running {jobData.playbook.replace(/_/g, ' ')}...
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

function ActionButton({
  icon,
  label,
  description,
  onClick,
  disabled,
  variant = 'primary'
}: {
  icon: React.ReactNode;
  label: string;
  description: string;
  onClick: () => void;
  disabled?: boolean;
  variant?: 'primary' | 'secondary';
}) {
  const baseClasses = 'flex flex-col items-center justify-center p-4 rounded-lg border transition-colors text-center';
  const variantClasses = variant === 'primary'
    ? 'bg-slate-50 border-slate-200 hover:bg-slate-100 hover:border-slate-300'
    : 'bg-green-50 border-green-200 hover:bg-green-100 hover:border-green-300';

  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`${baseClasses} ${variantClasses} ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
    >
      <div className={`mb-2 ${variant === 'secondary' ? 'text-green-600' : 'text-slate-600'}`}>
        {icon}
      </div>
      <p className="text-sm font-medium text-slate-700">{label}</p>
      <p className="text-xs text-slate-500">{description}</p>
    </button>
  );
}
