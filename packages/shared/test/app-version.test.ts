import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_APP_DOWNLOAD_URL, appVersionResponseSchema, compareAppVersions, isAppVersion, updateNotice } from "../src/index.ts";
import type { AppVersionResponse } from "../src/index.ts";

describe("comparing app versions", () => {
  it("compares each number as a number, not as text", () => {
    assert.ok(compareAppVersions("1.10.0", "1.9.0") > 0);
    assert.ok(compareAppVersions("1.2.10", "1.2.9") > 0);
    assert.ok(compareAppVersions("2.0.0", "10.0.0") < 0);
  });

  it("orders by major, then minor, then patch", () => {
    assert.ok(compareAppVersions("1.2.1", "1.2.0") > 0);
    assert.ok(compareAppVersions("1.3.0", "1.2.9") > 0);
    assert.ok(compareAppVersions("2.0.0", "1.99.99") > 0);
    assert.ok(compareAppVersions("0.1.0", "1.0.0") < 0);
  });

  it("finds the same version equal", () => {
    assert.equal(compareAppVersions("1.2.1", "1.2.1"), 0);
  });

  it("accepts only MAJOR.MINOR.PATCH", () => {
    for (const good of ["0.1.0", "1.2.1", "10.20.30"]) assert.ok(isAppVersion(good), good);
    for (const bad of ["", "1.2", "1.2.3.4", "v1.2.3", "1.2.3-rc.1", "01.2.3", "1.2.x", " 1.2.3"]) assert.ok(!isAppVersion(bad), bad);
    assert.throws(() => compareAppVersions("1.2", "1.2.0"), /MAJOR\.MINOR\.PATCH/);
  });
});

describe("the update notice", () => {
  const answer = (latestVersion: string | null, minSupportedVersion: string | null): AppVersionResponse => ({
    latestVersion,
    minSupportedVersion,
    downloadUrl: DEFAULT_APP_DOWNLOAD_URL,
  });

  it("requires an update when the app is older than the oldest supported version", () => {
    assert.deepEqual(updateNotice("1.1.9", answer("1.3.0", "1.2.0")), { kind: "required", downloadUrl: DEFAULT_APP_DOWNLOAD_URL });
  });

  it("offers an update when the app is supported but older than the latest version", () => {
    assert.deepEqual(updateNotice("1.2.0", answer("1.3.0", "1.2.0")), {
      kind: "available",
      latestVersion: "1.3.0",
      downloadUrl: DEFAULT_APP_DOWNLOAD_URL,
    });
  });

  it("shows nothing when the app is the latest version, or newer than the library knows of", () => {
    assert.deepEqual(updateNotice("1.3.0", answer("1.3.0", "1.2.0")), { kind: "none" });
    assert.deepEqual(updateNotice("1.4.0", answer("1.3.0", "1.2.0")), { kind: "none" });
  });

  it("shows nothing for a version the library has not set", () => {
    assert.deepEqual(updateNotice("0.1.0", answer(null, null)), { kind: "none" });
    assert.equal(updateNotice("0.1.0", answer("1.0.0", null)).kind, "available");
    assert.equal(updateNotice("0.1.0", answer(null, "1.0.0")).kind, "required");
  });

  it("fails open on an installed version it cannot read", () => {
    assert.deepEqual(updateNotice("dev", answer("1.3.0", "1.2.0")), { kind: "none" });
  });
});

describe("reading GET /app/version", () => {
  it("accepts the answer the API sends", () => {
    const body = { latestVersion: "1.3.0", minSupportedVersion: null, downloadUrl: DEFAULT_APP_DOWNLOAD_URL };
    assert.deepEqual(appVersionResponseSchema.parse(body), body);
  });

  it("refuses a version that is not MAJOR.MINOR.PATCH and a download address that is not https", () => {
    const good = { latestVersion: "1.3.0", minSupportedVersion: "1.2.0", downloadUrl: DEFAULT_APP_DOWNLOAD_URL };
    assert.ok(!appVersionResponseSchema.safeParse({ ...good, latestVersion: "1.3" }).success);
    assert.ok(!appVersionResponseSchema.safeParse({ ...good, minSupportedVersion: 1 }).success);
    assert.ok(!appVersionResponseSchema.safeParse({ ...good, downloadUrl: "http://example.com/libras.apk" }).success);
    assert.ok(!appVersionResponseSchema.safeParse({ ...good, downloadUrl: "javascript:alert(1)" }).success);
    assert.ok(!appVersionResponseSchema.safeParse({ ...good, downloadUrl: undefined }).success);
  });
});
