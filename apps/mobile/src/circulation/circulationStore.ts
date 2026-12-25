import {
  DESK_SESSION_MS,
  SAVED_BOOK_MESSAGES,
  isActiveHold,
  isCurrentLoan,
} from "@libras/shared";
import type {
  CancelHoldResponse,
  Clearance,
  ClearanceResponse,
  GoodStanding,
  Hold,
  Loan,
  MyHoldsResponse,
  MyLoansResponse,
  MySavedBooksResponse,
  PlaceHoldResponse,
  RenewLoanResponse,
  SaveBookResponse,
  SavedBook,
} from "@libras/shared";
import { deskSessionLoans } from "../loans/deskSessionLoans";
import type { DeskSessionLoan } from "../loans/deskSessionLoans";
import { myBooksAttention } from "../my-books/myBooksRules";
import type { MyBooksAttention } from "../my-books/myBooksRules";
import { ApiError } from "../api/client";
import type { CachedLists, OfflineCache } from "../cache/offlineCache";
import type { OfflineMark } from "../components/OfflineStrip";
import { createLatestFetch } from "../hooks/latestFetch";

export type CirculationSlice = "loans" | "holds" | "savedBooks" | "clearance";

const ALL_SLICES: readonly CirculationSlice[] = ["loans", "holds", "savedBooks", "clearance"];

const READ_FAILURES: Readonly<Record<CirculationSlice, string>> = {
  loans: "Your borrowed books could not be loaded. Please try again.",
  holds: "Your holds could not be loaded. Please try again.",
  savedBooks: "Your saved books could not be loaded. Please try again.",
  clearance: "Your clearance could not be loaded. Please try again.",
};

const ACTION_FAILURES = {
  checkClearance: "Something went wrong. Please try again.",
  renewLoan: "This book could not be renewed. Please try again.",
  placeHold: "Your hold could not be placed. Please try again.",
  cancelHold: "Your hold could not be cancelled. Please try again.",
} as const;

const DEFAULT_WATCH_INTERVAL_MS = 2_500;
const REMOVED_ENTRIES_LIMIT = 20;

export type CachedSlice<T extends object> =
  | { readonly status: "loading" }
  | ({ readonly status: "loaded"; readonly offline?: OfflineMark } & T)
  | { readonly status: "error"; readonly message: string };

/** Clearance is never offline-cached: its loaded state has no `offline` field. */
export type LiveSlice<T extends object> =
  | { readonly status: "loading" }
  | ({ readonly status: "loaded" } & T)
  | { readonly status: "error"; readonly message: string };

export type LoansState = CachedSlice<MyLoansResponse>;
export type HoldsState = CachedSlice<MyHoldsResponse>;
export type SavedBooksState = CachedSlice<MySavedBooksResponse>;
export type ClearanceState = LiveSlice<ClearanceResponse>;

export type SaveResult =
  | { readonly status: "saved" }
  | { readonly status: "removed" }
  | { readonly status: "busy" }
  | { readonly status: "failed"; readonly message: string };

export interface CirculationSnapshot {
  readonly loans: LoansState;
  readonly holds: HoldsState;
  readonly savedBooks: SavedBooksState;
  readonly clearance: ClearanceState;
  readonly canBorrow: boolean | undefined;
  readonly inLibraryOnly: boolean | undefined;
  readonly goodStanding: GoodStanding | undefined;
  readonly attention: MyBooksAttention;
  currentLoanFor(bookId: string): Loan | undefined;
  activeHoldFor(bookId: string): Hold | undefined;
  isSaved(bookId: string, fallback?: boolean): boolean;
  deskSession(anchorLoanId: string): DeskSessionLoan[];
}

export interface CirculationPort {
  getLoans: () => Promise<MyLoansResponse>;
  getHolds: () => Promise<MyHoldsResponse>;
  getSavedBooks: () => Promise<MySavedBooksResponse>;
  getClearance: () => Promise<ClearanceResponse>;
  renewLoan: (loanId: string) => Promise<RenewLoanResponse>;
  placeHold: (bookId: string) => Promise<PlaceHoldResponse>;
  cancelHold: (holdId: string) => Promise<CancelHoldResponse>;
  saveBook: (bookId: string) => Promise<SaveBookResponse>;
  unsaveBook: (bookId: string) => Promise<SaveBookResponse>;
}

export interface CirculationTimers {
  setTimeout: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimeout: (id: ReturnType<typeof setTimeout>) => void;
}

export interface CirculationStoreDeps {
  port: CirculationPort;
  cache: Pick<OfflineCache, "saveList" | "readList">;
  memberId: string;
  now?: () => Date;
  timers?: CirculationTimers;
  watchIntervalMs?: number;
  deskSessionMs?: number;
}

export interface CirculationStore {
  get(): CirculationSnapshot;
  subscribe(listener: () => void, slices?: readonly CirculationSlice[]): () => void;
  refresh(...slices: CirculationSlice[]): Promise<void>;
  checkClearance(): Promise<Clearance>;
  renewLoan(loanId: string): Promise<Loan>;
  placeHold(bookId: string): Promise<Hold>;
  cancelHold(holdId: string): Promise<Hold>;
  setSaved(bookId: string, saved: boolean, options?: { offline?: boolean }): Promise<SaveResult>;
  watchNewLoan(onLoan: (loan: Loan) => void): () => void;
  watchDeskSession(anchorLoanId: string): () => void;
  dispose(): void;
}

/** The Loans whose Copy is still out. */
export function currentLoans(loans: readonly Loan[]): Loan[] {
  return loans.filter(isCurrentLoan);
}

/** The Holds that still hold a place in a queue: waiting or ready. */
export function activeHolds(holds: readonly Hold[]): Hold[] {
  return holds.filter((hold) => isActiveHold(hold.status));
}

function readableError(error: unknown, fallback: string): Error {
  return new Error(error instanceof ApiError ? error.message : fallback, { cause: error });
}

interface Subscriber {
  listener: () => void;
  slices: ReadonlySet<CirculationSlice> | undefined;
}

interface SaveOverride {
  saved: boolean;
  seq: number;
}

interface RemovedEntry {
  book: SavedBook;
  index: number;
}

const DEFAULT_TIMERS: CirculationTimers = {
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (id) => globalThis.clearTimeout(id),
};

/**
 * The Member's circulation (Loans, Holds, Saved books) and standing (Good
 * standing, Clearance, Loan Policy) behind one framework-free seam. Every tab
 * and pushed screen shares one store instance per signed-in Member, while Node
 * tests cross the exact same interface with an in-memory `CirculationPort` and
 * `OfflineCache`.
 */
export function createCirculationStore(deps: CirculationStoreDeps): CirculationStore {
  const {
    port,
    cache,
    memberId,
    now = () => new Date(),
    timers = DEFAULT_TIMERS,
    watchIntervalMs = DEFAULT_WATCH_INTERVAL_MS,
    deskSessionMs = DESK_SESSION_MS,
  } = deps;

  let loans: LoansState = { status: "loading" };
  let holds: HoldsState = { status: "loading" };
  let rawSavedBooks: SavedBooksState = { status: "loading" };
  let clearance: ClearanceState = { status: "loading" };

  let saveSeq = 0;
  const savedOverrides = new Map<string, SaveOverride>();
  const removedEntries = new Map<string, RemovedEntry>();
  const inFlightSaves = new Set<string>();

  let projectedSaved: SavedBooksState = rawSavedBooks;
  let overrideSnapshot: ReadonlyMap<string, SaveOverride> = new Map();

  const fetchers: Record<CirculationSlice, ReturnType<typeof createLatestFetch>> = {
    loans: createLatestFetch(),
    holds: createLatestFetch(),
    savedBooks: createLatestFetch(),
    clearance: createLatestFetch(),
  };

  let epoch = 0;
  let clearanceCheckSeq = 0;
  const subscribers = new Set<Subscriber>();
  const activeStops = new Set<() => void>();

  function rememberRemoved(bookId: string, entry: RemovedEntry): void {
    removedEntries.delete(bookId);
    removedEntries.set(bookId, entry);
    if (removedEntries.size > REMOVED_ENTRIES_LIMIT) {
      const oldest = removedEntries.keys().next();
      if (!oldest.done) removedEntries.delete(oldest.value);
    }
  }

  function recomputeSavedProjection(): void {
    overrideSnapshot = new Map(savedOverrides);
    if (rawSavedBooks.status !== "loaded" || savedOverrides.size === 0) {
      projectedSaved = rawSavedBooks;
      return;
    }
    const list = rawSavedBooks.savedBooks.slice();
    const present = new Set(list.map((book) => book.bookId));
    const filtered: SavedBook[] = [];
    for (const book of list) {
      const override = savedOverrides.get(book.bookId);
      if (override !== undefined && !override.saved) continue;
      filtered.push(book);
    }
    const additions: RemovedEntry[] = [];
    for (const [bookId, override] of savedOverrides) {
      if (!override.saved || present.has(bookId)) continue;
      const entry = removedEntries.get(bookId);
      if (entry !== undefined) additions.push(entry);
    }
    additions.sort((a, b) => a.index - b.index);
    for (const entry of additions) {
      const at = Math.min(Math.max(entry.index, 0), filtered.length);
      filtered.splice(at, 0, entry.book);
    }
    projectedSaved = { ...rawSavedBooks, savedBooks: filtered };
  }

  function buildSnapshot(): CirculationSnapshot {
    const loanList = loans.status === "loaded" ? loans.loans : [];
    const holdList = holds.status === "loaded" ? holds.holds : [];
    const attention = myBooksAttention({ loans: loanList, holds: holdList, now: now() });
    const savedSnapshot = projectedSaved;
    const overrides = overrideSnapshot;

    return {
      loans,
      holds,
      savedBooks: savedSnapshot,
      clearance,
      canBorrow: loans.status === "loaded" ? loans.loanLimit > 0 : undefined,
      inLibraryOnly: loans.status === "loaded" ? loans.inLibraryOnly : undefined,
      goodStanding: clearance.status === "loaded" ? clearance.goodStanding : undefined,
      attention,
      currentLoanFor: (bookId) => loanList.find((loan) => loan.bookId === bookId && isCurrentLoan(loan)),
      activeHoldFor: (bookId) => holdList.find((hold) => hold.bookId === bookId && isActiveHold(hold.status)),
      isSaved: (bookId, fallback = false) => {
        const override = overrides.get(bookId);
        if (override !== undefined) return override.saved;
        if (savedSnapshot.status === "loaded") {
          return savedSnapshot.savedBooks.some((book) => book.bookId === bookId);
        }
        return fallback;
      },
      deskSession: (anchorLoanId) => (loans.status === "loaded" ? deskSessionLoans(loans.loans, anchorLoanId) : []),
    };
  }

  let snapshot = buildSnapshot();

  function emit(changed: readonly CirculationSlice[]): void {
    if (changed.includes("savedBooks")) recomputeSavedProjection();
    snapshot = buildSnapshot();
    for (const sub of [...subscribers]) {
      if (sub.slices === undefined || changed.some((slice) => sub.slices?.has(slice))) {
        sub.listener();
      }
    }
  }

  async function refreshCachedSlice<K extends keyof CachedLists>(
    slice: K,
    load: () => Promise<CachedLists[K]>,
    getState: () => CachedSlice<CachedLists[K]>,
    setState: (next: CachedSlice<CachedLists[K]>) => void,
    onAnswer?: (answer: CachedLists[K]) => void,
  ): Promise<void> {
    const runEpoch = epoch;
    const outcome = await fetchers[slice].run({
      load,
      keep: (answer) => cache.saveList(memberId, slice, answer),
      readKept: () => cache.readList(memberId, slice),
    });
    if (runEpoch !== epoch || outcome.kind === "stale") return;
    if (outcome.kind === "answer") {
      setState({ ...outcome.answer, status: "loaded" });
      onAnswer?.(outcome.answer);
      emit([slice]);
    } else if (outcome.kind === "kept") {
      setState({ ...outcome.kept.data, status: "loaded", offline: { updatedAt: outcome.kept.cachedAt } });
      emit([slice]);
    } else if (getState().status !== "loaded") {
      setState({ status: "error", message: readableError(outcome.error, READ_FAILURES[slice]).message });
      emit([slice]);
    }
  }

  async function refreshClearance(): Promise<void> {
    const runEpoch = epoch;
    const seq = ++clearanceCheckSeq;
    const outcome = await fetchers.clearance.run({
      load: () => port.getClearance(),
      keep: async () => undefined,
      readKept: async () => undefined,
    });
    if (runEpoch !== epoch || seq !== clearanceCheckSeq || outcome.kind === "stale") return;
    if (outcome.kind === "answer") {
      clearance = { ...outcome.answer, status: "loaded" };
      emit(["clearance"]);
    } else if (outcome.kind === "failed" && clearance.status !== "loaded") {
      clearance = { status: "error", message: readableError(outcome.error, READ_FAILURES.clearance).message };
      emit(["clearance"]);
    }
  }

  function refreshSlice(slice: CirculationSlice): Promise<void> {
    switch (slice) {
      case "loans":
        return refreshCachedSlice(
          "loans",
          () => port.getLoans(),
          () => loans,
          (next) => {
            loans = next;
          },
        );
      case "holds":
        return refreshCachedSlice(
          "holds",
          () => port.getHolds(),
          () => holds,
          (next) => {
            holds = next;
          },
        );
      case "savedBooks": {
        const startedSeq = saveSeq;
        return refreshCachedSlice(
          "savedBooks",
          () => port.getSavedBooks(),
          () => rawSavedBooks,
          (next) => {
            rawSavedBooks = next;
          },
          (answer) => {
            for (const book of answer.savedBooks) {
              removedEntries.delete(book.bookId);
            }
            for (const [bookId, override] of [...savedOverrides]) {
              if (!inFlightSaves.has(bookId) && override.seq <= startedSeq) {
                savedOverrides.delete(bookId);
              }
            }
          },
        );
      }
      case "clearance":
        return refreshClearance();
    }
  }

  const refresh = async (...slices: CirculationSlice[]): Promise<void> => {
    const target = slices.length === 0 ? ALL_SLICES : slices;
    await Promise.all(target.map(refreshSlice));
  };

  return {
    get: () => snapshot,

    subscribe(listener, slices) {
      const sub: Subscriber = {
        listener,
        slices: slices === undefined ? undefined : new Set(slices),
      };
      subscribers.add(sub);
      return () => {
        subscribers.delete(sub);
      };
    },

    refresh,

    async checkClearance() {
      const runEpoch = epoch;
      const seq = ++clearanceCheckSeq;
      fetchers.clearance.cancel();
      let response: ClearanceResponse;
      try {
        response = await port.getClearance();
      } catch (error) {
        throw readableError(error, ACTION_FAILURES.checkClearance);
      }
      if (runEpoch === epoch && seq === clearanceCheckSeq) {
        clearance = { ...response, status: "loaded" };
        emit(["clearance"]);
      }
      return response.clearance;
    },

    async renewLoan(loanId) {
      let renewed: RenewLoanResponse;
      try {
        renewed = await port.renewLoan(loanId);
      } catch (error) {
        void refresh("loans");
        throw readableError(error, ACTION_FAILURES.renewLoan);
      }
      await refresh("loans");
      return renewed.loan;
    },

    async placeHold(bookId) {
      let placed: PlaceHoldResponse;
      try {
        placed = await port.placeHold(bookId);
      } catch (error) {
        throw readableError(error, ACTION_FAILURES.placeHold);
      }
      await refresh("holds");
      return placed.hold;
    },

    async cancelHold(holdId) {
      let cancelled: CancelHoldResponse;
      try {
        cancelled = await port.cancelHold(holdId);
      } catch (error) {
        void refresh("holds");
        throw readableError(error, ACTION_FAILURES.cancelHold);
      }
      await refresh("holds");
      return cancelled.hold;
    },

    async setSaved(bookId, saved, options) {
      if (inFlightSaves.has(bookId)) return { status: "busy" };
      inFlightSaves.add(bookId);

      const isOffline =
        options?.offline === true || (rawSavedBooks.status === "loaded" && rawSavedBooks.offline !== undefined);
      const prevOverride = savedOverrides.get(bookId);
      const prevRemoved = removedEntries.get(bookId);
      const seq = ++saveSeq;

      const applyOverride = () => {
        if (!saved && rawSavedBooks.status === "loaded") {
          const index = rawSavedBooks.savedBooks.findIndex((book) => book.bookId === bookId);
          if (index >= 0) {
            const book = rawSavedBooks.savedBooks[index];
            if (book !== undefined) rememberRemoved(bookId, { book, index });
          }
        }
        savedOverrides.set(bookId, { saved, seq });
        emit(["savedBooks"]);
      };

      if (!isOffline) applyOverride();

      try {
        if (saved) await port.saveBook(bookId);
        else await port.unsaveBook(bookId);
      } catch {
        inFlightSaves.delete(bookId);
        if (!isOffline) {
          if (prevOverride === undefined) savedOverrides.delete(bookId);
          else savedOverrides.set(bookId, prevOverride);
          if (prevRemoved === undefined) removedEntries.delete(bookId);
          else rememberRemoved(bookId, prevRemoved);
          emit(["savedBooks"]);
        }
        return {
          status: "failed",
          message: saved ? SAVED_BOOK_MESSAGES.saveFailed : SAVED_BOOK_MESSAGES.removeFailed,
        };
      }

      inFlightSaves.delete(bookId);
      if (isOffline) applyOverride();
      if (saved) await refresh("savedBooks");
      else void refresh("savedBooks");
      return { status: saved ? "saved" : "removed" };
    },

    watchNewLoan(onLoan) {
      const runEpoch = epoch;
      let stopped = false;
      let known: Set<string> | undefined;
      let timer: ReturnType<typeof setTimeout> | undefined;

      const stop = () => {
        if (stopped) return;
        stopped = true;
        if (timer !== undefined) timers.clearTimeout(timer);
        timer = undefined;
        activeStops.delete(stop);
      };
      activeStops.add(stop);

      const look = async () => {
        const outcome = await fetchers.loans.run({
          load: () => port.getLoans(),
          keep: (answer) => cache.saveList(memberId, "loans", answer),
          readKept: async () => undefined,
        });
        if (stopped || runEpoch !== epoch) return;
        if (outcome.kind === "answer") {
          const body = outcome.answer;
          loans = { ...body, status: "loaded" };
          emit(["loans"]);

          if (known === undefined) {
            known = new Set(body.loans.map((loan) => loan.id));
          } else {
            const seen = known;
            const fresh = currentLoans(body.loans).find((loan) => !seen.has(loan.id));
            if (fresh !== undefined) {
              stop();
              onLoan(fresh);
              return;
            }
          }
        }
        timer = timers.setTimeout(() => void look(), watchIntervalMs);
      };
      void look();

      return stop;
    },

    watchDeskSession(anchorLoanId) {
      const runEpoch = epoch;
      let stopped = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let lastCount = snapshot.deskSession(anchorLoanId).length;
      let watchUntil = now().getTime() + deskSessionMs;

      const stop = () => {
        if (stopped) return;
        stopped = true;
        if (timer !== undefined) timers.clearTimeout(timer);
        timer = undefined;
        activeStops.delete(stop);
      };
      activeStops.add(stop);

      const tick = async () => {
        await refresh("loans");
        if (stopped || runEpoch !== epoch) return;
        const count = snapshot.deskSession(anchorLoanId).length;
        if (count > lastCount) {
          lastCount = count;
          watchUntil = now().getTime() + deskSessionMs;
        }
        if (now().getTime() >= watchUntil) {
          stop();
          return;
        }
        timer = timers.setTimeout(() => void tick(), watchIntervalMs);
      };
      void tick();

      return stop;
    },

    dispose() {
      epoch++;
      for (const fetcher of Object.values(fetchers)) fetcher.cancel();
      for (const stop of [...activeStops]) stop();
    },
  };
}
