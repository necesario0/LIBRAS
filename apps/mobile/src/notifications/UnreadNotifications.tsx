import { useFocusEffect, useIsFocused } from "expo-router";
import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { AppState } from "react-native";
import { api } from "../api";
import { useAuth } from "../auth/AuthContext";
import { createUnreadCount } from "./unreadCount";
import type { UnreadCount } from "./unreadCount";

const UnreadContext = createContext<UnreadCount | undefined>(undefined);

/**
 * The one unread count of the signed-in Member's screens (`createUnreadCount`): the Home bell
 * shows it, and the Notifications screen refreshes it on a pull and sets it from its mark-read
 * answers, so the badge never shows an older count than the screen the Member just left.
 */
export function UnreadNotificationsProvider({ children }: { children: ReactNode }) {
  const { request } = useAuth();
  const requestRef = useRef(request);
  requestRef.current = request;
  const [count] = useState(() =>
    createUnreadCount(async () => (await requestRef.current((accessToken) => api.getUnreadNotifications(accessToken))).unread),
  );
  return <UnreadContext.Provider value={count}>{children}</UnreadContext.Provider>;
}

/** The unread count, `refresh` to read it again and `set` for a count an API answer brought. Only inside `app/(app)`. */
export function useUnreadCount(): { unread: number; refresh: () => Promise<void>; set: (unread: number) => void } {
  const count = useContext(UnreadContext);
  if (count === undefined) throw new Error("useUnreadCount needs UnreadNotificationsProvider");
  const unread = useSyncExternalStore(count.subscribe, count.get);
  return { unread, refresh: count.refresh, set: count.set };
}

/**
 * The unread count for the badge on the Home bell. It is read again whenever
 * the screen comes into view and whenever the app returns to the foreground
 * while the screen shows; there is no polling. A failed read keeps the count
 * already shown (zero at first: no badge). `refresh` reads it again on demand
 * (Home's pull-to-refresh).
 */
export function useUnreadNotifications(): { unread: number; refresh: () => Promise<void> } {
  const { unread, refresh } = useUnreadCount();
  const focused = useIsFocused();
  const focusedRef = useRef(focused);
  focusedRef.current = focused;

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (appState) => {
      if (appState === "active" && focusedRef.current) void refresh();
    });
    return () => subscription.remove();
  }, [refresh]);

  return { unread, refresh };
}
