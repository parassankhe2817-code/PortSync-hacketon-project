import { create } from "zustand";
import { getProfile, login as loginApi, register as registerApi } from "@/api/auth";
import { tokenStorage } from "@/api/client";
import type { AppUser, LoginRequest, RegisterRequest } from "@/types";
import { errorMessage } from "@/utils/errors";

export type AuthStatus = "loading" | "authenticated" | "unauthenticated";

interface AuthState {
  token: string | null;
  user: AppUser | null;
  status: AuthStatus;
  error: string | null;
  login: (payload: LoginRequest) => Promise<AppUser>;
  register: (payload: RegisterRequest) => Promise<void>;
  loadProfile: () => Promise<void>;
  logout: () => void;
  setUser: (user: AppUser) => void;
  clearError: () => void;
}

const initialToken = tokenStorage.get();

export const useAuthStore = create<AuthState>((set, get) => ({
  token: initialToken,
  user: null,
  status: initialToken ? "loading" : "unauthenticated",
  error: null,

  async login(payload) {
    set({ error: null, status: "loading" });
    try {
      const result = await loginApi(payload);
      tokenStorage.set(result.access_token);
      set({
        token: result.access_token,
        user: result.user,
        status: "authenticated",
        error: null,
      });
      return result.user;
    } catch (error) {
      set({ status: "unauthenticated", error: errorMessage(error) });
      throw error;
    }
  },

  async register(payload) {
    set({ error: null, status: "loading" });
    try {
      await registerApi(payload);
      // Registration returns the user, not a token: sign in immediately.
      const result = await loginApi({
        email: payload.email,
        password: payload.password,
      });
      tokenStorage.set(result.access_token);
      set({
        token: result.access_token,
        user: result.user,
        status: "authenticated",
        error: null,
      });
    } catch (error) {
      set({ status: "unauthenticated", error: errorMessage(error) });
      throw error;
    }
  },

  async loadProfile() {
    if (!get().token) {
      set({ status: "unauthenticated", user: null });
      return;
    }
    try {
      const user = await getProfile();
      set({ user, status: "authenticated", error: null });
    } catch {
      tokenStorage.clear();
      set({ token: null, user: null, status: "unauthenticated" });
    }
  },

  logout() {
    tokenStorage.clear();
    set({
      token: null,
      user: null,
      status: "unauthenticated",
      error: null,
    });
  },

  setUser(user) {
    set({ user });
  },

  clearError() {
    set({ error: null });
  },
}));
