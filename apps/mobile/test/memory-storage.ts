import type { CacheStorage } from "../src/cache/offlineCache";

/** AsyncStorage's part that the offline cache uses, in memory. `entries` shows what is stored. */
export function memoryStorage(): CacheStorage & { entries: Map<string, string> } {
  const entries = new Map<string, string>();
  return {
    entries,
    getItem: async (key) => entries.get(key) ?? null,
    setItem: async (key, value) => {
      entries.set(key, value);
    },
    getAllKeys: async () => [...entries.keys()],
    multiRemove: async (keys) => {
      for (const key of keys) entries.delete(key);
    },
  };
}
