// What a published APK needs on top of `npm run build:apk:hosted`: the version from
// the release tag and, when the owner has added a keystore, release signing.
// The release workflow (.github/workflows/release-apk.yml) sets the variables;
// a local build sets none of them and keeps version 0.1.0 and the debug keystore.
// scripts/release-version.mjs runs it under Node, so it uses only erasable TypeScript.

export interface AppVersion {
  /** versionName, shown in Settings. */
  name: string;
  /** versionCode, which Android compares to decide whether an install is an update. */
  code: number;
}

export const DEFAULT_APP_VERSION: AppVersion = { name: "0.1.0", code: 1 };

const MAX_VERSION_CODE = 2_100_000_000; // Android's upper limit for versionCode

/**
 * The version of an APK built for a release tag `vMAJOR.MINOR.PATCH`. The versionCode
 * is MAJOR * 1,000,000 + MINOR * 1,000 + PATCH, so a later version always installs
 * over an earlier one. Other tags (v1.2, v1.2.0-rc.1) are refused.
 */
export function versionFromTag(tag: string): AppVersion {
  const match = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(tag);
  if (!match) throw new Error(`A release tag looks like v1.2.0 (vMAJOR.MINOR.PATCH), not "${tag}".`);
  const [major, minor, patch] = [match[1], match[2], match[3]].map(Number) as [number, number, number];
  if (minor > 999 || patch > 999) throw new Error(`MINOR and PATCH go up to 999 in a release tag, not "${tag}".`);
  const code = major * 1_000_000 + minor * 1_000 + patch;
  if (code < 1 || code > MAX_VERSION_CODE) throw new Error(`The release tag "${tag}" gives versionCode ${code}, outside 1 to ${MAX_VERSION_CODE}.`);
  return { name: `${major}.${minor}.${patch}`, code };
}

/** The app version for app.config.ts: LIBRAS_VERSION_NAME and LIBRAS_VERSION_CODE together, or the default. */
export function appVersion(env: Record<string, string | undefined>): AppVersion {
  const name = env.LIBRAS_VERSION_NAME || undefined;
  const codeText = env.LIBRAS_VERSION_CODE || undefined;
  if (name === undefined && codeText === undefined) return DEFAULT_APP_VERSION;
  if (name === undefined || codeText === undefined) throw new Error("Set LIBRAS_VERSION_NAME and LIBRAS_VERSION_CODE together, or neither.");
  if (!/^[1-9]\d*$/.test(codeText) || Number(codeText) > MAX_VERSION_CODE) {
    throw new Error(`LIBRAS_VERSION_CODE must be a whole number from 1 to ${MAX_VERSION_CODE}, not "${codeText}".`);
  }
  return { name, code: Number(codeText) };
}

/** The variables Gradle reads the release keystore from. The passwords never reach a file. */
export const SIGNING_VARIABLES = ["ANDROID_KEYSTORE_PATH", "ANDROID_KEYSTORE_PASSWORD", "ANDROID_KEY_ALIAS", "ANDROID_KEY_PASSWORD"] as const;

/**
 * Whether this build is signed with the release keystore: all four variables set, or
 * none (the Expo template's debug keystore). A partial set stops the build, so a
 * missing secret never produces a debug-signed APK by surprise.
 */
export function releaseSigningEnabled(env: Record<string, string | undefined>): boolean {
  const missing = SIGNING_VARIABLES.filter((name) => !env[name]);
  if (missing.length === SIGNING_VARIABLES.length) return false;
  if (missing.length > 0) throw new Error(`Release signing needs all of ${SIGNING_VARIABLES.join(", ")}; missing: ${missing.join(", ")}.`);
  return true;
}

const RELEASE_SIGNING_CONFIG = `signingConfigs {
        release {
            // LIBRAS release signing (config/release.ts): the keystore and its passwords are read from the environment.
            storeFile file(System.getenv("ANDROID_KEYSTORE_PATH"))
            storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
            keyAlias System.getenv("ANDROID_KEY_ALIAS")
            keyPassword System.getenv("ANDROID_KEY_PASSWORD")
        }`;

/**
 * Rewrites the generated android/app/build.gradle so the release build type signs
 * with a `release` signing config instead of the template's debug one. Throws when
 * the template no longer has the expected shape, rather than leaving it debug-signed.
 */
export function signReleaseWithKeystore(buildGradle: string): string {
  if (buildGradle.includes("ANDROID_KEYSTORE_PATH")) return buildGradle;
  const releaseBlock = /(buildTypes\s*\{[\s\S]*?\brelease\s*\{[^}]*?)signingConfig signingConfigs\.debug/;
  if (!/signingConfigs \{/.test(buildGradle) || !releaseBlock.test(buildGradle)) {
    throw new Error("android/app/build.gradle no longer has the Expo template's signingConfigs and release build type: update config/release.ts.");
  }
  return buildGradle.replace("signingConfigs {", RELEASE_SIGNING_CONFIG).replace(releaseBlock, "$1signingConfig signingConfigs.release");
}

