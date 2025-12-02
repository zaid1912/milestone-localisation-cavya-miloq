import { create } from "zustand";
import { devtools, persist } from "zustand/middleware";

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
          // Clear token from localStorage
          localStorage.removeItem("auth-token");

          // Clear auth state
          set({
            isAuthenticated: false,
            user: null,
            token: null,
          });
        },

        initializeAuth: () => {
          const token = localStorage.getItem("auth-token");
          const state = get();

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
