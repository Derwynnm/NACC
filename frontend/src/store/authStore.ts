import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface AuthState {
  token: string | null;
  username: string | null;
  isAuthenticated: boolean;
  login: (token: string, username: string) => void;
  logout: () => void;
  checkAuth: () => Promise<boolean>;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      token: null,
      username: null,
      isAuthenticated: false,

      login: (token: string, username: string) => {
        set({ token, username, isAuthenticated: true });
      },

      logout: async () => {
        const token = get().token;
        if (token) {
          try {
            await fetch('/api/auth/logout', {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${token}`,
              },
            });
          } catch (error) {
            console.error('Logout error:', error);
          }
        }
        set({ token: null, username: null, isAuthenticated: false });
      },

      checkAuth: async () => {
        const token = get().token;
        if (!token) {
          set({ isAuthenticated: false });
          return false;
        }

        try {
          const response = await fetch('/api/auth/me', {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          });

          if (response.ok) {
            const data = await response.json();
            if (data.success) {
              set({ username: data.data.username, isAuthenticated: true });
              return true;
            }
          }

          // Token invalid or expired
          set({ token: null, username: null, isAuthenticated: false });
          return false;
        } catch (error) {
          console.error('Auth check error:', error);
          set({ token: null, username: null, isAuthenticated: false });
          return false;
        }
      },
    }),
    {
      name: 'nacc-auth',
      partialize: (state) => ({ token: state.token, username: state.username }),
    }
  )
);
