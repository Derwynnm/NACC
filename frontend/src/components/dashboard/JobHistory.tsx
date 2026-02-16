import { useState } from 'react';
import { History, Loader2, CheckCircle, XCircle, Clock, ChevronDown, ChevronRight, User, Server } from 'lucide-react';
import { useJobs } from '../../api/client';
import type { AutomationJob } from '../../types';

export default function JobHistory() {
  const { data: jobs, isLoading } = useJobs();
  const [expandedJobs, setExpandedJobs] = useState<Set<string>>(new Set());

  const toggleExpanded = (id: string) => {
    setExpandedJobs((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  if (isLoading) {
    return (
      <div className="bg-white rounded-lg shadow-sm border border-slate-200 p-4">
        <div className="animate-pulse space-y-3">
          <div className="h-6 bg-slate-100 rounded w-40" />
          <div className="h-12 bg-slate-100 rounded" />
          <div className="h-12 bg-slate-100 rounded" />
        </div>
      </div>
    );
  }

  if (!jobs || jobs.length === 0) {
    return (
      <div className="bg-white rounded-lg shadow-sm border border-slate-200 p-4">
        <div className="flex items-center gap-3 mb-4">
          <div className="p-2 bg-slate-100 rounded-lg">
            <History className="w-5 h-5 text-slate-500" />
          </div>
          <div>
            <h3 className="font-semibold text-slate-800">Job History</h3>
            <p className="text-xs text-slate-500">Ansible playbook runs</p>
          </div>
        </div>
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 text-center">
          <p className="text-slate-500 text-sm">No jobs have been run yet</p>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-lg shadow-sm border border-slate-200">
      {/* Header */}
      <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-indigo-100 rounded-lg">
            <History className="w-5 h-5 text-indigo-600" />
          </div>
          <div>
            <h3 className="font-semibold text-slate-800">Job History</h3>
            <p className="text-xs text-slate-500">
              {jobs.length} job{jobs.length !== 1 ? 's' : ''}
            </p>
          </div>
        </div>
      </div>

      {/* Job List */}
      <div className="max-h-[32rem] overflow-y-auto">
        {jobs.map((job) => (
          <JobRow
            key={job.id}
            job={job}
            isExpanded={expandedJobs.has(job.id)}
            onToggle={() => toggleExpanded(job.id)}
          />
        ))}
      </div>
    </div>
  );
}

function JobRow({
  job,
  isExpanded,
  onToggle,
}: {
  job: AutomationJob;
  isExpanded: boolean;
  onToggle: () => void;
}) {
  const getStatusIcon = () => {
    switch (job.status) {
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
    switch (job.status) {
      case 'pending': return 'bg-slate-50';
      case 'running': return 'bg-blue-50';
      case 'success': return 'bg-white';
      case 'failed': return 'bg-red-50';
    }
  };

  const formatPlaybookName = (name: string) => {
    return name.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  };

  const formatTime = (dateStr: string) => {
    const date = new Date(dateStr);
    return date.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  };

  const getDuration = () => {
    if (!job.completedAt || !job.startedAt) return null;
    const start = new Date(job.startedAt).getTime();
    const end = new Date(job.completedAt).getTime();
    const ms = end - start;
    if (ms < 1000) return `${ms}ms`;
    const seconds = Math.floor(ms / 1000);
    if (seconds < 60) return `${seconds}s`;
    const minutes = Math.floor(seconds / 60);
    return `${minutes}m ${seconds % 60}s`;
  };

  const canExpand = job.output || job.error;
  const duration = getDuration();

  return (
    <div className={`border-b border-slate-100 last:border-b-0 ${getStatusBg()}`}>
      {/* Job Header */}
      <button
        onClick={canExpand ? onToggle : undefined}
        disabled={!canExpand}
        className={`w-full px-6 py-3 flex items-center justify-between text-left ${
          canExpand ? 'hover:bg-slate-50 cursor-pointer' : 'cursor-default'
        }`}
      >
        <div className="flex items-center gap-3 flex-1 min-w-0">
          {canExpand ? (
            isExpanded ? (
              <ChevronDown className="w-4 h-4 text-slate-400 flex-shrink-0" />
            ) : (
              <ChevronRight className="w-4 h-4 text-slate-400 flex-shrink-0" />
            )
          ) : (
            <div className="w-4 flex-shrink-0" />
          )}
          {getStatusIcon()}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-slate-700">
              {formatPlaybookName(job.playbook)}
            </p>
            <div className="flex items-center gap-3 mt-0.5 flex-wrap">
              {job.deviceName && (
                <span className="text-xs text-slate-500 flex items-center gap-1">
                  <Server className="w-3 h-3" />
                  {job.deviceName}
                </span>
              )}
              {job.triggeredBy && (
                <span className="text-xs text-slate-500 flex items-center gap-1">
                  <User className="w-3 h-3" />
                  {job.triggeredBy}
                </span>
              )}
              <span className="text-xs text-slate-400">
                {formatTime(job.startedAt)}
              </span>
              {duration && (
                <span className="text-xs text-slate-400">
                  {duration}
                </span>
              )}
            </div>
          </div>
        </div>
        <span
          className={`text-xs px-2 py-1 rounded-full font-medium flex-shrink-0 ml-2 ${
            job.status === 'success'
              ? 'bg-green-100 text-green-700'
              : job.status === 'failed'
              ? 'bg-red-100 text-red-700'
              : job.status === 'running'
              ? 'bg-blue-100 text-blue-700'
              : 'bg-slate-100 text-slate-600'
          }`}
        >
          {job.status}
        </span>
      </button>

      {/* Expanded Content */}
      {isExpanded && (job.output || job.error) && (
        <div className="px-6 pb-4">
          {job.output && (
            <div className="mt-2">
              <pre className="bg-slate-900 text-green-400 p-4 rounded-lg text-sm font-mono overflow-x-auto max-h-[32rem] overflow-y-auto whitespace-pre leading-relaxed">
                {job.output.replace(/\\n/g, '\n')}
              </pre>
            </div>
          )}
          {job.error && (
            <div className="mt-2">
              <p className="text-xs text-red-600 mb-1 font-medium">Error:</p>
              <pre className="bg-red-50 text-red-700 p-4 rounded-lg text-xs font-mono overflow-x-auto border border-red-200">
                {job.error}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
