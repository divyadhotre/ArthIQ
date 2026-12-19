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

function extractAuthErrorDetails(
  data: Record<string, unknown> | null,
  fallbackMessage: string,
): { code: string; message: string; requestId: string | null } {
  const errObj =
    data?.error && typeof data.error === "object" ? (data.error as Record<string, unknown>) : null;
  const code = typeof errObj?.code === "string" ? errObj.code : "AUTH_FAILED";
  const requestId = typeof errObj?.request_id === "string" ? errObj.request_id : null;
  const details = Array.isArray(errObj?.details) ? errObj.details : null;

  if (details && details.length > 0 && details[0] && typeof details[0] === "object") {
    const firstMsg = (details[0] as Record<string, unknown>).msg;
    if (typeof firstMsg === "string" && firstMsg.trim()) {
      const cleaned = firstMsg.replace(/^Value error,\s*/i, "").trim();
      return { code, message: cleaned, requestId };
    }
  }

  const msg =
    typeof errObj?.message === "string" && errObj.message.trim()
      ? errObj.message
      : fallbackMessage;
  return { code, message: msg, requestId };
}

async function parseSessionResponse(
  res: Response,
  fallbackCode: string,
  fallbackMessage: string,
): Promise<Record<string, unknown>> {
  const raw = await res.text();
  if (!raw) {
    throw new ArthIQApiError(res.status || 502, fallbackCode, fallbackMessage, null);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new ArthIQApiError(
      res.status || 502,
      "SESSION_INVALID_RESPONSE",
      "Authentication server returned a non-JSON response. Please confirm the backend server is running.",
      null,
    );
  }
  if (!parsed || typeof parsed !== "object") {
    throw new ArthIQApiError(res.status || 502, fallbackCode, fallbackMessage, null);
  }
  return parsed as Record<string, unknown>;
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
          if (res.status === 401 || res.status === 403) {
            setSessionExpired(true);
          }
          return null;
        }
        const data = (await res.json().catch(() => null)) as {
          authenticated?: boolean;
          access_token: string | null;
          user: UserSummary | null;
        } | null;
        if (!data || !data.access_token || !data.user) {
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
            let localChoice: string | null = null;
            try {
              localChoice = window.localStorage.getItem("arthiq-theme");
            } catch {
              localChoice = null;
            }
            if (localChoice !== "light" && localChoice !== "dark") {
              setTheme(me.theme_mode, { syncRemote: false });
            } else if (localChoice !== me.theme_mode) {
              // Respect explicit local choice and synchronize backend profile quietly
              void meClient.updateMe({ theme_mode: localChoice }).catch(() => {});
            }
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

  useEffect(() => {
    const handler = (event: Event) => {
      const mode = (event as CustomEvent<"light" | "dark">).detail;
      if (!tokenRef.current || (mode !== "light" && mode !== "dark")) return;
      const syncClient = new ArthIQApiClient({
        baseUrl: getPublicApiBaseUrl(),
        getAccessToken: () => tokenRef.current,
      });
      void syncClient.updateMe({ theme_mode: mode }).catch(() => {});
    };
    window.addEventListener("arthiq-theme-user-change", handler);
    return () => window.removeEventListener("arthiq-theme-user-change", handler);
  }, []);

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
      const data = await parseSessionResponse(res, "LOGIN_FAILED", "Invalid email or password.");
      if (!res.ok) {
        const parsedErr = extractAuthErrorDetails(data, "Invalid email or password.");
        throw new ArthIQApiError(
          res.status,
          parsedErr.code === "AUTH_FAILED" ? "LOGIN_FAILED" : parsedErr.code,
          parsedErr.message,
          parsedErr.requestId,
        );
      }
      if (typeof data.access_token !== "string" || !data.user) {
        throw new ArthIQApiError(502, "LOGIN_FAILED", "Incomplete authentication session returned.", null);
      }
      updateToken(data.access_token);
      setUser(data.user as UserSummary);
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
      const data = await parseSessionResponse(res, "REGISTER_FAILED", "Registration failed.");
      if (!res.ok) {
        const parsedErr = extractAuthErrorDetails(data, "Registration failed.");
        throw new ArthIQApiError(
          res.status,
          parsedErr.code === "AUTH_FAILED" ? "REGISTER_FAILED" : parsedErr.code,
          parsedErr.message,
          parsedErr.requestId,
        );
      }
      if (typeof data.access_token !== "string" || !data.user) {
        throw new ArthIQApiError(502, "REGISTER_FAILED", "Incomplete registration session returned.", null);
      }
      updateToken(data.access_token);
      setUser(data.user as UserSummary);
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
