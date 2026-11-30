import {
  bookDetailResponseSchema,
  formatLibraryDate,
  memberMeResponseSchema,
  formatLibraryDay,
  formatLibraryTime,
  myHoldsResponseSchema,
  myLoansResponseSchema,
  mySavedBooksResponseSchema,
} from "@libras/shared";
import { z } from "zod";
import type { AnswerSchema, BookDetailResponse, Hold, Loan, MemberProfile, MyHoldsResponse, MyLoansResponse, MySavedBooksResponse } from "@libras/shared";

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

/** The index of the kept Book pages: their ids, most recently opened first. */
const BOOK_IDS = z.array(z.string());

/** How each list is checked when it is read back. */
const LIST_SCHEMAS: { [K in CachedList]: AnswerSchema<CachedLists[K]> } = {
  loans: myLoansResponseSchema,
  holds: myHoldsResponseSchema,
  savedBooks: mySavedBooksResponseSchema,
};

/** What the Book page shows offline of a Book whose page is not kept: what the Member's Saved book, Loan or Hold says of it. */
export interface OfflineBookSummary {
  bookId: string;
  title: string;
  /** One entry per author, "Surname, Given". */
  authors: string[];
  lcCallNumber: string | null;
}

/** The summary of a Book a kept Loan or Hold names. */
function summaryOf(entry: Loan | Hold, cachedAt: string): Cached<OfflineBookSummary> {
  return { data: { bookId: entry.bookId, title: entry.bookTitle, authors: entry.bookAuthors, lcCallNumber: entry.lcCallNumber }, cachedAt };
}

/** How many Book pages the cache keeps: the ones opened most recently. */
export const BOOK_CACHE_LIMIT = 30;

/** Every key of the cache starts with this, whatever the version of its layout, so a wipe finds older layouts too. */
const ROOT = "libras.offline.";
/** The current layout. A change to what is stored moves this on, so the app never reads an older shape. */
const PREFIX = `${ROOT}v1.`;

/**
 * The offline read cache: what the API last answered for the signed-in Member's
 * profile, My Books lists and recently opened Book pages, so they can still be read where
 * the library's Wi-Fi does not reach, even when the app starts there. It keeps answers only for the Member it was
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

  /**
   * What is kept under `name`, its answer checked with `schema`: storage is outside the app, so an
   * entry that is not valid JSON, or not the answer it should be, is taken for none.
   */
  async function read<T>(name: string, schema: AnswerSchema<T>): Promise<Cached<T> | undefined> {
    try {
      const raw = await storage.getItem(name);
      if (raw === null) return undefined;
      return z.object({ data: schema, cachedAt: z.iso.datetime() }).safeParse(JSON.parse(raw)).data;
    } catch {
      return undefined;
    }
  }

  /** The ids of the Book pages kept, most recently opened first. */
  async function bookIds(memberId: string): Promise<string[]> {
    try {
      return BOOK_IDS.safeParse(JSON.parse((await storage.getItem(key(memberId, "books"))) ?? "[]")).data ?? [];
    } catch {
      return [];
    }
  }

  /** The phone keeps one profile, the signed-in Member's: it is what lets the app start offline. */
  const memberKey = `${PREFIX}member`;

  return {
    /** A Member has signed in (or the app restored their session): their answers are kept from now on. */
    open(memberId: string) {
      member = memberId;
    },
    /** Keeps the signed-in Member's profile (`GET /members/me`), for a start with no network. */
    saveMember(profile: MemberProfile): Promise<void> {
      const cachedAt = now().toISOString();
      return enqueue(async () => {
        if (profile.id !== member) return;
        await storage.setItem(memberKey, JSON.stringify({ data: { member: profile }, cachedAt }));
      });
    },
    /** The kept profile of the Member who last signed in on this phone, if the session has not ended since. */
    async readMember(): Promise<Cached<MemberProfile> | undefined> {
      const kept = await read(memberKey, memberMeResponseSchema);
      return kept === undefined ? undefined : { data: kept.data.member, cachedAt: kept.cachedAt };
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
      return read(key(memberId, list), LIST_SCHEMAS[list]);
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
      return read(key(memberId, `book.${bookId}`), bookDetailResponseSchema);
    },
    /** The Book as the Member's kept Saved books, Loans or Holds name it (in that order), for a Book whose page is not kept. */
    async readBookSummary(memberId: string, bookId: string): Promise<Cached<OfflineBookSummary> | undefined> {
      const saved = await read(key(memberId, "savedBooks"), mySavedBooksResponseSchema);
      const book = saved?.data.savedBooks.find((entry) => entry.bookId === bookId);
      if (saved !== undefined && book !== undefined) {
        return { data: { bookId, title: book.title, authors: book.authors, lcCallNumber: book.lcCallNumber }, cachedAt: saved.cachedAt };
      }
      const lent = await read(key(memberId, "loans"), myLoansResponseSchema);
      const loan = lent?.data.loans.find((entry) => entry.bookId === bookId);
      if (lent !== undefined && loan !== undefined) return summaryOf(loan, lent.cachedAt);
      const held = await read(key(memberId, "holds"), myHoldsResponseSchema);
      const hold = held?.data.holds.find((entry) => entry.bookId === bookId);
      if (held !== undefined && hold !== undefined) return summaryOf(hold, held.cachedAt);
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

export type OfflineCache = ReturnType<typeof createOfflineCache>;
