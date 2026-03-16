/**
 * RestoreBackup — Restore a device's config to its previous Gitea backup state.
 *
 * Fetches a diff of the last two Gitea commits for the device's .cfg file,
 * displays the changes to be reverted, requires a password to confirm,
 * then dispatches inverse Ansible ios_config jobs via POST /api/automation/restore.
 */
import { useState } from 'react';
import {
  RotateCcw, AlertTriangle, CheckCircle, XCircle,
  Loader2, GitBranch, Lock,
} from 'lucide-react';
import { useRestorePreview, useRestoreConfig, useJob } from '../../api/client';
import type { InterfaceChange } from '../../types';

interface RestoreBackupProps {
  deviceId: number;
  deviceName: string;
}

function formatTimestamp(ts: string) {
  return new Date(ts).toLocaleString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

function DiffBlock({ change }: { change: InterfaceChange }) {
  const hasAdded   = change.addedLines.length > 0;
  const hasRemoved = change.removedLines.length > 0;

  return (
    <div className="mb-4">
      <div className="flex items-center gap-2 mb-1.5">
        <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider font-mono">
          {change.interfaceName}
        </span>
        <div className="flex-1 h-px bg-slate-700" />
      </div>
      <div className="bg-slate-900 rounded-lg p-3 font-mono text-xs space-y-0.5">
        {hasRemoved && (
          <>
            <p className="text-slate-500 text-xs mb-1">Lines to restore (were removed):</p>
            {change.removedLines.map((line, i) => (
              <div key={`rm-${i}`} className="flex gap-2">
                <span className="text-emerald-400 select-none">+</span>
                <span className="text-emerald-300">{line}</span>
              </div>
            ))}
          </>
        )}
        {hasAdded && (
          <>
            <p className="text-slate-500 text-xs mt-2 mb-1">Lines to negate (were added):</p>
            {change.addedLines.map((line, i) => (
              <div key={`add-${i}`} className="flex gap-2">
                <span className="text-red-400 select-none">-</span>
                <span className="text-red-300">{line}</span>
              </div>
            ))}
          </>
        )}
        <div className="border-t border-slate-700 mt-2 pt-2">
          <p className="text-slate-500 text-xs mb-1">Restore commands to send:</p>
          {change.restoreCommands.map((cmd, i) => (
            <div key={`cmd-${i}`} className="flex gap-2">
              <span className="text-blue-400 select-none">›</span>
              <span className={cmd.startsWith('no ') ? 'text-red-400' : 'text-blue-300'}>{cmd}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function RestoreBackup({ deviceId, deviceName }: RestoreBackupProps) {
  const [password, setPassword] = useState('');
  const [saveConfig, setSaveConfig] = useState(true);
  const [jobIds, setJobIds] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState(false);

  const { data: diff, isLoading: diffLoading, error: diffError } = useRestorePreview(deviceId);
  const restoreMutation = useRestoreConfig();

  // Poll the last restore job for status display
  const lastJobId = jobIds[jobIds.length - 1] ?? '';
  const { data: lastJob } = useJob(lastJobId);

  const canRestore = !!diff?.hasChanges && password.trim().length > 0 && !submitted;

  async function handleRestore() {
    if (!canRestore) return;
    const result = await restoreMutation.mutateAsync({ deviceId, password, saveConfig });
    if (result?.jobs) {
      setJobIds(result.jobs.map((j: { id: string }) => j.id));
    }
    setSubmitted(true);
  }

  // Overall status once submitted
  const allDone = submitted && lastJob && (lastJob.status === 'success' || lastJob.status === 'failed');

  return (
    <div className="card">
      {/* Header */}
      <div className="card-header">
        <div className="p-2 bg-indigo-100 rounded-lg">
          <RotateCcw className="w-5 h-5 text-indigo-600" />
        </div>
        <div className="flex-1">
          <h3 className="font-semibold text-slate-800">Restore from Backup</h3>
          <p className="text-xs text-slate-500">
            Revert interface changes by comparing the last two Gitea backups for <strong>{deviceName}</strong>
          </p>
        </div>
      </div>

      <div className="p-5 space-y-5">

        {/* Loading diff */}
        {diffLoading && (
          <div className="flex items-center gap-2 text-slate-500 text-sm">
            <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
            Fetching backup history…
          </div>
        )}

        {/* Diff fetch error */}
        {diffError && (
          <div className="flex items-center gap-2 p-4 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
            <AlertTriangle className="w-4 h-4 flex-shrink-0" />
            <span>Failed to fetch backup history — ensure Gitea is reachable and the device has at least two backups.</span>
          </div>
        )}

        {/* Commit metadata */}
        {diff && (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="flex items-start gap-3 p-3 bg-slate-50 rounded-lg border border-slate-200">
                <GitBranch className="w-4 h-4 text-blue-500 mt-0.5 flex-shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-slate-600">Latest backup (current)</p>
                  <p className="text-xs text-slate-500 mt-0.5 font-mono">{diff.latestCommit.sha.slice(0, 8)}</p>
                  <p className="text-xs text-slate-500">{formatTimestamp(diff.latestCommit.timestamp)}</p>
                  <p className="text-xs text-slate-400 truncate">{diff.latestCommit.message}</p>
                </div>
              </div>
              <div className="flex items-start gap-3 p-3 bg-slate-50 rounded-lg border border-slate-200">
                <RotateCcw className="w-4 h-4 text-emerald-500 mt-0.5 flex-shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-slate-600">Previous backup (restore target)</p>
                  <p className="text-xs text-slate-500 mt-0.5 font-mono">{diff.previousCommit.sha.slice(0, 8)}</p>
                  <p className="text-xs text-slate-500">{formatTimestamp(diff.previousCommit.timestamp)}</p>
                  <p className="text-xs text-slate-400 truncate">{diff.previousCommit.message}</p>
                </div>
              </div>
            </div>

            {/* No changes banner */}
            {!diff.hasChanges && (
              <div className="flex items-center gap-2 p-4 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-700 text-sm">
                <CheckCircle className="w-4 h-4 flex-shrink-0" />
                No interface changes detected between the two backups — nothing to restore.
              </div>
            )}

            {/* Diff */}
            {diff.hasChanges && !submitted && (
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">
                  Changes to Revert
                </p>
                {diff.changes.map((change, i) => (
                  <DiffBlock key={i} change={change} />
                ))}
              </div>
            )}

            {/* Password + controls */}
            {diff.hasChanges && !submitted && (
              <div className="space-y-4 pt-2 border-t border-slate-100">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    <Lock className="w-3 h-3 inline mr-1" />
                    Admin Password
                  </label>
                  <input
                    type="password"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="Enter admin password to confirm"
                    className="w-full text-sm border border-slate-300 rounded-md px-3 py-1.5 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                  />
                </div>

                <label className="flex items-center gap-2 text-sm cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={saveConfig}
                    onChange={e => setSaveConfig(e.target.checked)}
                    className="w-4 h-4 accent-indigo-600"
                  />
                  <span className="text-slate-700 font-medium">Save configuration after restore</span>
                  <span className="text-slate-400 text-xs">(write memory)</span>
                </label>

                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-1.5 text-xs text-amber-600">
                    <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                    <span>Inverse commands will be pushed directly to <strong>{deviceName}</strong></span>
                  </div>
                  <button
                    onClick={handleRestore}
                    disabled={!canRestore || restoreMutation.isPending}
                    className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    {restoreMutation.isPending ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Restoring…
                      </>
                    ) : (
                      <>
                        <RotateCcw className="w-4 h-4" />
                        Restore to Previous
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* Password error */}
            {restoreMutation.isError && (
              <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
                <XCircle className="w-4 h-4 flex-shrink-0" />
                {(restoreMutation.error as Error)?.message?.includes('401')
                  ? 'Incorrect password.'
                  : 'Restore failed — check server logs.'}
              </div>
            )}

            {/* Post-submit status */}
            {submitted && lastJob && (
              <div className={`flex items-start gap-2 rounded-lg p-3 text-sm ${
                lastJob.status === 'success'
                  ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                  : lastJob.status === 'failed'
                  ? 'bg-red-50 border border-red-200 text-red-800'
                  : 'bg-blue-50 border border-blue-200 text-blue-800'
              }`}>
                {lastJob.status === 'success' ? (
                  <CheckCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                ) : lastJob.status === 'failed' ? (
                  <XCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                ) : (
                  <Loader2 className="w-4 h-4 mt-0.5 animate-spin flex-shrink-0" />
                )}
                <div className="min-w-0 flex-1">
                  {lastJob.status === 'success' && <p className="font-medium">Configuration restored successfully</p>}
                  {lastJob.status === 'failed' && (
                    <>
                      <p className="font-medium">Restore failed</p>
                      {lastJob.output && (
                        <pre className="text-xs mt-2 whitespace-pre-wrap break-all opacity-90 max-h-48 overflow-y-auto font-mono">
                          {lastJob.output}
                        </pre>
                      )}
                    </>
                  )}
                  {(lastJob.status === 'running' || lastJob.status === 'pending') && (
                    <p className="font-medium">Restore in progress…</p>
                  )}
                </div>
              </div>
            )}

            {/* Reset button after completion */}
            {allDone && (
              <button
                onClick={() => { setSubmitted(false); setJobIds([]); setPassword(''); }}
                className="text-xs text-indigo-600 hover:text-indigo-800 underline"
              >
                Run another restore
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
