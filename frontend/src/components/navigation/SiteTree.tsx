/**
 * Hierarchical site/device navigation tree with real-time SolarWinds health overlay,
 * search filtering, status filtering, and category grouping.
 *
 * Sites are organised into 4 collapsible categories:
 *   High Schools · Middle Schools · Elementary Schools · Administration
 *
 * Search matches against site names, facility IDs, device hostnames and IP addresses,
 * auto-expanding matching sites and categories.
 * Status filters narrow the device list to one or more health states.
 */
import { useState } from 'react';
import {
  ChevronRight, ChevronDown, Building2, Server, Search,
  GraduationCap, BookOpen, School, PlugZap,
} from 'lucide-react';
import { useSites, useDevices, useSWBulkHealth } from '../../api/client';
import { useUIStore } from '../../store/uiStore';
import StatusIndicator from './StatusIndicator';
import type { DeviceNode } from '../../types';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function swStatusToDeviceStatus(swStatus: string): DeviceNode['status'] {
  switch (swStatus) {
    case 'up':        return 'healthy';
    case 'down':      return 'critical';
    case 'warning':   return 'warning';
    case 'unmanaged': return 'unknown';
    default:          return 'unknown';
  }
}

/**
 * Map a site to a UI category using the NetBox tenant name (authoritative source).
 * Falls back to name-based keyword matching for sites with no tenant assigned.
 */
function categorizeSite(name: string, tenant?: string): string {
  if (tenant) {
    const t = tenant.toLowerCase();
    if (t === 'elementary')    return 'Elementary Schools';
    if (t === 'middle school') return 'Middle Schools';
    if (t === 'junior high')   return 'Middle Schools';
    if (t === 'high school')   return 'High Schools';
    if (t === 'administration') return 'Administration';
  }
  const n = name.toLowerCase();
  if (n.includes('junior high'))                                        return 'Middle Schools';
  if (n.includes('high school') || / hs$/.test(n) || / hs /.test(n))  return 'High Schools';
  if (n.includes('middle'))                                             return 'Middle Schools';
  if (
    n.includes('elementary') || n.includes('pre-k') ||
    n.includes('kindergart') || n.includes('pre-kindergart')
  ) return 'Elementary Schools';
  return 'Administration';
}

// ─── Category meta ────────────────────────────────────────────────────────────

const CATEGORIES = [
  'High Schools',
  'Middle Schools',
  'Elementary Schools',
  'Administration',
] as const;
type Category = typeof CATEGORIES[number];

const CATEGORY_META: Record<Category, { icon: React.ReactNode; color: string; accent: string }> = {
  'High Schools':      { icon: <GraduationCap className="w-3.5 h-3.5" />, color: 'text-violet-400', accent: '#7c3aed' },
  'Middle Schools':    { icon: <BookOpen       className="w-3.5 h-3.5" />, color: 'text-sky-400',    accent: '#0ea5e9' },
  'Elementary Schools':{ icon: <School         className="w-3.5 h-3.5" />, color: 'text-emerald-400',accent: '#10b981' },
  'Administration':    { icon: <Building2      className="w-3.5 h-3.5" />, color: 'text-amber-400',  accent: '#f59e0b' },
};

// ─── Status filter config ──────────────────────────────────────────────────────

type DeviceStatus = DeviceNode['status'];

const STATUS_FILTERS: { status: DeviceStatus; label: string; activeClass: string; dotClass: string }[] = [
  { status: 'healthy',  label: 'Healthy',  activeClass: 'bg-emerald-600 text-white border-emerald-600', dotClass: 'bg-emerald-400' },
  { status: 'warning',  label: 'Warning',  activeClass: 'bg-amber-500  text-white border-amber-500',   dotClass: 'bg-amber-400'   },
  { status: 'critical', label: 'Critical', activeClass: 'bg-red-600    text-white border-red-600',     dotClass: 'bg-red-400'     },
  { status: 'unknown',  label: 'Unknown',  activeClass: 'bg-slate-500  text-white border-slate-500',   dotClass: 'bg-slate-400'   },
];

// ─── Component ────────────────────────────────────────────────────────────────

export default function SiteTree() {
  const [searchTerm, setSearchTerm] = useState('');
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set());
  const [activeStatusFilters, setActiveStatusFilters] = useState<Set<DeviceStatus>>(new Set());

  const { data: sites,   isLoading: sitesLoading }   = useSites();
  const { data: devices, isLoading: devicesLoading } = useDevices();
  const { data: bulkHealth } = useSWBulkHealth();

  const {
    selectedDeviceId, selectedSiteId, selectedCategory, showFieldAgent,
    expandedSites, toggleSiteExpanded, selectDevice, selectSite, selectCategory, expandSite,
    selectFieldAgent, agentSessions,
  } = useUIStore();

  const toggleCategory = (cat: string) =>
    setExpandedCategories(prev => {
      const next = new Set(prev);
      next.has(cat) ? next.delete(cat) : next.add(cat);
      return next;
    });

  const toggleStatusFilter = (status: DeviceStatus) =>
    setActiveStatusFilters(prev => {
      const next = new Set(prev);
      next.has(status) ? next.delete(status) : next.add(status);
      return next;
    });

  if (sitesLoading || devicesLoading) {
    return (
      <div className="p-4 space-y-3">
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="h-8 bg-slate-700/50 rounded animate-pulse" />
        ))}
      </div>
    );
  }

  // Group devices by facility ID
  const devicesByFacility = (devices ?? []).reduce<Record<string, DeviceNode[]>>((acc, device) => {
    const fid = device.facilityId;
    if (!acc[fid]) acc[fid] = [];
    acc[fid].push(device);
    return acc;
  }, {});

  // Resolve effective status for a device (SolarWinds overrides NetBox status)
  const getEffectiveStatus = (device: DeviceNode): DeviceStatus => {
    if (!bulkHealth || !device.ip) return device.status;
    const sw = bulkHealth[device.ip];
    return sw ? swStatusToDeviceStatus(sw.status) : device.status;
  };

  const hasStatusFilter = activeStatusFilters.size > 0;

  // Filter sites based on search and active status filters
  const filteredSites = (sites ?? []).filter((site) => {
    const siteDevices = devicesByFacility[site.facilityId] ?? [];

    // Text search
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      const matchesSite =
        site.name.toLowerCase().includes(term) ||
        site.facilityId.toLowerCase().includes(term);
      const matchesDevice = siteDevices.some(
        (d) => d.name.toLowerCase().includes(term) || d.ip.includes(term)
      );
      if (!matchesSite && !matchesDevice) return false;
    }

    // Status filter — hide site if none of its devices match the active filters
    if (hasStatusFilter) {
      const hasMatch = siteDevices.some(d => activeStatusFilters.has(getEffectiveStatus(d)));
      if (!hasMatch) return false;
    }

    return true;
  });

  const handleSearch = (term: string) => {
    setSearchTerm(term);
    if (term) {
      filteredSites.forEach((site) => expandSite(site.facilityId));
      setExpandedCategories(new Set(CATEGORIES));
    }
  };

  // Bucket sites into categories
  const grouped = CATEGORIES.reduce<Record<string, typeof filteredSites>>((acc, cat) => {
    acc[cat] = filteredSites.filter((s) => categorizeSite(s.name, s.tenant) === cat);
    return acc;
  }, {});

  const totalSites   = sites?.length   ?? 0;
  const totalDevices = devices?.length ?? 0;

  return (
    <div className="flex flex-col h-full text-slate-200">
      {/* ── Search + Filters ───────────────────────────────── */}
      <div className="p-3 space-y-2" style={{ borderBottom: '1px solid rgba(51,65,85,0.6)' }}>
        {/* Search input */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
          <input
            type="text"
            placeholder="Search sites or devices…"
            value={searchTerm}
            onChange={(e) => handleSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm rounded-md placeholder-slate-500
                       focus:outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-500"
            style={{ background: 'rgba(30,41,59,0.8)', border: '1px solid rgba(51,65,85,0.7)', color: '#cbd5e1' }}
          />
        </div>

        {/* Status filter pills */}
        <div className="flex gap-1.5 flex-wrap">
          {STATUS_FILTERS.map(({ status, label, activeClass, dotClass }) => {
            const isActive = activeStatusFilters.has(status);
            return (
              <button
                key={status}
                onClick={() => toggleStatusFilter(status)}
                className={`flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded-full border transition-colors ${
                  isActive
                    ? activeClass
                    : 'border-slate-600 text-slate-400 hover:border-slate-500 hover:text-slate-300'
                }`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${isActive ? 'bg-white/70' : dotClass}`} />
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Tree ───────────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto py-2">
        {filteredSites.length === 0 ? (
          <p className="text-center py-8 text-slate-500 text-sm">No sites found</p>
        ) : (
          <div>
            {CATEGORIES.map((category) => {
              const catSites = grouped[category] ?? [];
              if (catSites.length === 0) return null;

              const meta      = CATEGORY_META[category];
              const isCatOpen = expandedCategories.has(category);

              const isCatSelected = selectedCategory === category;

              return (
                <div key={category}>
                  {/* Category header — click text to navigate, click chevron to expand */}
                  <div
                    className={`flex items-center gap-2 px-3 py-1.5 transition-colors ${
                      isCatSelected ? 'bg-blue-800/50' : 'hover:bg-slate-800/60'
                    }`}
                    style={isCatSelected ? { borderLeft: '2px solid #7dd3fc' } : {}}
                  >
                    <button
                      onClick={() => toggleCategory(category)}
                      className="flex-shrink-0 p-0.5 hover:bg-slate-700/60 rounded"
                    >
                      {isCatOpen
                        ? <ChevronDown  className="w-3 h-3 text-slate-500" />
                        : <ChevronRight className="w-3 h-3 text-slate-500" />}
                    </button>
                    <button
                      onClick={() => { selectCategory(category); if (!isCatOpen) toggleCategory(category); }}
                      className="flex items-center gap-2 flex-1 text-left min-w-0"
                    >
                      <span className={`flex-shrink-0 ${meta.color}`}>{meta.icon}</span>
                      <span className={`flex-1 text-xs font-semibold uppercase tracking-wider ${
                        isCatSelected ? 'text-blue-200' : 'text-slate-400'
                      }`}>
                        {category}
                      </span>
                      <span className="text-xs font-medium px-1.5 py-0.5 rounded-full flex-shrink-0"
                        style={{ background: 'rgba(30,41,59,0.8)', color: '#94a3b8' }}>
                        {catSites.length}
                      </span>
                    </button>
                  </div>

                  {/* Sites in this category */}
                  {isCatOpen && (
                    <div className="pl-2">
                      {catSites.map((site) => {
                        const allSiteDevices = devicesByFacility[site.facilityId] ?? [];

                        // When a status filter is active, only show matching devices
                        const siteDevices = hasStatusFilter
                          ? allSiteDevices.filter(d => activeStatusFilters.has(getEffectiveStatus(d)))
                          : allSiteDevices;

                        const isSiteOpen = expandedSites.has(site.facilityId);

                        const statuses   = allSiteDevices.map(getEffectiveStatus);
                        const siteStatus = statuses.includes('critical') ? 'critical'
                          : statuses.includes('warning') ? 'warning'
                          : statuses.includes('unknown') ? 'unknown'
                          : 'healthy';

                        const isSiteSelected = selectedSiteId === site.facilityId;

                        return (
                          <div key={site.facilityId}>
                            {/* Site row — click name to navigate, click chevron to expand */}
                            <div
                              className={`flex items-center gap-2 px-2 py-1.5 rounded transition-colors ${
                                isSiteSelected ? 'bg-blue-700/40' : 'hover:bg-slate-800/60'
                              }`}
                              style={isSiteSelected ? { borderLeft: '2px solid #7dd3fc' } : {}}
                            >
                              <button
                                onClick={() => toggleSiteExpanded(site.facilityId)}
                                className="flex-shrink-0 p-0.5 hover:bg-slate-700/60 rounded"
                              >
                                {isSiteOpen
                                  ? <ChevronDown  className="w-3.5 h-3.5 text-slate-500" />
                                  : <ChevronRight className="w-3.5 h-3.5 text-slate-500" />}
                              </button>
                              <Building2 className="w-3.5 h-3.5 text-slate-500 flex-shrink-0" />
                              <button
                                onClick={() => { selectSite(site.facilityId); if (!isSiteOpen) toggleSiteExpanded(site.facilityId); }}
                                className="flex items-center gap-1 flex-1 text-left min-w-0"
                              >
                                <span className={`text-sm truncate flex-1 min-w-0 ${isSiteSelected ? 'text-blue-100' : 'text-slate-300'}`}>
                                  <span className="text-xs text-slate-500 mr-1 font-mono">{site.facilityId}</span>
                                  {site.name}
                                </span>
                              </button>
                              <StatusIndicator status={siteStatus} size="sm" />
                              <span className="text-xs text-slate-600 ml-1 flex-shrink-0">
                                {hasStatusFilter ? `${siteDevices.length}/${allSiteDevices.length}` : allSiteDevices.length}
                              </span>
                            </div>

                            {/* Device rows */}
                            {isSiteOpen && siteDevices.length > 0 && (
                              <div className="ml-7 mt-0.5 mb-1 space-y-0.5">
                                {siteDevices.map((device) => {
                                  const isSelected = selectedDeviceId === device.id;
                                  return (
                                    <button
                                      key={device.id}
                                      onClick={() => selectDevice(device.id)}
                                      className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-left
                                                  transition-colors ${
                                        isSelected
                                          ? 'text-white'
                                          : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
                                      }`}
                                      style={isSelected ? {
                                        background: '#1d4ed8',
                                        borderLeft: '2px solid #7dd3fc',
                                      } : {}}
                                    >
                                      <Server className={`w-3.5 h-3.5 flex-shrink-0 ${
                                        isSelected ? 'text-blue-200' : 'text-slate-500'
                                      }`} />
                                      <span className={`text-xs font-medium truncate flex-1 min-w-0 ${
                                        isSelected ? 'text-white' : 'text-slate-300'
                                      }`}>
                                        {device.name}
                                      </span>
                                      <StatusIndicator status={getEffectiveStatus(device)} size="sm" />
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ── Footer ─────────────────────────────────────────── */}
      <div style={{ borderTop: '1px solid rgba(51,65,85,0.6)' }}>
        {/* Field Agent nav link */}
        <div className="px-2 pt-2 pb-1">
          <button
            onClick={selectFieldAgent}
            className={`flex items-center gap-2 px-2 py-1.5 rounded w-full text-left transition-colors ${
              showFieldAgent
                ? 'text-blue-300 bg-blue-900/30'
                : 'text-slate-500 hover:text-slate-300 hover:bg-slate-800/40'
            }`}
          >
            <PlugZap className="w-3.5 h-3.5 flex-shrink-0" />
            <span className="text-xs font-medium">Field Agent</span>
            {agentSessions.length > 0 && (
              <span className="ml-auto bg-emerald-600 text-white text-xs rounded-full px-1.5 py-0.5 leading-none">
                {agentSessions.length}
              </span>
            )}
          </button>
        </div>

        <div className="px-3 pb-2.5 flex items-center justify-between">
          <span className="text-xs text-slate-500">{totalSites} sites · {totalDevices} devices</span>
          {hasStatusFilter && (
            <button
              onClick={() => setActiveStatusFilters(new Set())}
              className="text-xs text-slate-500 hover:text-slate-300 transition-colors"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
