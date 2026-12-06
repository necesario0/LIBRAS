import { MINUTE_MS, isAppVersion } from "@libras/shared";
import type { Clock } from "../clock.ts";
import type { Logger } from "../logger.ts";

/** GitHub Releases endpoint for the newest published Member app release. */
export const GITHUB_LATEST_RELEASE_URL = "https://api.github.com/repos/necesario0/LIBRAS/releases/latest";

const APK_ASSET_NAME = "libras.apk";
const FETCH_TIMEOUT_MS = 5_000;
const CACHE_TTL_MS = 10 * MINUTE_MS;
const RETRY_BACKOFF_MS = MINUTE_MS;

export interface LatestReleaseLookupOptions {
  clock: Clock;
  logger?: Logger;
  fetch?: typeof fetch;
}

/** Validates a GitHub Release payload and returns the MAJOR.MINOR.PATCH version if usable. */
function parseLatestReleaseVersion(body: unknown): string | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const record = body as { tag_name?: unknown; assets?: unknown };
  if (typeof record.tag_name !== "string" || !record.tag_name.startsWith("v")) return null;
  const version = record.tag_name.slice(1);
  if (!isAppVersion(version)) return null;
  if (!Array.isArray(record.assets)) return null;
  const hasApk = record.assets.some(
    (asset) => typeof asset === "object" && asset !== null && (asset as { name?: unknown }).name === APK_ASSET_NAME,
  );
  return hasApk ? version : null;
}

/**
 * Resolves the newest Member app version from the public GitHub Releases API.
 * Caches a valid release for 10 minutes, backs off for 1 minute on failure or
 * an unusable release while keeping the last good version, deduplicates
 * concurrent lookups, and never throws.
 */
export class LatestReleaseLookup {
  readonly #clock: Clock;
  readonly #logger: Logger | undefined;
  readonly #fetch: typeof fetch;
  #cachedVersion: string | null = null;
  #nextAttemptAt: number | undefined;
  #inFlight: Promise<string | null> | undefined;

  constructor({ clock, logger, fetch: fetchImpl = fetch }: LatestReleaseLookupOptions) {
    this.#clock = clock;
    this.#logger = logger;
    this.#fetch = fetchImpl;
  }

  async resolve(): Promise<string | null> {
    if (this.#inFlight) return this.#inFlight;
    const now = this.#clock.now().getTime();
    if (this.#nextAttemptAt !== undefined && now < this.#nextAttemptAt) {
      return this.#cachedVersion;
    }
    this.#inFlight = this.#refresh().finally(() => {
      this.#inFlight = undefined;
    });
    return this.#inFlight;
  }

  async #refresh(): Promise<string | null> {
    const version = await this.#fetchLatestVersion();
    const finishedAt = this.#clock.now().getTime();
    if (version !== null) {
      this.#cachedVersion = version;
      this.#nextAttemptAt = finishedAt + CACHE_TTL_MS;
    } else {
      this.#nextAttemptAt = finishedAt + RETRY_BACKOFF_MS;
    }
    return this.#cachedVersion;
  }

  async #fetchLatestVersion(): Promise<string | null> {
    try {
      const response = await this.#fetch(GITHUB_LATEST_RELEASE_URL, {
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": "libras-api",
        },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (response.status !== 200) {
        this.#logger?.error(`GitHub latest release lookup returned HTTP ${response.status}`);
        return null;
      }
      const body: unknown = await response.json();
      return parseLatestReleaseVersion(body);
    } catch (error) {
      this.#logger?.error("GitHub latest release lookup failed", error);
      return null;
    }
  }
}
