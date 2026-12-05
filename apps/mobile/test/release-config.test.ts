import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { appVersion, DEFAULT_APP_VERSION, releaseSigningEnabled, signReleaseWithKeystore, versionFromTag } from "../config/release";

describe("versionFromTag: the APK version for a release tag", () => {
  it("takes versionName from the tag and gives a versionCode that grows with the version", () => {
    assert.deepEqual(versionFromTag("v1.2.0"), { name: "1.2.0", code: 1_002_000 });
    assert.deepEqual(versionFromTag("v0.1.1"), { name: "0.1.1", code: 1_001 });
    assert.deepEqual(versionFromTag("v10.0.999"), { name: "10.0.999", code: 10_000_999 });
    const order = ["v0.1.1", "v0.1.2", "v0.2.0", "v0.10.0", "v1.0.0", "v1.0.10", "v2.0.0"].map((tag) => versionFromTag(tag).code);
    assert.deepEqual(order, [...order].sort((a, b) => a - b));
  });

  it("refuses tags that are not vMAJOR.MINOR.PATCH", () => {
    for (const tag of ["", "1.2.0", "v1.2", "v1.2.0-rc.1", "v1.2.0.1", "v01.2.0", "V1.2.0", "v1.2.0 "]) {
      assert.throws(() => versionFromTag(tag), /vMAJOR\.MINOR\.PATCH/, tag);
    }
  });

  it("refuses versions whose versionCode would collide or overflow", () => {
    assert.throws(() => versionFromTag("v1.1000.0"), /up to 999/);
    assert.throws(() => versionFromTag("v1.0.1000"), /up to 999/);
    assert.throws(() => versionFromTag("v0.0.0"), /outside 1/);
    assert.throws(() => versionFromTag("v2101.0.0"), /outside 1/);
  });
});

describe("appVersion: the version app.config.ts builds in", () => {
  it("keeps 0.1.0 (versionCode 1) for a local build", () => {
    assert.deepEqual(appVersion({}), DEFAULT_APP_VERSION);
    assert.deepEqual(appVersion({ LIBRAS_VERSION_NAME: "", LIBRAS_VERSION_CODE: "" }), DEFAULT_APP_VERSION);
  });

  it("takes the release workflow's name and code", () => {
    assert.deepEqual(appVersion({ LIBRAS_VERSION_NAME: "1.2.0", LIBRAS_VERSION_CODE: "1002000" }), { name: "1.2.0", code: 1_002_000 });
  });

  it("stops on half a version or a code Android would refuse", () => {
    assert.throws(() => appVersion({ LIBRAS_VERSION_NAME: "1.2.0" }), /together/);
    assert.throws(() => appVersion({ LIBRAS_VERSION_CODE: "5" }), /together/);
    for (const code of ["0", "-1", "1.5", "abc", "2100000001"]) {
      assert.throws(() => appVersion({ LIBRAS_VERSION_NAME: "1.0.0", LIBRAS_VERSION_CODE: code }), /whole number/, code);
    }
  });
});

describe("releaseSigningEnabled: release keystore or the template's debug keystore", () => {
  const all = { ANDROID_KEYSTORE_PATH: "/tmp/release.keystore", ANDROID_KEYSTORE_PASSWORD: "a", ANDROID_KEY_ALIAS: "libras", ANDROID_KEY_PASSWORD: "b" };

  it("is off with none of the variables and on with all four", () => {
    assert.equal(releaseSigningEnabled({}), false);
    assert.equal(releaseSigningEnabled({ ANDROID_KEYSTORE_PATH: "", ANDROID_KEY_ALIAS: "" }), false);
    assert.equal(releaseSigningEnabled(all), true);
  });

  it("stops the build when only some are set, naming the missing ones", () => {
    assert.throws(() => releaseSigningEnabled({ ...all, ANDROID_KEY_PASSWORD: "" }), /missing: ANDROID_KEY_PASSWORD\./);
    assert.throws(() => releaseSigningEnabled({ ANDROID_KEYSTORE_PATH: "/tmp/k" }), /missing: ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS, ANDROID_KEY_PASSWORD\./);
  });
});

// The part of android/app/build.gradle that `expo prebuild` writes from the Expo SDK 58 template.
const TEMPLATE = `    signingConfigs {
        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }
        release {
            // Caution! In production, you need to generate your own keystore file.
            // see https://reactnative.dev/docs/signed-apk-android.
            signingConfig signingConfigs.debug
            def enableShrinkResources = findProperty('android.enableShrinkResourcesInReleaseBuilds') ?: 'false'
            shrinkResources enableShrinkResources.toBoolean()
        }
    }
`;

describe("signReleaseWithKeystore: the generated build.gradle", () => {
  it("adds a release signing config read from the environment and signs the release build type with it", () => {
    const signed = signReleaseWithKeystore(TEMPLATE);
    assert.match(signed, /release \{\n[^}]*storeFile file\(System\.getenv\("ANDROID_KEYSTORE_PATH"\)\)/);
    assert.match(signed, /storePassword System\.getenv\("ANDROID_KEYSTORE_PASSWORD"\)/);
    assert.match(signed, /keyAlias System\.getenv\("ANDROID_KEY_ALIAS"\)/);
    assert.match(signed, /keyPassword System\.getenv\("ANDROID_KEY_PASSWORD"\)/);
    const releaseType = signed.slice(signed.indexOf("buildTypes"));
    assert.match(releaseType, /debug \{\n\s+signingConfig signingConfigs\.debug/);
    assert.match(releaseType, /release \{[^}]*signingConfig signingConfigs\.release/);
    assert.equal((signed.match(/signingConfigs\.release/g) ?? []).length, 1);
  });

  it("puts no password in the file", () => {
    const signed = signReleaseWithKeystore(TEMPLATE);
    const releaseConfig = signed.slice(signed.indexOf("release {"), signed.indexOf("debug {"));
    assert.doesNotMatch(releaseConfig, /['"](?!ANDROID_)\w/);
  });

  it("changes nothing the second time", () => {
    const once = signReleaseWithKeystore(TEMPLATE);
    assert.equal(signReleaseWithKeystore(once), once);
  });

  it("stops when the template has changed shape, instead of leaving the APK debug-signed", () => {
    assert.throws(() => signReleaseWithKeystore(TEMPLATE.replace("signingConfigs {", "signing {")), /update config\/release\.ts/);
    assert.throws(() => signReleaseWithKeystore(TEMPLATE.replace(/release \{[\s\S]*?signingConfigs\.debug/, "release {\n")), /update config\/release\.ts/);
  });
});
