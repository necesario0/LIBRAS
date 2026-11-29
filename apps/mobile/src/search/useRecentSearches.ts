import { useCallback, useEffect, useRef, useState } from "react";
import { addRecentSearch, removeRecentSearch } from "@libras/shared";
import { clearRecentSearches, loadRecentSearches, saveRecentSearches } from "./recent-searches-store";

/**
 * The signed-in Member's recent searches (newest first, at most 10), loaded from the phone when `active` turns on.
 * A change made before they have loaded (a Book page's author link opens search mode and searches at once) waits
 * for them, so it adds to the history instead of replacing it.
 */
export function useRecentSearches(memberId: string, active: boolean) {
  const [searches, setSearches] = useState<string[]>([]);
  // The history as last read from the phone, or being read: a change starts from it.
  const loaded = useRef<{ memberId: string; read: Promise<string[]> } | undefined>(undefined);

  const read = useCallback(() => {
    if (loaded.current?.memberId !== memberId) loaded.current = { memberId, read: loadRecentSearches(memberId) };
    return loaded.current.read;
  }, [memberId]);

  /** Shows and stores a new history. */
  const apply = useCallback(
    (next: string[]) => {
      setSearches(next);
      void (next.length === 0 ? clearRecentSearches() : saveRecentSearches(memberId, next));
    },
    [memberId],
  );

  useEffect(() => {
    if (!active) return;
    let stale = false;
    // Read once per Member: only this screen changes the history, and each change keeps the read up to date.
    void read().then((history) => {
      if (!stale) setSearches(history);
    });
    return () => {
      stale = true;
    };
  }, [memberId, active, read]);

  /** Changes the history once it has been read, after any change still on its way, so none is lost. */
  const change = (edit: (history: string[]) => string[]) => {
    const next = read().then((history) => {
      const edited = edit(history);
      apply(edited);
      return edited;
    });
    loaded.current = { memberId, read: next };
  };

  return {
    searches,
    /** Records a submitted search at the top. */
    add: (query: string) => change((history) => addRecentSearch(history, query)),
    remove: (query: string) => change((history) => removeRecentSearch(history, query)),
    clear: () => change(() => []),
  };
}
