import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { ApiError } from "../api/client";
import type { AuthorizedRequest } from "../auth/authorized-request";
import type { Cached } from "../cache/offlineCache";
import type { OfflineMark } from "../components/OfflineStrip";
import { createLatestFetch } from "./latestFetch";

/**
 * What a screen shows of something the API answers with an object `T`:
 * - `loading`: first fetch;
 * - `loaded`: the answer's fields. With `offline`, the library service could not be reached and
 *   they are the last answer kept on the phone, from `offline.updatedAt`;
 * - `error`: it could not be fetched. `message` is safe to show.
 */
export type FetchState<T extends object> =
  | { status: "loading" }
  | ({ status: "loaded"; offline?: OfflineMark } & T)
  | { status: "error"; message: string };

/** Where a fetch keeps its last answer for when the library service cannot be reached (`useOfflineList`). */
export interface OfflineSource<T> {
  save(answer: T): Promise<void>;
  read(): Promise<Cached<T> | undefined>;
}

/** What `useFetch` fetches: `fetch` with the Member's session (`request`), and `offline`, where its last answer is kept. */
export interface FetchOptions<T> {
  request: AuthorizedRequest;
  fetch: (accessToken: string) => Promise<T>;
  /** The message for an error that is not the API's own. */
  failure: string;
  offline?: OfflineSource<T>;
}

/**
 * Fetches with the Member's session on `reload`. An answer that arrives after
 * a newer fetch started is dropped, and a failed refresh keeps what is already
 * shown.
 *
 * With `offline`, each answer is also kept on the phone, and when the library
 * service cannot be reached (not when it answers with an error) the last one
 * kept is shown, marked `offline`. Nothing else is ever written to it.
 */
export function useFetch<T extends object>({ request, fetch, failure, offline }: FetchOptions<T>) {
  const [state, setState] = useState<FetchState<T>>({ status: "loading" });
  const requestRef = useRef(request);
  requestRef.current = request;
  const fetchRef = useRef(fetch);
  fetchRef.current = fetch;
  const offlineRef = useRef(offline);
  offlineRef.current = offline;
  const [fetches] = useState(createLatestFetch);

  const reload = useCallback(async () => {
    const source = offlineRef.current;
    const outcome = await fetches.run({
      load: () => requestRef.current((token) => fetchRef.current(token)),
      keep: async (answer: T) => source?.save(answer),
      readKept: async () => source?.read(),
    });
    switch (outcome.kind) {
      case "answer":
        setState({ ...outcome.answer, status: "loaded" });
        return;
      case "kept":
        setState({ ...outcome.kept.data, status: "loaded", offline: { updatedAt: outcome.kept.cachedAt } });
        return;
      case "failed": {
        const message = outcome.error instanceof ApiError ? outcome.error.message : failure;
        setState((current) => (current.status === "loaded" ? current : { status: "error", message }));
        return;
      }
      case "stale":
        return;
      default: {
        const _exhaustive: never = outcome;
        return _exhaustive;
      }
    }
  }, [failure, fetches]);

  return { state, reload };
}

/**
 * `useFetch` that also fetches whenever the screen comes into focus, so a
 * screen shows what changed while another one was open.
 */
export function useFocusedFetch<T extends object>(options: FetchOptions<T>) {
  const fetched = useFetch(options);
  const { reload } = fetched;

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  return fetched;
}
