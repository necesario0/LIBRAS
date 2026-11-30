/**
 * How many of the Member's Notifications are unread: one count for every screen that shows or
 * changes it (the Home bell's badge, the Notifications screen), so a refresh on one shows on all.
 * Zero (no badge) until it is first read. Only the newest count is kept: a read that ends after a
 * newer read or a mark-read answer is dropped, and a failed read keeps the count shown.
 */
export function createUnreadCount(read: () => Promise<number>) {
  let unread = 0;
  let latest = 0;
  const listeners = new Set<() => void>();
  const change = (next: number) => {
    unread = next;
    for (const listener of listeners) listener();
  };

  return {
    get: () => unread,
    /** Calls `listener` after each change; returns the unsubscribe (as `useSyncExternalStore` takes it). */
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    /** The count an API answer brought (marking one or all read answers it). */
    set(next: number) {
      latest++;
      change(next);
    },
    /** Reads the count again. Never throws: offline, the next refresh reads it. */
    async refresh(): Promise<void> {
      const id = ++latest;
      try {
        const next = await read();
        if (id === latest) change(next);
      } catch {
        // Keep the count shown.
      }
    },
  };
}

export type UnreadCount = ReturnType<typeof createUnreadCount>;
