import { useMemo } from "react";
import { useMember } from "../auth/AuthContext";
import type { OfflineSource } from "../hooks/useFocusedFetch";
import { offlineCache } from "./index";
import type { CachedList, CachedLists } from "./offlineCache";

/** The signed-in Member's kept copy of one My Books list, for `useFetch`'s `offline`. Only inside `app/(app)`. */
export function useOfflineList<K extends CachedList>(list: K): OfflineSource<CachedLists[K]> {
  const { id } = useMember();
  return useMemo(
    () => ({
      save: (answer: CachedLists[K]) => offlineCache.saveList(id, list, answer),
      read: () => offlineCache.readList(id, list),
    }),
    [id, list],
  );
}
