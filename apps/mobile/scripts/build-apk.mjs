// Builds a release APK: generates the native project with `expo prebuild`
// (the android/ folder is generated, never committed), then runs Gradle.
// Output: apps/mobile/build/libras.apk. Set EXPO_PUBLIC_API_URL to point the
// APK at a different API (default: the emulator's alias for the host, port 3000).
//
// A build against an http API is an end-to-end test build: it sets
// EXPO_PUBLIC_E2E=1, which turns on the test sign-in link libras://e2e-sign-in
// (EXPO_PUBLIC_E2E=0 leaves it out). An https build never has it (apk-env.mjs).
//
// On Windows the native build (CMake) fails when the repository path is long,
// so CMake output goes to a short folder (C:/lb) through a Gradle init script.
// Elsewhere (macOS, the Linux release runner) paths are not limited, so CMake
// keeps its usual folder unless LIBRAS_NATIVE_BUILD_DIR names one.
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { localApkE2eFlag } from "./apk-env.mjs";
import { androidEnv } from "./env.mjs";
import { parseNativeCacheKeep, pruneNativeBuildCache } from "./native-build-cache.mjs";

const realRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const { env, isWindows } = androidEnv();
const abis = process.env.LIBRAS_ABIS ?? "arm64-v8a,x86,x86_64";

const nativeBuildDir = process.env.LIBRAS_NATIVE_BUILD_DIR ?? (isWindows ? join(process.env.SystemDrive ?? "C:", "/lb") : undefined);
const nativeCacheKeep = parseNativeCacheKeep(process.env.LIBRAS_NATIVE_CACHE_KEEP);
const root = realRoot;
if (nativeBuildDir) env.LIBRAS_NATIVE_BUILD_DIR = nativeBuildDir;
env.LIBRAS_CMAKE_VERSION = process.env.LIBRAS_CMAKE_VERSION ?? "3.31.6";

// Windows runs the commands through cmd.exe (gradlew.bat and npx.cmd need it), which
// splits on spaces, so paths are quoted there. Elsewhere each argument is passed as is.
const path = (value) => (isWindows ? `"${value}"` : value);

function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, env, stdio: "inherit", shell: isWindows });
  if (result.status !== 0) throw new Error(`${command} ${args.join(" ")} failed with status ${result.status ?? result.error?.message}`);
}

try {
  env.EXPO_PUBLIC_E2E = localApkE2eFlag(env);
  console.log(`End-to-end test sign-in link (EXPO_PUBLIC_E2E=${env.EXPO_PUBLIC_E2E}): ${env.EXPO_PUBLIC_E2E === "1" ? "on" : "off"}.`);
  run("npx", ["expo", "prebuild", "--platform", "android", "--no-install", "--clean"], root);
  run(
    path(join(root, "android", isWindows ? "gradlew.bat" : "gradlew")),
    ["assembleRelease", "-I", path(join(root, "scripts", "short-native-build.init.gradle")), `-PreactNativeArchitectures=${abis}`, "--no-daemon"],
    join(root, "android"),
  );
  mkdirSync(join(realRoot, "build"), { recursive: true });
  copyFileSync(
    join(root, "android", "app", "build", "outputs", "apk", "release", "app-release.apk"),
    join(realRoot, "build", "libras.apk"),
  );
  if (nativeBuildDir) {
    const pruned = pruneNativeBuildCache(nativeBuildDir, { keep: nativeCacheKeep });
    if (pruned.removed.length > 0) {
      console.log(`Pruned ${pruned.removed.length} stale native build cache folder(s) from ${nativeBuildDir}.`);
    }
    if (pruned.errors.length > 0) {
      console.warn(`Could not prune ${pruned.errors.length} native build cache folder(s) in ${nativeBuildDir}.`);
    }
  }
  console.log(`\nAPK ready: ${join(realRoot, "build", "libras.apk")}`);
} catch (error) {
  console.error(`\n${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
}
