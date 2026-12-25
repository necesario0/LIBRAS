import { useFocusEffect, useIsFocused } from "expo-router";
import { createContext, useCallback, useContext, useEffect, useRef, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { AppState } from "react-native";
import { api } from "../api";
import { useAuth, useMember } from "../auth/AuthContext";
import { createNotificationsStore } from "./notificationsStore";
import type { InboxState, NotificationsStore } from "./notificationsStore";

const NotificationsContext = createContext<NotificationsStore | undefined>(undefined);

/**
 * Provides one `NotificationsStore` per signed-in Member, shared by the Home
 * bell's unread badge and the Notifications inbox screen.
 */
export function UnreadNotificationsProvider({ children }: { children: ReactNode }) {
  const { id: memberId } = useMember();
  const { request } = useAuth();
  const requestRef = useRef(request);
  requestRef.current = request;

  // Recreate the store when a different Member signs in (memberId is the identity key).
  const storeRef = useRef<{ memberId: string; store: NotificationsStore } | undefined>(undefined);
  if (storeRef.current === undefined || storeRef.current.memberId !== memberId) {
    storeRef.current = {
      memberId,
      store: createNotificationsStore({
        getUnreadCount: async () => (await requestRef.current((accessToken) => api.getUnreadNotifications(accessToken))).unread,
        getNotifications: (cursor) => requestRef.current((accessToken) => api.getNotifications(accessToken, cursor)),
        markRead: (id) => requestRef.current((accessToken) => api.markNotificationRead(accessToken, id)),
        markAllRead: () => requestRef.current((accessToken) => api.markAllNotificationsRead(accessToken)),
      }),
    };
  }
  const store = storeRef.current.store;

  useEffect(() => () => store.dispose(), [store]);

  return <NotificationsContext.Provider value={store}>{children}</NotificationsContext.Provider>;
}

/** Returns the shared `NotificationsStore` without subscribing. Only inside `app/(app)`. */
export function useNotificationsStore(): NotificationsStore {
  const store = useContext(NotificationsContext);
  if (store === undefined) throw new Error("useNotificationsStore needs UnreadNotificationsProvider");
  return store;
}

/** Subscribes only to the inbox slice so the Home bell never re-renders on pagination. */
export function useNotificationsInbox(): { inbox: InboxState; markingAll: boolean; anyUnread: boolean } {
  const store = useNotificationsStore();
  const subscribe = useCallback((listener: () => void) => store.subscribe(listener, "inbox"), [store]);
  const snapshot = useSyncExternalStore(subscribe, store.get, store.get);
  return { inbox: snapshot.inbox, markingAll: snapshot.markingAll, anyUnread: snapshot.anyUnread };
}

/**
 * The unread count for the badge on the Home bell. Subscribes only to the
 * `unread` slice and refreshes on focus and foreground return.
 */
export function useUnreadNotifications(): { unread: number; refresh: () => Promise<void> } {
  const store = useNotificationsStore();
  const subscribe = useCallback((listener: () => void) => store.subscribe(listener, "unread"), [store]);
  const unread = useSyncExternalStore(
    subscribe,
    () => store.get().unread,
    () => store.get().unread,
  );
  const focused = useIsFocused();
  const focusedRef = useRef(focused);
  focusedRef.current = focused;

  useFocusEffect(
    useCallback(() => {
      void store.refreshUnread();
    }, [store]),
  );

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (appState) => {
      if (appState === "active" && focusedRef.current) void store.refreshUnread();
    });
    return () => subscription.remove();
  }, [store]);

  return { unread, refresh: store.refreshUnread };
}
