import { create } from 'zustand';

interface UIState {
  // Selected items
  selectedSiteId: string | null;
  selectedDeviceId: number | null;
  selectedIssueId: string | null;

  // Expanded sites in tree
  expandedSites: Set<string>;

  // Panel visibility
  showJobOutput: boolean;
  activeJobId: string | null;

  // Actions
  selectSite: (siteId: string | null) => void;
  selectDevice: (deviceId: number | null) => void;
  selectIssue: (issueId: string | null) => void;
  toggleSiteExpanded: (siteId: string) => void;
  expandSite: (siteId: string) => void;
  collapseSite: (siteId: string) => void;
  setShowJobOutput: (show: boolean, jobId?: string) => void;
}

export const useUIStore = create<UIState>((set) => ({
  // Initial state
  selectedSiteId: null,
  selectedDeviceId: null,
  selectedIssueId: null,
  expandedSites: new Set(),
  showJobOutput: false,
  activeJobId: null,

  // Actions
  selectSite: (siteId) => set({ selectedSiteId: siteId }),

  selectDevice: (deviceId) => set({ selectedDeviceId: deviceId, selectedIssueId: null }),

  selectIssue: (issueId) => set({ selectedIssueId: issueId }),

  toggleSiteExpanded: (siteId) =>
    set((state) => {
      const newExpanded = new Set(state.expandedSites);
      if (newExpanded.has(siteId)) {
        newExpanded.delete(siteId);
      } else {
        newExpanded.add(siteId);
      }
      return { expandedSites: newExpanded };
    }),

  expandSite: (siteId) =>
    set((state) => {
      const newExpanded = new Set(state.expandedSites);
      newExpanded.add(siteId);
      return { expandedSites: newExpanded };
    }),

  collapseSite: (siteId) =>
    set((state) => {
      const newExpanded = new Set(state.expandedSites);
      newExpanded.delete(siteId);
      return { expandedSites: newExpanded };
    }),

  setShowJobOutput: (show, jobId) =>
    set({ showJobOutput: show, activeJobId: jobId || null }),
}));
