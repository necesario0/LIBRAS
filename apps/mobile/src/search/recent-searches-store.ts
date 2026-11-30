import * as SecureStore from "expo-secure-store";
import { createSearchHistory } from "./searchHistory";

/** The one store of the Member's recent searches on this phone, for every screen (see `createSearchHistory`). */
export const recentSearches = createSearchHistory({
  getItem: (key) => SecureStore.getItemAsync(key),
  setItem: (key, value) => SecureStore.setItemAsync(key, value),
  deleteItem: (key) => SecureStore.deleteItemAsync(key),
});
