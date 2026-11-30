import { useCallback, useEffect, useRef, useState } from "react";
import type { BookDetail, BookDetailResponse } from "@libras/shared";
import { api } from "../api";
import { ApiError, isNetworkError } from "../api/client";
import type { AuthorizedRequest } from "../auth/authorized-request";
import { offlineCache } from "../cache";
import type { OfflineBookSummary } from "../cache/offlineCache";

/**
 * What the Book page shows:
 * - `loading`: the Book is being fetched;
 * - `loaded`: the Book and its Copy counts, and whether the Member has saved it. With `offline`, the
 *   library service could not be reached and this is the page kept on the phone, from `offline.updatedAt`;
 * - `summary`: the library service could not be reached and the page is not kept, but the Member's
 *   kept Saved books, Loans or Holds name the Book: its title, authors and call number, from `updatedAt`;
 * - `missing`: there is no such Book (removed, or a stale link). Not a failure to retry;
 * - `error`: it could not be fetched. `message` is safe to show.
 */
export type BookState =
  | { status: "loading" }
  | { status: "loaded"; book: BookDetail; saved: boolean; offline?: { updatedAt: string } }
  | { status: "summary"; summary: OfflineBookSummary; updatedAt: string }
  | { status: "missing"; message: string }
  | { status: "error"; message: string };

/**
 * What the Book page shows when the library service cannot be reached: the page kept on the phone
 * (one of the last 30 opened), else a summary from the Member's kept Saved books, Loans or Holds,
 * else nothing (undefined).
 */
async function offlineBook(memberId: string, id: string): Promise<BookState | undefined> {
  const page = await offlineCache.readBook(memberId, id);
  if (page !== undefined) return { status: "loaded", book: page.data.book, saved: page.data.saved, offline: { updatedAt: page.cachedAt } };
  const summary = await offlineCache.readBookSummary(memberId, id);
  if (summary !== undefined) return { status: "summary", summary: summary.data, updatedAt: summary.cachedAt };
  return undefined;
}

/**
 * Fetches one Book with its availability, and again on `retry` (showing the
 * spinner) or `refresh` (in place, keeping the page: after the Member places a
 * Hold, so the queue line counts it). A failed refresh keeps what is shown.
 * Each page fetched is kept on the phone for `memberId` (`offlineBook`).
 */
export function useBook(request: AuthorizedRequest, id: string, memberId: string) {
  const [state, setState] = useState<BookState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const requestRef = useRef(request);
  requestRef.current = request;

  useEffect(() => {
    let current = true;
    setState({ status: "loading" });
    requestRef.current((token) => api.getBook(token, id)).then(
      (page) => {
        keep(memberId, page);
        if (current) setState({ status: "loaded", book: page.book, saved: page.saved });
      },
      async (error: unknown) => {
        if (!current) return;
        const kept = isNetworkError(error) ? await offlineBook(memberId, id) : undefined;
        if (!current) return;
        if (kept !== undefined) {
          setState(kept);
          return;
        }
        const message = error instanceof ApiError ? error.message : "This Book is not available right now. Please try again.";
        const missing = error instanceof ApiError && (error.code === "book_not_found" || error.code === "invalid_request");
        setState(missing ? { status: "missing", message } : { status: "error", message });
      },
    );
    return () => {
      current = false;
    };
  }, [id, attempt, memberId]);

  const refresh = useCallback(async () => {
    try {
      const page = await requestRef.current((token) => api.getBook(token, id));
      keep(memberId, page);
      const { book, saved } = page;
      setState((current) => (current.status === "loaded" && current.book.id === book.id ? { status: "loaded", book, saved } : current));
    } catch {
      // Keep the page as it is; the next visit reads it again.
    }
  }, [id, memberId]);

  return { state, retry: useCallback(() => setAttempt((n) => n + 1), []), refresh };
}

/** Keeps a fetched Book page on the phone for offline use. */
function keep(memberId: string, page: BookDetailResponse): void {
  void offlineCache.saveBook(memberId, page);
}
