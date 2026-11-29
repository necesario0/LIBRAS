import { useCallback, useRef, useState } from "react";
import type { CatalogSearchFilters, CatalogSearchResponse } from "@libras/shared";
import { CATALOG_SEARCH_DEFAULT_LIMIT, CATALOG_SEARCH_MAX_QUERY_LENGTH, DEFAULT_CATALOG_SEARCH_FILTERS, anyFilterOn } from "@libras/shared";
import { api } from "../api";
import { ApiError } from "../api/client";
import type { AuthorizedRequest } from "../auth/authorized-request";

/** Whether the next page of results is being read (`loading`) or could not be (`error`). */
export type LoadMoreState = "idle" | "loading" | "error";

/**
 * What the results area shows:
 * - `idle`: nothing has been submitted (recent searches or suggestions show instead);
 * - `loading`: a search is running (the previous results stay visible under it);
 * - `results`: Books matched; `more` is the state of Load more;
 * - `empty`: the search ran and nothing matched. Not a failure;
 * - `error`: the search could not run. `message` is safe to show.
 *
 * A `query` of "" is a browse: the filters alone, with no search words.
 */
export type CatalogSearchState =
  | { status: "idle" }
  | { status: "loading"; query: string; previous: CatalogSearchResponse | undefined }
  | { status: "results"; response: CatalogSearchResponse; more: LoadMoreState }
  | { status: "empty"; query: string }
  | { status: "error"; query: string; message: string };

const FAILED = "Search is not available right now. Please try again.";

/**
 * The catalog search of Home's search mode. Typing only edits `query` (and takes
 * the results away, so suggestions show again); `submit` runs the search. An
 * answer that arrives after a newer search started, or after the search was
 * cleared, is dropped.
 *
 * `filters` (sort, Available now, Published, Subjects, Latest edition only) go
 * with every search and stay set for the next one. Changing them runs the shown
 * search again. With no words in the bar, a filter that is on is enough: the
 * catalog is browsed by the filters alone (#67), Most borrowed first unless
 * another sort is picked. So turning a filter on with an empty bar, or emptying
 * the bar while a filter is on, browses at once.
 *
 * Results come a page of `CATALOG_SEARCH_DEFAULT_LIMIT` at a time: `loadMore`
 * appends the next page. Any new search starts again at the first page.
 */
export function useCatalogSearch(request: AuthorizedRequest) {
  const [query, setQueryText] = useState("");
  const [state, setStateValue] = useState<CatalogSearchState>({ status: "idle" });
  const [filters, setFiltersState] = useState<CatalogSearchFilters>(DEFAULT_CATALOG_SEARCH_FILTERS);
  const filtersRef = useRef(filters);
  const stateRef = useRef(state);
  const latest = useRef(0);
  const requestRef = useRef(request);
  requestRef.current = request;
  const shown = useRef<CatalogSearchResponse | undefined>(undefined);

  const setState = useCallback((next: CatalogSearchState) => {
    stateRef.current = next;
    setStateValue(next);
  }, []);

  const run = useCallback(
    async (text: string) => {
      const trimmed = text.trim().slice(0, CATALOG_SEARCH_MAX_QUERY_LENGTH);
      const id = ++latest.current;
      if (trimmed === "" && !anyFilterOn(filtersRef.current)) {
        shown.current = undefined;
        setState({ status: "idle" });
        return;
      }
      setState({ status: "loading", query: trimmed, previous: shown.current });
      try {
        const response = await requestRef.current((token) => api.searchCatalog(token, trimmed, filtersRef.current, CATALOG_SEARCH_DEFAULT_LIMIT));
        if (id !== latest.current) return;
        shown.current = response.results.length > 0 ? response : undefined;
        setState(response.results.length > 0 ? { status: "results", response, more: "idle" } : { status: "empty", query: trimmed });
      } catch (error) {
        if (id !== latest.current) return;
        shown.current = undefined;
        setState({ status: "error", query: trimmed, message: error instanceof ApiError ? error.message : FAILED });
      }
    },
    [setState],
  );

  /** Reads the next page of the shown results and appends it. A newer search drops the answer. */
  const loadMore = useCallback(async () => {
    const current = stateRef.current;
    if (current.status !== "results" || current.more === "loading") return;
    const { response } = current;
    if (response.results.length >= response.total) return;
    const id = latest.current;
    setState({ ...current, more: "loading" });
    try {
      const page = await requestRef.current((token) =>
        api.searchCatalog(token, response.query, filtersRef.current, CATALOG_SEARCH_DEFAULT_LIMIT, response.results.length),
      );
      if (id !== latest.current) return;
      // The catalog may have changed between pages: a row already shown is not shown twice.
      const seen = new Set(response.results.map((row) => row.id));
      const next: CatalogSearchResponse = { ...page, results: [...response.results, ...page.results.filter((row) => !seen.has(row.id))] };
      shown.current = next;
      setState({ status: "results", response: next, more: "idle" });
    } catch {
      if (id !== latest.current) return;
      setState({ ...current, more: "error" });
    }
  }, [setState]);

  const setQuery = useCallback(
    (text: string) => {
      setQueryText(text);
      // Editing the text ends the search that was shown: suggestions take its place, or the browse when the bar is now empty.
      shown.current = undefined;
      if (text.trim() === "" && anyFilterOn(filtersRef.current)) {
        void run("");
        return;
      }
      latest.current++;
      setState({ status: "idle" });
    },
    [run, setState],
  );

  const submittedState = state.status !== "idle";
  const setFilters = (change: Partial<CatalogSearchFilters>) => {
    const next = { ...filtersRef.current, ...change };
    filtersRef.current = next;
    setFiltersState(next);
    // A shown search runs again; with an empty bar a filter alone browses (and turning the last one off goes back to idle).
    if (submittedState || query.trim() === "") void run(query);
  };

  return {
    query,
    setQuery,
    state,
    /** Whether a search has been submitted for the text in the bar (loading, results, no results or failure), or a browse is shown. */
    submitted: submittedState,
    filters,
    /** Changes some filters and, when a search is shown or the bar is empty, runs it again with them. */
    setFilters,
    /** Searches `text` (default: the text in the bar) now: the search key, a recent search or an author suggestion. */
    submit: (text: string = query) => {
      setQueryText(text);
      void run(text);
    },
    /**
     * Starts over with `text` and exactly these filters: an author or a Subject tapped on a Book page.
     * An empty `text` with a filter on is a browse.
     */
    startOver: (text: string, nextFilters: CatalogSearchFilters) => {
      filtersRef.current = nextFilters;
      setFiltersState(nextFilters);
      setQueryText(text);
      void run(text);
    },
    /** Search mode opened again: with an empty bar and a filter still on, the browse shows at once. */
    resume: () => {
      if (query.trim() === "" && anyFilterOn(filtersRef.current)) void run("");
    },
    /** Appends the next page of results (the Load more button). */
    loadMore: () => void loadMore(),
    /** Runs the last search again (the "Try again" button). */
    retry: () => void run(query),
    /** Empties the bar and drops any results (Cancel). Filters stay set for next time. */
    reset: () => {
      setQueryText("");
      latest.current++;
      shown.current = undefined;
      setState({ status: "idle" });
    },
  };
}
