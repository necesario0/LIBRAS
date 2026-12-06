import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { DEFAULT_APP_DOWNLOAD_URL } from "@libras/shared";
import { loadConfig } from "../src/config.ts";
import { startTestApi } from "../src/testing/index.ts";
import type { TestApi } from "../src/testing/index.ts";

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

describe("loadConfig: Member app versions", () => {
  const local = { SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test", SUPABASE_SECRET_KEY: "sb_secret_test" };

  it("sets no version and the latest GitHub Release's APK by default", () => {
    assert.deepEqual(loadConfig(local).appVersion, { latestVersion: null, minSupportedVersion: null, downloadUrl: DEFAULT_APP_DOWNLOAD_URL });
  });

  it("reads the latest version, the oldest supported version and the download address", () => {
    const config = loadConfig({
      ...local,
      APP_LATEST_VERSION: "1.3.0",
      APP_MIN_SUPPORTED_VERSION: " 1.2.0 ",
      APP_DOWNLOAD_URL: "https://example.com/libras.apk",
    });

    assert.deepEqual(config.appVersion, { latestVersion: "1.3.0", minSupportedVersion: "1.2.0", downloadUrl: "https://example.com/libras.apk" });
  });

  it("treats an empty variable as unset", () => {
    const config = loadConfig({ ...local, APP_LATEST_VERSION: "", APP_MIN_SUPPORTED_VERSION: "", APP_DOWNLOAD_URL: "" });

    assert.deepEqual(config.appVersion, { latestVersion: null, minSupportedVersion: null, downloadUrl: DEFAULT_APP_DOWNLOAD_URL });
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
  });

  it("refuses a download address that is not https", () => {
    for (const bad of ["http://example.com/libras.apk", "example.com/libras.apk", "javascript:alert(1)"]) {
      assert.throws(() => loadConfig({ ...local, APP_DOWNLOAD_URL: bad }), /APP_DOWNLOAD_URL/);
    }
  });
});
