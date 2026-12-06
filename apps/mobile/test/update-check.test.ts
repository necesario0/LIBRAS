import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_APP_DOWNLOAD_URL, MINUTE_MS } from "@libras/shared";
import type { AppVersionResponse } from "@libras/shared";
import { ApiError, NETWORK_ERROR_CODE, createApiClient } from "../src/api/client";
import { DISMISSED_UPDATE_KEY, UPDATE_CHECK_INTERVAL_MS, createUpdateChecker } from "../src/update/updateCheck";
import type { UpdateStorage } from "../src/update/updateCheck";
import { memoryStorage } from "./memory-storage";

const versions = (latestVersion: string | null, minSupportedVersion: string | null): AppVersionResponse => ({
  latestVersion,
  minSupportedVersion,
  downloadUrl: DEFAULT_APP_DOWNLOAD_URL,
});

/** A checker whose API answers with `answer` (or throws it), on a clock the test moves. */
function setup(installedVersion: string | undefined, answer: AppVersionResponse | Error, storage: UpdateStorage = memoryStorage()) {
  const clock = { now: 1_000_000 };
  const state = { answer, calls: 0 };
  const checker = createUpdateChecker({
    installedVersion,
    fetchVersions: async () => {
      state.calls++;
      if (state.answer instanceof Error) throw state.answer;
      return state.answer;
    },
    storage,
    now: () => clock.now,
  });
  return { checker, clock, state, storage };
}

const offline = () => new ApiError(0, NETWORK_ERROR_CODE, "Cannot reach the library service.");

describe("the update check", () => {
  it("blocks an app older than the oldest supported version", async () => {
    const { checker } = setup("1.1.0", versions("1.3.0", "1.2.0"));

    assert.deepEqual(await checker.check(), { kind: "required", downloadUrl: DEFAULT_APP_DOWNLOAD_URL });
  });

  it("offers an update to an app that is supported but behind the latest version", async () => {
    const { checker } = setup("1.2.0", versions("1.3.0", "1.2.0"));

    assert.deepEqual(await checker.check(), { kind: "available", latestVersion: "1.3.0", downloadUrl: DEFAULT_APP_DOWNLOAD_URL });
  });

  it("compares versions as numbers", async () => {
    assert.equal((await setup("1.9.0", versions("1.10.0", null)).checker.check())?.kind, "available");
    assert.equal((await setup("1.10.0", versions("1.9.0", "1.9.0")).checker.check())?.kind, "none");
  });

  it("shows nothing to an app at the latest version", async () => {
    assert.deepEqual(await setup("1.3.0", versions("1.3.0", "1.2.0")).checker.check(), { kind: "none" });
  });

  it("never asks the API from a build without a version of its own", async () => {
    const { checker, state } = setup(undefined, versions("1.3.0", "1.2.0"));

    assert.deepEqual(await checker.check(), { kind: "none" });
    assert.equal(state.calls, 0);
  });

  it("fails open: no connection or a timeout changes nothing and is tried again on the next check", async () => {
    const { checker, state } = setup("1.1.0", offline());

    assert.equal(await checker.check(), undefined);
    state.answer = new Error("The operation was aborted due to timeout");
    assert.equal(await checker.check(), undefined);
    state.answer = versions("1.3.0", "1.2.0");
    assert.equal((await checker.check())?.kind, "required");
    assert.equal(state.calls, 3);
  });

  it("asks again only once the interval has passed since the last answer", async () => {
    const { checker, clock, state } = setup("1.2.0", versions("1.2.0", null));

    assert.equal((await checker.check())?.kind, "none");
    state.answer = versions("1.3.0", "1.3.0");
    clock.now += UPDATE_CHECK_INTERVAL_MS - 1;
    assert.equal(await checker.check(), undefined);
    assert.equal(state.calls, 1);

    clock.now += 1;
    assert.equal((await checker.check())?.kind, "required");
    assert.equal(state.calls, 2);
    assert.ok(UPDATE_CHECK_INTERVAL_MS <= 30 * MINUTE_MS, "the throttle stays light");
  });

  it("does not start a second check while one is running", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let calls = 0;
    const checker = createUpdateChecker({
      installedVersion: "1.2.0",
      fetchVersions: async () => {
        calls++;
        await gate;
        return versions("1.3.0", null);
      },
      storage: memoryStorage(),
      now: () => 0,
    });

    const first = checker.check();
    assert.equal(await checker.check(), undefined);
    release();
    assert.equal((await first)?.kind, "available");
    assert.equal(calls, 1);
  });
});

describe("dismissing the update banner", () => {
  it("hides the banner for that latest version, after a restart too", async () => {
    const storage = memoryStorage();
    await setup("1.2.0", versions("1.3.0", null), storage).checker.dismiss("1.3.0");

    assert.equal(storage.entries.get(DISMISSED_UPDATE_KEY), "1.3.0");
    assert.deepEqual(await setup("1.2.0", versions("1.3.0", null), storage).checker.check(), { kind: "none" });
  });

  it("shows the banner again for a newer release", async () => {
    const storage = memoryStorage();
    await storage.setItem(DISMISSED_UPDATE_KEY, "1.3.0");

    assert.equal((await setup("1.2.0", versions("1.4.0", null), storage).checker.check())?.kind, "available");
  });

  it("never hides the screen that requires an update", async () => {
    const storage = memoryStorage();
    await storage.setItem(DISMISSED_UPDATE_KEY, "1.3.0");

    assert.equal((await setup("1.1.0", versions("1.3.0", "1.2.0"), storage).checker.check())?.kind, "required");
  });

  it("still shows the banner when the phone's storage cannot be read, and dismissing does not throw when it cannot be written", async () => {
    const broken: UpdateStorage = {
      getItem: () => Promise.reject(new Error("storage unavailable")),
      setItem: () => Promise.reject(new Error("storage unavailable")),
    };
    const { checker } = setup("1.2.0", versions("1.3.0", null), broken);

    assert.equal((await checker.check())?.kind, "available");
    await checker.dismiss("1.3.0");
  });
});

describe("GET /app/version from the app", () => {
  const answering = (body: unknown, status = 200) =>
    createApiClient({ baseUrl: "https://api.test", fetch: async () => new Response(JSON.stringify(body), { status }) });

  it("reads the API's answer", async () => {
    const body = versions("1.3.0", "1.2.0");
    assert.deepEqual(await answering(body).getAppVersion(), body);
  });

  it("refuses an answer it does not understand, so the check fails open", async () => {
    await assert.rejects(answering({ latestVersion: "1.3", minSupportedVersion: null, downloadUrl: DEFAULT_APP_DOWNLOAD_URL }).getAppVersion(), ApiError);
    await assert.rejects(answering({ latestVersion: "1.3.0", minSupportedVersion: null, downloadUrl: "http://evil.test/x.apk" }).getAppVersion(), ApiError);
  });

  it("an API from before GET /app/version existed is a failure, so the check fails open", async () => {
    await assert.rejects(answering({ error: { code: "not_found", message: "Not found." } }, 404).getAppVersion(), ApiError);
  });
});
