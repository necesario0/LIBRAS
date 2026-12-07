import AsyncStorage from "@react-native-async-storage/async-storage";
import { createTourStore } from "./tourStore";

/** The shared on-device store for per-Member spotlight tour completion. */
export const tourStore = createTourStore({
  getItem: (key) => AsyncStorage.getItem(key),
  setItem: (key, value) => AsyncStorage.setItem(key, value),
  removeItem: (key) => AsyncStorage.removeItem(key),
});
