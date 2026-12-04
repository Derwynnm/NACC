import { useState, type ReactNode } from 'react';
import { Activity, Building2, ChevronLeft, ChevronRight, RefreshCw, Server, AlertTriangle } from 'lucide-react';
import { useDashboard } from '../../api/client';
import { useAuthStore } from '../../store/authStore';
import type { AssuranceIssue, CatalystHealth, CatalystMetric } from '../../types';
import StatusIndicator from '../navigation/StatusIndicator';
import JobHistory from './JobHistory';
import SolarWindsActivity from './SolarWindsActivity';

const card = 'rounded-xl border border-slate-200 bg-white shadow-sm';
const time = (value: string | null) => value ? new Date(value).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' }) : '—';
const percent = (value: number | null) => value === null ? '—' : `${value}%`;

export default function DashboardOverview() {
  const { data, isLoading, isError, isFetching, refetch } = useDashboard();
  const role = useAuthStore(state => state.user?.role);

  if (isLoading) return <p className="p-6 text-sm text-slate-500">Loading network overview…</p>;
  if (isError || !data) {
    return <div className="p-6"><p role="alert" className="text-red-700">Network overview unavailable</p>
      <button className="mt-2 text-sm font-semibold text-teal-700 underline" onClick={() => refetch()}>Try again</button></div>;
  }

  const { catalyst, devices, sites, solarwinds, inventoryAvailable } = data;
  return (
    <div className="mx-auto max-w-screen-2xl space-y-5 px-4 py-6 md:px-7 lg:py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">Network overview</h2>
          {data.mode === 'mock' && <p className="mt-1 text-xs font-medium text-teal-700">Mock data</p>}
        </div>
        <button onClick={() => refetch()} disabled={isFetching}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60">
          <RefreshCw className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <section className="overflow-hidden rounded-xl bg-slate-900 p-5 text-white min-w-0 xl:col-span-2">
          <HealthOverview health={catalyst.health} enabled={catalyst.enabled} />
        </section>
        <div className={`${card} divide-y divide-slate-100 px-4`}>
          <SummaryRow label="NetBox sites" value={inventoryAvailable ? sites.total : null} icon={<Building2 size={17} />} />
          <SummaryRow label="NetBox switches" value={inventoryAvailable ? devices.total : null} icon={<Server size={17} />} />
          <SummaryRow label="Critical or offline" value={inventoryAvailable ? devices.byStatus.critical + devices.byStatus.offline : null}
            icon={<AlertTriangle size={17} />} />
        </div>
      </div>
      {!inventoryAvailable && <p role="status" className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">NetBox inventory unavailable</p>}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <DeviceMetrics metrics={catalyst.metrics} enabled={catalyst.enabled} />
        <Issues issues={catalyst.issues} devices={catalyst.metrics} enabled={catalyst.enabled} />
      </div>
      {solarwinds.enabled && (solarwinds.connected ? <SolarWindsActivity />
        : <p role="status" className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">SolarWinds unavailable</p>)}
      {role !== 'viewer' && <JobHistory />}
    </div>
  );
}

function HealthOverview({ health, enabled }: { health: CatalystHealth | null; enabled: boolean }) {
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-100"><Activity size={17} className="text-teal-300" /> Catalyst Center health</h3>
        {health?.observedAt && <span className="text-xs text-slate-300">Observed {time(health.observedAt)}</span>}
      </div>
      {!health ? <p className="text-sm text-slate-300">{enabled ? 'Network health unavailable' : 'Catalyst Center disabled'}</p> : (
        <div className="grid items-end gap-5 sm:grid-cols-[minmax(7rem,auto)_1fr]">
          <div>
            <p className="text-5xl font-semibold tracking-tight tabular-nums">{percent(health.score)}</p>
            <p className="mt-1 text-xs text-slate-300">Overall network health</p>
          </div>
          {health.trend.length >= 2 && <div>
            <div className="flex h-16 items-end gap-1 border-b border-slate-600" role="img"
              aria-label={`Health sample trend from ${percent(health.trend[0].score)} to ${percent(health.trend.at(-1)!.score)}`}>
              {health.trend.map((point, index) => <div key={`${point.observedAt}-${index}`} title={`${time(point.observedAt)} · ${percent(point.score)}`}
                className={`min-h-px flex-1 rounded-t-sm ${index === health.trend.length - 1 ? 'bg-teal-300' : 'bg-teal-600'}`}
                style={{ height: percent(point.score) }} />)}
            </div>
            <p className="mt-1.5 text-xs text-slate-300">Recent samples</p>
          </div>}
          <p className="flex flex-wrap gap-x-4 gap-y-1 border-t border-slate-700 pt-3 text-xs text-slate-300 sm:col-span-2">
            <span><strong className="text-white">{health.monitored ?? '—'}</strong> monitored</span>
            <span><strong className="text-teal-300">{health.healthy ?? '—'}</strong> healthy</span>
            <span><strong className="text-amber-300">{health.unhealthy ?? '—'}</strong> unhealthy</span>
          </p>
        </div>
      )}
    </>
  );
}

function SummaryRow({ label, value, icon }: { label: string; value: number | null; icon: ReactNode }) {
  return <div className="flex items-center gap-3 py-3.5 text-sm">
    <span className="rounded-md bg-slate-100 p-2 text-slate-600">{icon}</span>
    <span className="grow text-slate-700">{label}</span>
    <span className="text-lg font-semibold tabular-nums text-slate-900">{value ?? '—'}</span>
  </div>;
}

const pageSize = 8;
function Pages({ current, total, noun, onChange }: { current: number; total: number; noun: string; onChange: (page: number) => void }) {
  if (total <= pageSize) return null;
  return <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2 text-xs text-slate-600">
    <span>{current * pageSize + 1}–{Math.min((current + 1) * pageSize, total)} of {total} {noun}</span>
    <div className="flex gap-2">
      <button aria-label={`Previous ${noun}`} onClick={() => onChange(current - 1)} disabled={current === 0}
        className="rounded border border-slate-200 p-1 disabled:opacity-30"><ChevronLeft size={16} /></button>
      <button aria-label={`Next ${noun}`} onClick={() => onChange(current + 1)} disabled={(current + 1) * pageSize >= total}
        className="rounded border border-slate-200 p-1 disabled:opacity-30"><ChevronRight size={16} /></button>
    </div>
  </div>;
}

function DeviceMetrics({ metrics, enabled }: { metrics: CatalystMetric[] | null; enabled: boolean }) {
  const [page, setPage] = useState(0);
  const current = Math.min(page, Math.max(0, Math.ceil((metrics?.length ?? 0) / pageSize) - 1));
  return <section className={`${card} min-w-0`}>
    <div className="border-b border-slate-100 px-4 py-4">
      <h3 className="font-semibold text-slate-900">Device metrics</h3>
      <p className="mt-0.5 text-xs text-slate-500">Catalyst Center Assurance</p>
    </div>
    {metrics?.length ? <>
      <div className="overflow-x-auto">
        <table className="w-full whitespace-nowrap text-left text-sm">
          <thead className="bg-slate-50 text-xs text-slate-600">
            <tr>{['Device', 'Status', 'Score / 10', 'CPU', 'Memory'].map(column => <th key={column} scope="col" className="px-3 py-2 font-medium first:pl-4">{column}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {metrics.slice(current * pageSize, (current + 1) * pageSize).map(device => <tr key={device.id}>
              <th scope="row" className="py-2.5 pl-4 pr-3 font-medium text-slate-900">{device.name}</th>
              <td className="px-3 py-2.5"><StatusIndicator status={device.status} showLabel /></td>
              <td className="px-3 py-2.5 tabular-nums">{device.score ?? '—'}</td>
              <td className="px-3 py-2.5 tabular-nums">{percent(device.cpu)}</td>
              <td className="px-3 py-2.5 tabular-nums">{percent(device.memory)}</td>
            </tr>)}
          </tbody>
        </table>
      </div>
      <Pages current={current} total={metrics.length} noun="devices" onChange={setPage} />
    </> : <p className="p-4 text-sm text-slate-600">{!enabled ? 'Catalyst Center disabled' : metrics ? 'No device metrics in the latest sample' : 'Device metrics unavailable'}</p>}
  </section>;
}

function Issues({ issues, devices, enabled }: { issues: AssuranceIssue[] | null; devices: CatalystMetric[] | null; enabled: boolean }) {
  const [page, setPage] = useState(0);
  const current = Math.min(page, Math.max(0, Math.ceil((issues?.length ?? 0) / pageSize) - 1));
  const names = new Map(devices?.map(device => [device.id, device.name]));
  return <section className={card}>
    <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 px-4 py-4">
      <div><h3 className="font-semibold text-slate-900">Assurance issues</h3>
        <p className="mt-0.5 text-xs text-slate-500">Active in the last 24 hours</p></div>
      {issues && <span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-medium tabular-nums text-slate-700">{issues.length} active</span>}
    </div>
    {issues?.length ? <>
      <ul className="divide-y divide-slate-100">
        {issues.slice(current * pageSize, (current + 1) * pageSize).map(issue => <li key={issue.id} className="flex gap-3 px-4 py-3">
          <span className={`mt-0.5 h-fit rounded px-2 py-1 text-xs font-semibold ${issue.priority === 'P1' ? 'bg-red-50 text-red-700' : issue.priority === 'P2' ? 'bg-amber-50 text-amber-800' : 'bg-slate-100 text-slate-700'}`}>
            {issue.priority ?? '—'}
          </span>
          <div className="min-w-0">
            <p className="break-words text-sm font-medium text-slate-900">{issue.title}</p>
            <p className="mt-1 text-xs text-slate-600">{[issue.site, issue.deviceId && names.get(issue.deviceId), issue.lastSeen && time(issue.lastSeen)].filter(Boolean).join(' · ')}</p>
          </div>
        </li>)}
      </ul>
      <Pages current={current} total={issues.length} noun="issues" onChange={setPage} />
    </> : <p className="p-4 text-sm text-slate-600">{!enabled ? 'Catalyst Center disabled' : issues ? 'No active issues in this time range' : 'Assurance issues unavailable'}</p>}
  </section>;
}
