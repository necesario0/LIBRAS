import { useCallback, useEffect, useRef, useState } from "react";
import type { BookDetail, BookDetailResponse } from "@libras/shared";
import { api } from "../api";
import { ApiError } from "../api/client";
import type { AuthorizedRequest } from "../auth/authorized-request";
import { offlineCache } from "../cache";
import type { OfflineBookSummary } from "../cache/offlineCache";
import type { OfflineMark } from "../components/OfflineStrip";
import { createLatestFetch } from "../hooks/latestFetch";

/**
 * What the Book page shows:
 * - `loading`: the Book is being fetched;
 * - `loaded`: the Book and its Copy counts, and whether the Member has saved it. With `offline`, the
 *   library service could not be reached and this is the page kept on the phone, from `offline.updatedAt`;
 * - `summary`: the library service could not be reached and the page is not kept, but the Member's
 *   kept Saved books, Loans or Holds name the Book: its title, authors and call number, from `offline.updatedAt`;
 * - `missing`: there is no such Book (removed, or a stale link). Not a failure to retry;
 * - `error`: it could not be fetched. `message` is safe to show.
 */
export type BookState =
  | { status: "loading" }
  | { status: "loaded"; book: BookDetail; saved: boolean; offline?: OfflineMark }
  | { status: "summary"; summary: OfflineBookSummary; offline: OfflineMark }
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
  if (summary !== undefined) return { status: "summary", summary: summary.data, offline: { updatedAt: summary.cachedAt } };
  return undefined;
}

/** What the Book page shows when the Book could not be fetched and nothing is kept. */
function failedBook(error: unknown): BookState {
  const message = error instanceof ApiError ? error.message : "This book is not available right now. Please try again.";
  const missing = error instanceof ApiError && (error.code === "book_not_found" || error.code === "invalid_request");
  return missing ? { status: "missing", message } : { status: "error", message };
}

/**
 * Fetches one Book with its availability, and again on `retry` (showing the
 * spinner) or `refresh` (in place, keeping the page: after the Member places a
 * Hold, so the queue line counts it). A failed refresh keeps what is shown.
 * Each page fetched is kept on the phone for `memberId` (`offlineBook`); only
 * the latest fetch counts, so an older answer never replaces a newer one.
 */
export function useBook(request: AuthorizedRequest, id: string, memberId: string) {
  const [state, setState] = useState<BookState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const requestRef = useRef(request);
  requestRef.current = request;
  const [fetches] = useState(createLatestFetch);

  const fetchBook = useCallback(
    () =>
      fetches.run({
        load: () => requestRef.current((token) => api.getBook(token, id)),
        keep: (page: BookDetailResponse) => offlineCache.saveBook(memberId, page),
        readKept: () => offlineBook(memberId, id),
      }),
    [fetches, id, memberId],
  );

  useEffect(() => {
    setState({ status: "loading" });
    void fetchBook().then((outcome) => {
      if (outcome.kind === "answer") setState({ status: "loaded", book: outcome.answer.book, saved: outcome.answer.saved });
      else if (outcome.kind === "kept") setState(outcome.kept);
      else if (outcome.kind === "failed") setState(failedBook(outcome.error));
    });
    return fetches.cancel;
  }, [fetchBook, fetches, attempt]);

  const refresh = useCallback(async () => {
    const outcome = await fetchBook();
    // A failure keeps the page as it is; the next visit reads it again. An answer is the newest page there is.
    if (outcome.kind === "answer") setState({ status: "loaded", book: outcome.answer.book, saved: outcome.answer.saved });
  }, [fetchBook]);

  return { state, retry: useCallback(() => setAttempt((n) => n + 1), []), refresh };
}
