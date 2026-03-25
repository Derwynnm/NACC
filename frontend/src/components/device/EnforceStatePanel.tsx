/**
 * EnforceStatePanel — inline panel for running full desired-state enforcement.
 *
 * Uses POST /api/automation/enforce-state/:deviceId with state: overridden
 * across all resource types (vlans, interfaces, L2/L3 settings).
 *
 * Two-step flow:
 *   1. "Run Check" → --check --diff, shows what would change
 *   2. "Apply State" → applies changes + triggers Gitea backup
 */
import { useState } from 'react';
import { ShieldCheck, Play, Send, Loader2, AlertTriangle, CheckCircle, ChevronDown, ChevronUp } from 'lucide-react';
import { useEnforceState } from '../../api/client';

interface EnforceStatePanelProps {
  deviceId: number;
  deviceName: string;
}

export default function EnforceStatePanel({ deviceId, deviceName }: EnforceStatePanelProps) {
  const [expanded, setExpanded]       = useState(false);
  const [diffOutput, setDiffOutput]   = useState<string | null>(null);
  const [checkDone, setCheckDone]     = useState(false);
  const [applySuccess, setApplySuccess] = useState(false);

  const enforceState = useEnforceState();
  const isLoading    = enforceState.isPending;

  async function handleCheck() {
    setDiffOutput(null);
    setCheckDone(false);
    setApplySuccess(false);
    const result = await enforceState.mutateAsync({ deviceId, phase: 'check' });
    setDiffOutput(result?.output ?? '(no diff output)');
    setCheckDone(true);
  }

  async function handleApply() {
    const result = await enforceState.mutateAsync({ deviceId, phase: 'apply' });
    setDiffOutput(result?.output ?? '(no output)');
    setApplySuccess(true);
    setCheckDone(false);
  }

  return (
    <div className="border border-slate-200 rounded-lg overflow-hidden">
      {/* Header row */}
      <button
        onClick={() => setExpanded(v => !v)}
        className="w-full flex items-center justify-between px-4 py-3 bg-slate-50 hover:bg-slate-100 transition-colors"
      >
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-blue-600" />
          <span className="text-sm font-semibold text-slate-700">Enforce Desired State</span>
          <span className="text-xs text-slate-400 ml-1">Gitea → Device (overridden)</span>
        </div>
        {expanded ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
      </button>

      {expanded && (
        <div className="px-4 py-4 space-y-4 bg-white border-t border-slate-100">
          <p className="text-xs text-slate-500">
            Fetches the latest Gitea backup for <strong>{deviceName}</strong>, generates an
            Ansible playbook using <code className="font-mono bg-slate-100 px-1 rounded">state: overridden</code>,
            and enforces it as the authoritative desired state across VLANs, interfaces, and L2/L3 settings.
          </p>

          <div className="flex gap-3">
            <button
              onClick={handleCheck}
              disabled={isLoading}
              className="flex items-center gap-2 px-4 py-2 text-sm font-medium border border-blue-600 text-blue-600 rounded-lg hover:bg-blue-50 disabled:opacity-50 transition-colors"
            >
              {isLoading && !checkDone ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Play className="w-4 h-4" />
              )}
              Run Check
            </button>
            <button
              onClick={handleApply}
              disabled={isLoading || !checkDone}
              className="flex items-center gap-2 px-4 py-2 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-40 transition-colors"
            >
              {isLoading && checkDone ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              Apply State
            </button>
          </div>

          {diffOutput !== null && (
            <div>
              <p className="text-xs font-medium text-slate-600 mb-1">
                {applySuccess ? 'Apply Output' : 'Check Diff (--check --diff)'}
              </p>
              <pre className="bg-slate-900 text-slate-100 text-xs p-3 rounded-lg overflow-auto max-h-80 whitespace-pre-wrap font-mono leading-5">
                {diffOutput || '(no changes detected — device already matches desired state)'}
              </pre>
            </div>
          )}

          {applySuccess && (
            <div className="flex items-center gap-2 text-green-700 bg-green-50 border border-green-200 rounded-lg px-3 py-2">
              <CheckCircle className="w-4 h-4 flex-shrink-0" />
              <span className="text-sm font-medium">State enforced. Gitea backup triggered.</span>
            </div>
          )}

          {enforceState.isError && (
            <div className="flex items-start gap-2 text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span className="text-sm">{(enforceState.error as Error)?.message || 'Operation failed'}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
