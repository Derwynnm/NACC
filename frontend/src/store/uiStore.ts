import { create } from 'zustand';

export interface AgentSessionInfo {
  agentId:     string;
  techName:    string;
  serialPort:  string;
  baudRate:    number;
  connectedAt: string; // ISO string
}

interface UIState {
  // Selected items
  selectedSiteId: string | null;
  selectedDeviceId: number | null;
  selectedIssueId: string | null;
  selectedCategory: string | null;

  // Field Agent panel
  showFieldAgent: boolean;
  agentSessions: AgentSessionInfo[];

  // Expanded sites in tree
  expandedSites: Set<string>;

  // Panel visibility
  showJobOutput: boolean;
  activeJobId: string | null;

  // Actions
  selectSite: (siteId: string | null) => void;
  selectDevice: (deviceId: number | null) => void;
  selectIssue: (issueId: string | null) => void;
  selectCategory: (category: string | null) => void;
  selectFieldAgent: () => void;
  addAgentSession: (session: AgentSessionInfo) => void;
  removeAgentSession: (agentId: string) => void;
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
  selectedCategory: null,
  showFieldAgent: false,
  agentSessions: [],
  expandedSites: new Set(),
  showJobOutput: false,
  activeJobId: null,

  // Actions — each clears the other selection types
  selectSite: (siteId) => set({ selectedSiteId: siteId, selectedDeviceId: null, selectedCategory: null, showFieldAgent: false }),

  selectDevice: (deviceId) => set({ selectedDeviceId: deviceId, selectedSiteId: null, selectedCategory: null, selectedIssueId: null, showFieldAgent: false }),

  selectCategory: (category) => set({ selectedCategory: category, selectedDeviceId: null, selectedSiteId: null, showFieldAgent: false }),

  selectFieldAgent: () => set({ showFieldAgent: true, selectedDeviceId: null, selectedSiteId: null, selectedCategory: null }),

  addAgentSession: (session) => set((state) => ({
    agentSessions: [...state.agentSessions.filter(s => s.agentId !== session.agentId), session],
  })),

  removeAgentSession: (agentId) => set((state) => ({
    agentSessions: state.agentSessions.filter(s => s.agentId !== agentId),
  })),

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
