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
import { ArthIQApiClient, ArthIQApiError } from "@arthiq/api-client";
import type { UserMeResponse, UserMeUpdateRequest, UserSummary } from "@arthiq/shared-types";
import { getApiBaseUrl } from "../config/env";
import {
  clearSecureSession,
  loadSecureSession,
  saveSecureSession,
} from "../storage/tokenStorage";
import { purgeOfflineCacheOnLogout } from "../storage/offlineStore";
import { useAndroidTheme } from "../theme/theme";

export interface AuthContextValue {
  user: UserSummary | null;
  profile: UserMeResponse | null;
  accessToken: string | null;
  bootstrapping: boolean;
  sessionExpiredMessage: string | null;
  client: ArthIQApiClient;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: {
    email: string;
    password: string;
    full_name?: string;
    persona_type?: string;
  }) => Promise<void>;
  logout: (revokeAll?: boolean) => Promise<void>;
  refreshSession: () => Promise<boolean>;
  withAuthRetry: <T>(fn: () => Promise<T>) => Promise<T>;
  refreshProfile: () => Promise<void>;
  updatePreferences: (patch: UserMeUpdateRequest) => Promise<UserMeResponse>;
  clearExpiredNotice: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserSummary | null>(null);
  const [profile, setProfile] = useState<UserMeResponse | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [bootstrapping, setBootstrapping] = useState(true);
  const [sessionExpiredMessage, setSessionExpiredMessage] = useState<string | null>(null);

  const accessTokenRef = useRef<string | null>(null);
  const refreshTokenRef = useRef<string | null>(null);
  const refreshInFlightRef = useRef<Promise<boolean> | null>(null);
  const { setPreference } = useAndroidTheme();

  const client = useMemo(
    () =>
      new ArthIQApiClient({
        baseUrl: getApiBaseUrl(),
        getAccessToken: () => accessTokenRef.current,
      }),
    [],
  );

  const applyAuthenticatedTokens = useCallback(
    async (tok: string, rt: string, summary: UserSummary) => {
      accessTokenRef.current = tok;
      refreshTokenRef.current = rt;
      setAccessToken(tok);
      setUser(summary);
      setSessionExpiredMessage(null);
      await saveSecureSession({ accessToken: tok, refreshToken: rt, user: summary });
    },
    [],
  );

  const clearSessionState = useCallback(async (expiredMsg: string | null = null) => {
    accessTokenRef.current = null;
    refreshTokenRef.current = null;
    setAccessToken(null);
    setUser(null);
    setProfile(null);
    setSessionExpiredMessage(expiredMsg);
    await clearSecureSession();
  }, []);

  const refreshSession = useCallback(async (): Promise<boolean> => {
    if (refreshInFlightRef.current) {
      return refreshInFlightRef.current;
    }

    const promise = (async () => {
      const rt = refreshTokenRef.current;
      if (!rt) {
        return false;
      }
      try {
        const res = await client.refresh(rt);
        await applyAuthenticatedTokens(res.access_token, res.refresh_token, res.user);
        return true;
      } catch (err) {
        // Distinguish network outages (keep tokens) from server rejection (401/403 -> revoke session)
        if (err instanceof ArthIQApiError && (err.status === 401 || err.status === 403)) {
          await clearSessionState("Your session expired or was revoked. Please sign in again.");
          return false;
        }
        return false;
      } finally {
        refreshInFlightRef.current = null;
      }
    })();

    refreshInFlightRef.current = promise;
    return promise;
  }, [applyAuthenticatedTokens, clearSessionState, client]);

  const withAuthRetry = useCallback(
    async <T,>(fn: () => Promise<T>): Promise<T> => {
      try {
        return await fn();
      } catch (err) {
        if (err instanceof ArthIQApiError && err.status === 401) {
          const refreshed = await refreshSession();
          if (refreshed) {
            return await fn();
          }
        }
        throw err;
      }
    },
    [refreshSession],
  );

  const refreshProfile = useCallback(async () => {
    if (!accessTokenRef.current) return;
    const me = await withAuthRetry(() => client.getMe());
    setProfile(me);
    if (me.theme_mode === "light" || me.theme_mode === "dark") {
      setPreference(me.theme_mode);
    }
  }, [client, setPreference, withAuthRetry]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const stored = await loadSecureSession();
        if (!active) return;
        if (stored.accessToken && stored.refreshToken && stored.user) {
          accessTokenRef.current = stored.accessToken;
          refreshTokenRef.current = stored.refreshToken;
          setAccessToken(stored.accessToken);
          setUser(stored.user);
          try {
            const me = await withAuthRetry(() => client.getMe());
            if (active) {
              setProfile(me);
              if (me.theme_mode === "light" || me.theme_mode === "dark") {
                setPreference(me.theme_mode);
              }
            }
          } catch {
            // Allow offline opening when stored session exists & network is unavailable
          }
        }
      } finally {
        if (active) {
          setBootstrapping(false);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [client, setPreference, withAuthRetry]);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await client.login({
        email: email.trim(),
        password,
        device_label: "ArthIQ Android",
      });
      await applyAuthenticatedTokens(res.access_token, res.refresh_token, res.user);
      try {
        const me = await client.getMe();
        setProfile(me);
        if (me.theme_mode === "light" || me.theme_mode === "dark") {
          setPreference(me.theme_mode);
        }
      } catch {
        // Non-fatal profile sync failure
      }
    },
    [applyAuthenticatedTokens, client, setPreference],
  );

  const register = useCallback(
    async (payload: {
      email: string;
      password: string;
      full_name?: string;
      persona_type?: string;
    }) => {
      const res = await client.register({
        email: payload.email.trim(),
        password: payload.password,
        full_name: payload.full_name?.trim() ?? "",
        persona_type: payload.persona_type ?? "individual",
        timezone: "Asia/Kolkata",
      });
      await applyAuthenticatedTokens(res.access_token, res.refresh_token, res.user);
      try {
        const me = await client.getMe();
        setProfile(me);
      } catch {
        // Non-fatal
      }
    },
    [applyAuthenticatedTokens, client],
  );

  const logout = useCallback(
    async (revokeAll = false) => {
      const currentUserId = user?.id ?? null;
      const rt = refreshTokenRef.current ?? undefined;
      try {
        if (accessTokenRef.current) {
          await client.logout(rt, revokeAll);
        }
      } catch {
        // Always purge local secure store even if network logout fails
      }
      if (currentUserId) {
        await purgeOfflineCacheOnLogout(currentUserId, revokeAll);
      }
      await clearSessionState(null);
    },
    [clearSessionState, client, user?.id],
  );

  const updatePreferences = useCallback(
    async (patch: UserMeUpdateRequest): Promise<UserMeResponse> => {
      const updated = await withAuthRetry(() => client.updateMe(patch));
      setProfile(updated);
      if (updated.theme_mode === "light" || updated.theme_mode === "dark") {
        setPreference(updated.theme_mode);
      }
      return updated;
    },
    [client, setPreference, withAuthRetry],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      profile,
      accessToken,
      bootstrapping,
      sessionExpiredMessage,
      client,
      login,
      register,
      logout,
      refreshSession,
      withAuthRetry,
      refreshProfile,
      updatePreferences,
      clearExpiredNotice: () => setSessionExpiredMessage(null),
    }),
    [
      user,
      profile,
      accessToken,
      bootstrapping,
      sessionExpiredMessage,
      client,
      login,
      register,
      logout,
      refreshSession,
      withAuthRetry,
      refreshProfile,
      updatePreferences,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}
