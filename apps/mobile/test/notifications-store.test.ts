import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  NOTIFICATION_MESSAGES,
  type MemberNotification,
  type MyNotificationsResponse,
} from "@libras/shared";
import { ApiError } from "../src/api/client";
import {
  createNotificationsStore,
  type NotificationsPort,
} from "../src/notifications/notificationsStore";

function makeNotification(id: string, overrides: Partial<MemberNotification> = {}): MemberNotification {
  return {
    id,
    kind: "holdReady",
    title: `Notification ${id}`,
    body: "Ready for pickup.",
    at: "2026-11-20T02:00:00.000Z",
    read: false,
    about: { kind: "hold", holdId: `hold-${id}` },
    ...overrides,
  };
}

function pageResponse(ids: string[], nextCursor: string | null = null, unread = ids.length): MyNotificationsResponse {
  return { notifications: ids.map((id) => makeNotification(id)), nextCursor, unread };
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makePort(overrides: Partial<NotificationsPort> = {}) {
  const port: NotificationsPort = {
    getUnreadCount: async () => 0,
    getNotifications: async () => pageResponse([]),
    markRead: async () => ({ unread: 0 }),
    markAllRead: async () => ({ unread: 0 }),
    ...overrides,
  };
  return port;
}

describe("Mobile Notifications store (unread badge + inbox)", () => {
  it("tracks unread count with latest-wins, keeps count on error, and isolates unread/inbox subscribers", async () => {
    const first = deferred<number>();
    const second = deferred<number>();
    let n = 0;
    const port = makePort({
      getUnreadCount: () => {
        n++;
        if (n === 1) return first.promise;
        if (n === 2) return second.promise;
        throw new Error("offline");
      },
    });
    const store = createNotificationsStore(port);
    let unreadCalls = 0;
    let inboxCalls = 0;
    store.subscribe(() => unreadCalls++, "unread");
    store.subscribe(() => inboxCalls++, "inbox");

    assert.equal(store.get().unread, 0);
    const p1 = store.refreshUnread();
    const p2 = store.refreshUnread();
    second.resolve(2);
    await p2;
    first.resolve(5);
    await p1;

    assert.equal(store.get().unread, 2);
    assert.equal(unreadCalls, 1);
    assert.equal(inboxCalls, 0);

    await store.refreshUnread();
    assert.equal(store.get().unread, 2);
  });

  it("drops a slow loadInbox that resolves or fails after a faster refreshInbox", async () => {
    const slowLoad = deferred<MyNotificationsResponse>();
    const fastRefresh = deferred<MyNotificationsResponse>();
    let call = 0;
    const port = makePort({
      getNotifications: () => {
        call++;
        if (call === 1) return slowLoad.promise;
        return fastRefresh.promise;
      },
    });
    const store = createNotificationsStore(port);

    const loading = store.loadInbox();
    const refreshing = store.refreshInbox();

    fastRefresh.resolve(pageResponse(["fresh"], null, 1));
    assert.deepEqual(await refreshing, { ok: true });

    slowLoad.resolve(pageResponse(["stale"], null, 9));
    await loading;

    const snap = store.get();
    assert.equal(snap.inbox.status, "loaded");
    assert.deepEqual(snap.inbox.notifications.map((n) => n.id), ["fresh"]);

    // Also verify a slow loadInbox rejecting after refreshInbox does not overwrite inbox with error
    const slowFail = deferred<MyNotificationsResponse>();
    const fastOk = deferred<MyNotificationsResponse>();
    call = 0;
    const failStore = createNotificationsStore(
      makePort({
        getNotifications: () => {
          call++;
          return call === 1 ? slowFail.promise : fastOk.promise;
        },
      }),
    );
    const l2 = failStore.loadInbox();
    const r2 = failStore.refreshInbox();
    fastOk.resolve(pageResponse(["kept"]));
    await r2;
    slowFail.reject(new ApiError(500, "err", "Boom"));
    await l2;
    assert.equal(failStore.get().inbox.status, "loaded");
  });

  it("keeps loaded inbox and returns failure message when refreshInbox fails", async () => {
    let fail = false;
    const port = makePort({
      getNotifications: async () => {
        if (fail) throw new ApiError(503, "down", "Notifications unavailable.");
        return pageResponse(["a"], "cursor-1", 1);
      },
    });
    const store = createNotificationsStore(port);
    await store.loadInbox();

    fail = true;
    const result = await store.refreshInbox();
    assert.deepEqual(result, { ok: false, message: "Notifications unavailable." });
    assert.equal(store.get().inbox.status, "loaded");
  });

  it("paginates with loadMore, recovers from error, and drops stale page after refreshInbox", async () => {
    const stalePage = deferred<MyNotificationsResponse>();
    let step = 0;
    const port = makePort({
      getNotifications: async (cursor) => {
        step++;
        if (step === 1) return pageResponse(["1"], "c1", 3);
        if (step === 2 && cursor === "c1") return pageResponse(["2"], "c2", 3);
        if (step === 3 && cursor === "c2") throw new Error("timeout");
        if (step === 4 && cursor === "c2") return stalePage.promise;
        return pageResponse(["reloaded"], null, 1);
      },
    });
    const store = createNotificationsStore(port);
    await store.loadInbox();
    await store.loadMore();

    const afterPage2 = store.get();
    assert.equal(afterPage2.inbox.status, "loaded");
    assert.deepEqual(afterPage2.inbox.notifications.map((n) => n.id), ["1", "2"]);

    await store.loadMore();
    const afterErr = store.get();
    assert.equal(afterErr.inbox.status, "loaded");
    assert.equal(afterErr.inbox.loadingMore, false);

    const pendingMore = store.loadMore();
    await store.refreshInbox();
    stalePage.resolve(pageResponse(["3"], null, 0));
    await pendingMore;

    const afterReload = store.get();
    assert.equal(afterReload.inbox.status, "loaded");
    assert.deepEqual(afterReload.inbox.notifications.map((n) => n.id), ["reloaded"]);
  });

  it("openNotification guards double-taps, updates read and unread atomically, and still navigates on markRead error", async () => {
    const gate = deferred<{ unread: number }>();
    let calls = 0;
    const port = makePort({
      getNotifications: async () => pageResponse(["n1", "n2"], null, 2),
      markRead: async () => {
        calls++;
        if (calls === 1) return gate.promise;
        throw new Error("mark failed");
      },
    });
    const store = createNotificationsStore(port);
    await store.loadInbox();

    const first = makeNotification("n1");
    const second = makeNotification("n2");

    const open1 = store.openNotification(first);
    assert.equal(await store.openNotification(first), undefined); // double-tap blocked
    assert.equal(calls, 1);

    gate.resolve({ unread: 1 });
    const dest1 = await open1;
    assert.deepEqual(dest1, { screen: "myBooks", segment: "holds" });
    assert.equal(store.get().unread, 1);
    const after1 = store.get();
    assert.equal(after1.inbox.status, "loaded");
    assert.equal(after1.inbox.notifications[0]?.read, true);

    // markRead failure still returns destination and keeps entry unread
    const dest2 = await store.openNotification(second);
    assert.deepEqual(dest2, { screen: "myBooks", segment: "holds" });
    const after2 = store.get();
    assert.equal(after2.inbox.status, "loaded");
    assert.equal(after2.inbox.notifications[1]?.read, false);
  });

  it("markAllRead updates inbox and unread atomically and returns failure copy on error", async () => {
    let fail = false;
    const port = makePort({
      getNotifications: async () => pageResponse(["a", "b"], null, 2),
      markAllRead: async () => {
        if (fail) throw new Error("fail");
        return { unread: 0 };
      },
    });
    const store = createNotificationsStore(port);
    await store.loadInbox();
    assert.equal(store.get().anyUnread, true);

    fail = true;
    assert.deepEqual(await store.markAllRead(), { ok: false, message: NOTIFICATION_MESSAGES.markFailed });

    fail = false;
    assert.deepEqual(await store.markAllRead(), { ok: true });
    assert.equal(store.get().unread, 0);
    assert.equal(store.get().anyUnread, false);
  });

  it("syncs page.unread, supports unsubscribe/unscoped listeners, skips markRead for read items, clears stuck loadingMore, and respects dispose", async () => {
    const staleUnread = deferred<number>();
    const moreGate = deferred<MyNotificationsResponse>();
    const readGate = deferred<{ unread: number }>();
    let markReadCalls = 0;
    let unreadCalls = 0;
    let notifCalls = 0;

    const port = makePort({
      getUnreadCount: () => {
        unreadCalls++;
        if (unreadCalls === 1) return staleUnread.promise;
        return Promise.resolve(0);
      },
      getNotifications: async () => {
        notifCalls++;
        if (notifCalls === 1) return pageResponse(["a"], "c1", 4);
        if (notifCalls === 2) return moreGate.promise;
        throw new ApiError(500, "err", "Refresh failed.");
      },
      markRead: async () => {
        markReadCalls++;
        return readGate.promise;
      },
    });
    const store = createNotificationsStore(port);

    let allCalls = 0;
    const unsub = store.subscribe(() => allCalls++);
    await store.loadInbox();
    assert.equal(store.get().unread, 4);
    assert.ok(allCalls >= 1);
    const beforeUnsub = allCalls;
    unsub();

    // Already-read notification skips markRead
    const readItem = makeNotification("already", { read: true });
    assert.deepEqual(await store.openNotification(readItem), { screen: "myBooks", segment: "holds" });
    assert.equal(markReadCalls, 0);

    // Failed refreshInbox while loadMore is pending clears stuck loadingMore
    const pendingMore = store.loadMore();
    assert.deepEqual(await store.refreshInbox(), { ok: false, message: "Refresh failed." });
    const afterRefreshFail = store.get();
    assert.equal(afterRefreshFail.inbox.status, "loaded");
    assert.equal(afterRefreshFail.inbox.loadingMore, false);
    moreGate.resolve(pageResponse(["b"], null, 3));
    await pendingMore;

    // markRead supersedes an older in-flight refreshUnread
    const oldUnread = store.refreshUnread();
    const openPending = store.openNotification(makeNotification("a"));
    readGate.resolve({ unread: 2 });
    await openPending;
    staleUnread.resolve(99);
    await oldUnread;
    assert.equal(store.get().unread, 2);
    assert.equal(allCalls, beforeUnsub);

    // dispose cancels in-flight openNotification without navigating
    const afterDisposeGate = deferred<{ unread: number }>();
    const disposeStore = createNotificationsStore(
      makePort({
        getNotifications: async () => pageResponse(["x"], null, 1),
        markRead: () => afterDisposeGate.promise,
      }),
    );
    await disposeStore.loadInbox();
    const pendingOpen = disposeStore.openNotification(makeNotification("x"));
    disposeStore.dispose();
    afterDisposeGate.resolve({ unread: 0 });
    assert.equal(await pendingOpen, undefined);
  });
});
