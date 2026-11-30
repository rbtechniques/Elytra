import { create } from "zustand";
import { persist } from "zustand/middleware";
import { api, setAuthToken } from "../api/client";
import type { User } from "../types";

interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  login: (identifier: string, password: string) => Promise<void>;
  register: (payload: {
    email: string;
    username: string;
    password: string;
    full_name?: string;
  }) => Promise<void>;
  logout: () => void;
  refresh: () => Promise<void>;
  updateUser: (user: Partial<User>) => void;
}

const STORAGE_KEY = "elytra.auth";

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      token: null,
      isAuthenticated: false,

      login: async (identifier, password) => {
        const res = await api.login({ identifier, password });
        setAuthToken(res.access_token);
        const user = await api.me();
        set({ user, token: res.access_token, isAuthenticated: true });
      },

      register: async (payload) => {
        const res = await api.register(payload);
        setAuthToken(res.access_token);
        const user = await api.me();
        set({ user, token: res.access_token, isAuthenticated: true });
      },

      logout: () => {
        setAuthToken(null);
        set({ user: null, token: null, isAuthenticated: false });
      },

      updateUser: (userData: Partial<User>) => {
        set((state) => ({
          user: state.user ? { ...state.user, ...userData } : null,
        }));
      },

      refresh: async () => {
        // No-op placeholder — token is long-lived.
        try {
          const user = await api.me();
          set({ user, isAuthenticated: true });
        } catch {
          get().logout();
        }
      },
    }),
    {
      name: STORAGE_KEY,
      partialize: (state) => ({
        user: state.user,
        token: state.token,
        isAuthenticated: state.isAuthenticated,
      }),
      onRehydrateStorage: () => (state) => {
        // Restore the token into the API client on load.
        if (state?.token) {
          setAuthToken(state.token);
        }
      },
    },
  ),
);
