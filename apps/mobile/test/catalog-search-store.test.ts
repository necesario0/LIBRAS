import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  type CatalogSearchFilters,
  type CatalogSearchResponse,
  type CatalogSearchRow,
  type CatalogSubjectsResponse,
  type CatalogSuggestionsResponse,
  type CatalogSuggestion,
} from "@libras/shared";
import { ApiError } from "../src/api/client";
import {
  createCatalogSearchStore,
  type CatalogSearchPort,
  type CatalogSearchTimers,
} from "../src/search/catalogSearchStore";
import { createSearchHistory, type SearchStorage } from "../src/search/searchHistory";

const MEMBER_ID = "11111111-1111-4111-8111-111111111111";

function memorySearchStorage(): SearchStorage & { entries: Map<string, string> } {
  const entries = new Map<string, string>();
  return {
    entries,
    getItem: async (key) => entries.get(key) ?? null,
    setItem: async (key, value) => {
      entries.set(key, value);
    },
    deleteItem: async (key) => {
      entries.delete(key);
    },
  };
}

function makeRow(id: string, title = `Book ${id}`): CatalogSearchRow {
  return {
    id,
    title,
    authors: ["Cruz, Ana"],
    edition: null,
    publicationYear: 2020,
    isbn: null,
    lcCallNumber: "QA76 .C7",
    subject: "Computer Science",
    availableCopies: 1,
    totalCopies: 2,
    olderEditions: [],
  };
}

function searchResponse(query: string, ids: string[], total = ids.length): CatalogSearchResponse {
  return { query, total, results: ids.map((id) => makeRow(id)) };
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

function fakeTimers() {
  let nextId = 1;
  const scheduled = new Map<number, { fn: () => void; ms: number }>();
  const timers: CatalogSearchTimers = {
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
    async flushAll() {
      while (scheduled.size > 0) {
        const entry = scheduled.entries().next();
        if (entry.done) break;
        const [id, { fn }] = entry.value;
        scheduled.delete(id);
        fn();
        await flush();
      }
    },
  };
}

function makePort(overrides: Partial<CatalogSearchPort> = {}) {
  const calls: { query: string; filters: CatalogSearchFilters; limit: number; offset?: number }[] = [];
  const suggestCalls: string[] = [];
  let subjectCalls = 0;
  const port: CatalogSearchPort = {
    searchCatalog: async (params) => {
      calls.push(params);
      return searchResponse(params.query, ["b-1"], 1);
    },
    suggestCatalog: async (query): Promise<CatalogSuggestionsResponse> => {
      suggestCalls.push(query);
      return { query, suggestions: [{ kind: "title", bookId: "b-1", text: `Title for ${query}` }] };
    },
    getSubjects: async (): Promise<CatalogSubjectsResponse> => {
      subjectCalls++;
      return { subjects: ["Computer Science", "Mathematics"] };
    },
    ...overrides,
  };
  return { port, calls, suggestCalls, subjectCalls: () => subjectCalls };
}

const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

describe("Catalog Search Mode store", () => {
  it("paginates, deduplicates shifting rows, advances by server offset, recovers from loadMore error, and drops stale loadMore", async () => {
    const history = createSearchHistory(memorySearchStorage());
    const page2 = deferred<CatalogSearchResponse>();
    let step = 0;
    const { port, calls } = makePort({
      searchCatalog: async (params) => {
        calls.push(params);
        step++;
        if (step === 1) return searchResponse(params.query, ["a", "b"], 5);
        if (step === 2) return searchResponse(params.query, ["b", "c"], 5);
        if (step === 3) throw new Error("offline");
        if (step === 4) return page2.promise;
        return searchResponse(params.query, ["fresh"], 1);
      },
    });
    const store = createCatalogSearchStore({ port, history, memberId: MEMBER_ID, college: null });

    store.open();
    store.submit("calculus");
    await flush();

    const first = store.get();
    assert.equal(first.state.status, "results");
    assert.deepEqual(first.state.response.results.map((r) => r.id), ["a", "b"]);
    assert.equal(first.state.next, 2);

    await store.loadMore(); // returns b (dup) and c; next offset advances by 2 server rows to 4
    const second = store.get();
    assert.equal(second.state.status, "results");
    assert.deepEqual(second.state.response.results.map((r) => r.id), ["a", "b", "c"]);
    assert.equal(second.state.next, 4);
    assert.equal(calls[1]?.offset, 2);

    await store.loadMore(); // fails
    const failedMore = store.get();
    assert.equal(failedMore.state.status, "results");
    assert.equal(failedMore.state.more, "error");

    const pendingMore = store.loadMore(); // starts step 4
    store.submit("algebra"); // supersedes step 4 with step 5
    await flush();
    page2.resolve(searchResponse("calculus", ["d"], 5));
    await pendingMore;

    const after = store.get();
    assert.equal(after.state.status, "results");
    assert.deepEqual(after.state.response.results.map((r) => r.id), ["fresh"]);
  });

  it("supports filter-only browse, emptying bar into browse, turning last filter off, and keeping filters across close/open", async () => {
    const history = createSearchHistory(memorySearchStorage());
    const { port, calls } = makePort();
    const store = createCatalogSearchStore({ port, history, memberId: MEMBER_ID, college: null });

    store.open();
    assert.equal(store.get().state.status, "idle");

    // Turning a filter on with an empty bar browses immediately
    store.setFilters({ availableNow: true });
    await flush();
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.query, "");
    assert.equal(store.get().state.status, "results");

    // Typing clears results back to idle; emptying bar while filter is on browses again
    store.setQuery("algo");
    assert.equal(store.get().state.status, "idle");
    store.setQuery("   ");
    await flush();
    assert.equal(calls.length, 2);
    assert.equal(calls[1]?.query, "");

    // Closing keeps filters; re-opening resumes browse automatically
    store.close();
    assert.equal(store.get().active, false);
    assert.equal(store.get().filters.availableNow, true);
    store.open();
    await flush();
    assert.equal(calls.length, 3);
    assert.equal(store.get().state.status, "results");

    // Turning last filter off returns to idle
    store.clearFilters();
    await flush();
    assert.equal(store.get().state.status, "idle");
    assert.equal(store.get().anyFilterOn, false);
  });

  it("debounces suggestions, skips short queries, drops stale replies, clears on error, and cancels on submit", async () => {
    const history = createSearchHistory(memorySearchStorage());
    const { timers, pendingCount, flushAll } = fakeTimers();
    const slow = deferred<CatalogSuggestionsResponse>();
    const fast = deferred<CatalogSuggestionsResponse>();
    let n = 0;
    const { port, suggestCalls } = makePort({
      suggestCatalog: async (q) => {
        n++;
        suggestCalls.push(q);
        if (n === 1) return slow.promise;
        if (n === 2) return fast.promise;
        throw new Error("suggest failed");
      },
    });
    const store = createCatalogSearchStore({ port, history, memberId: MEMBER_ID, college: null, timers, suggestPauseMs: 50 });

    store.open();
    store.setQuery("a");
    assert.equal(pendingCount(), 0);
    assert.deepEqual(store.get().suggestions, []);

    store.setQuery("al");
    await flushAll(); // starts n=1
    store.setQuery("alg");
    await flushAll(); // starts n=2

    fast.resolve({ query: "alg", suggestions: [{ kind: "author", text: "Algorithms, A." } satisfies CatalogSuggestion] });
    await flush();
    assert.equal(store.get().suggestions[0]?.text, "Algorithms, A.");

    slow.resolve({ query: "al", suggestions: [{ kind: "title", bookId: "old", text: "Old" }] });
    await flush();
    assert.equal(store.get().suggestions[0]?.text, "Algorithms, A.");

    store.setQuery("algo");
    await flushAll(); // n=3 rejects -> clears suggestions
    assert.deepEqual(store.get().suggestions, []);

    store.setQuery("data");
    assert.equal(pendingCount(), 1);
    store.submit();
    assert.equal(pendingCount(), 0);
  });

  it("records recent searches on submit, re-reads history on open, and persists remove/clear", async () => {
    const history = createSearchHistory(memorySearchStorage());
    const { port } = makePort();
    const store = createCatalogSearchStore({ port, history, memberId: MEMBER_ID, college: null });

    store.open();
    assert.equal(store.submit("   "), false);
    assert.equal(store.submit("  clean code  "), true);
    await flush();
    assert.deepEqual(store.get().recentSearches, ["clean code"]);

    // Simulate Settings clearing search history externally
    await history.clear();
    store.close();
    store.open();
    await flush();
    assert.deepEqual(store.get().recentSearches, []);

    store.submit("one");
    store.submit("two");
    await flush();
    await store.removeRecent("one");
    assert.deepEqual(store.get().recentSearches, ["two"]);

    await store.clearRecent();
    assert.deepEqual(store.get().recentSearches, []);
  });

  it("handles openFromLink for author, subject, and search=1 accurately", async () => {
    const history = createSearchHistory(memorySearchStorage());
    const { port, calls } = makePort();
    const store = createCatalogSearchStore({ port, history, memberId: MEMBER_ID, college: null });

    assert.equal(store.openFromLink({}), false);

    assert.equal(store.openFromLink({ search: "1" }), true);
    assert.equal(store.get().active, true);
    assert.equal(store.get().focusBar, true);

    assert.equal(store.openFromLink({ author: "Knuth, Donald" }), true);
    await flush();
    assert.equal(store.get().focusBar, false);
    assert.equal(store.get().query, "Knuth, Donald");
    assert.deepEqual(store.get().recentSearches, ["Knuth, Donald"]);
    assert.equal(calls.at(-1)?.query, "Knuth, Donald");

    assert.equal(store.openFromLink({ subject: "Computer Science" }), true);
    await flush();
    assert.equal(store.get().focusBar, false);
    assert.equal(store.get().query, "");
    assert.deepEqual(store.get().filters.subjects, ["Computer Science"]);
    // Subject link does not add to recent searches
    assert.deepEqual(store.get().recentSearches, ["Knuth, Donald"]);
  });

  it("loads subjects for the filters sheet, preserves loaded subjects on error, and exposes resultsCount", async () => {
    const history = createSearchHistory(memorySearchStorage());
    let failSubjects = false;
    const { port } = makePort({
      getSubjects: async () => {
        if (failSubjects) throw new ApiError(500, "err", "Subjects down.");
        return { subjects: ["Mathematics", "Computer Science"] };
      },
      searchCatalog: async (params) => searchResponse(params.query, [], 0),
    });
    const store = createCatalogSearchStore({ port, history, memberId: MEMBER_ID, college: "CCIS" });

    assert.deepEqual(store.get().resultsCount, { kind: "no-search" });
    store.open();
    store.openSheet("filters");
    await flush();
    const loaded = store.get().subjectOptions;
    assert.equal(loaded.status, "loaded");
    assert.ok(loaded.college.includes("Computer Science"));

    failSubjects = true;
    store.closeSheet();
    store.openSheet("filters");
    await flush();
    assert.equal(store.get().subjectOptions.status, "loaded");

    store.submit("nonexistent");
    assert.deepEqual(store.get().resultsCount, { kind: "counting" });
    await flush();
    assert.deepEqual(store.get().resultsCount, { kind: "counted", total: 0 });
  });

  it("dispose cancels pending timers/responses without locking out future use", async () => {
    const history = createSearchHistory(memorySearchStorage());
    const { timers, pendingCount } = fakeTimers();
    const slow = deferred<CatalogSearchResponse>();
    let n = 0;
    const { port } = makePort({
      searchCatalog: async (params) => {
        n++;
        if (n === 1) return slow.promise;
        return searchResponse(params.query, ["after-dispose"], 1);
      },
    });
    const store = createCatalogSearchStore({ port, history, memberId: MEMBER_ID, college: null, timers });

    store.open();
    store.setQuery("hello");
    assert.equal(pendingCount(), 1);
    store.submit("slow");
    store.dispose();
    assert.equal(pendingCount(), 0);

    slow.resolve(searchResponse("slow", ["stale"], 1));
    await flush();
    assert.equal(store.get().state.status, "idle");

    store.submit("fresh");
    await flush();
    const snap = store.get();
    assert.equal(snap.state.status, "results");
    assert.deepEqual(snap.state.response.results.map((r) => r.id), ["after-dispose"]);
  });

  it("stops paging when the server returns an empty page, takes total from the latest page, and re-groups subjects on setCollege", async () => {
    const history = createSearchHistory(memorySearchStorage());
    let call = 0;
    const { port } = makePort({
      searchCatalog: async (params) => {
        call++;
        if (call === 1) return searchResponse(params.query, ["a", "b"], 5);
        if (call === 2) return searchResponse(params.query, ["c"], 8);
        return searchResponse(params.query, [], 10);
      },
      getSubjects: async () => ({ subjects: ["Mathematics", "Computer Science"] }),
    });
    const store = createCatalogSearchStore({ port, history, memberId: MEMBER_ID, college: null });

    store.open();
    store.submit("algo");
    await flush();

    await store.loadMore();
    const page2 = store.get();
    assert.equal(page2.state.status, "results");
    assert.equal(page2.state.response.total, 8);
    assert.equal(page2.state.next, 3);

    await store.loadMore(); // empty page despite total=10 -> stops paging
    const page3 = store.get();
    assert.equal(page3.state.status, "results");
    assert.equal(page3.state.next, null);
    assert.equal(page3.state.response.total, 10);

    store.openSheet("filters");
    await flush();
    const beforeCollege = store.get().subjectOptions;
    assert.equal(beforeCollege.status, "loaded");
    assert.deepEqual(beforeCollege.college, []);

    store.setCollege("CCIS");
    const afterCollege = store.get().subjectOptions;
    assert.equal(afterCollege.status, "loaded");
    assert.ok(afterCollege.college.includes("Computer Science"));
    assert.equal(store.get().query, "algo");
  });
});
