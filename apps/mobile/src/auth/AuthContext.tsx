import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { AppState } from "react-native";
import type { MemberProfile, SignInRequest } from "@libras/shared";
import { api } from "../api";
import { offlineCache } from "../cache";
import type { OfflineMark } from "../components/OfflineStrip";
import { SessionManager } from "./SessionManager";
import { recheckOffline, restoreSession } from "./sessionCheck";
import type { AuthorizedRequest } from "./authorized-request";
import { currentPushToken, forgetCurrentPushToken } from "../push/push-device";
import { recentSearches } from "../search/recent-searches-store";
import { secureSessionStore } from "./session-store";

/**
 * Where the app stands with the Member's session:
 * - `restoring`: the app just launched and is reading the stored session;
 * - `signedOut`: no session, or it could not be renewed;
 * - `signedIn`: a live session and the Member's profile. With `offline`, the app started where the
 *   library service could not be reached, on the profile kept on the phone: it shows what it kept
 *   (My Books, Book pages) and every change fails with the API client's offline message until the
 *   session is checked again (`OFFLINE_RECHECK_MS`, or the app returning to the foreground);
 * - `unavailable`: there is a stored session but the server could not be reached to check it, and no profile is kept.
 */
export type AuthState =
  | { status: "restoring" }
  | { status: "signedOut" }
  | { status: "signedIn"; member: MemberProfile; offline?: OfflineMark }
  | { status: "unavailable"; message: string };

/** How often a Member signed in offline is checked again with the library service. */
const OFFLINE_RECHECK_MS = 15_000;

interface AuthContextValue {
  state: AuthState;
  /** Signs in with email and password. Throws an `ApiError` the sign-in screen shows. */
  signIn(credentials: SignInRequest): Promise<void>;
  /** Signs out on this device and on the server, and the phone stops getting push notifications. Protected screens close at once. */
  signOut(): Promise<void>;
  /** Checks the stored session again after the app could not reach the server. */
  retry(): void;
  /**
   * Runs an authorised API call: `request((accessToken) => api.getSomething(accessToken))`.
   * Renews the session once when the access token has expired and signs the
   * Member out if the session cannot be renewed. Every screen that needs the
   * signed-in API goes through this.
   */
  request: AuthorizedRequest;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

/** Owns the Member's session for the whole app. Mount it once, above the navigator. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: "restoring" });
  const manager = useRef<SessionManager | null>(null);
  manager.current ??= new SessionManager({
    store: secureSessionStore,
    api,
    // The recent searches and the offline read cache go with the session that made them.
    forgetDeviceData: async () => {
      await Promise.all([recentSearches.clear(), offlineCache.wipe()]);
    },
    onEnded: () => {
      setState({ status: "signedOut" });
      // The session ended on its own: still stop this phone getting the Member's push notifications.
      const pushToken = currentPushToken();
      forgetCurrentPushToken();
      if (pushToken !== undefined) api.signOut(undefined, pushToken).catch(() => undefined);
    },
  });
  const sessions = manager.current;

  const deps = useMemo(() => ({ sessions, api, cache: offlineCache }), [sessions]);

  const restore = useCallback(async () => {
    setState({ status: "restoring" });
    const restored = await restoreSession(deps);
    // A sign-out while the launch check was in flight already set the state.
    if (restored.status !== "superseded") setState(restored);
  }, [deps]);

  useEffect(() => {
    void restore();
  }, [restore]);

  // Signed in offline: check the session again now and then, and when the app comes back to the
  // foreground. Back online, the fresh profile replaces the kept one; a refused session signs out.
  const offline = state.status === "signedIn" && state.offline !== undefined;
  useEffect(() => {
    if (!offline) return undefined;
    // Cleared when the Member stops being signed in offline (back online, signed out): a check
    // still in flight then must not set the state.
    let active = true;
    let checking = false;
    const recheck = async () => {
      if (checking) return;
      checking = true;
      try {
        const next = await recheckOffline(deps);
        if (active && next !== undefined) setState(next);
      } finally {
        checking = false;
      }
    };
    const timer = setInterval(() => void recheck(), OFFLINE_RECHECK_MS);
    const subscription = AppState.addEventListener("change", (appState) => {
      if (appState === "active") void recheck();
    });
    return () => {
      active = false;
      clearInterval(timer);
      subscription.remove();
    };
  }, [offline, deps]);

  const value = useMemo<AuthContextValue>(
    () => ({
      state,
      async signIn(credentials) {
        const { session, member } = await api.signIn(credentials);
        await sessions.begin(session);
        offlineCache.open(member.id);
        void offlineCache.saveMember(member);
        setState({ status: "signedIn", member });
      },
      async signOut() {
        setState({ status: "signedOut" });
        // This phone stops getting the Member's push notifications, along with the session.
        const pushToken = currentPushToken();
        forgetCurrentPushToken();
        await sessions.end(pushToken);
      },
      retry: () => void restore(),
      request: (call) => sessions.call(call),
    }),
    [state, sessions, restore],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/** The session and what to do with it. Throws outside `AuthProvider`. */
export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (value === undefined) throw new Error("useAuth needs AuthProvider above it");
  return value;
}

/** The signed-in Member. Only for screens inside `app/(app)`, which are reachable only when signed in. */
export function useMember(): MemberProfile {
  const { state } = useAuth();
  if (state.status !== "signedIn") throw new Error("useMember was used on a screen that is not behind the sign-in guard");
  return state.member;
}
