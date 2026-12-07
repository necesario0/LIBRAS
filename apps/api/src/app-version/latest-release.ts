import { MINUTE_MS, isAppVersion } from "@libras/shared";
import type { Clock } from "../clock.ts";
import type { Logger } from "../logger.ts";

/**
 * Always serves the newest release's APK. GitHub answers it with a redirect to
 * `releases/download/vX.Y.Z/libras.apk`, so the redirect names the latest version.
 * It is an ordinary github.com link, not the REST API, so it is not held to the
 * API's 60 requests an hour per address that Render's shared addresses run out of.
 */
export const LATEST_APK_DOWNLOAD_URL = "https://github.com/necesario0/LIBRAS/releases/latest/download/libras.apk";

const RELEASE_APK_PATH = /^\/necesario0\/LIBRAS\/releases\/download\/v([^/]+)\/libras\.apk$/;
const FETCH_TIMEOUT_MS = 5_000;
const CACHE_TTL_MS = 10 * MINUTE_MS;
const RETRY_BACKOFF_MS = MINUTE_MS;

export interface LatestReleaseLookupOptions {
  clock: Clock;
  logger?: Logger;
  fetch?: typeof fetch;
}

/** Returns the release's APK link and version if `location` is this repository's `vMAJOR.MINOR.PATCH/libras.apk`. */
function parseReleaseApkLocation(location: string | null): { url: string; version: string } | null {
  if (location === null) return null;
  let url: URL;
  try {
    url = new URL(location, LATEST_APK_DOWNLOAD_URL);
  } catch {
    return null;
  }
  if (url.origin !== "https://github.com") return null;
  const version = RELEASE_APK_PATH.exec(url.pathname)?.[1];
  if (version === undefined || !isAppVersion(version)) return null;
  return { url: url.href, version };
}

function isRedirect(status: number): boolean {
  return status >= 300 && status < 400;
}

/**
 * Resolves the newest Member app version from GitHub Releases' latest-download redirect.
 * Caches a valid release for 10 minutes. On failure or an unusable release (a
 * tag that is not vMAJOR.MINOR.PATCH, or no libras.apk) it keeps the last good
 * version and retries after 1 minute. It deduplicates concurrent lookups and
 * never throws.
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
      const latest = await this.#head(LATEST_APK_DOWNLOAD_URL);
      if (!isRedirect(latest.status)) {
        this.#logHttpFailure(LATEST_APK_DOWNLOAD_URL, latest);
        return null;
      }
      const location = latest.headers.get("location");
      const release = parseReleaseApkLocation(location);
      if (release === null) {
        this.#logger?.error(`GitHub latest release lookup: ${LATEST_APK_DOWNLOAD_URL} redirected to an unexpected address: ${location ?? "(none)"}`);
        return null;
      }
      // GitHub redirects to the newest release whether or not it has the asset, so check it is there.
      const asset = await this.#head(release.url);
      if (asset.status !== 200 && !isRedirect(asset.status)) {
        this.#logHttpFailure(release.url, asset);
        return null;
      }
      return release.version;
    } catch (error) {
      this.#logger?.error("GitHub latest release lookup failed", error);
      return null;
    }
  }

  /** A HEAD request that does not follow redirects, so no APK is downloaded. */
  #head(url: string): Promise<Response> {
    return this.#fetch(url, {
      method: "HEAD",
      redirect: "manual",
      headers: { "User-Agent": "libras-api" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  }

  #logHttpFailure(url: string, response: Response): void {
    const retryAfter = response.headers.get("retry-after");
    this.#logger?.error(
      `GitHub latest release lookup got HTTP ${response.status} from ${url}${retryAfter === null ? "" : ` (retry-after ${retryAfter})`}`,
    );
  }
}
