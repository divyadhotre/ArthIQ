"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { ArthIQApiClient, ArthIQApiError } from "@arthiq/api-client";
import type { UserSummary } from "@arthiq/shared-types";
import { useTheme } from "@/components/ui/ThemeProvider";

export interface AuthContextValue {
  user: UserSummary | null;
  accessToken: string | null;
  loading: boolean;
  sessionExpired: boolean;
  client: ArthIQApiClient;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: {
    email: string;
    password: string;
    full_name?: string;
    persona_type?: string;
  }) => Promise<void>;
  logout: (revokeAll?: boolean) => Promise<void>;
  refreshSession: () => Promise<string | null>;
  setUser: React.Dispatch<React.SetStateAction<UserSummary | null>>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function getPublicApiBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:8000/api/v1").replace(
    /\/+$/,
    "",
  );
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserSummary | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionExpired, setSessionExpired] = useState(false);
  const tokenRef = useRef<string | null>(null);
  const refreshPromiseRef = useRef<Promise<string | null> | null>(null);
  const { setTheme } = useTheme();

  const updateToken = useCallback((token: string | null) => {
    tokenRef.current = token;
    setAccessToken(token);
  }, []);

  const refreshSession = useCallback(async (): Promise<string | null> => {
    if (refreshPromiseRef.current) {
      return refreshPromiseRef.current;
    }

    const promise = (async () => {
      try {
        const res = await fetch("/api/auth/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "refresh" }),
        });
        if (!res.ok) {
          updateToken(null);
          setUser(null);
          setSessionExpired(true);
          return null;
        }
        const data = (await res.json()) as {
          authenticated?: boolean;
          access_token: string | null;
          user: UserSummary | null;
        };
        if (!data.access_token || !data.user) {
          updateToken(null);
          setUser(null);
          return null;
        }
        updateToken(data.access_token);
        setUser(data.user);
        setSessionExpired(false);
        return data.access_token;
      } catch {
        updateToken(null);
        setUser(null);
        return null;
      } finally {
        refreshPromiseRef.current = null;
      }
    })();

    refreshPromiseRef.current = promise;
    return promise;
  }, [updateToken]);

  useEffect(() => {
    let active = true;
    (async () => {
      const tok = await refreshSession();
      if (tok && active) {
        try {
          const meClient = new ArthIQApiClient({
            baseUrl: getPublicApiBaseUrl(),
            getAccessToken: () => tok,
          });
          const me = await meClient.getMe();
          if (active && (me.theme_mode === "light" || me.theme_mode === "dark")) {
            setTheme(me.theme_mode);
          }
        } catch {
          // Non-fatal preference sync failure
        }
      }
      if (active) setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [refreshSession, setTheme]);

  const client = useMemo(
    () =>
      new ArthIQApiClient({
        baseUrl: getPublicApiBaseUrl(),
        getAccessToken: () => tokenRef.current,
        onUnauthorized: () => refreshSession(),
      }),
    [refreshSession],
  );

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "login", email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new ArthIQApiError(
          res.status,
          data?.error?.code ?? "LOGIN_FAILED",
          data?.error?.message ?? "Invalid email or password",
          data?.error?.request_id ?? null,
        );
      }
      updateToken(data.access_token);
      setUser(data.user);
      setSessionExpired(false);
    },
    [updateToken],
  );

  const register = useCallback(
    async (payload: {
      email: string;
      password: string;
      full_name?: string;
      persona_type?: string;
    }) => {
      const res = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "register", ...payload }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new ArthIQApiError(
          res.status,
          data?.error?.code ?? "REGISTER_FAILED",
          data?.error?.message ?? "Registration failed",
          data?.error?.request_id ?? null,
        );
      }
      updateToken(data.access_token);
      setUser(data.user);
      setSessionExpired(false);
    },
    [updateToken],
  );

  const logout = useCallback(
    async (revokeAll = false) => {
      const current = tokenRef.current;
      await fetch(`/api/auth/session?all=${revokeAll ? "true" : "false"}`, {
        method: "DELETE",
        headers: current ? { Authorization: `Bearer ${current}` } : {},
      });
      updateToken(null);
      setUser(null);
      setSessionExpired(false);
    },
    [updateToken],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      accessToken,
      loading,
      sessionExpired,
      client,
      login,
      register,
      logout,
      refreshSession,
      setUser,
    }),
    [user, accessToken, loading, sessionExpired, client, login, register, logout, refreshSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}

export function useRequireAuth(): AuthContextValue {
  const auth = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!auth.loading && !auth.user) {
      router.replace(auth.sessionExpired ? "/login?expired=1" : "/login");
    }
  }, [auth.loading, auth.user, auth.sessionExpired, router]);

  return auth;
}
