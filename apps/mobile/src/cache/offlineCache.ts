import { formatLibraryDate, formatLibraryDay, formatLibraryTime } from "@libras/shared";
import type { BookDetailResponse, Hold, Loan, MyHoldsResponse, MyLoansResponse, MySavedBooksResponse } from "@libras/shared";

/** The part of AsyncStorage the cache uses: the app passes AsyncStorage itself, the unit tests a map. */
export interface CacheStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  getAllKeys(): Promise<readonly string[]>;
  multiRemove(keys: readonly string[]): Promise<void>;
}

/** Something the API answered, and when (ISO 8601, by the phone's clock). */
export interface Cached<T> {
  data: T;
  cachedAt: string;
}

/** The My Books lists the cache keeps, by name, with the API answer each one is. */
export interface CachedLists {
  loans: MyLoansResponse;
  holds: MyHoldsResponse;
  savedBooks: MySavedBooksResponse;
}
export type CachedList = keyof CachedLists;

/** What the Book page shows offline of a Book whose page is not kept: what the Member's Saved book, Loan or Hold says of it. */
export interface OfflineBookSummary {
  bookId: string;
  title: string;
  /** One entry per author, "Surname, Given". */
  authors: string[];
  lcCallNumber: string | null;
}

/** How many Book pages the cache keeps: the ones opened most recently. */
export const BOOK_CACHE_LIMIT = 30;

/** Every key of the cache starts with this, whatever the version of its layout, so a wipe finds older layouts too. */
const ROOT = "libras.offline.";
/** The current layout. A change to what is stored moves this on, so the app never reads an older shape. */
const PREFIX = `${ROOT}v1.`;

/**
 * The offline read cache: what the API last answered for the signed-in Member's
 * My Books lists and recently opened Book pages, so they can still be read where
 * the library's Wi-Fi does not reach. It keeps answers only for the Member it was
 * `open`ed for, and `wipe` forgets every Member's answers and keeps nothing more
 * until the next `open`. Nothing but an API answer is ever written to it.
 */
export function createOfflineCache(storage: CacheStorage, now: () => Date = () => new Date()) {
  let member: string | undefined;
  // Writes and wipes run one after another, so a wipe never races a write that started before it.
  let queue: Promise<void> = Promise.resolve();
  const key = (memberId: string, name: string) => `${PREFIX}${memberId}.${name}`;

  /** Runs `change` after every earlier one. A failure to store is swallowed: the cache is a convenience. */
  function enqueue(change: () => Promise<void>): Promise<void> {
    queue = queue.then(change).catch(() => undefined);
    return queue;
  }

  async function read<T>(name: string): Promise<Cached<T> | undefined> {
    try {
      const raw = await storage.getItem(name);
      if (raw === null) return undefined;
      return JSON.parse(raw) as Cached<T>;
    } catch {
      return undefined;
    }
  }

  /** The ids of the Book pages kept, most recently opened first. */
  async function bookIds(memberId: string): Promise<string[]> {
    try {
      const parsed: unknown = JSON.parse((await storage.getItem(key(memberId, "books"))) ?? "[]");
      return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
    } catch {
      return [];
    }
  }

  return {
    /** A Member has signed in (or the app restored their session): their answers are kept from now on. */
    open(memberId: string) {
      member = memberId;
    },
    /** Keeps the API's answer for one My Books list of the Member. */
    saveList<K extends CachedList>(memberId: string, list: K, data: CachedLists[K]): Promise<void> {
      const cachedAt = now().toISOString();
      return enqueue(async () => {
        if (memberId !== member) return;
        await storage.setItem(key(memberId, list), JSON.stringify({ data, cachedAt }));
      });
    },
    readList<K extends CachedList>(memberId: string, list: K): Promise<Cached<CachedLists[K]> | undefined> {
      return read(key(memberId, list));
    },
    /** Keeps a Book page, as the most recently opened, and forgets the oldest past `BOOK_CACHE_LIMIT`. */
    saveBook(memberId: string, page: BookDetailResponse): Promise<void> {
      const cachedAt = now().toISOString();
      return enqueue(async () => {
        if (memberId !== member) return;
        const ids = await bookIds(memberId);
        const kept = [page.book.id, ...ids.filter((id) => id !== page.book.id)];
        const dropped = kept.splice(BOOK_CACHE_LIMIT);
        await storage.setItem(key(memberId, `book.${page.book.id}`), JSON.stringify({ data: page, cachedAt }));
        await storage.setItem(key(memberId, "books"), JSON.stringify(kept));
        if (dropped.length > 0) await storage.multiRemove(dropped.map((id) => key(memberId, `book.${id}`)));
      });
    },
    readBook(memberId: string, bookId: string): Promise<Cached<BookDetailResponse> | undefined> {
      return read(key(memberId, `book.${bookId}`));
    },
    /** The Book as the Member's kept Saved books, Loans or Holds name it (in that order), for a Book whose page is not kept. */
    async readBookSummary(memberId: string, bookId: string): Promise<Cached<OfflineBookSummary> | undefined> {
      const saved = await read<MySavedBooksResponse>(key(memberId, "savedBooks"));
      const book = saved?.data.savedBooks.find((entry) => entry.bookId === bookId);
      if (saved !== undefined && book !== undefined) {
        return { data: { bookId, title: book.title, authors: book.authors, lcCallNumber: book.lcCallNumber ?? null }, cachedAt: saved.cachedAt };
      }
      for (const list of ["loans", "holds"] as const) {
        const cached = await read<MyLoansResponse | MyHoldsResponse>(key(memberId, list));
        const entries: readonly (Loan | Hold)[] = cached === undefined ? [] : "loans" in cached.data ? cached.data.loans : cached.data.holds;
        const entry = entries.find((candidate) => candidate.bookId === bookId);
        if (cached !== undefined && entry !== undefined) {
          return { data: { bookId, title: entry.bookTitle, authors: entry.bookAuthors, lcCallNumber: entry.lcCallNumber ?? null }, cachedAt: cached.cachedAt };
        }
      }
      return undefined;
    },
    /** Forgets everything kept, for every Member, and keeps nothing more until `open`. Never throws. */
    wipe(): Promise<void> {
      member = undefined;
      return enqueue(async () => {
        const keys = (await storage.getAllKeys()).filter((name) => name.startsWith(ROOT));
        if (keys.length > 0) await storage.multiRemove(keys);
      });
    },
  };
}

/**
 * The quiet strip over what the app shows from the cache when it cannot reach the library service:
 * "Offline - last updated 1:05 PM" for an answer from today, "Offline - last updated Nov 29, 11:59 PM"
 * for an older one, by the library's clock like every other time in the app.
 */
export function offlineStripText(cachedAt: string, now: Date): string {
  const today = formatLibraryDate(cachedAt) === formatLibraryDate(now.toISOString());
  const time = formatLibraryTime(cachedAt);
  return `Offline - last updated ${today ? time : `${formatLibraryDay(cachedAt)}, ${time}`}`;
}
