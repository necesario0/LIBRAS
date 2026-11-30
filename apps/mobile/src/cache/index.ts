import AsyncStorage from "@react-native-async-storage/async-storage";
import { createOfflineCache } from "./offlineCache";

/**
 * The offline read cache the screens share, in AsyncStorage. It holds no
 * secret (the session lives in secure storage): only what the Member could
 * read on their screens, and only until the session ends.
 */
export const offlineCache = createOfflineCache(AsyncStorage);
