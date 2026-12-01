import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hostedApkE2eFlag, localApkE2eFlag } from "./apk-env.mjs";

describe("localApkE2eFlag: EXPO_PUBLIC_E2E for npm run build:apk", () => {
  it("turns the end-to-end sign-in link on for a build against a local http API", () => {
    assert.equal(localApkE2eFlag({}), "1");
    assert.equal(localApkE2eFlag({ EXPO_PUBLIC_API_URL: "http://127.0.0.1:3000" }), "1");
  });

  it("leaves it off when the developer turns it off", () => {
    assert.equal(localApkE2eFlag({ EXPO_PUBLIC_E2E: "0" }), "0");
  });

  it("keeps it off for a build against an https API", () => {
    assert.equal(localApkE2eFlag({ EXPO_PUBLIC_API_URL: "https://libras-api.onrender.com" }), "0");
    assert.equal(localApkE2eFlag({ EXPO_PUBLIC_API_URL: "https://libras-api.onrender.com", EXPO_PUBLIC_E2E: "0" }), "0");
  });

  it("keeps it off whenever the app's own gate would (an API URL that is not a lower-case http:// one)", () => {
    for (const url of ["", "HTTP://127.0.0.1:3000", "ftp://127.0.0.1"]) {
      assert.equal(localApkE2eFlag({ EXPO_PUBLIC_API_URL: url }), "0", `EXPO_PUBLIC_API_URL=${url}`);
      assert.throws(() => localApkE2eFlag({ EXPO_PUBLIC_API_URL: url, EXPO_PUBLIC_E2E: "1" }), /EXPO_PUBLIC_E2E/, `EXPO_PUBLIC_API_URL=${url}`);
    }
  });

  it("refuses to turn it on for a build against an https API", () => {
    assert.throws(
      () => localApkE2eFlag({ EXPO_PUBLIC_API_URL: "https://libras-api.onrender.com", EXPO_PUBLIC_E2E: "1" }),
      /EXPO_PUBLIC_E2E/,
    );
  });
});

describe("hostedApkE2eFlag: EXPO_PUBLIC_E2E for npm run build:apk:hosted", () => {
  it("is always off", () => {
    assert.equal(hostedApkE2eFlag({}), "0");
    assert.equal(hostedApkE2eFlag({ EXPO_PUBLIC_E2E: "" }), "0");
    assert.equal(hostedApkE2eFlag({ EXPO_PUBLIC_E2E: "0" }), "0");
  });

  it("refuses to build when the environment asks for the end-to-end sign-in link", () => {
    for (const flag of ["1", "true", "yes"]) {
      assert.throws(() => hostedApkE2eFlag({ EXPO_PUBLIC_E2E: flag }), /EXPO_PUBLIC_E2E/, `EXPO_PUBLIC_E2E=${flag}`);
    }
  });
});
