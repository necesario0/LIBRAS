import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { BookDetailResponse, Loan, MyLoansResponse } from "@libras/shared";
import { BOOK_CACHE_LIMIT, createOfflineCache, offlineStripText } from "../src/cache/offlineCache";
import { memoryStorage } from "./memory-storage";

const ANA = "11111111-1111-4111-8111-111111111111";
const BEN = "22222222-2222-4222-8222-222222222222";

function loan(overrides: Partial<Loan> = {}): Loan {
  return {
    id: "loan-1",
    bookId: "book-1",
    bookTitle: "Data Structures",
    bookAuthors: ["Cruz, Ana"],
    lcCallNumber: "QA76.9 .D35 2020",
    accessionNumber: "A-1",
    checkedOutAt: "2026-11-20T02:00:00.000Z",
    dueAt: "2026-11-27T15:59:59.999Z",
    returnedAt: null,
    overdue: false,
    renewalCount: 0,
    renewal: null,
    fine: null,
    ...overrides,
  };
}

const loans = (list: Loan[] = [loan()]): MyLoansResponse => ({ loans: list, loanLimit: 3, loanPeriodDays: 7, inLibraryOnly: false });

function bookPage(id: string, title = `Book ${id}`): BookDetailResponse {
  return {
    book: {
      id,
      title,
      authors: ["Reyes, Ben"],
      edition: null,
      publicationYear: 2020,
      isbn: null,
      lcCallNumber: "QA1 .R4",
      subject: null,
      availableCopies: 1,
      totalCopies: 2,
      summary: null,
      contents: null,
      publisher: null,
      otherEditions: [],
      waitingHoldCount: 0,
      earliestDueAt: null,
      hasOverdueLoan: false,
    },
    saved: false,
  };
}

/** A clock the test moves. */
function clock(iso: string) {
  let now = new Date(iso);
  return { now: () => now, set: (next: string) => (now = new Date(next)) };
}

describe("offline cache", () => {
  it("gives back the Member's last My Books lists, each stamped with when it was fetched", async () => {
    const time = clock("2026-11-30T01:00:00.000Z");
    const cache = createOfflineCache(memoryStorage(), time.now);
    cache.open(ANA);

    await cache.saveList(ANA, "loans", loans());

    assert.deepEqual(await cache.readList(ANA, "loans"), { data: loans(), cachedAt: "2026-11-30T01:00:00.000Z" });
  });

  it("keeps only the answers of the Member signed in on this phone", async () => {
    const cache = createOfflineCache(memoryStorage());
    cache.open(ANA);

    await cache.saveList(BEN, "loans", loans());
    await cache.saveList(ANA, "loans", loans());

    assert.equal(await cache.readList(BEN, "loans"), undefined);
    assert.ok(await cache.readList(ANA, "loans"));
  });

  it("wipes everything it kept, and keeps nothing that arrives after, until a Member signs in again", async () => {
    const storage = memoryStorage();
    storage.entries.set("libras.session", "kept: not the cache's");
    const cache = createOfflineCache(storage);
    cache.open(ANA);
    await cache.saveList(ANA, "loans", loans());
    await cache.saveList(ANA, "holds", { holds: [] });

    await cache.wipe();
    await cache.saveList(ANA, "savedBooks", { savedBooks: [] });

    assert.deepEqual([...storage.entries.keys()], ["libras.session"]);
    assert.equal(await cache.readList(ANA, "loans"), undefined);
    cache.open(ANA);
    await cache.saveList(ANA, "savedBooks", { savedBooks: [] });
    assert.ok(await cache.readList(ANA, "savedBooks"));
  });

  it("takes an unreadable entry for none", async () => {
    const storage = memoryStorage();
    const cache = createOfflineCache(storage);
    cache.open(ANA);
    await cache.saveList(ANA, "loans", loans());
    for (const key of storage.entries.keys()) storage.entries.set(key, "{not json");

    assert.equal(await cache.readList(ANA, "loans"), undefined);
  });

  it("takes an entry that is not the answer it should be for none: storage is not trusted", async () => {
    const storage = memoryStorage();
    const cache = createOfflineCache(storage);
    cache.open(ANA);
    await cache.saveList(ANA, "loans", loans());
    await cache.saveList(ANA, "holds", { holds: [] });
    await cache.saveBook(ANA, bookPage("b1"));
    const keyOf = (part: string) => [...storage.entries.keys()].find((name) => name.endsWith(part)) ?? "";
    storage.entries.set(keyOf(".loans"), JSON.stringify({ data: { loans: "none" }, cachedAt: "2026-11-30T01:00:00.000Z" }));
    storage.entries.set(keyOf(".holds"), JSON.stringify({ data: { holds: [] }, cachedAt: "yesterday" }));
    storage.entries.set(keyOf(".book.b1"), JSON.stringify({ data: { book: { id: "b1" }, saved: false }, cachedAt: "2026-11-30T01:00:00.000Z" }));

    assert.equal(await cache.readList(ANA, "loans"), undefined);
    assert.equal(await cache.readList(ANA, "holds"), undefined);
    assert.equal(await cache.readBook(ANA, "b1"), undefined);
    assert.equal(await cache.readBookSummary(ANA, "book-1"), undefined);
  });

  it("keeps the last 30 Book pages opened, dropping the one opened longest ago", async () => {
    const time = clock("2026-11-30T01:00:00.000Z");
    const storage = memoryStorage();
    const cache = createOfflineCache(storage, time.now);
    cache.open(ANA);
    assert.equal(BOOK_CACHE_LIMIT, 30);

    for (let n = 0; n < 30; n += 1) await cache.saveBook(ANA, bookPage(`b${n}`));
    time.set("2026-11-30T02:00:00.000Z");
    // Opened again: now the most recent, so b1 is the oldest.
    await cache.saveBook(ANA, bookPage("b0", "Opened again"));
    await cache.saveBook(ANA, bookPage("b30"));

    assert.deepEqual(await cache.readBook(ANA, "b0"), { data: bookPage("b0", "Opened again"), cachedAt: "2026-11-30T02:00:00.000Z" });
    assert.equal(await cache.readBook(ANA, "b1"), undefined);
    assert.ok(await cache.readBook(ANA, "b2"));
    assert.ok(await cache.readBook(ANA, "b30"));
    assert.equal([...storage.entries.keys()].filter((name) => name.includes(".book.")).length, 30);
    assert.equal(await cache.readBook(BEN, "b0"), undefined);
  });

  it("sums up a Book it has no page for from the Member's Saved books, Loans or Holds", async () => {
    const time = clock("2026-11-30T01:00:00.000Z");
    const cache = createOfflineCache(memoryStorage(), time.now);
    cache.open(ANA);
    await cache.saveList(ANA, "savedBooks", {
      savedBooks: [{ bookId: "saved", title: "Saved One", authors: ["Lim, Jo"], lcCallNumber: null, availableCopies: 0, totalCopies: 1, savedAt: "2026-11-29T01:00:00.000Z" }],
    });
    time.set("2026-11-30T02:00:00.000Z");
    await cache.saveList(ANA, "loans", loans([loan({ bookId: "lent", bookTitle: "Lent One", bookAuthors: ["Tan, Al"], lcCallNumber: "QA76 .T3" })]));
    time.set("2026-11-30T03:00:00.000Z");
    await cache.saveList(ANA, "holds", {
      holds: [
        {
          id: "hold-1",
          bookId: "held",
          bookTitle: "Held One",
          bookAuthors: [],
          lcCallNumber: "PR1 .H4",
          status: "waiting",
          placedAt: "2026-11-29T01:00:00.000Z",
          pickupEndsAt: null,
          queuePosition: 2,
        },
      ],
    });

    assert.deepEqual(await cache.readBookSummary(ANA, "saved"), {
      data: { bookId: "saved", title: "Saved One", authors: ["Lim, Jo"], lcCallNumber: null },
      cachedAt: "2026-11-30T01:00:00.000Z",
    });
    assert.deepEqual(await cache.readBookSummary(ANA, "lent"), {
      data: { bookId: "lent", title: "Lent One", authors: ["Tan, Al"], lcCallNumber: "QA76 .T3" },
      cachedAt: "2026-11-30T02:00:00.000Z",
    });
    assert.deepEqual(await cache.readBookSummary(ANA, "held"), {
      data: { bookId: "held", title: "Held One", authors: [], lcCallNumber: "PR1 .H4" },
      cachedAt: "2026-11-30T03:00:00.000Z",
    });
    assert.equal(await cache.readBookSummary(ANA, "never-seen"), undefined);
    assert.equal(await cache.readBookSummary(BEN, "saved"), undefined);
  });
});

describe("offline strip", () => {
  it("says when what is shown was last updated: the time today, the day and time before, by the library's clock", () => {
    const now = new Date("2026-11-30T06:00:00.000Z"); // 2:00 PM, Nov 30 in Manila
    assert.equal(offlineStripText("2026-11-30T05:05:00.000Z", now), "Offline - last updated 1:05 PM");
    assert.equal(offlineStripText("2026-11-29T16:00:00.000Z", now), "Offline - last updated 12:00 AM");
    assert.equal(offlineStripText("2026-11-29T15:59:00.000Z", now), "Offline - last updated Nov 29, 11:59 PM");
  });
});
