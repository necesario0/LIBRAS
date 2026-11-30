import { isNetworkError } from "../api/client";

/**
 * How one fetch ended:
 * - `answer`: the library service answered (and the answer was handed to `keep`);
 * - `kept`: it could not be reached, and this is the copy the phone kept;
 * - `failed`: it answered with an error, or could not be reached and nothing is kept;
 * - `stale`: a newer fetch started (or `cancel` was called) before this one ended. Show nothing of it.
 */
export type FetchOutcome<T, K> = { kind: "answer"; answer: T } | { kind: "kept"; kept: K } | { kind: "failed"; error: unknown } | { kind: "stale" };

/** What one fetch does: read from the API, keep the answer on the phone, and read the kept copy back when offline. */
export interface FetchSteps<T, K> {
  load: () => Promise<T>;
  keep: (answer: T) => Promise<void>;
  readKept: () => Promise<K | undefined>;
}

/**
 * Fetches of one thing where only the latest one started counts: an older fetch that ends later
 * is `stale`, so it is neither shown nor kept (it would overwrite the newer kept copy). When the
 * library service cannot be reached (not when it answers with an error), the phone's kept copy
 * stands in for the answer. The one place the app decides between an answer and a kept copy.
 */
export function createLatestFetch() {
  let latest = 0;
  return {
    async run<T, K>({ load, keep, readKept }: FetchSteps<T, K>): Promise<FetchOutcome<T, K>> {
      const id = ++latest;
      const isLatest = () => id === latest;
      let answer: T;
      try {
        answer = await load();
      } catch (error) {
        if (!isLatest()) return { kind: "stale" };
        const kept = isNetworkError(error) ? await readKept() : undefined;
        if (!isLatest()) return { kind: "stale" };
        return kept === undefined ? { kind: "failed", error } : { kind: "kept", kept };
      }
      if (!isLatest()) return { kind: "stale" };
      void keep(answer);
      return { kind: "answer", answer };
    },
    /** Whatever is in flight ends `stale`. */
    cancel() {
      latest++;
    },
  };
}
