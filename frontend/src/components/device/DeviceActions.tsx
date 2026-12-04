import { isAxiosError } from 'axios';
import { Download, Terminal, Loader2, Zap } from 'lucide-react';
import { useRunPlaybook, useBackupConfig } from '../../api/client';
import { useCommandStore } from '../../store/commandStore';
import type { DeviceNode } from '../../types';

interface DeviceActionsProps {
  device: DeviceNode;
  canBackup: boolean;
}

export default function DeviceActions({ device, canBackup }: DeviceActionsProps) {
  const runPlaybook = useRunPlaybook();
  const backupConfig = useBackupConfig();
  const busy = runPlaybook.isPending || backupConfig.isPending;
  const { addCommand, updateCommand } = useCommandStore();

  const run = async (playbook: string) => {
    const cmdId = addCommand({ deviceId: device.id, deviceName: device.name, playbook, status: 'running' });
    try {
      const result = playbook === 'backup_config' ? await backupConfig.mutateAsync(device.id)
        : await runPlaybook.mutateAsync({ deviceId: device.id, playbook });
      updateCommand(cmdId, { status: result.status, output: result.output, error: result.error });
    } catch (error) {
      const message = isAxiosError<{ error?: string }>(error) ? error.response?.data?.error : null;
      updateCommand(cmdId, { status: 'failed', error: message || 'Could not run the command' });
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
          <p className="text-xs text-slate-500">Read-only troubleshooting via Netmiko</p>
        </div>
      </div>

      <div className="p-6 space-y-4">
        {/* Action Buttons */}
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          {/* Quick Actions */}
          <ActionButton
            icon={<Terminal className="w-4 h-4" />}
            label="Show Version"
            description="Device info"
            onClick={() => run('show_version')}
            disabled={busy}
          />
          <ActionButton
            icon={<Terminal className="w-4 h-4" />}
            label="Show Interfaces"
            description="Interface status"
            onClick={() => run('show_interfaces')}
            disabled={busy}
          />
          <ActionButton
            icon={<Terminal className="w-4 h-4" />}
            label="Show VLANs"
            description="VLAN config"
            onClick={() => run('show_vlan')}
            disabled={busy}
          />
          <ActionButton
            icon={<Terminal className="w-4 h-4" />}
            label="Show Running"
            description="Redacted configuration summary"
            onClick={() => run('show_running')}
            disabled={busy}
          />
          <ActionButton
            icon={<Zap className="w-4 h-4" />}
            label="Show PoE"
            description="Power inline"
            onClick={() => run('show_power_inline')}
            disabled={busy}
          />
          {canBackup && <ActionButton
            icon={<Download className="w-4 h-4" />}
            label="Backup to Gitea"
            description="Save config"
            onClick={() => run('backup_config')}
            disabled={busy}
            variant="secondary"
          />}
        </div>

        {/* Running Indicator */}
        {busy && (
          <div className="flex items-center gap-2 text-sm text-blue-600 bg-blue-50 rounded-lg p-3">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>
              Running command…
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
