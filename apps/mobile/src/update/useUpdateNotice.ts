import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";
import type { UpdateNotice } from "@libras/shared";
import { createApiClient } from "../api/client";
import { API_URL } from "../config";
import { createUpdateChecker } from "./updateCheck";

/** A slow answer is given up on sooner than other calls: the check must never hold anyone up. */
const UPDATE_CHECK_TIMEOUT_MS = 5_000;

const extra = (Constants.expoConfig?.extra ?? {}) as { checkForUpdates?: boolean };

/** The one update check of the app: started once, it keeps when it last got an answer. */
const checker = createUpdateChecker({
  // app.config.ts sets `checkForUpdates` only in a build with a release version.
  installedVersion: extra.checkForUpdates === true ? Constants.expoConfig?.version : undefined,
  fetchVersions: createApiClient({ baseUrl: API_URL, timeoutMs: UPDATE_CHECK_TIMEOUT_MS }).getAppVersion,
  storage: AsyncStorage,
  now: Date.now,
});

/**
 * Whether this app is out of date (`GET /app/version`): checked when the app starts and each
 * time it comes back to the foreground, at most once per `UPDATE_CHECK_INTERVAL_MS` after an
 * answer. A failed check leaves what is shown as it was (nothing, at start).
 */
export function useUpdateNotice(): { notice: UpdateNotice; dismiss: () => void } {
  const [notice, setNotice] = useState<UpdateNotice>({ kind: "none" });

  useEffect(() => {
    let live = true;
    const check = async () => {
      const next = await checker.check();
      if (live && next !== undefined) setNotice(next);
    };
    void check();
    const subscription = AppState.addEventListener("change", (appState) => {
      if (appState === "active") void check();
    });
    return () => {
      live = false;
      subscription.remove();
    };
  }, []);

  const bannerVersion = notice.kind === "available" ? notice.latestVersion : undefined;
  const dismiss = useCallback(() => {
    if (bannerVersion === undefined) return;
    setNotice({ kind: "none" });
    void checker.dismiss(bannerVersion);
  }, [bannerVersion]);

  return { notice, dismiss };
}
