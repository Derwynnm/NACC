/**
 * DriftBanner — always-visible banner on the device detail page showing
 * whether the live device config matches the Gitea backup.
 *
 * In Sync  → green chip, no action needed.
 * Drifted  → amber/red banner listing changed resources with two actions:
 *   "Accept Live Config" → overwrites Gitea with current device state (backup)
 *   "Revert to Gitea"   → runs enforce-state (--check --diff then apply)
 */
import { useState } from 'react';
import {
  CheckCircle, AlertTriangle, Loader2, RefreshCw,
  GitBranch, ChevronDown, ChevronUp, Send, Download,
} from 'lucide-react';
import { useDrift, useBackupConfig, useEnforceState } from '../../api/client';
import type { DriftResource } from '../../types';

interface DriftBannerProps {
  deviceId: number;
}

const resourceIcon: Record<string, string> = {
  interface: '⬡',
  vlan:      '◈',
  snmp:      '◉',
  logging:   '◎',
};

export default function DriftBanner({ deviceId }: DriftBannerProps) {
  const { data: drift, isLoading, isError, refetch } = useDrift(deviceId);
  const backup       = useBackupConfig();
  const enforceState = useEnforceState();

  const [showRevert, setShowRevert]       = useState(false);
  const [diffOutput, setDiffOutput]       = useState<string | null>(null);
  const [checkDone, setCheckDone]         = useState(false);
  const [acceptSuccess, setAcceptSuccess] = useState(false);
  const [revertSuccess, setRevertSuccess] = useState(false);
  const [expanded, setExpanded]           = useState(true);

  async function handleAccept() {
    await backup.mutateAsync(deviceId);
    setAcceptSuccess(true);
    setTimeout(() => { refetch(); setAcceptSuccess(false); }, 2000);
  }

  async function handleRevertCheck() {
    setDiffOutput(null);
    setCheckDone(false);
    const result = await enforceState.mutateAsync({ deviceId, phase: 'check' });
    setDiffOutput(result?.output ?? '(no diff output)');
    setCheckDone(true);
  }

  async function handleRevertApply() {
    await enforceState.mutateAsync({ deviceId, phase: 'apply' });
    setRevertSuccess(true);
    setTimeout(() => { refetch(); setRevertSuccess(false); setShowRevert(false); setCheckDone(false); setDiffOutput(null); }, 2000);
  }

  // ── Loading ───────────────────────────────────────────────────────────────
  if (isLoading) {
    return (
      <div className="flex items-center gap-2 px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-500 text-sm">
        <Loader2 className="w-4 h-4 animate-spin" />
        Checking configuration drift…
      </div>
    );
  }

  // ── Error / no backup ─────────────────────────────────────────────────────
  if (isError || !drift) {
    return (
      <div className="flex items-center gap-2 px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-400 text-sm">
        <GitBranch className="w-4 h-4" />
        Drift check unavailable (no Gitea backup or device unreachable)
      </div>
    );
  }

  // ── In Sync ───────────────────────────────────────────────────────────────
  if (drift.inSync) {
    return (
      <div className="flex items-center gap-2 px-4 py-2.5 bg-green-50 border border-green-200 rounded-lg">
        <CheckCircle className="w-4 h-4 text-green-600 flex-shrink-0" />
        <span className="text-sm text-green-700 font-medium">In Sync</span>
        <span className="text-sm text-green-600">— device config matches Gitea backup</span>
        {drift.gitea_commit && (
          <span className="text-xs text-green-500 ml-auto">
            backup: {new Date(drift.gitea_commit.timestamp).toLocaleString()}
          </span>
        )}
      </div>
    );
  }

  // ── Drift Detected ────────────────────────────────────────────────────────
  return (
    <div className="border border-amber-300 bg-amber-50 rounded-lg overflow-hidden">
      {/* Banner header */}
      <button
        onClick={() => setExpanded(v => !v)}
        className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-amber-100/60 transition-colors"
      >
        <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-amber-800">
            Configuration Drift Detected
          </p>
          <p className="text-xs text-amber-600">
            {drift.resources.length} resource{drift.resources.length !== 1 ? 's' : ''} differ from Gitea backup
          </p>
        </div>
        {expanded
          ? <ChevronUp className="w-4 h-4 text-amber-500 flex-shrink-0" />
          : <ChevronDown className="w-4 h-4 text-amber-500 flex-shrink-0" />
        }
      </button>

      {expanded && (
        <div className="px-4 pb-4 space-y-4 border-t border-amber-200">
          {/* Resource list */}
          <ul className="mt-3 space-y-1">
            {drift.resources.map((r: DriftResource, idx) => (
              <li key={idx} className="flex items-start gap-2 text-sm text-amber-800">
                <span className="mt-0.5 text-amber-500 font-mono">{resourceIcon[r.type] ?? '○'}</span>
                <span>
                  <strong>{r.name}</strong>
                  <span className="text-amber-600"> — {r.summary}</span>
                </span>
              </li>
            ))}
          </ul>

          {/* Action buttons */}
          {!showRevert && !acceptSuccess && !revertSuccess && (
            <div className="flex gap-3 flex-wrap">
              <button
                onClick={handleAccept}
                disabled={backup.isPending}
                className="flex items-center gap-2 px-4 py-2 text-sm font-medium bg-white border border-amber-400 text-amber-700 rounded-lg hover:bg-amber-50 disabled:opacity-50 transition-colors"
              >
                {backup.isPending
                  ? <Loader2 className="w-4 h-4 animate-spin" />
                  : <Download className="w-4 h-4" />
                }
                Accept Live Config
              </button>
              <button
                onClick={() => setShowRevert(true)}
                className="flex items-center gap-2 px-4 py-2 text-sm font-medium bg-amber-600 text-white rounded-lg hover:bg-amber-700 transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
                Revert to Gitea Backup
              </button>
            </div>
          )}

          {acceptSuccess && (
            <div className="flex items-center gap-2 text-green-700 bg-green-50 border border-green-200 rounded-lg px-3 py-2">
              <CheckCircle className="w-4 h-4" />
              <span className="text-sm font-medium">Gitea backup updated with live config</span>
            </div>
          )}

          {revertSuccess && (
            <div className="flex items-center gap-2 text-green-700 bg-green-50 border border-green-200 rounded-lg px-3 py-2">
              <CheckCircle className="w-4 h-4" />
              <span className="text-sm font-medium">Device reverted to Gitea state</span>
            </div>
          )}

          {/* Revert flow */}
          {showRevert && !revertSuccess && (
            <div className="space-y-3">
              <p className="text-xs text-amber-700">
                This will enforce the Gitea backup as desired state using
                <code className="font-mono bg-amber-100 px-1 rounded mx-1">state: overridden</code>
                across all resource types.
              </p>

              <div className="flex gap-3">
                <button
                  onClick={handleRevertCheck}
                  disabled={enforceState.isPending}
                  className="flex items-center gap-2 px-4 py-2 text-sm font-medium border border-amber-500 text-amber-700 rounded-lg hover:bg-amber-100 disabled:opacity-50 transition-colors"
                >
                  {enforceState.isPending && !checkDone
                    ? <Loader2 className="w-4 h-4 animate-spin" />
                    : <RefreshCw className="w-4 h-4" />
                  }
                  Preview Changes
                </button>
                <button
                  onClick={handleRevertApply}
                  disabled={enforceState.isPending || !checkDone}
                  className="flex items-center gap-2 px-4 py-2 text-sm font-medium bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-40 transition-colors"
                >
                  {enforceState.isPending && checkDone
                    ? <Loader2 className="w-4 h-4 animate-spin" />
                    : <Send className="w-4 h-4" />
                  }
                  Confirm Revert
                </button>
                <button
                  onClick={() => { setShowRevert(false); setDiffOutput(null); setCheckDone(false); }}
                  className="px-3 py-2 text-sm text-slate-500 hover:text-slate-700 transition-colors"
                >
                  Cancel
                </button>
              </div>

              {diffOutput !== null && (
                <div>
                  <p className="text-xs font-medium text-slate-600 mb-1">Change Preview (--check --diff)</p>
                  <pre className="bg-slate-900 text-slate-100 text-xs p-3 rounded-lg overflow-auto max-h-64 whitespace-pre-wrap font-mono leading-5">
                    {diffOutput || '(no changes detected)'}
                  </pre>
                </div>
              )}

              {enforceState.isError && (
                <div className="flex items-start gap-2 text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <span className="text-sm">{(enforceState.error as Error)?.message || 'Revert failed'}</span>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
