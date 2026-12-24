import {
  CATALOG_SEARCH_DEFAULT_LIMIT,
  CATALOG_SEARCH_MAX_QUERY_LENGTH,
  CATALOG_SUGGEST_MIN_LENGTH,
  DEFAULT_CATALOG_SEARCH_FILTERS,
  anyFilterOn,
  catalogSortsFor,
  effectiveCatalogSort,
  subjectFilterOptions,
  subjectSchema,
} from "@libras/shared";
import type {
  CatalogSearchFilters,
  CatalogSearchResponse,
  CatalogSort,
  CatalogSubjectsResponse,
  CatalogSuggestionsResponse,
  CatalogSuggestion,
  Subject,
  UmakCollege,
} from "@libras/shared";
import { ApiError } from "../api/client";
import { addRecentSearch, removeRecentSearch } from "./recentSearchList";
import type { SearchHistory } from "./searchHistory";

/** How long typing must pause before suggestions are fetched. */
export const SUGGEST_PAUSE_MS = 250;

const SEARCH_FAILED = "Search is not available right now. Please try again.";
const SUBJECTS_FAILED = "The subjects could not be loaded. Close the filters and try again.";

/** Whether the next page of results is being read (`loading`) or could not be (`error`). */
export type LoadMoreState = "idle" | "loading" | "error";

/**
 * The search results shown so far, and the offset of the next page the server has (`null` when it
 * has no more). The offset moves on by the rows the server paged, not by the rows shown.
 */
export interface ResultPages {
  response: CatalogSearchResponse;
  next: number | null;
}

/**
 * What the results area shows:
 * - `idle`: nothing has been submitted (recent searches or suggestions show instead);
 * - `loading`: a search is running (the previous results stay visible under it);
 * - `results`: Books matched, and where the next page starts (`next`, null when there is none);
 * - `empty`: the search ran and nothing matched;
 * - `error`: the search could not run. `message` is safe to show.
 */
export type CatalogSearchState =
  | { readonly status: "idle" }
  | { readonly status: "loading"; readonly query: string; readonly previous: CatalogSearchResponse | undefined }
  | ({ readonly status: "results"; readonly more: LoadMoreState } & ResultPages)
  | { readonly status: "empty"; readonly query: string }
  | { readonly status: "error"; readonly query: string; readonly message: string };

/** What the Subject part of the Filters sheet lists. */
export type SubjectOptions =
  | { readonly status: "loading" }
  | { readonly status: "error"; readonly message: string }
  | { readonly status: "loaded"; readonly college: Subject[]; readonly others: Subject[] };

/** What the closing button of a search sheet knows about the results. */
export type ResultsCount = { readonly kind: "no-search" } | { readonly kind: "counting" } | { readonly kind: "counted"; readonly total: number };

export interface CatalogSearchPort {
  searchCatalog: (params: {
    query: string;
    filters: CatalogSearchFilters;
    limit: number;
    offset?: number;
  }) => Promise<CatalogSearchResponse>;
  suggestCatalog: (query: string) => Promise<CatalogSuggestionsResponse>;
  getSubjects: () => Promise<CatalogSubjectsResponse>;
}

export interface CatalogSearchTimers {
  setTimeout: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimeout: (id: ReturnType<typeof setTimeout>) => void;
}

export interface CatalogSearchStoreDeps {
  port: CatalogSearchPort;
  history: SearchHistory;
  memberId: string;
  college: UmakCollege | null;
  timers?: CatalogSearchTimers;
  suggestPauseMs?: number;
}

export interface CatalogSearchSnapshot {
  readonly active: boolean;
  readonly focusBar: boolean;
  readonly query: string;
  readonly filters: CatalogSearchFilters;
  readonly effectiveFilters: CatalogSearchFilters;
  readonly sorts: readonly CatalogSort[];
  readonly anyFilterOn: boolean;
  readonly state: CatalogSearchState;
  readonly submitted: boolean;
  readonly typing: boolean;
  readonly shown: CatalogSearchResponse | undefined;
  readonly suggestions: readonly CatalogSuggestion[];
  readonly recentSearches: readonly string[];
  readonly sheet: "filters" | "published" | null;
  readonly subjectOptions: SubjectOptions;
  readonly resultsCount: ResultsCount;
}

export interface CatalogSearchStore {
  get(): CatalogSearchSnapshot;
  subscribe(listener: () => void): () => void;
  open(): void;
  openFromLink(params: { search?: string; author?: string; subject?: string }): boolean;
  close(): void;
  setCollege(college: UmakCollege | null): void;
  setQuery(text: string): void;
  submit(text?: string): boolean;
  setFilters(change: Partial<CatalogSearchFilters>): void;
  clearFilters(): void;
  resetFilterSheet(): void;
  openSheet(sheet: "filters" | "published"): void;
  closeSheet(): void;
  loadMore(): Promise<void>;
  retry(): Promise<void>;
  removeRecent(query: string): Promise<void>;
  clearRecent(): Promise<void>;
  dispose(): void;
}

const DEFAULT_TIMERS: CatalogSearchTimers = {
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (id) => globalThis.clearTimeout(id),
};

function nextOffset(offset: number, page: CatalogSearchResponse): number | null {
  const end = offset + page.results.length;
  return page.results.length > 0 && end < page.total ? end : null;
}

function firstResultPage(response: CatalogSearchResponse): ResultPages {
  return { response, next: nextOffset(0, response) };
}

function appendResultPage(pages: ResultPages, page: CatalogSearchResponse): ResultPages {
  if (pages.next === null) return pages;
  const seen = new Set(pages.response.results.map((row) => row.id));
  return {
    response: { ...page, results: [...pages.response.results, ...page.results.filter((row) => !seen.has(row.id))] },
    next: nextOffset(pages.next, page),
  };
}

/**
 * The complete state machine for Home's Search Mode: query/browse transitions,
 * pagination and deduplication, debounced suggestions, deep links from Book
 * pages, recent-search history, and the Filters sheet's Subject list.
 */
export function createCatalogSearchStore(deps: CatalogSearchStoreDeps): CatalogSearchStore {
  const {
    port,
    history,
    memberId,
    college,
    timers = DEFAULT_TIMERS,
    suggestPauseMs = SUGGEST_PAUSE_MS,
  } = deps;

  let active = false;
  let focusBar = true;
  let query = "";
  let currentCollege: UmakCollege | null = college;
  let filters: CatalogSearchFilters = DEFAULT_CATALOG_SEARCH_FILTERS;
  let state: CatalogSearchState = { status: "idle" };
  let shown: CatalogSearchResponse | undefined;
  let suggestions: readonly CatalogSuggestion[] = [];
  let recentSearches: readonly string[] = [];
  let sheet: "filters" | "published" | null = null;
  let loadedSubjects: Subject[] | undefined;
  let subjectOptions: SubjectOptions = { status: "loading" };

  let epoch = 0;
  let searchSeq = 0;
  let suggestSeq = 0;
  let subjectsSeq = 0;
  let historySeq = 0;
  let suggestTimer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();

  function buildSnapshot(): CatalogSearchSnapshot {
    const submitted = state.status !== "idle";
    const visibleResponse =
      state.status === "results" ? state.response : state.status === "loading" ? state.previous : undefined;
    const resultsCount: ResultsCount = !submitted
      ? { kind: "no-search" }
      : state.status === "results"
        ? { kind: "counted", total: state.response.total }
        : state.status === "empty"
          ? { kind: "counted", total: 0 }
          : { kind: "counting" };

    return {
      active,
      focusBar,
      query,
      filters,
      effectiveFilters: { ...filters, sort: effectiveCatalogSort(query, filters) },
      sorts: catalogSortsFor(query, filters),
      anyFilterOn: anyFilterOn(filters),
      state,
      submitted,
      typing: active && !submitted,
      shown: visibleResponse,
      suggestions,
      recentSearches,
      sheet,
      subjectOptions,
      resultsCount,
    };
  }

  let snapshot = buildSnapshot();

  function emit(): void {
    snapshot = buildSnapshot();
    for (const listener of [...listeners]) listener();
  }

  function cancelSuggestions(clear = true): void {
    suggestSeq++;
    if (suggestTimer !== undefined) {
      timers.clearTimeout(suggestTimer);
      suggestTimer = undefined;
    }
    if (clear) suggestions = [];
  }

  function scheduleSuggestions(): void {
    cancelSuggestions(false);
    const trimmed = query.trim();
    if (!active || state.status !== "idle" || trimmed.length < CATALOG_SUGGEST_MIN_LENGTH) {
      suggestions = [];
      return;
    }
    const id = suggestSeq;
    const runEpoch = epoch;
    suggestTimer = timers.setTimeout(() => {
      suggestTimer = undefined;
      port
        .suggestCatalog(trimmed)
        .then((response) => {
          if (runEpoch !== epoch || id !== suggestSeq) return;
          suggestions = response.suggestions;
          emit();
        })
        .catch(() => {
          if (runEpoch !== epoch || id !== suggestSeq) return;
          suggestions = [];
          emit();
        });
    }, suggestPauseMs);
  }

  function refreshHistory(): void {
    const id = ++historySeq;
    const runEpoch = epoch;
    void history.read(memberId).then((entries) => {
      if (runEpoch !== epoch || id !== historySeq) return;
      recentSearches = entries;
      emit();
    });
  }

  function editHistory(edit: (entries: string[]) => string[]): Promise<void> {
    const id = ++historySeq;
    const runEpoch = epoch;
    return history.change(memberId, edit).then((entries) => {
      if (runEpoch !== epoch || id !== historySeq) return;
      recentSearches = entries;
      emit();
    });
  }

  async function runSearch(text: string): Promise<void> {
    if (!active) return;
    const trimmed = text.trim().slice(0, CATALOG_SEARCH_MAX_QUERY_LENGTH);
    const id = ++searchSeq;
    const runEpoch = epoch;
    if (trimmed === "" && !anyFilterOn(filters)) {
      shown = undefined;
      state = { status: "idle" };
      emit();
      return;
    }
    state = { status: "loading", query: trimmed, previous: shown };
    emit();
    try {
      const response = await port.searchCatalog({
        query: trimmed,
        filters,
        limit: CATALOG_SEARCH_DEFAULT_LIMIT,
      });
      if (runEpoch !== epoch || id !== searchSeq) return;
      shown = response.results.length > 0 ? response : undefined;
      state =
        response.results.length > 0
          ? { status: "results", ...firstResultPage(response), more: "idle" }
          : { status: "empty", query: trimmed };
      emit();
    } catch (error) {
      if (runEpoch !== epoch || id !== searchSeq) return;
      shown = undefined;
      state = {
        status: "error",
        query: trimmed,
        message: error instanceof ApiError ? error.message : SEARCH_FAILED,
      };
      emit();
    }
  }

  function fetchSubjects(): void {
    const id = ++subjectsSeq;
    const runEpoch = epoch;
    port
      .getSubjects()
      .then((response) => {
        if (runEpoch !== epoch || id !== subjectsSeq) return;
        loadedSubjects = response.subjects;
        subjectOptions = { status: "loaded", ...subjectFilterOptions(loadedSubjects, currentCollege) };
        emit();
      })
      .catch((error) => {
        if (runEpoch !== epoch || id !== subjectsSeq) return;
        if (subjectOptions.status === "loaded") return;
        subjectOptions = {
          status: "error",
          message: error instanceof ApiError ? error.message : SUBJECTS_FAILED,
        };
        emit();
      });
  }

  const store: CatalogSearchStore = {
    get: () => snapshot,

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    open() {
      active = true;
      focusBar = true;
      refreshHistory();
      if (query.trim() === "" && anyFilterOn(filters)) {
        cancelSuggestions();
        void runSearch("");
      } else {
        emit();
      }
    },

    openFromLink(params) {
      const subjectLink = params.subject === undefined ? undefined : subjectSchema.safeParse(params.subject).data;
      const authorLink = params.author !== undefined && params.author.trim() !== "" ? params.author : undefined;
      if (params.search !== "1" && authorLink === undefined && subjectLink === undefined) return false;

      active = true;
      if (authorLink !== undefined || subjectLink !== undefined) {
        focusBar = false;
        sheet = null;
      } else {
        focusBar = true;
      }

      if (authorLink !== undefined) {
        cancelSuggestions();
        filters = DEFAULT_CATALOG_SEARCH_FILTERS;
        query = authorLink;
        void runSearch(authorLink);
        void editHistory((entries) => addRecentSearch(entries, authorLink));
      } else if (subjectLink !== undefined) {
        refreshHistory();
        cancelSuggestions();
        filters = { ...DEFAULT_CATALOG_SEARCH_FILTERS, subjects: [subjectLink] };
        query = "";
        void runSearch("");
      } else if (query.trim() === "" && anyFilterOn(filters)) {
        refreshHistory();
        cancelSuggestions();
        void runSearch("");
      } else {
        refreshHistory();
        emit();
      }
      return true;
    },

    close() {
      active = false;
      sheet = null;
      focusBar = true;
      query = "";
      searchSeq++;
      shown = undefined;
      state = { status: "idle" };
      cancelSuggestions();
      emit();
    },

    setCollege(nextCollege) {
      if (nextCollege === currentCollege) return;
      currentCollege = nextCollege;
      if (loadedSubjects !== undefined) {
        subjectOptions = { status: "loaded", ...subjectFilterOptions(loadedSubjects, currentCollege) };
        emit();
      }
    },

    setQuery(text) {
      query = text;
      shown = undefined;
      if (text.trim() === "" && anyFilterOn(filters)) {
        cancelSuggestions();
        void runSearch("");
        return;
      }
      searchSeq++;
      state = { status: "idle" };
      scheduleSuggestions();
      emit();
    },

    submit(text) {
      const submitted = (text ?? query).trim();
      if (submitted === "") return false;
      cancelSuggestions();
      query = submitted;
      void runSearch(submitted);
      void editHistory((entries) => addRecentSearch(entries, submitted));
      return true;
    },

    setFilters(change) {
      filters = { ...filters, ...change };
      if (state.status !== "idle" || query.trim() === "") {
        cancelSuggestions();
        void runSearch(query);
      } else {
        emit();
      }
    },

    clearFilters() {
      store.setFilters({ ...DEFAULT_CATALOG_SEARCH_FILTERS, sort: filters.sort });
    },

    resetFilterSheet() {
      store.setFilters({ subjects: [], latestEditionOnly: DEFAULT_CATALOG_SEARCH_FILTERS.latestEditionOnly });
    },

    openSheet(nextSheet) {
      sheet = nextSheet;
      if (nextSheet === "filters") fetchSubjects();
      emit();
    },

    closeSheet() {
      sheet = null;
      emit();
    },

    async loadMore() {
      const current = state;
      if (current.status !== "results" || current.more === "loading" || current.next === null) return;
      const id = searchSeq;
      const runEpoch = epoch;
      state = { ...current, more: "loading" };
      emit();
      try {
        const page = await port.searchCatalog({
          query: current.response.query,
          filters,
          limit: CATALOG_SEARCH_DEFAULT_LIMIT,
          offset: current.next,
        });
        if (runEpoch !== epoch || id !== searchSeq) return;
        const pages = appendResultPage(current, page);
        shown = pages.response;
        state = { status: "results", ...pages, more: "idle" };
        emit();
      } catch {
        if (runEpoch !== epoch || id !== searchSeq) return;
        state = { ...current, more: "error" };
        emit();
      }
    },

    async retry() {
      await runSearch(query);
    },

    async removeRecent(entry) {
      await editHistory((entries) => removeRecentSearch(entries, entry));
    },

    async clearRecent() {
      await editHistory(() => []);
    },

    dispose() {
      epoch++;
      searchSeq++;
      subjectsSeq++;
      historySeq++;
      cancelSuggestions(false);
      if (state.status === "loading") {
        state = { status: "idle" };
        snapshot = buildSnapshot();
      } else if (state.status === "results" && state.more === "loading") {
        state = { ...state, more: "idle" };
        snapshot = buildSnapshot();
      }
    },
  };

  return store;
}
