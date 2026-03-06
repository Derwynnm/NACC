/**
 * Hierarchical site/device navigation tree with real-time SolarWinds health overlay,
 * search filtering, and category grouping.
 *
 * Sites are organised into 4 collapsible categories:
 *   High Schools · Middle Schools · Elementary Schools · Administration
 *
 * Search matches against site names, facility IDs, device hostnames and IP addresses,
 * auto-expanding matching sites and categories.
 */
import { useState } from 'react';
import {
  ChevronRight, ChevronDown, Building2, Server, Search,
  GraduationCap, BookOpen, School,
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
  // Fallback: keyword match on name for sites without a tenant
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

// ─── Component ────────────────────────────────────────────────────────────────

export default function SiteTree() {
  const [searchTerm, setSearchTerm] = useState('');
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set(CATEGORIES));

  const { data: sites,   isLoading: sitesLoading }   = useSites();
  const { data: devices, isLoading: devicesLoading } = useDevices();
  const { data: bulkHealth } = useSWBulkHealth();

  const { selectedDeviceId, expandedSites, toggleSiteExpanded, selectDevice, expandSite } = useUIStore();

  const toggleCategory = (cat: string) =>
    setExpandedCategories(prev => {
      const next = new Set(prev);
      next.has(cat) ? next.delete(cat) : next.add(cat);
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

  // Filter sites based on search
  const filteredSites = (sites ?? []).filter((site) => {
    if (!searchTerm) return true;
    const term = searchTerm.toLowerCase();
    const matchesSite =
      site.name.toLowerCase().includes(term) ||
      site.facilityId.toLowerCase().includes(term);
    const siteDevices = devicesByFacility[site.facilityId] ?? [];
    const matchesDevice = siteDevices.some(
      (d) => d.name.toLowerCase().includes(term) || d.ip.includes(term)
    );
    return matchesSite || matchesDevice;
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
      {/* ── Search ─────────────────────────────────────────── */}
      <div className="p-3" style={{ borderBottom: '1px solid rgba(51,65,85,0.6)' }}>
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

              const meta        = CATEGORY_META[category];
              const isCatOpen   = expandedCategories.has(category);

              return (
                <div key={category}>
                  {/* Category header */}
                  <button
                    onClick={() => toggleCategory(category)}
                    className="w-full flex items-center gap-2 px-3 py-1.5 text-left
                               hover:bg-slate-800/60 transition-colors"
                  >
                    {isCatOpen
                      ? <ChevronDown  className="w-3 h-3 text-slate-500 flex-shrink-0" />
                      : <ChevronRight className="w-3 h-3 text-slate-500 flex-shrink-0" />}
                    <span className={`flex-shrink-0 ${meta.color}`}>{meta.icon}</span>
                    <span className="flex-1 text-xs font-semibold text-slate-400 uppercase tracking-wider">
                      {category}
                    </span>
                    <span className="text-xs font-medium px-1.5 py-0.5 rounded-full"
                      style={{ background: 'rgba(30,41,59,0.8)', color: '#94a3b8' }}>
                      {catSites.length}
                    </span>
                  </button>

                  {/* Sites in this category */}
                  {isCatOpen && (
                    <div className="pl-2">
                      {catSites.map((site) => {
                        const siteDevices = devicesByFacility[site.facilityId] ?? [];
                        const isSiteOpen  = expandedSites.has(site.facilityId);

                        const getEffectiveStatus = (device: DeviceNode): DeviceNode['status'] => {
                          if (!bulkHealth || !device.ip) return device.status;
                          const sw = bulkHealth[device.ip];
                          return sw ? swStatusToDeviceStatus(sw.status) : device.status;
                        };

                        const statuses   = siteDevices.map(getEffectiveStatus);
                        const siteStatus = statuses.includes('critical') ? 'critical'
                          : statuses.includes('warning') ? 'warning'
                          : statuses.includes('unknown') ? 'unknown'
                          : 'healthy';

                        return (
                          <div key={site.facilityId}>
                            {/* Site row */}
                            <button
                              onClick={() => toggleSiteExpanded(site.facilityId)}
                              className="w-full flex items-center gap-2 px-2 py-1.5 rounded text-left
                                         hover:bg-slate-800/60 transition-colors"
                            >
                              {isSiteOpen
                                ? <ChevronDown  className="w-3.5 h-3.5 text-slate-500 flex-shrink-0" />
                                : <ChevronRight className="w-3.5 h-3.5 text-slate-500 flex-shrink-0" />}
                              <Building2 className="w-3.5 h-3.5 text-slate-500 flex-shrink-0" />
                              <span className="text-sm text-slate-300 truncate flex-1 min-w-0">
                                <span className="text-xs text-slate-500 mr-1 font-mono">{site.facilityId}</span>
                                {site.name}
                              </span>
                              <StatusIndicator status={siteStatus} size="sm" />
                              <span className="text-xs text-slate-600 ml-1 flex-shrink-0">
                                {siteDevices.length}
                              </span>
                            </button>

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
      <div className="px-3 py-2.5 flex items-center justify-between"
        style={{ borderTop: '1px solid rgba(51,65,85,0.6)' }}>
        <span className="text-xs text-slate-500">{totalSites} sites · {totalDevices} devices</span>
      </div>
    </div>
  );
}
