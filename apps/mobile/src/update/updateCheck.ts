import { MINUTE_MS, updateNotice } from "@libras/shared";
import type { AppVersionResponse, UpdateNotice } from "@libras/shared";

/** The AsyncStorage key of the latest version whose banner the Member dismissed. It is not the Member's data, so signing out keeps it. */
export const DISMISSED_UPDATE_KEY = "libras.update-dismissed";

/** After a check that got an answer, coming back to the app does not ask again for this long. */
export const UPDATE_CHECK_INTERVAL_MS = 15 * MINUTE_MS;

/** The part of AsyncStorage the update check uses: the app passes AsyncStorage itself, the unit tests a map. */
export interface UpdateStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

export interface UpdateCheckDeps {
  /**
   * This app's version (MAJOR.MINOR.PATCH), or undefined for a build that has none of its own
   * (a local or end-to-end test build), which never checks.
   */
  installedVersion: string | undefined;
  /** Asks the API (`GET /app/version`). Throws when it cannot get an answer it understands. */
  fetchVersions: () => Promise<AppVersionResponse>;
  storage: UpdateStorage;
  /** Milliseconds since the epoch. */
  now: () => number;
}

export interface UpdateChecker {
  /**
   * Asks the API which versions it supports and returns the notice to show. Returns undefined,
   * and changes nothing, when it did not ask (an answer came less than `UPDATE_CHECK_INTERVAL_MS`
   * ago, or a check is already running) or could not get an answer: the check fails open, so
   * no connection never stops anyone using the app.
   */
  check(): Promise<UpdateNotice | undefined>;
  /** Hides the banner for `latestVersion`, now and after the app restarts. A newer release shows it again. */
  dismiss(latestVersion: string): Promise<void>;
}

const NONE: UpdateNotice = { kind: "none" };

/** The update check behind `useUpdateNotice`, apart from React so it can be tested under Node. */
export function createUpdateChecker({ installedVersion, fetchVersions, storage, now }: UpdateCheckDeps): UpdateChecker {
  let answeredAt: number | undefined;
  let running = false;

  async function dismissedVersion(): Promise<string | null> {
    try {
      return await storage.getItem(DISMISSED_UPDATE_KEY);
    } catch {
      return null;
    }
  }

  return {
    async check() {
      if (installedVersion === undefined) return NONE;
      if (running) return undefined;
      if (answeredAt !== undefined && now() - answeredAt < UPDATE_CHECK_INTERVAL_MS) return undefined;
      running = true;
      try {
        const versions = await fetchVersions();
        answeredAt = now();
        const notice = updateNotice(installedVersion, versions);
        if (notice.kind === "available" && (await dismissedVersion()) === notice.latestVersion) return NONE;
        return notice;
      } catch {
        return undefined;
      } finally {
        running = false;
      }
    },
    async dismiss(latestVersion) {
      try {
        await storage.setItem(DISMISSED_UPDATE_KEY, latestVersion);
      } catch {
        // The banner is hidden for now either way; it may come back at the next check.
      }
    },
  };
}
