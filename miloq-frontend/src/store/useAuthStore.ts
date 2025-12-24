import { create } from "zustand";
import { devtools, persist } from "zustand/middleware";
import { isEmbeddedMode, getSupabaseTokens, clearSupabaseTokens } from "@/utils/embeddedMode";

interface User {
  id: string;
  email: string;
  name: string;
  role: string;
}

interface AuthState {
  isAuthenticated: boolean;
  user: User | null;
  token: string | null;
  setAuth: (user: User, token: string) => void;
  logout: () => void;
  initializeAuth: () => void;
}

export const useAuthStore = create<AuthState>()(
  devtools(
    persist(
      (set, get) => ({
        isAuthenticated: false,
        user: null,
        token: null,

        setAuth: (user: User, token: string) => {
          set({
            isAuthenticated: true,
            user,
            token,
          });
        },

        logout: () => {
          // Clear both types of tokens
          localStorage.removeItem("auth-token");
          clearSupabaseTokens();

          // Clear auth state
          set({
            isAuthenticated: false,
            user: null,
            token: null,
          });
        },

        initializeAuth: () => {
          const state = get();

          // Check for embedded mode first
          if (isEmbeddedMode()) {
            const { token } = getSupabaseTokens();

            // If we have Supabase token but not authenticated, we'll let App.tsx handle it
            // App.tsx will call useSupabaseAuth to fetch user and then call setAuth
            if (token && !state.isAuthenticated) {
              // Set a minimal state to indicate we're in embedded mode
              // App.tsx will complete the initialization
              return;
            }
          } else {
            // Standalone mode: use existing logic
            const token = localStorage.getItem("auth-token");

            // If we have a token but the state is not authenticated, restore it
            if (token && !state.isAuthenticated && state.user) {
              set({
                isAuthenticated: true,
                token,
              });
            } else if (!token && state.isAuthenticated) {
              // If no token but state says authenticated, clear everything
              localStorage.removeItem("auth-token");
              set({
                isAuthenticated: false,
                user: null,
                token: null,
              });
            }
          }
        },
      }),
      {
        name: "auth-store",
        partialize: (state) => ({
          user: state.user,
          isAuthenticated: state.isAuthenticated,
          token: state.token,
        }),
      },
    ),
  ),
);
