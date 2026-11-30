import { useEffect, useState } from "react";
import { addRecentSearch, removeRecentSearch } from "@libras/shared";
import { recentSearches } from "./recent-searches-store";

/**
 * The signed-in Member's recent searches (newest first, at most 10), read from the phone each time `active`
 * turns on, so a history cleared elsewhere (Settings) is not shown again. Changes go through the one store in
 * order: a change made before the history has been read (a Book page's author link opens search mode and
 * searches at once) adds to it instead of replacing it.
 */
export function useRecentSearches(memberId: string, active: boolean) {
  const [searches, setSearches] = useState<string[]>([]);

  useEffect(() => {
    if (!active) return;
    let stale = false;
    void recentSearches.read(memberId).then((history) => {
      if (!stale) setSearches(history);
    });
    return () => {
      stale = true;
    };
  }, [memberId, active]);

  const change = (edit: (history: string[]) => string[]) => {
    void recentSearches.change(memberId, edit).then(setSearches);
  };

  return {
    searches,
    /** Records a submitted search at the top. */
    add: (query: string) => change((history) => addRecentSearch(history, query)),
    remove: (query: string) => change((history) => removeRecentSearch(history, query)),
    clear: () => change(() => []),
  };
}
