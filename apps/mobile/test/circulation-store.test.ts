import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  SAVED_BOOK_MESSAGES,
  type Clearance,
  type ClearanceResponse,
  type Hold,
  type Loan,
  type MyHoldsResponse,
  type MyLoansResponse,
  type MySavedBooksResponse,
  type SavedBook,
} from "@libras/shared";
import { ApiError, NETWORK_ERROR_CODE } from "../src/api/client";
import { createOfflineCache } from "../src/cache/offlineCache";
import {
  createCirculationStore,
  type CirculationPort,
  type CirculationTimers,
} from "../src/circulation/circulationStore";
import { memoryStorage } from "./memory-storage";

const MEMBER_ID = "11111111-1111-4111-8111-111111111111";
const BASE_TIME = "2026-11-20T02:00:00.000Z";

function makeLoan(overrides: Partial<Loan> = {}): Loan {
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

function makeHold(overrides: Partial<Hold> = {}): Hold {
  return {
    id: "hold-1",
    bookId: "book-2",
    bookTitle: "Operating Systems",
    bookAuthors: ["Reyes, Ben"],
    lcCallNumber: "QA76.76 .O63",
    status: "waiting",
    placedAt: "2026-11-20T01:00:00.000Z",
    pickupEndsAt: null,
    queuePosition: 1,
    ...overrides,
  };
}

function makeSavedBook(overrides: Partial<SavedBook> = {}): SavedBook {
  return {
    bookId: "book-3",
    title: "Algorithms",
    authors: ["Santos, Eli"],
    lcCallNumber: "QA76.6 .A3",
    availableCopies: 2,
    totalCopies: 3,
    savedAt: "2026-11-20T00:00:00.000Z",
    ...overrides,
  };
}

const loansResponse = (list: Loan[] = [makeLoan()], loanLimit = 3, inLibraryOnly = false): MyLoansResponse => ({
  loans: list,
  loanLimit,
  loanPeriodDays: inLibraryOnly ? null : 7,
  inLibraryOnly,
});

const holdsResponse = (list: Hold[] = [makeHold()]): MyHoldsResponse => ({ holds: list });
const savedResponse = (list: SavedBook[] = [makeSavedBook()]): MySavedBooksResponse => ({ savedBooks: list });

const clearedResponse = (): ClearanceResponse => ({
  clearance: { cleared: true, loansOut: [], unsettledFines: [] },
  goodStanding: { inGoodStanding: true },
});

const blockedResponse = (): ClearanceResponse => ({
  clearance: {
    cleared: false,
    loansOut: [
      {
        loanId: "loan-1",
        bookId: "book-1",
        bookTitle: "Data Structures",
        accessionNumber: "A-1",
        dueAt: "2026-11-19T15:59:59.999Z",
        overdue: true,
      },
    ],
    unsettledFines: [],
  },
  goodStanding: { inGoodStanding: false, reasons: ["overdue_loan"] },
});

const networkError = () => new ApiError(0, NETWORK_ERROR_CODE, "No connection.");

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

function fakeClock(iso = BASE_TIME) {
  let current = new Date(iso);
  return {
    now: () => current,
    advance: (ms: number) => {
      current = new Date(current.getTime() + ms);
    },
  };
}

function fakeTimers() {
  let nextId = 1;
  const scheduled = new Map<number, { fn: () => void; ms: number }>();
  const timers: CirculationTimers = {
    setTimeout: (fn, ms) => {
      const id = nextId++;
      scheduled.set(id, { fn, ms });
      return id as unknown as ReturnType<typeof setTimeout>;
    },
    clearTimeout: (id) => {
      scheduled.delete(id as unknown as number);
    },
  };
  return {
    timers,
    pendingCount: () => scheduled.size,
    async runNext() {
      const entry = scheduled.entries().next();
      if (entry.done) return false;
      const [id, { fn }] = entry.value;
      scheduled.delete(id);
      fn();
      await new Promise<void>((resolve) => setImmediate(resolve));
      return true;
    },
  };
}

function makePort(overrides: Partial<CirculationPort> = {}) {
  const counts = {
    getLoans: 0,
    getHolds: 0,
    getSavedBooks: 0,
    getClearance: 0,
    renewLoan: 0,
    placeHold: 0,
    cancelHold: 0,
    saveBook: 0,
    unsaveBook: 0,
  };
  const port: CirculationPort = {
    getLoans: async () => {
      counts.getLoans++;
      return loansResponse();
    },
    getHolds: async () => {
      counts.getHolds++;
      return holdsResponse();
    },
    getSavedBooks: async () => {
      counts.getSavedBooks++;
      return savedResponse();
    },
    getClearance: async () => {
      counts.getClearance++;
      return clearedResponse();
    },
    renewLoan: async () => {
      counts.renewLoan++;
      return { loan: makeLoan({ renewalCount: 1 }) };
    },
    placeHold: async () => {
      counts.placeHold++;
      return { hold: makeHold() };
    },
    cancelHold: async () => {
      counts.cancelHold++;
      return { hold: makeHold({ status: "cancelled" }) };
    },
    saveBook: async () => {
      counts.saveBook++;
      return { saved: true };
    },
    unsaveBook: async () => {
      counts.unsaveBook++;
      return { saved: false };
    },
    ...overrides,
  };
  return { port, counts };
}

function makeCache(now: () => Date) {
  const storage = memoryStorage();
  const cache = createOfflineCache(storage, now);
  cache.open(MEMBER_ID);
  return { cache, storage };
}

const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

describe("Member Circulation and Standing store", () => {
  it("starts loading with stable snapshots, derives standing/policy/attention, and isolates slice subscribers", async () => {
    const clock = fakeClock();
    const { cache } = makeCache(clock.now);
    const { port } = makePort({
      getLoans: async () => loansResponse([makeLoan({ overdue: true })], 3, false),
      getHolds: async () => holdsResponse([makeHold({ status: "ready", pickupEndsAt: "2026-11-21T02:00:00.000Z" })]),
      getClearance: async () => blockedResponse(),
    });
    const store = createCirculationStore({ port, cache, memberId: MEMBER_ID, now: clock.now });

    const initial = store.get();
    assert.equal(initial.loans.status, "loading");
    assert.equal(initial.holds.status, "loading");
    assert.equal(initial.savedBooks.status, "loading");
    assert.equal(initial.clearance.status, "loading");
    assert.equal(initial.canBorrow, undefined);
    assert.equal(initial.goodStanding, undefined);
    assert.equal(store.get(), initial);

    let allCalls = 0;
    let loansCalls = 0;
    let clearanceCalls = 0;
    store.subscribe(() => allCalls++);
    const unsubLoans = store.subscribe(() => loansCalls++, ["loans"]);
    store.subscribe(() => clearanceCalls++, ["clearance"]);

    await store.refresh("loans");
    assert.equal(loansCalls, 1);
    assert.equal(clearanceCalls, 0);
    assert.equal(allCalls, 1);
    assert.equal(store.get().canBorrow, true);
    assert.equal(store.get().inLibraryOnly, false);
    assert.deepEqual(store.get().attention, { loans: true, holds: false });
    assert.equal(store.get().currentLoanFor("book-1")?.id, "loan-1");

    unsubLoans();
    await store.refresh("holds", "clearance");
    assert.equal(loansCalls, 1);
    assert.equal(clearanceCalls, 1);
    assert.deepEqual(store.get().attention, { loans: true, holds: true });
    assert.equal(store.get().activeHoldFor("book-2")?.status, "ready");
    assert.deepEqual(store.get().goodStanding, { inGoodStanding: false, reasons: ["overdue_loan"] });
  });

  it("drops stale out-of-order responses and keeps loaded state on refresh failure", async () => {
    const clock = fakeClock();
    const { cache } = makeCache(clock.now);
    const first = deferred<MyLoansResponse>();
    const second = deferred<MyLoansResponse>();
    const third = deferred<MyLoansResponse>();
    const queue = [first, second, third];
    let index = 0;
    const { port } = makePort({
      getLoans: () => {
        const next = queue[index++];
        if (next === undefined) throw new Error("unexpected getLoans call");
        return next.promise;
      },
    });
    const store = createCirculationStore({ port, cache, memberId: MEMBER_ID, now: clock.now });

    const r1 = store.refresh("loans");
    const r2 = store.refresh("loans");
    second.resolve(loansResponse([makeLoan({ id: "loan-new" })]));
    await r2;
    first.resolve(loansResponse([makeLoan({ id: "loan-old" })]));
    await r1;

    const loans = store.get().loans;
    assert.equal(loans.status, "loaded");
    assert.equal(loans.loans[0]?.id, "loan-new");

    const r3 = store.refresh("loans");
    third.reject(new Error("boom"));
    await r3;
    const afterFail = store.get().loans;
    assert.equal(afterFail.status, "loaded");
    assert.equal(afterFail.loans[0]?.id, "loan-new");
  });

  it("falls back to offline cache on network error for lists only, never for non-network errors or clearance", async () => {
    const clock = fakeClock();
    const { cache } = makeCache(clock.now);
    await cache.saveList(MEMBER_ID, "loans", loansResponse([makeLoan({ id: "cached-loan" })]));
    await cache.saveList(MEMBER_ID, "holds", holdsResponse([makeHold({ id: "cached-hold" })]));
    await cache.saveList(MEMBER_ID, "savedBooks", savedResponse([makeSavedBook({ bookId: "cached-book" })]));

    const { port: netPort } = makePort({
      getLoans: async () => {
        throw networkError();
      },
      getHolds: async () => {
        throw networkError();
      },
      getSavedBooks: async () => {
        throw networkError();
      },
      getClearance: async () => {
        throw networkError();
      },
    });
    const netStore = createCirculationStore({ port: netPort, cache, memberId: MEMBER_ID, now: clock.now });
    await netStore.refresh();

    const netSnap = netStore.get();
    assert.equal(netSnap.loans.status, "loaded");
    assert.equal(netSnap.loans.offline?.updatedAt, BASE_TIME);
    assert.equal(netSnap.holds.status, "loaded");
    assert.equal(netSnap.holds.offline?.updatedAt, BASE_TIME);
    assert.equal(netSnap.savedBooks.status, "loaded");
    assert.equal(netSnap.savedBooks.offline?.updatedAt, BASE_TIME);
    assert.equal(netSnap.clearance.status, "error");

    const { port: apiErrPort } = makePort({
      getLoans: async () => {
        throw new ApiError(500, "server_error", "Server broke.");
      },
    });
    const errStore = createCirculationStore({ port: apiErrPort, cache, memberId: MEMBER_ID, now: clock.now });
    await errStore.refresh("loans");
    assert.deepEqual(errStore.get().loans, { status: "error", message: "Server broke." });
  });

  it("checkClearance always hits the server and fails closed without returning previous clearance", async () => {
    const clock = fakeClock();
    const { cache } = makeCache(clock.now);
    let call = 0;
    const { port } = makePort({
      getClearance: async () => {
        call++;
        if (call === 1) return clearedResponse();
        if (call === 2) return blockedResponse();
        throw new ApiError(503, "down", "Clearance unavailable.");
      },
    });
    const store = createCirculationStore({ port, cache, memberId: MEMBER_ID, now: clock.now });
    await store.refresh("clearance");
    const clearedSnap = store.get();
    assert.equal(clearedSnap.clearance.status, "loaded");
    assert.equal(clearedSnap.clearance.clearance.cleared, true);

    const fresh: Clearance = await store.checkClearance();
    assert.equal(fresh.cleared, false);
    const blockedSnap = store.get();
    assert.equal(blockedSnap.clearance.status, "loaded");
    assert.equal(blockedSnap.clearance.clearance.cleared, false);

    await assert.rejects(() => store.checkClearance(), { message: "Clearance unavailable." });
  });

  it("renews loans, places holds, and cancels holds with exact refresh-on-error semantics", async () => {
    const clock = fakeClock();
    const { cache } = makeCache(clock.now);
    const { port, counts } = makePort({
      renewLoan: async () => {
        throw new ApiError(409, "hold_waiting", "Another Member is waiting for this Book.");
      },
      placeHold: async () => {
        throw new ApiError(409, "copy_available", "A copy is available.");
      },
      cancelHold: async () => {
        throw new Error("unexpected");
      },
    });
    const store = createCirculationStore({ port, cache, memberId: MEMBER_ID, now: clock.now });

    await assert.rejects(() => store.renewLoan("loan-1"), { message: "Another Member is waiting for this Book." });
    await flush();
    assert.equal(counts.getLoans, 1);

    await assert.rejects(() => store.placeHold("book-2"), { message: "A copy is available." });
    await flush();
    assert.equal(counts.getHolds, 0);

    await assert.rejects(() => store.cancelHold("hold-1"), {
      message: "Your hold could not be cancelled. Please try again.",
    });
    await flush();
    assert.equal(counts.getHolds, 1);
  });

  it("handles optimistic save/unsave, Undo, rollback, per-book busy guard, offline wait, and stale refresh protection", async () => {
    const clock = fakeClock();
    const { cache } = makeCache(clock.now);
    const bookA = makeSavedBook({ bookId: "book-a", title: "Book A" });
    const bookB = makeSavedBook({ bookId: "book-b", title: "Book B" });
    const unsaveA = deferred<{ saved: boolean }>();
    const unsaveB = deferred<{ saved: boolean }>();
    const saveA = deferred<{ saved: boolean }>();
    const slowRefresh = deferred<MySavedBooksResponse>();
    let refreshCount = 0;

    const { port } = makePort({
      getSavedBooks: async () => {
        refreshCount++;
        if (refreshCount === 1) return savedResponse([bookA, bookB]);
        return slowRefresh.promise;
      },
      unsaveBook: (id) => (id === "book-a" ? unsaveA.promise : unsaveB.promise),
      saveBook: () => saveA.promise,
    });

    const store = createCirculationStore({ port, cache, memberId: MEMBER_ID, now: clock.now });
    // Pre-load fallback precedence before savedBooks loads
    assert.equal(store.get().isSaved("book-a", true), true);
    assert.equal(store.get().isSaved("book-a", false), false);

    await store.refresh("savedBooks");
    assert.equal(store.get().isSaved("book-a"), true);

    // Start concurrent unsave on book-a and book-b; second call on book-a is busy
    const rmA = store.setSaved("book-a", false);
    const busyA = await store.setSaved("book-a", false);
    assert.deepEqual(busyA, { status: "busy" });
    const rmB = store.setSaved("book-b", false);

    // Optimistically removed immediately while online
    assert.equal(store.get().isSaved("book-a"), false);
    assert.equal(store.get().isSaved("book-b"), false);
    const afterRemoveSnap = store.get();
    assert.equal(afterRemoveSnap.savedBooks.status, "loaded");
    assert.equal(afterRemoveSnap.savedBooks.savedBooks.length, 0);

    // book-b fails -> rolls back immediately
    unsaveB.reject(new Error("fail"));
    assert.deepEqual(await rmB, { status: "failed", message: SAVED_BOOK_MESSAGES.removeFailed });
    assert.equal(store.get().isSaved("book-b"), true);

    // book-a succeeds -> removed, and stale refresh started before Undo won't drop restored book-a
    unsaveA.resolve({ saved: false });
    assert.deepEqual(await rmA, { status: "removed" });

    // Undo immediately restores book-a in projected list
    const undoA = store.setSaved("book-a", true);
    assert.equal(store.get().isSaved("book-a"), true);
    const afterUndoSnap = store.get();
    assert.equal(afterUndoSnap.savedBooks.status, "loaded");
    assert.equal(
      afterUndoSnap.savedBooks.savedBooks.some((b) => b.bookId === "book-a"),
      true,
    );

    // Even if the earlier refresh returns without book-a, Undo override stays
    slowRefresh.resolve(savedResponse([bookB]));
    await flush();
    assert.equal(store.get().isSaved("book-a"), true);

    saveA.resolve({ saved: true });
    assert.deepEqual(await undoA, { status: "saved" });

    // Offline option waits for server before updating UI
    const offlineSave = deferred<{ saved: boolean }>();
    const serverSaved: SavedBook[] = [bookB];
    const { port: offPort } = makePort({
      getSavedBooks: async () => savedResponse(serverSaved),
      saveBook: async (bookId) => {
        await offlineSave.promise;
        serverSaved.unshift(makeSavedBook({ bookId, title: "Book X" }));
        return { saved: true };
      },
    });
    const offStore = createCirculationStore({ port: offPort, cache, memberId: MEMBER_ID, now: clock.now });
    await offStore.refresh("savedBooks");
    const offPromise = offStore.setSaved("book-x", true, { offline: true });
    assert.equal(offStore.get().isSaved("book-x", false), false);
    offlineSave.resolve({ saved: true });
    assert.deepEqual(await offPromise, { status: "saved" });
    assert.equal(offStore.get().isSaved("book-x", false), true);
  });

  it("watchNewLoan ignores offline cache, updates shared loans, detects first new current loan, and stops", async () => {
    const clock = fakeClock();
    const { timers, pendingCount, runNext } = fakeTimers();
    const { cache } = makeCache(clock.now);
    const baseLoan = makeLoan({ id: "loan-base" });
    const newLoan = makeLoan({ id: "loan-fresh", bookId: "book-fresh" });
    let poll = 0;
    const { port } = makePort({
      getLoans: async () => {
        poll++;
        if (poll === 1) return loansResponse([baseLoan]);
        if (poll === 2) throw networkError();
        return loansResponse([newLoan, baseLoan]);
      },
    });
    const store = createCirculationStore({ port, cache, memberId: MEMBER_ID, now: clock.now, timers, watchIntervalMs: 10 });
    const seen: Loan[] = [];
    const stop = store.watchNewLoan((loan) => seen.push(loan));

    await flush();
    assert.equal(seen.length, 0);
    assert.equal(store.get().loans.status, "loaded");
    assert.equal(pendingCount(), 1);

    await runNext(); // poll 2 fails silently
    assert.equal(seen.length, 0);
    assert.equal(pendingCount(), 1);

    await runNext(); // poll 3 finds new loan
    assert.deepEqual(seen.map((l) => l.id), ["loan-fresh"]);
    assert.equal(pendingCount(), 0);
    assert.equal(store.get().currentLoanFor("book-fresh")?.id, "loan-fresh");
    stop();
  });

  it("watchDeskSession extends deadline on new loans, stops on expiry, and dispose cancels timers", async () => {
    const clock = fakeClock();
    const { timers, pendingCount, runNext } = fakeTimers();
    const { cache } = makeCache(clock.now);
    const first = makeLoan({ id: "loan-1", checkedOutAt: "2026-11-20T02:00:00.000Z" });
    const second = makeLoan({ id: "loan-2", bookId: "book-2", checkedOutAt: "2026-11-20T02:05:00.000Z" });
    let poll = 0;
    const { port } = makePort({
      getLoans: async () => {
        poll++;
        return poll === 1 ? loansResponse([first]) : loansResponse([second, first]);
      },
    });
    const store = createCirculationStore({
      port,
      cache,
      memberId: MEMBER_ID,
      now: clock.now,
      timers,
      watchIntervalMs: 10,
      deskSessionMs: 1_000,
    });

    const stop = store.watchDeskSession("loan-1");
    await flush();
    assert.equal(store.get().deskSession("loan-1").length, 1);
    assert.equal(pendingCount(), 1);

    clock.advance(800);
    await runNext(); // arrives with loan-2, extends deadline to 1800ms
    assert.equal(store.get().deskSession("loan-1").length, 2);
    assert.equal(pendingCount(), 1);

    clock.advance(1_100); // past extended deadline
    await runNext();
    assert.equal(pendingCount(), 0);
    stop();

    const stop2 = store.watchDeskSession("loan-1");
    assert.equal(store.get().loans.status, "loaded");
    store.dispose();
    assert.equal(pendingCount(), 0);
    stop2();
  });

  it("Undo restores a removed book immediately even after the post-remove refresh completes", async () => {
    const clock = fakeClock();
    const { cache } = makeCache(clock.now);
    const bookA = makeSavedBook({ bookId: "book-a", title: "Book A" });
    const bookB = makeSavedBook({ bookId: "book-b", title: "Book B" });
    let serverSaved: SavedBook[] = [bookA, bookB];
    const saveGate = deferred<{ saved: boolean }>();

    const { port } = makePort({
      getSavedBooks: async () => savedResponse([...serverSaved]),
      unsaveBook: async (bookId) => {
        serverSaved = serverSaved.filter((b) => b.bookId !== bookId);
        return { saved: false };
      },
      saveBook: async (bookId) => {
        await saveGate.promise;
        if (!serverSaved.some((b) => b.bookId === bookId)) serverSaved = [bookA, ...serverSaved];
        return { saved: true };
      },
    });

    const store = createCirculationStore({ port, cache, memberId: MEMBER_ID, now: clock.now });
    await store.refresh("savedBooks");

    assert.deepEqual(await store.setSaved("book-a", false), { status: "removed" });
    await flush(); // post-remove getSavedBooks resolves without book-a
    const afterRefresh = store.get();
    assert.equal(afterRefresh.savedBooks.status, "loaded");
    assert.equal(afterRefresh.savedBooks.savedBooks.some((b) => b.bookId === "book-a"), false);

    // Undo while saveBook is still pending restores book-a immediately
    const undoPromise = store.setSaved("book-a", true);
    const duringUndo = store.get();
    assert.equal(duringUndo.isSaved("book-a"), true);
    assert.equal(duringUndo.savedBooks.status, "loaded");
    assert.equal(duringUndo.savedBooks.savedBooks.some((b) => b.bookId === "book-a"), true);

    saveGate.resolve({ saved: true });
    assert.deepEqual(await undoPromise, { status: "saved" });
  });

  it("checkClearance supersedes an in-flight refresh and dispose stays usable across StrictMode remounts", async () => {
    const clock = fakeClock();
    const { cache } = makeCache(clock.now);
    const slowRefresh = deferred<ClearanceResponse>();
    let clearanceCall = 0;
    const { port } = makePort({
      getClearance: async () => {
        clearanceCall++;
        if (clearanceCall === 1) return slowRefresh.promise;
        return blockedResponse();
      },
    });

    const store = createCirculationStore({ port, cache, memberId: MEMBER_ID, now: clock.now });
    const pendingRefresh = store.refresh("clearance");
    const live = await store.checkClearance();
    assert.equal(live.cleared, false);

    slowRefresh.resolve(clearedResponse());
    await pendingRefresh;
    const snap = store.get();
    assert.equal(snap.clearance.status, "loaded");
    assert.equal(snap.clearance.clearance.cleared, false);

    // StrictMode-safe dispose: cancels current run, later refresh still works
    store.dispose();
    await store.refresh("loans");
    assert.equal(store.get().loans.status, "loaded");
  });
});
