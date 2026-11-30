import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createUnreadCount } from "../src/notifications/unreadCount";

/** What the API answers next for the unread count: the test settles each read. */
function api() {
  const pending: { resolve: (unread: number) => void; reject: (error: unknown) => void }[] = [];
  return {
    read: () => new Promise<number>((resolve, reject) => pending.push({ resolve, reject })),
    answer: (index: number, unread: number) => pending[index]?.resolve(unread),
    fail: (index: number) => pending[index]?.reject(new Error("offline")),
  };
}

describe("the unread count behind the Home bell, shared by every screen", () => {
  it("is zero (no badge) until it is read", () => {
    assert.equal(createUnreadCount(api().read).get(), 0);
  });

  it("tells every screen showing it when a refresh from another screen (Notifications' pull) reads a new count", async () => {
    const server = api();
    const count = createUnreadCount(server.read);
    const seen: number[] = [];
    count.subscribe(() => seen.push(count.get()));

    const refreshed = count.refresh();
    server.answer(0, 3);
    await refreshed;

    assert.equal(count.get(), 3);
    assert.deepEqual(seen, [3]);
  });

  it("takes the count a mark-read answer brings, without reading it again", () => {
    const count = createUnreadCount(api().read);
    const seen: number[] = [];
    count.subscribe(() => seen.push(count.get()));
    count.set(1);
    assert.deepEqual(seen, [1]);
  });

  it("keeps the newest count: an older read that ends later, or ends after a mark-read answer, is dropped", async () => {
    const server = api();
    const count = createUnreadCount(server.read);
    const older = count.refresh();
    const newer = count.refresh();
    server.answer(1, 2);
    await newer;
    server.answer(0, 5);
    await older;
    assert.equal(count.get(), 2);

    const before = count.refresh();
    count.set(0);
    server.answer(2, 4);
    await before;
    assert.equal(count.get(), 0);
  });

  it("keeps the count shown when a read fails", async () => {
    const server = api();
    const count = createUnreadCount(server.read);
    count.set(2);
    const refreshed = count.refresh();
    server.fail(0);
    await refreshed;
    assert.equal(count.get(), 2);
  });

  it("stops telling a screen that unsubscribed", () => {
    const count = createUnreadCount(api().read);
    const seen: number[] = [];
    const unsubscribe = count.subscribe(() => seen.push(count.get()));
    unsubscribe();
    count.set(4);
    assert.deepEqual(seen, []);
  });
});
