import { RECENT_SEARCHES_LIMIT } from "./recentSearchList";

/** The part of the phone's secure storage the recent searches use (expo-secure-store in the app). */
export interface SearchStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  deleteItem(key: string): Promise<void>;
}

const KEY = "libras.recent-searches";

interface History {
  memberId: string;
  searches: string[];
}

function isHistory(value: unknown): value is History {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.memberId === "string" && Array.isArray(candidate.searches) && candidate.searches.every((s) => typeof s === "string");
}

/**
 * The Member's recent searches, kept only on this phone (never sent to the API), newest first. They
 * belong to one Member: another Member signing in finds none, and signing out wipes them. One
 * instance serves every screen (Home's search mode, Settings' Clear search history, sign-out), and
 * every read, change and clear runs after the one before it, so a screen never shows or keeps a
 * history another screen has since changed, and no change is lost or undone by an older one.
 * Failing storage never breaks a search: an unreadable value counts as none, and a failed write
 * keeps the history for this run of the app.
 */
export function createSearchHistory(storage: SearchStorage) {
  // The history after the last step: undefined until read (and after a clear, which leaves nothing to read).
  let last: Promise<History | undefined> = Promise.resolve(undefined);

  async function load(memberId: string): Promise<string[]> {
    try {
      const raw = await storage.getItem(KEY);
      if (raw === null) return [];
      const parsed: unknown = JSON.parse(raw);
      if (isHistory(parsed) && parsed.memberId === memberId) return parsed.searches.slice(0, RECENT_SEARCHES_LIMIT);
      await storage.deleteItem(KEY);
    } catch {
      // Unreadable: start again with none.
    }
    return [];
  }

  async function current(known: History | undefined, memberId: string): Promise<string[]> {
    return known?.memberId === memberId ? known.searches : load(memberId);
  }

  function then(step: (known: History | undefined) => Promise<History | undefined>): Promise<History | undefined> {
    // A step that fails (it should not) leaves the history to be read again, without stopping the steps after it.
    last = last.then(step).catch(() => undefined);
    return last;
  }

  return {
    /** The Member's recent searches, after every change made before this read. */
    async read(memberId: string): Promise<string[]> {
      const history = await then(async (known) => ({ memberId, searches: await current(known, memberId) }));
      return history?.searches ?? [];
    },
    /** Applies `edit` to the history as it is after every earlier change, keeps the result and returns it. */
    async change(memberId: string, edit: (history: string[]) => string[]): Promise<string[]> {
      const history = await then(async (known) => {
        const searches = edit(await current(known, memberId));
        try {
          await (searches.length === 0 ? storage.deleteItem(KEY) : storage.setItem(KEY, JSON.stringify({ memberId, searches })));
        } catch {
          // The history is a convenience: failing to keep it must never break a search.
        }
        return { memberId, searches };
      });
      return history?.searches ?? [];
    },
    /** Forgets every recent search, whoever's they are. Sign-out and "Clear search history" call this. */
    async clear(): Promise<void> {
      await then(async () => {
        try {
          await storage.deleteItem(KEY);
        } catch {
          // Nothing to clear, or storage is unavailable.
        }
        return undefined;
      });
    },
  };
}

export type SearchHistory = ReturnType<typeof createSearchHistory>;
