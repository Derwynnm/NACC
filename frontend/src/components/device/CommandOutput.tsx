import { useState } from 'react';
import { Terminal, Loader2, CheckCircle, XCircle, ChevronDown, ChevronRight, Trash2, Clock } from 'lucide-react';
import { useDeviceCommands, useCommandStore } from '../../store/commandStore';
import type { CommandEntry } from '../../types';

interface CommandOutputProps {
  deviceId: number;
}

export default function CommandOutput({ deviceId }: CommandOutputProps) {
  const commands = useDeviceCommands(deviceId);
  const clearDeviceCommands = useCommandStore((state) => state.clearDeviceCommands);
  const [expandedCommands, setExpandedCommands] = useState<Set<string>>(new Set());

  const toggleExpanded = (id: string) => {
    setExpandedCommands((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  // Auto-expand running commands
  const isExpanded = (cmd: CommandEntry) => {
    if (cmd.status === 'running' || cmd.status === 'pending') return true;
    return expandedCommands.has(cmd.id);
  };

  if (commands.length === 0) {
    return null; // Don't show empty panel
  }

  return (
    <div className="bg-white rounded-lg shadow-sm border border-slate-200">
      {/* Header */}
      <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-slate-800 rounded-lg">
            <Terminal className="w-5 h-5 text-green-400" />
          </div>
          <div>
            <h3 className="font-semibold text-slate-800">Command Output</h3>
            <p className="text-xs text-slate-500">
              {commands.length} command{commands.length !== 1 ? 's' : ''} executed
            </p>
          </div>
        </div>
        <button
          onClick={() => clearDeviceCommands(deviceId)}
          className="text-xs text-slate-500 hover:text-slate-700 flex items-center gap-1"
        >
          <Trash2 className="w-3 h-3" />
          Clear
        </button>
      </div>

      {/* Command List - Scrollable */}
      <div className="max-h-[48rem] overflow-y-auto">
        {commands.map((cmd) => (
          <CommandItem
            key={cmd.id}
            command={cmd}
            isExpanded={isExpanded(cmd)}
            onToggle={() => toggleExpanded(cmd.id)}
          />
        ))}
      </div>
    </div>
  );
}

function CommandItem({
  command,
  isExpanded,
  onToggle,
}: {
  command: CommandEntry;
  isExpanded: boolean;
  onToggle: () => void;
}) {
  const getStatusIcon = () => {
    switch (command.status) {
      case 'pending':
        return <Clock className="w-4 h-4 text-slate-400" />;
      case 'running':
        return <Loader2 className="w-4 h-4 text-blue-500 animate-spin" />;
      case 'success':
        return <CheckCircle className="w-4 h-4 text-green-500" />;
      case 'failed':
        return <XCircle className="w-4 h-4 text-red-500" />;
    }
  };

  const getStatusBg = () => {
    switch (command.status) {
      case 'pending':
        return 'bg-slate-50';
      case 'running':
        return 'bg-blue-50';
      case 'success':
        return 'bg-green-50';
      case 'failed':
        return 'bg-red-50';
    }
  };

  const formatPlaybookName = (name: string) => {
    return name
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());
  };

  const formatTime = (date: Date) => {
    return new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }).format(date);
  };

  const canExpand = command.status !== 'pending' && (command.output || command.error);

  return (
    <div className={`border-b border-slate-100 last:border-b-0 ${getStatusBg()}`}>
      {/* Command Header */}
      <button
        onClick={canExpand ? onToggle : undefined}
        disabled={!canExpand}
        className={`w-full px-6 py-3 flex items-center justify-between text-left ${
          canExpand ? 'hover:bg-slate-50 cursor-pointer' : 'cursor-default'
        }`}
      >
        <div className="flex items-center gap-3">
          {canExpand ? (
            isExpanded ? (
              <ChevronDown className="w-4 h-4 text-slate-400" />
            ) : (
              <ChevronRight className="w-4 h-4 text-slate-400" />
            )
          ) : (
            <div className="w-4" />
          )}
          {getStatusIcon()}
          <div>
            <p className="text-sm font-medium text-slate-700">
              {formatPlaybookName(command.playbook)}
            </p>
            <p className="text-xs text-slate-500">
              {command.deviceName} - {formatTime(command.timestamp)}
            </p>
          </div>
        </div>
        <span
          className={`text-xs px-2 py-1 rounded-full font-medium ${
            command.status === 'success'
              ? 'bg-green-100 text-green-700'
              : command.status === 'failed'
              ? 'bg-red-100 text-red-700'
              : command.status === 'running'
              ? 'bg-blue-100 text-blue-700'
              : 'bg-slate-100 text-slate-600'
          }`}
        >
          {command.status}
        </span>
      </button>

      {/* Expanded Content */}
      {isExpanded && (command.output || command.error) && (
        <div className="px-6 pb-4">
          {/* Output */}
          {command.output && (
            <div className="mt-2">
              <pre className="bg-slate-900 text-green-400 p-4 rounded-lg text-sm font-mono overflow-x-auto max-h-[32rem] overflow-y-auto whitespace-pre leading-relaxed">
                {command.output.replace(/\\n/g, '\n')}
              </pre>
            </div>
          )}

          {/* Error */}
          {command.error && (
            <div className="mt-2">
              <p className="text-xs text-red-600 mb-1 font-medium">Error:</p>
              <pre className="bg-red-50 text-red-700 p-4 rounded-lg text-xs font-mono overflow-x-auto border border-red-200">
                {command.error}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
