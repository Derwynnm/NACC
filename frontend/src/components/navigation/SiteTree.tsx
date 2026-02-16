/**
 * Hierarchical site/device navigation tree with real-time SolarWinds health overlay,
 * search filtering, and auto-expand behavior.
 *
 * Sites are grouped by facility ID (3-letter campus code). Each site's aggregate
 * status is derived from its devices' SolarWinds health via bulk polling. Search
 * matches against site names, facility IDs, device hostnames, and IP addresses,
 * auto-expanding matching sites.
 */
import { useState } from 'react';
import { ChevronRight, ChevronDown, Building2, Server, Search } from 'lucide-react';
import { useSites, useDevices, useSWBulkHealth } from '../../api/client';
import { useUIStore } from '../../store/uiStore';
import StatusIndicator from './StatusIndicator';
import type { DeviceNode } from '../../types';

// Map SolarWinds status to UI status
function swStatusToDeviceStatus(swStatus: string): DeviceNode['status'] {
  switch (swStatus) {
    case 'up': return 'healthy';
    case 'down': return 'critical';
    case 'warning': return 'warning';
    case 'unmanaged': return 'unknown';
    default: return 'unknown';
  }
}

export default function SiteTree() {
  const [searchTerm, setSearchTerm] = useState('');
  const { data: sites, isLoading: sitesLoading } = useSites();
  const { data: devices, isLoading: devicesLoading } = useDevices();
  const { data: bulkHealth } = useSWBulkHealth();

  const {
    selectedDeviceId,
    expandedSites,
    toggleSiteExpanded,
    selectDevice,
    expandSite
  } = useUIStore();

  if (sitesLoading || devicesLoading) {
    return (
      <div className="p-4">
        <div className="animate-pulse space-y-3">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-8 bg-slate-200 rounded" />
          ))}
        </div>
      </div>
    );
  }

  // Group devices by facility ID
  const devicesByFacility = devices?.reduce((acc, device) => {
    const facilityId = device.facilityId;
    if (!acc[facilityId]) acc[facilityId] = [];
    acc[facilityId].push(device);
    return acc;
  }, {} as Record<string, typeof devices>);

  // Filter sites based on search
  const filteredSites = sites?.filter((site) => {
    const matchesSite =
      site.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      site.facilityId.toLowerCase().includes(searchTerm.toLowerCase());

    const siteDevices = devicesByFacility?.[site.facilityId] || [];
    const matchesDevice = siteDevices.some((d) =>
      d.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      d.ip.includes(searchTerm)
    );

    return matchesSite || matchesDevice;
  });

  // Auto-expand sites that match search
  const handleSearch = (term: string) => {
    setSearchTerm(term);
    if (term) {
      filteredSites?.forEach((site) => expandSite(site.facilityId));
    }
  };

  return (
    <div className="flex flex-col h-full">
      {/* Search */}
      <div className="p-3 border-b border-slate-200">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search sites or devices..."
            value={searchTerm}
            onChange={(e) => handleSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          />
        </div>
      </div>

      {/* Site Tree */}
      <div className="flex-1 overflow-y-auto p-2">
        {filteredSites?.length === 0 ? (
          <div className="text-center py-8 text-slate-500">
            No sites found
          </div>
        ) : (
          <ul className="space-y-1">
            {filteredSites?.map((site) => {
              const siteDevices = devicesByFacility?.[site.facilityId] || [];
              const isExpanded = expandedSites.has(site.facilityId);

              // Calculate effective device status using SolarWinds data
              const getEffectiveStatus = (device: typeof siteDevices[0]) => {
                if (!bulkHealth || !device.ip) return device.status;
                const sw = bulkHealth[device.ip];
                if (!sw) return device.status;
                return swStatusToDeviceStatus(sw.status);
              };

              const deviceStatuses = siteDevices.map(d => getEffectiveStatus(d));
              const siteStatus = deviceStatuses.includes('critical')
                ? 'critical'
                : deviceStatuses.includes('warning')
                ? 'warning'
                : deviceStatuses.includes('unknown')
                ? 'unknown'
                : 'healthy';

              return (
                <li key={site.facilityId}>
                  {/* Site Header */}
                  <button
                    onClick={() => toggleSiteExpanded(site.facilityId)}
                    className="w-full flex items-center gap-2 px-2 py-1.5 rounded hover:bg-slate-100 text-left"
                  >
                    {isExpanded ? (
                      <ChevronDown className="w-4 h-4 text-slate-400 flex-shrink-0" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-slate-400 flex-shrink-0" />
                    )}
                    <Building2 className="w-4 h-4 text-slate-500 flex-shrink-0" />
                    <span className="font-medium text-sm text-slate-700 truncate flex-1">
                      {site.facilityId} - {site.name}
                    </span>
                    <StatusIndicator status={siteStatus} size="sm" />
                    <span className="text-xs text-slate-400">
                      {siteDevices.length}
                    </span>
                  </button>

                  {/* Device List */}
                  {isExpanded && siteDevices.length > 0 && (
                    <ul className="ml-6 mt-1 space-y-0.5">
                      {siteDevices.map((device) => (
                        <li key={device.id}>
                          <button
                            onClick={() => selectDevice(device.id)}
                            className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-left transition-colors ${
                              selectedDeviceId === device.id
                                ? 'bg-blue-50 border-l-2 border-blue-500'
                                : 'hover:bg-slate-100'
                            }`}
                          >
                            <Server className="w-4 h-4 text-slate-400 flex-shrink-0" />
                            <span className="text-sm text-slate-600 truncate flex-1">
                              {device.name}
                            </span>
                            <StatusIndicator status={getEffectiveStatus(device)} size="sm" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Summary Footer */}
      <div className="p-3 border-t border-slate-200 bg-slate-50 text-xs text-slate-500">
        {sites?.length || 0} sites, {devices?.length || 0} devices
      </div>
    </div>
  );
}
