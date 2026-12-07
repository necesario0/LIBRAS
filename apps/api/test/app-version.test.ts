import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { DEFAULT_APP_DOWNLOAD_URL } from "@libras/shared";
import { LATEST_APK_DOWNLOAD_URL } from "../src/app-version/latest-release.ts";
import { loadConfig } from "../src/config.ts";
import type { Logger } from "../src/logger.ts";
import { startTestApi } from "../src/testing/index.ts";
import type { TestApi } from "../src/testing/index.ts";

const RELEASE_DOWNLOAD_PREFIX = "https://github.com/necesario0/LIBRAS/releases/download/";

/** What the fake GitHub serves as the latest release: a tag and its assets, or a raw answer or error for the first hop. */
type LatestRelease = { tag: string; assets?: string[]; relative?: boolean } | Response | Error;

interface FakeGithub {
  fetch: typeof fetch;
  /** Requests for the latest-download link, one per lookup. */
  lookups: () => number;
  requests: Array<{ url: string; method: string; redirect: RequestRedirect | undefined; headers: Headers; hasSignal: boolean }>;
}

/**
 * Stands in for github.com: the latest-download link redirects to the newest
 * release's download link, which redirects to the asset host when the release
 * has that asset and answers 404 when it does not.
 */
function fakeGithub(latest: (lookup: number) => LatestRelease | Promise<LatestRelease>): FakeGithub {
  const releases = new Map<string, string[]>();
  const requests: FakeGithub["requests"] = [];
  let lookups = 0;
  const fetchMock: typeof fetch = async (input, init) => {
    const url = String(input);
    requests.push({
      url,
      method: init?.method ?? "GET",
      redirect: init?.redirect,
      headers: new Headers(init?.headers),
      hasSignal: init?.signal instanceof AbortSignal,
    });
    if (url === LATEST_APK_DOWNLOAD_URL) {
      lookups += 1;
      const release = await latest(lookups);
      if (release instanceof Error) throw release;
      if (release instanceof Response) return release;
      releases.set(release.tag, release.assets ?? ["libras.apk"]);
      const location = `${RELEASE_DOWNLOAD_PREFIX}${release.tag}/libras.apk`;
      return redirectTo(release.relative === true ? new URL(location).pathname : location);
    }
    const match = /^https:\/\/github\.com\/necesario0\/LIBRAS\/releases\/download\/([^/]+)\/([^/]+)$/.exec(url);
    if (match && releases.get(match[1] ?? "")?.includes(match[2] ?? "")) {
      return redirectTo("https://release-assets.githubusercontent.com/github-production-release-asset/1/asset");
    }
    return new Response("Not Found", { status: 404 });
  };
  return { fetch: fetchMock, lookups: () => lookups, requests };
}

function redirectTo(location: string): Response {
  return new Response(null, { status: 302, headers: { location } });
}

async function withGithubLookupApi(
  latestReleaseFetch: typeof fetch,
  run: (api: TestApi) => Promise<void>,
  overrides: { latestVersion?: string | null; minSupportedVersion?: string | null; latestVersionFromGithub?: boolean } = {},
  logger?: Pick<Logger, "error">,
): Promise<void> {
  const api = await startTestApi({
    appVersion: {
      latestVersion: overrides.latestVersion ?? null,
      minSupportedVersion: overrides.minSupportedVersion ?? null,
      downloadUrl: DEFAULT_APP_DOWNLOAD_URL,
      latestVersionFromGithub: overrides.latestVersionFromGithub ?? true,
    },
    latestReleaseFetch,
    ...(logger ? { logger: { info: () => {}, error: logger.error } } : {}),
  });
  try {
    await run(api);
  } finally {
    await api.close();
  }
}

describe("GET /app/version", () => {
  let api: TestApi;
  before(async () => {
    api = await startTestApi({
      appVersion: { latestVersion: "1.3.0", minSupportedVersion: "1.2.0", downloadUrl: "https://example.com/libras.apk" },
    });
  });
  after(() => api.close());

  it("answers anyone, with no sign-in, with the versions the library supports and the download address", async () => {
    const response = await fetch(`${api.baseUrl}/app/version`);

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      latestVersion: "1.3.0",
      minSupportedVersion: "1.2.0",
      downloadUrl: "https://example.com/libras.apk",
    });
  });

  it("is not cached, so a phone sees a new release as soon as the API is told of it", async () => {
    const response = await fetch(`${api.baseUrl}/app/version`);

    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
  });
});

describe("GET /app/version before the deployment sets any version", () => {
  let api: TestApi;
  before(async () => {
    api = await startTestApi();
  });
  after(() => api.close());

  it("tells no app to update and points at the latest GitHub Release's APK", async () => {
    const response = await fetch(`${api.baseUrl}/app/version`);

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { latestVersion: null, minSupportedVersion: null, downloadUrl: DEFAULT_APP_DOWNLOAD_URL });
    assert.equal(DEFAULT_APP_DOWNLOAD_URL, "https://github.com/necesario0/LIBRAS/releases/latest/download/libras.apk");
  });
});

describe("GET /app/version from GitHub Releases", () => {
  const NO_VERSION = { latestVersion: null, minSupportedVersion: null, downloadUrl: DEFAULT_APP_DOWNLOAD_URL };

  async function latestVersion(api: TestApi): Promise<unknown> {
    const response = await fetch(`${api.baseUrl}/app/version`);
    assert.equal(response.status, 200);
    return ((await response.json()) as { latestVersion: unknown }).latestVersion;
  }

  it("reads the version from where the latest-download link redirects, without the rate-limited GitHub API", async () => {
    const github = fakeGithub(() => ({ tag: "v1.4.0", assets: ["checksums.txt", "libras.apk"] }));

    await withGithubLookupApi(
      github.fetch,
      async (api) => {
        const response = await fetch(`${api.baseUrl}/app/version`);
        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), {
          latestVersion: "1.4.0",
          minSupportedVersion: "1.2.0",
          downloadUrl: DEFAULT_APP_DOWNLOAD_URL,
        });
      },
      { minSupportedVersion: "1.2.0" },
    );

    assert.deepEqual(
      github.requests.map(({ url }) => url),
      [LATEST_APK_DOWNLOAD_URL, "https://github.com/necesario0/LIBRAS/releases/download/v1.4.0/libras.apk"],
    );
    for (const request of github.requests) {
      assert.ok(!request.url.startsWith("https://api.github.com/"));
      assert.equal(request.method, "HEAD");
      assert.equal(request.redirect, "manual");
      assert.equal(request.headers.get("user-agent"), "libras-api");
      assert.equal(request.headers.get("authorization"), null);
      assert.equal(request.hasSignal, true);
    }
  });

  it("ignores a release whose tag is not vMAJOR.MINOR.PATCH", async () => {
    for (const badTag of ["1.4.0", "v1.4", "v1.4.0-rc.1", "v01.4.0", "latest"]) {
      const github = fakeGithub(() => ({ tag: badTag }));
      await withGithubLookupApi(github.fetch, async (api) => {
        const response = await fetch(`${api.baseUrl}/app/version`);
        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), NO_VERSION);
      });
    }
  });

  it("ignores a redirect that does not lead to this repository's libras.apk", async () => {
    const elsewhere = [
      "https://github.com/someone-else/LIBRAS/releases/download/v1.4.0/libras.apk",
      "https://github.com/necesario0/LIBRAS/releases/download/v1.4.0/other.apk",
      "https://example.com/necesario0/LIBRAS/releases/download/v1.4.0/libras.apk",
      "/necesario0/LIBRAS/releases/download/v1.4.0/libras.apk/extra",
      "not a url",
    ];
    for (const location of elsewhere) {
      const github = fakeGithub(() => redirectTo(location));
      await withGithubLookupApi(github.fetch, async (api) => {
        assert.equal(await latestVersion(api), null, location);
      });
    }
    const noLocation = fakeGithub(() => new Response(null, { status: 302 }));
    await withGithubLookupApi(noLocation.fetch, async (api) => {
      assert.equal(await latestVersion(api), null);
    });
  });

  it("accepts a relative redirect to this repository's release", async () => {
    const github = fakeGithub(() => ({ tag: "v1.4.0", relative: true }));
    await withGithubLookupApi(github.fetch, async (api) => {
      assert.equal(await latestVersion(api), "1.4.0");
    });
  });

  it("ignores a release that does not attach libras.apk", async () => {
    const github = fakeGithub(() => ({ tag: "v1.4.0", assets: ["source.tar.gz"] }));
    await withGithubLookupApi(github.fetch, async (api) => {
      const response = await fetch(`${api.baseUrl}/app/version`);
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), NO_VERSION);
    });
  });

  it("logs the HTTP status and the link when GitHub does not redirect", async () => {
    const github = fakeGithub(() => new Response("Too Many Requests", { status: 429, headers: { "retry-after": "60" } }));
    const logged: string[] = [];
    await withGithubLookupApi(
      github.fetch,
      async (api) => {
        assert.equal(await latestVersion(api), null);
      },
      {},
      { error: (message) => logged.push(String(message)) },
    );
    const githubLines = logged.filter((line) => line.includes("GitHub"));
    assert.equal(githubLines.length, 1);
    logged.splice(0, logged.length, ...githubLines);
    assert.match(logged[0] ?? "", /HTTP 429/);
    assert.match(logged[0] ?? "", /releases\/latest\/download\/libras\.apk/);
    assert.match(logged[0] ?? "", /retry-after 60/);
  });

  it("caches a good release for 10 minutes before refreshing", async () => {
    const github = fakeGithub((lookup) => ({ tag: lookup === 1 ? "v1.4.0" : "v1.5.0" }));

    await withGithubLookupApi(github.fetch, async (api) => {
      assert.equal(await latestVersion(api), "1.4.0");
      assert.equal(github.lookups(), 1);

      api.clock.advance({ minutes: 9, seconds: 59 });
      assert.equal(await latestVersion(api), "1.4.0");
      assert.equal(github.lookups(), 1);

      api.clock.advance({ seconds: 1 });
      assert.equal(await latestVersion(api), "1.5.0");
      assert.equal(github.lookups(), 2);
    });
  });

  it("keeps the last good version on failure and waits 1 minute before retrying", async () => {
    const github = fakeGithub((lookup) => {
      if (lookup === 1) return { tag: "v1.4.0" };
      if (lookup === 2) return new Response("unavailable", { status: 503 });
      if (lookup === 3) return new Error("network down");
      return { tag: "v1.5.0" };
    });

    await withGithubLookupApi(github.fetch, async (api) => {
      assert.equal(await latestVersion(api), "1.4.0");
      assert.equal(github.lookups(), 1);

      api.clock.advance({ minutes: 10 });
      assert.equal(await latestVersion(api), "1.4.0");
      assert.equal(github.lookups(), 2);

      api.clock.advance({ seconds: 59 });
      assert.equal(await latestVersion(api), "1.4.0");
      assert.equal(github.lookups(), 2);

      api.clock.advance({ seconds: 1 });
      assert.equal(await latestVersion(api), "1.4.0");
      assert.equal(github.lookups(), 3);

      api.clock.advance({ minutes: 1 });
      assert.equal(await latestVersion(api), "1.5.0");
      assert.equal(github.lookups(), 4);
    });
  });

  it("keeps the last good version when a newer release is ignored and waits 1 minute before retrying", async () => {
    const github = fakeGithub((lookup) => {
      if (lookup === 1) return { tag: "v1.4.0" };
      if (lookup === 2) return { tag: "v1.5.0", assets: ["checksums.txt"] };
      return { tag: "v1.5.1" };
    });

    await withGithubLookupApi(github.fetch, async (api) => {
      assert.equal(await latestVersion(api), "1.4.0");
      assert.equal(github.lookups(), 1);

      api.clock.advance({ minutes: 10 });
      assert.equal(await latestVersion(api), "1.4.0");
      assert.equal(github.lookups(), 2);

      api.clock.advance({ seconds: 59 });
      assert.equal(await latestVersion(api), "1.4.0");
      assert.equal(github.lookups(), 2);

      api.clock.advance({ seconds: 1 });
      assert.equal(await latestVersion(api), "1.5.1");
      assert.equal(github.lookups(), 3);
    });
  });

  it("returns null on failure when nothing is cached, then retries after 1 minute", async () => {
    const github = fakeGithub((lookup) => (lookup === 1 ? new Response("ok", { status: 200 }) : { tag: "v1.4.0" }));

    await withGithubLookupApi(github.fetch, async (api) => {
      assert.equal(await latestVersion(api), null);
      assert.equal(github.lookups(), 1);

      api.clock.advance({ seconds: 59 });
      assert.equal(await latestVersion(api), null);
      assert.equal(github.lookups(), 1);

      api.clock.advance({ seconds: 1 });
      assert.equal(await latestVersion(api), "1.4.0");
      assert.equal(github.lookups(), 2);
    });
  });

  it("prefers APP_LATEST_VERSION over GitHub lookup and does not call GitHub", async () => {
    const github = fakeGithub(() => ({ tag: "v9.9.9" }));

    await withGithubLookupApi(
      github.fetch,
      async (api) => {
        const response = await fetch(`${api.baseUrl}/app/version`);
        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), {
          latestVersion: "1.3.0",
          minSupportedVersion: null,
          downloadUrl: DEFAULT_APP_DOWNLOAD_URL,
        });
      },
      { latestVersion: "1.3.0", latestVersionFromGithub: true },
    );
    assert.equal(github.requests.length, 0);
  });

  it("returns null without calling GitHub when APP_LATEST_VERSION_FROM_GITHUB is off", async () => {
    const github = fakeGithub(() => ({ tag: "v1.4.0" }));

    await withGithubLookupApi(
      github.fetch,
      async (api) => {
        const response = await fetch(`${api.baseUrl}/app/version`);
        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), NO_VERSION);
      },
      { latestVersionFromGithub: false },
    );
    assert.equal(github.requests.length, 0);
  });

  it("shares one in-flight lookup across concurrent requests", async () => {
    let releaseFetch!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseFetch = resolve;
    });
    const github = fakeGithub(async () => {
      await gate;
      return { tag: "v1.4.0" };
    });

    await withGithubLookupApi(github.fetch, async (api) => {
      const pending = [
        fetch(`${api.baseUrl}/app/version`),
        fetch(`${api.baseUrl}/app/version`),
        fetch(`${api.baseUrl}/app/version`),
      ];
      // Yield a tick so all HTTP requests reach the route handler while fetch is blocked.
      await new Promise((resolve) => setTimeout(resolve, 25));
      assert.equal(github.lookups(), 1);

      releaseFetch();
      const responses = await Promise.all(pending);
      for (const response of responses) {
        assert.equal(response.status, 200);
        const body = await response.json();
        assert.equal(body.latestVersion, "1.4.0");
      }
      assert.equal(github.lookups(), 1);
    });
  });
});

describe("loadConfig: Member app versions", () => {
  const local = { SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test", SUPABASE_SECRET_KEY: "sb_secret_test" };

  it("sets no version, enables GitHub Releases lookup, and points at the latest GitHub Release's APK by default", () => {
    assert.deepEqual(loadConfig(local).appVersion, {
      latestVersion: null,
      minSupportedVersion: null,
      downloadUrl: DEFAULT_APP_DOWNLOAD_URL,
      latestVersionFromGithub: true,
    });
  });

  it("reads the latest version, the oldest supported version and the download address", () => {
    const config = loadConfig({
      ...local,
      APP_LATEST_VERSION: "1.3.0",
      APP_MIN_SUPPORTED_VERSION: " 1.2.0 ",
      APP_DOWNLOAD_URL: "https://example.com/libras.apk",
    });

    assert.deepEqual(config.appVersion, {
      latestVersion: "1.3.0",
      minSupportedVersion: "1.2.0",
      downloadUrl: "https://example.com/libras.apk",
      latestVersionFromGithub: true,
    });
  });

  it("treats an empty variable as unset", () => {
    const config = loadConfig({
      ...local,
      APP_LATEST_VERSION: "",
      APP_MIN_SUPPORTED_VERSION: "",
      APP_DOWNLOAD_URL: "",
      APP_LATEST_VERSION_FROM_GITHUB: "",
    });

    assert.deepEqual(config.appVersion, {
      latestVersion: null,
      minSupportedVersion: null,
      downloadUrl: DEFAULT_APP_DOWNLOAD_URL,
      latestVersionFromGithub: true,
    });
  });

  it("reads APP_LATEST_VERSION_FROM_GITHUB as on or off and refuses unknown values", () => {
    assert.equal(loadConfig({ ...local, APP_LATEST_VERSION_FROM_GITHUB: "on" }).appVersion.latestVersionFromGithub, true);
    assert.equal(loadConfig({ ...local, APP_LATEST_VERSION_FROM_GITHUB: " on " }).appVersion.latestVersionFromGithub, true);
    assert.equal(loadConfig({ ...local, APP_LATEST_VERSION_FROM_GITHUB: "off" }).appVersion.latestVersionFromGithub, false);
    assert.equal(loadConfig({ ...local, APP_LATEST_VERSION_FROM_GITHUB: " off " }).appVersion.latestVersionFromGithub, false);
    assert.equal(loadConfig({ ...local, APP_LATEST_VERSION_FROM_GITHUB: "   " }).appVersion.latestVersionFromGithub, true);

    for (const bad of ["true", "false", "1", "0", "yes", "ON", "OFF"]) {
      assert.throws(() => loadConfig({ ...local, APP_LATEST_VERSION_FROM_GITHUB: bad }), /APP_LATEST_VERSION_FROM_GITHUB/);
    }
  });

  it("refuses a version that is not MAJOR.MINOR.PATCH", () => {
    for (const bad of ["v1.2.0", "1.2", "1.2.0-rc.1", "latest"]) {
      assert.throws(() => loadConfig({ ...local, APP_LATEST_VERSION: bad }), /APP_LATEST_VERSION/);
      assert.throws(() => loadConfig({ ...local, APP_MIN_SUPPORTED_VERSION: bad }), /APP_MIN_SUPPORTED_VERSION/);
    }
  });

  it("refuses an oldest supported version newer than the latest one, comparing numbers", () => {
    assert.throws(() => loadConfig({ ...local, APP_LATEST_VERSION: "1.9.0", APP_MIN_SUPPORTED_VERSION: "1.10.0" }), /APP_MIN_SUPPORTED_VERSION/);
    assert.equal(loadConfig({ ...local, APP_LATEST_VERSION: "1.10.0", APP_MIN_SUPPORTED_VERSION: "1.9.0" }).appVersion.minSupportedVersion, "1.9.0");
    assert.equal(loadConfig({ ...local, APP_MIN_SUPPORTED_VERSION: "1.2.0" }).appVersion.minSupportedVersion, "1.2.0");
  });

  it("refuses a download address that is not https", () => {
    for (const bad of ["http://example.com/libras.apk", "example.com/libras.apk", "javascript:alert(1)"]) {
      assert.throws(() => loadConfig({ ...local, APP_DOWNLOAD_URL: bad }), /APP_DOWNLOAD_URL/);
    }
  });
});
