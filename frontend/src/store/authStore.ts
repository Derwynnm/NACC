import { create } from 'zustand';
import { useCommandStore } from './commandStore';
import { useUIStore } from './uiStore';

export type Role = 'viewer' | 'operator' | 'admin';
type User = { username: string; role: Role };

interface AuthState {
  user: User | null;
  login: (user: User) => void;
  logout: () => Promise<void>;
  checkAuth: () => Promise<void>;
  clearSession: () => void;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  login: user => set({ user }),
  clearSession: () => {
    useCommandStore.getState().clearCommands();
    useUIStore.getState().selectDevice(null);
    set({ user: null });
  },
  logout: async () => {
    const response = await fetch('/api/auth/logout', { method: 'POST', signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error('Could not sign out');
    get().clearSession();
  },
  checkAuth: async () => {
    localStorage.removeItem('nacc-auth');
    try {
      const response = await fetch('/api/auth/me', { signal: AbortSignal.timeout(5000) });
      if (response.ok) get().login((await response.json()).data);
    } catch {
      get().clearSession();
    }
  },
}));
