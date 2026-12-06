import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { DEFAULT_APP_DOWNLOAD_URL } from "@libras/shared";
import { GITHUB_LATEST_RELEASE_URL } from "../src/app-version/latest-release.ts";
import { loadConfig } from "../src/config.ts";
import { startTestApi } from "../src/testing/index.ts";
import type { TestApi } from "../src/testing/index.ts";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function releasePayload(tagName: unknown, assetNames: string[] = ["libras.apk"]): unknown {
  return {
    tag_name: tagName,
    assets: assetNames.map((name) => ({ name })),
  };
}

async function withGithubLookupApi(
  latestReleaseFetch: typeof fetch,
  run: (api: TestApi) => Promise<void>,
  overrides: { latestVersion?: string | null; minSupportedVersion?: string | null; latestVersionFromGithub?: boolean } = {},
): Promise<void> {
  const api = await startTestApi({
    appVersion: {
      latestVersion: overrides.latestVersion ?? null,
      minSupportedVersion: overrides.minSupportedVersion ?? null,
      downloadUrl: DEFAULT_APP_DOWNLOAD_URL,
      latestVersionFromGithub: overrides.latestVersionFromGithub ?? true,
    },
    latestReleaseFetch,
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
  it("reads the latest version from a good release with libras.apk and expected GitHub headers", async () => {
    const calls: Array<{ url: string; headers: Headers; hasSignal: boolean }> = [];
    const fetchMock: typeof fetch = async (input, init) => {
      calls.push({
        url: String(input),
        headers: new Headers(init?.headers),
        hasSignal: init?.signal instanceof AbortSignal,
      });
      return jsonResponse(releasePayload("v1.4.0", ["checksums.txt", "libras.apk"]));
    };

    await withGithubLookupApi(
      fetchMock,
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

    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.url, GITHUB_LATEST_RELEASE_URL);
    assert.equal(calls[0]?.headers.get("accept"), "application/vnd.github+json");
    assert.equal(calls[0]?.headers.get("user-agent"), "libras-api");
    assert.equal(calls[0]?.headers.get("authorization"), null);
    assert.equal(calls[0]?.hasSignal, true);
  });

  it("ignores a release whose tag_name is not vMAJOR.MINOR.PATCH", async () => {
    for (const badTag of ["1.4.0", "v1.4", "v1.4.0-rc.1", "v01.4.0", null, 140]) {
      await withGithubLookupApi(
        async () => jsonResponse(releasePayload(badTag)),
        async (api) => {
          const response = await fetch(`${api.baseUrl}/app/version`);
          assert.equal(response.status, 200);
          assert.deepEqual(await response.json(), {
            latestVersion: null,
            minSupportedVersion: null,
            downloadUrl: DEFAULT_APP_DOWNLOAD_URL,
          });
        },
      );
    }
  });

  it("ignores a release that does not attach libras.apk", async () => {
    await withGithubLookupApi(
      async () => jsonResponse(releasePayload("v1.4.0", ["source.tar.gz"])),
      async (api) => {
        const response = await fetch(`${api.baseUrl}/app/version`);
        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), {
          latestVersion: null,
          minSupportedVersion: null,
          downloadUrl: DEFAULT_APP_DOWNLOAD_URL,
        });
      },
    );
  });

  it("caches a good release for 10 minutes before refreshing", async () => {
    let calls = 0;
    const versions = ["v1.4.0", "v1.5.0"];
    const fetchMock: typeof fetch = async () => {
      const tag = versions[calls] ?? "v1.5.0";
      calls += 1;
      return jsonResponse(releasePayload(tag));
    };

    await withGithubLookupApi(fetchMock, async (api) => {
      const first = await (await fetch(`${api.baseUrl}/app/version`)).json();
      assert.equal(first.latestVersion, "1.4.0");
      assert.equal(calls, 1);

      api.clock.advance({ minutes: 9, seconds: 59 });
      const cached = await (await fetch(`${api.baseUrl}/app/version`)).json();
      assert.equal(cached.latestVersion, "1.4.0");
      assert.equal(calls, 1);

      api.clock.advance({ seconds: 1 });
      const refreshed = await (await fetch(`${api.baseUrl}/app/version`)).json();
      assert.equal(refreshed.latestVersion, "1.5.0");
      assert.equal(calls, 2);
    });
  });

  it("keeps the last good version on failure and waits 1 minute before retrying", async () => {
    let calls = 0;
    const fetchMock: typeof fetch = async () => {
      calls += 1;
      if (calls === 1) return jsonResponse(releasePayload("v1.4.0"));
      if (calls === 2) return new Response("rate limited", { status: 503 });
      if (calls === 3) throw new Error("network down");
      return jsonResponse(releasePayload("v1.5.0"));
    };

    await withGithubLookupApi(fetchMock, async (api) => {
      const initial = await (await fetch(`${api.baseUrl}/app/version`)).json();
      assert.equal(initial.latestVersion, "1.4.0");
      assert.equal(calls, 1);

      api.clock.advance({ minutes: 10 });
      const afterHttpError = await (await fetch(`${api.baseUrl}/app/version`)).json();
      assert.equal(afterHttpError.latestVersion, "1.4.0");
      assert.equal(calls, 2);

      api.clock.advance({ seconds: 59 });
      const duringBackoff = await (await fetch(`${api.baseUrl}/app/version`)).json();
      assert.equal(duringBackoff.latestVersion, "1.4.0");
      assert.equal(calls, 2);

      api.clock.advance({ seconds: 1 });
      const afterNetworkError = await (await fetch(`${api.baseUrl}/app/version`)).json();
      assert.equal(afterNetworkError.latestVersion, "1.4.0");
      assert.equal(calls, 3);

      api.clock.advance({ minutes: 1 });
      const recovered = await (await fetch(`${api.baseUrl}/app/version`)).json();
      assert.equal(recovered.latestVersion, "1.5.0");
      assert.equal(calls, 4);
    });
  });

  it("keeps the last good version when a newer release is ignored and waits 1 minute before retrying", async () => {
    let calls = 0;
    const fetchMock: typeof fetch = async () => {
      calls += 1;
      if (calls === 1) return jsonResponse(releasePayload("v1.4.0"));
      if (calls === 2) return jsonResponse(releasePayload("v1.5.0", ["checksums.txt"]));
      return jsonResponse(releasePayload("v1.5.1"));
    };

    await withGithubLookupApi(fetchMock, async (api) => {
      assert.equal((await (await fetch(`${api.baseUrl}/app/version`)).json()).latestVersion, "1.4.0");
      assert.equal(calls, 1);

      api.clock.advance({ minutes: 10 });
      assert.equal((await (await fetch(`${api.baseUrl}/app/version`)).json()).latestVersion, "1.4.0");
      assert.equal(calls, 2);

      api.clock.advance({ seconds: 59 });
      assert.equal((await (await fetch(`${api.baseUrl}/app/version`)).json()).latestVersion, "1.4.0");
      assert.equal(calls, 2);

      api.clock.advance({ seconds: 1 });
      assert.equal((await (await fetch(`${api.baseUrl}/app/version`)).json()).latestVersion, "1.5.1");
      assert.equal(calls, 3);
    });
  });

  it("returns null on failure or invalid JSON when nothing is cached, then retries after 1 minute", async () => {
    let calls = 0;
    const fetchMock: typeof fetch = async () => {
      calls += 1;
      if (calls === 1) return new Response("not json", { status: 200 });
      return jsonResponse(releasePayload("v1.4.0"));
    };

    await withGithubLookupApi(fetchMock, async (api) => {
      const first = await (await fetch(`${api.baseUrl}/app/version`)).json();
      assert.equal(first.latestVersion, null);
      assert.equal(calls, 1);

      api.clock.advance({ seconds: 59 });
      const stillNull = await (await fetch(`${api.baseUrl}/app/version`)).json();
      assert.equal(stillNull.latestVersion, null);
      assert.equal(calls, 1);

      api.clock.advance({ seconds: 1 });
      const recovered = await (await fetch(`${api.baseUrl}/app/version`)).json();
      assert.equal(recovered.latestVersion, "1.4.0");
      assert.equal(calls, 2);
    });
  });

  it("prefers APP_LATEST_VERSION over GitHub lookup and does not call GitHub", async () => {
    let calls = 0;
    const fetchMock: typeof fetch = async () => {
      calls += 1;
      return jsonResponse(releasePayload("v9.9.9"));
    };

    await withGithubLookupApi(
      fetchMock,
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
    assert.equal(calls, 0);
  });

  it("returns null without calling GitHub when APP_LATEST_VERSION_FROM_GITHUB is off", async () => {
    let calls = 0;
    const fetchMock: typeof fetch = async () => {
      calls += 1;
      return jsonResponse(releasePayload("v1.4.0"));
    };

    await withGithubLookupApi(
      fetchMock,
      async (api) => {
        const response = await fetch(`${api.baseUrl}/app/version`);
        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), {
          latestVersion: null,
          minSupportedVersion: null,
          downloadUrl: DEFAULT_APP_DOWNLOAD_URL,
        });
      },
      { latestVersionFromGithub: false },
    );
    assert.equal(calls, 0);
  });

  it("shares one in-flight lookup across concurrent requests", async () => {
    let calls = 0;
    let releaseFetch!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseFetch = resolve;
    });
    const fetchMock: typeof fetch = async () => {
      calls += 1;
      await gate;
      return jsonResponse(releasePayload("v1.4.0"));
    };

    await withGithubLookupApi(fetchMock, async (api) => {
      const pending = [
        fetch(`${api.baseUrl}/app/version`),
        fetch(`${api.baseUrl}/app/version`),
        fetch(`${api.baseUrl}/app/version`),
      ];
      // Yield a tick so all HTTP requests reach the route handler while fetch is blocked.
      await new Promise((resolve) => setTimeout(resolve, 25));
      assert.equal(calls, 1);

      releaseFetch();
      const responses = await Promise.all(pending);
      for (const response of responses) {
        assert.equal(response.status, 200);
        const body = await response.json();
        assert.equal(body.latestVersion, "1.4.0");
      }
      assert.equal(calls, 1);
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
