import { NOTIFICATION_MESSAGES, notificationDestination } from "@libras/shared";
import type {
  MemberNotification,
  MyNotificationsResponse,
  NotificationsUnreadResponse,
  PushDestination,
} from "@libras/shared";
import { ApiError } from "../api/client";

export type NotificationsSlice = "unread" | "inbox";

export type InboxState =
  | { readonly status: "loading" }
  | { readonly status: "error"; readonly message: string }
  | {
      readonly status: "loaded";
      readonly notifications: readonly MemberNotification[];
      readonly nextCursor: string | null;
      readonly loadingMore: boolean;
    };

export interface NotificationsSnapshot {
  readonly unread: number;
  readonly inbox: InboxState;
  readonly markingAll: boolean;
  readonly anyUnread: boolean;
}

export type ActionOutcome = { readonly ok: true } | { readonly ok: false; readonly message: string };

export interface NotificationsPort {
  getUnreadCount: () => Promise<number>;
  getNotifications: (cursor?: string) => Promise<MyNotificationsResponse>;
  markRead: (id: string) => Promise<NotificationsUnreadResponse>;
  markAllRead: () => Promise<NotificationsUnreadResponse>;
}

export interface NotificationsStore {
  get(): NotificationsSnapshot;
  subscribe(listener: () => void, slice?: NotificationsSlice): () => void;
  refreshUnread(): Promise<void>;
  loadInbox(): Promise<void>;
  refreshInbox(): Promise<ActionOutcome>;
  loadMore(): Promise<void>;
  openNotification(notification: MemberNotification): Promise<PushDestination | undefined>;
  markAllRead(): Promise<ActionOutcome>;
  dispose(): void;
}

interface Subscriber {
  listener: () => void;
  slice: NotificationsSlice | undefined;
}

function readableError(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

/**
 * Coordinates the unread Notifications badge and the Notifications inbox behind
 * one framework-free seam: latest-wins guards protect load/refresh/loadMore
 * uniformly (fixing the slow-load-after-refresh race), and mark-read actions
 * update both inbox read flags and the badge count atomically.
 */
export function createNotificationsStore(port: NotificationsPort): NotificationsStore {
  let unread = 0;
  let inbox: InboxState = { status: "loading" };
  let markingAll = false;
  let opening = false;

  let unreadSeq = 0;
  let firstPageSeq = 0;
  let epoch = 0;
  const subscribers = new Set<Subscriber>();

  function buildSnapshot(): NotificationsSnapshot {
    const anyUnread = inbox.status === "loaded" && inbox.notifications.some((entry) => !entry.read);
    return { unread, inbox, markingAll, anyUnread };
  }

  let snapshot = buildSnapshot();

  function emit(changed: readonly NotificationsSlice[]): void {
    snapshot = buildSnapshot();
    for (const sub of [...subscribers]) {
      if (sub.slice === undefined || changed.includes(sub.slice)) sub.listener();
    }
  }

  function applyRead(ids: ReadonlySet<string> | "all", nextUnread: number): void {
    unreadSeq++;
    unread = nextUnread;
    if (inbox.status === "loaded") {
      inbox = {
        ...inbox,
        notifications: inbox.notifications.map((entry) =>
          ids === "all" || ids.has(entry.id) ? { ...entry, read: true } : entry,
        ),
      };
    }
    emit(["unread", "inbox"]);
  }

  return {
    get: () => snapshot,

    subscribe(listener, slice) {
      const sub: Subscriber = { listener, slice };
      subscribers.add(sub);
      return () => {
        subscribers.delete(sub);
      };
    },

    async refreshUnread() {
      const id = ++unreadSeq;
      const runEpoch = epoch;
      try {
        const next = await port.getUnreadCount();
        if (runEpoch !== epoch || id !== unreadSeq) return;
        if (next === unread) return;
        unread = next;
        emit(["unread"]);
      } catch {
        // Keep the count shown.
      }
    },

    async loadInbox() {
      const read = ++firstPageSeq;
      const runEpoch = epoch;
      inbox = { status: "loading" };
      emit(["inbox"]);
      try {
        const page = await port.getNotifications();
        if (runEpoch !== epoch || read !== firstPageSeq) return;
        inbox = { status: "loaded", notifications: page.notifications, nextCursor: page.nextCursor, loadingMore: false };
        const changed: NotificationsSlice[] = ["inbox"];
        unreadSeq++;
        if (page.unread !== unread) {
          unread = page.unread;
          changed.push("unread");
        }
        emit(changed);
      } catch (error) {
        if (runEpoch !== epoch || read !== firstPageSeq) return;
        inbox = { status: "error", message: readableError(error, NOTIFICATION_MESSAGES.loadFailed) };
        emit(["inbox"]);
      }
    },

    async refreshInbox() {
      const read = ++firstPageSeq;
      const runEpoch = epoch;
      try {
        const page = await port.getNotifications();
        if (runEpoch !== epoch || read !== firstPageSeq) return { ok: true };
        inbox = { status: "loaded", notifications: page.notifications, nextCursor: page.nextCursor, loadingMore: false };
        const changed: NotificationsSlice[] = ["inbox"];
        unreadSeq++;
        if (page.unread !== unread) {
          unread = page.unread;
          changed.push("unread");
        }
        emit(changed);
        return { ok: true };
      } catch (error) {
        if (runEpoch !== epoch || read !== firstPageSeq) return { ok: true };
        if (inbox.status === "loaded" && inbox.loadingMore) {
          inbox = { ...inbox, loadingMore: false };
          emit(["inbox"]);
        }
        return { ok: false, message: readableError(error, NOTIFICATION_MESSAGES.loadFailed) };
      }
    },

    async loadMore() {
      if (inbox.status !== "loaded" || inbox.nextCursor === null || inbox.loadingMore) return;
      const cursor = inbox.nextCursor;
      const read = firstPageSeq;
      const runEpoch = epoch;
      inbox = { ...inbox, loadingMore: true };
      emit(["inbox"]);
      try {
        const page = await port.getNotifications(cursor);
        if (runEpoch !== epoch || read !== firstPageSeq || inbox.status !== "loaded") return;
        inbox = {
          status: "loaded",
          notifications: [...inbox.notifications, ...page.notifications],
          nextCursor: page.nextCursor,
          loadingMore: false,
        };
        emit(["inbox"]);
      } catch {
        if (runEpoch !== epoch || read !== firstPageSeq || inbox.status !== "loaded") return;
        inbox = { ...inbox, loadingMore: false };
        emit(["inbox"]);
      }
    },

    async openNotification(notification) {
      if (opening) return undefined;
      const runEpoch = epoch;
      opening = true;
      try {
        if (!notification.read) {
          const seqBefore = unreadSeq;
          try {
            const { unread: nextUnread } = await port.markRead(notification.id);
            if (runEpoch !== epoch) return undefined;
            if (unreadSeq === seqBefore) applyRead(new Set([notification.id]), nextUnread);
            else if (inbox.status === "loaded") {
              inbox = {
                ...inbox,
                notifications: inbox.notifications.map((entry) =>
                  entry.id === notification.id ? { ...entry, read: true } : entry,
                ),
              };
              emit(["inbox"]);
            }
          } catch {
            if (runEpoch !== epoch) return undefined;
            // Keep unread; still return destination so navigation proceeds.
          }
        }
        return runEpoch === epoch ? notificationDestination(notification) : undefined;
      } finally {
        if (runEpoch === epoch) opening = false;
      }
    },

    async markAllRead() {
      if (markingAll) return { ok: true };
      const runEpoch = epoch;
      markingAll = true;
      emit(["inbox"]);
      try {
        const { unread: nextUnread } = await port.markAllRead();
        if (runEpoch !== epoch) return { ok: true };
        markingAll = false;
        applyRead("all", nextUnread);
        return { ok: true };
      } catch {
        if (runEpoch !== epoch) return { ok: true };
        markingAll = false;
        emit(["inbox"]);
        return { ok: false, message: NOTIFICATION_MESSAGES.markFailed };
      }
    },

    dispose() {
      epoch++;
      unreadSeq++;
      firstPageSeq++;
      markingAll = false;
      opening = false;
      if (inbox.status === "loaded" && inbox.loadingMore) {
        inbox = { ...inbox, loadingMore: false };
      }
      snapshot = buildSnapshot();
    },
  };
}
