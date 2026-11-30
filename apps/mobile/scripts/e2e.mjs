// Emulator end-to-end test: makes sure the API is up and an Android device is
// running, installs build/libras.apk and runs every Maestro flow in .maestro/.
// Needs the local database running (npm run db:start) and `npm run build:apk`
// done. Hold the shared database lock while this runs (see the README).
//
// Device: ANDROID_SERIAL if set, otherwise the first ABI-compatible connected
// device (preferring an emulator), otherwise the AVD named by LIBRAS_AVD
// (default Medium_Phone) is started and stopped again.
// Arguments name one or more flows to run (`sign-in smoke` runs .maestro/sign-in.yaml
// and .maestro/smoke.yaml), or pick flows by their Maestro tags (`--tag smoke`, repeatable);
// the default is all of them. Either way Maestro runs once, on the same device.
// The emulator resumes from its Quick Boot snapshot (LIBRAS_COLD_BOOT=1 boots it from scratch) and runs
// without a window (LIBRAS_EMULATOR_WINDOW=1 shows it; see emulatorArgs for why it is hidden by default).
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { apkAbis } from "./apk-abis.mjs";
import { e2eDeviceSettings, emulatorArgs, isAbiCompatible, maestroTestArgs, parseAdbDevices, selectCompatibleDevice } from "./e2e-helpers.mjs";
import { androidEnv } from "./env.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = join(root, "..", "..");
const { env, isWindows } = androidEnv();
const avd = process.env.LIBRAS_AVD ?? "Medium_Phone";
const apk = join(root, "build", "libras.apk");
const apiPort = process.env.PORT ?? "3000";
const apiUrl = `http://127.0.0.1:${apiPort}`;

/** The port of the local Supabase API (`[api] port` in supabase/config.toml), where Storage serves the Announcement images. */
function localSupabasePort() {
  const config = readFileSync(join(repoRoot, "supabase", "config.toml"), "utf8");
  const port = /^\[api\][^[]*?^port\s*=\s*(\d+)/m.exec(config)?.[1];
  if (port === undefined) throw new Error("supabase/config.toml has no [api] port.");
  return port;
}

const NEWLINE = String.fromCharCode(10);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const sh = (command, args, options = {}) =>
  spawnSync(command, args, { env, encoding: "utf8", shell: isWindows, ...options });

let serial = process.env.ANDROID_SERIAL ?? null;
const adb = (...args) => sh("adb", ["-s", serial, ...args]);

/** The device settings the run changed (e2eDeviceSettings), with their values before it, put back afterwards. */
const settingsBefore = [];

/** The ABIs reported by an online ADB device, or empty when unavailable. */
function deviceAbisFor(deviceSerial) {
  const out = sh("adb", ["-s", deviceSerial, "shell", "getprop", "ro.product.cpu.abilist"], { timeout: 5_000 }).stdout ?? "";
  return out
    .trim()
    .split(",")
    .map((abi) => abi.trim())
    .filter(Boolean);
}

/** The serial of the first suitable online device, or null. */
function findDevice({ apkAbiList = null, onlyEmulators = false, logSkips = false } = {}) {
  const devices = parseAdbDevices(sh("adb", ["devices"], { timeout: 5_000 }).stdout ?? "");
  return selectCompatibleDevice({
    devices,
    apkAbiList,
    onlyEmulators,
    getDeviceAbis: deviceAbisFor,
    onSkip: (name, abis) => {
      if (logSkips) {
        console.log(`Skipping device ${name} (${abis.join(", ")} does not match APK ${apkAbiList.join(", ")})`);
      }
    },
  });
}

/** The AVDs the Android emulator knows about. */
function listAvds() {
  return (sh("emulator", ["-list-avds"]).stdout ?? "")
    .split(NEWLINE)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("INFO") && !line.includes(" "));
}

/** Fails when the APK has no native code the device can run, which would only show up as a crash on launch. */
function checkAbis(apkAbiList) {
  if (apkAbiList === null || apkAbiList.length === 0) return;
  const deviceList = deviceAbisFor(serial);
  if (!isAbiCompatible(apkAbiList, deviceList)) {
    throw new Error(
      `${apk} has native code for ${apkAbiList.join(", ")}, but device ${serial} runs ${deviceList.join(", ")}. ` +
        `Rebuild with LIBRAS_ABIS=${deviceList[0]} npm run build:apk -w @libras/mobile, or use another device.`,
    );
  }
}

async function waitFor(label, check, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await check()) return;
    await sleep(2000);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

/**
 * What answers on the API port: nothing, the end-to-end API (the only one that
 * serves captured emails, which the sign-up flow reads its code from), or some
 * other API, such as `npm run dev`.
 */
async function apiState() {
  try {
    if (!(await fetch(`${apiUrl}/health`)).ok) return "other";
    return (await fetch(`${apiUrl}/e2e/emails`)).ok ? "e2e" : "other";
  } catch {
    return "down";
  }
}

const children = [];
let startedEmulator = false;
async function cleanup() {
  if (serial) {
    for (const { namespace, key, value } of settingsBefore) {
      sh("adb", ["-s", serial, "shell", "settings", "put", namespace, key, value], { timeout: 10_000 });
    }
  }
  // Shut a booted emulator down cleanly first with a bounded wait so its AVD
  // lock releases without hanging. The process kill below catches anything left.
  if (startedEmulator && serial) {
    sh("adb", ["-s", serial, "emu", "kill"], { timeout: 10_000 });
    const deadline = Date.now() + 5_000;
    while (Date.now() < deadline) {
      const stillListed = parseAdbDevices(sh("adb", ["devices"], { timeout: 5_000 }).stdout ?? "").some(
        (device) => device.serial === serial,
      );
      if (!stillListed) break;
      await sleep(500);
    }
  }
  for (const child of children) {
    if (isWindows) spawnSync("taskkill", ["/F", "/T", "/PID", String(child.pid)], { timeout: 10_000 });
    else child.kill();
  }
}

async function main() {
  if (!existsSync(apk)) throw new Error(`${apk} not found. Run npm run build:apk -w @libras/mobile first.`);
  const maestroArgs = maestroTestArgs(join(root, ".maestro"), process.argv.slice(2), existsSync);
  const apkAbiList = apkAbis(apk);

  serial ??= findDevice({ apkAbiList, logSkips: true });
  if (!serial) {
    const avds = listAvds();
    if (!avds.includes(avd)) {
      throw new Error(
        `No AVD named ${avd}. The AVDs on this machine are: ${avds.join(", ") || "none"}. ` +
          "Set LIBRAS_AVD to one of them, or leave it unset for Medium_Phone.",
      );
    }
  }

  const state = await apiState();
  if (state === "other") {
    throw new Error(
      `Another API is running on ${apiUrl}. Stop it (the dev server, for example): the end-to-end tests need the API that captures emails.`,
    );
  }
  if (state === "down") {
    console.log("Starting the end-to-end API (emails are captured, not sent) ...");
    // with-local-supabase.ts reads the local Supabase keys, then runs the server.
    children.push(
      spawn(process.execPath, ["scripts/with-local-supabase.ts", process.execPath, "src/testing/e2e-server.ts"], {
        cwd: join(repoRoot, "apps", "api"),
        env,
        stdio: "inherit",
      }),
    );
    await waitFor("the API (is the database running? npm run db:start)", async () => (await apiState()) === "e2e", 60_000);
  }

  serial ??= findDevice({ apkAbiList });
  if (!serial) {
    console.log(`Starting the emulator ${avd} ...`);
    startedEmulator = true;
    const emulator = spawn("emulator", emulatorArgs(avd, process.env), {
      env,
      shell: isWindows,
      stdio: "ignore",
    });
    emulator.on("error", (error) => console.error(error));
    children.push(emulator);
    await waitFor("the emulator to connect", () => (serial = findDevice({ onlyEmulators: true })) !== null, 420_000);
  }
  console.log(`Using device ${serial}`);
  await waitFor("Android to finish booting", () => adb("shell", "getprop", "sys.boot_completed").stdout?.trim() === "1", 420_000);
  checkAbis(apkAbiList);

  // A sleeping screen hides the app from Maestro: keep it awake and unlocked.
  adb("shell", "svc", "power", "stayon", "true");
  adb("shell", "settings", "put", "system", "screen_off_timeout", "2147483647");
  adb("shell", "input", "keyevent", "KEYCODE_WAKEUP");
  adb("shell", "input", "keyevent", "82");

  // The default text size and no animations (see e2eDeviceSettings); the phone's own values are put back
  // afterwards (cleanup). A setting that was never set reads "null" and goes back to 1, the default.
  for (const { namespace, key, value } of e2eDeviceSettings()) {
    const before = adb("shell", "settings", "get", namespace, key).stdout?.trim();
    settingsBefore.push({ namespace, key, value: before === undefined || before === "" || before === "null" ? "1" : before });
    adb("shell", "settings", "put", namespace, key, value);
  }

  // On the device 127.0.0.1 is the device itself: forward the API port and the local Supabase port (the API gives the
  // app Announcement images at http://127.0.0.1:54321) to this machine. An APK built for http://127.0.0.1:3000 then
  // reaches the API the same way on the emulator and on a USB phone, and the images load as from hosted Storage.
  for (const port of [apiPort, localSupabasePort()]) {
    if (adb("reverse", `tcp:${port}`, `tcp:${port}`).status !== 0) throw new Error(`adb reverse of port ${port} failed`);
  }

  console.log("Installing the APK ...");
  const install = spawnSync("adb", ["-s", serial, "install", "-r", apk], { env, stdio: "inherit", shell: isWindows });
  if (install.status !== 0) throw new Error("adb install failed");

  console.log("Running Maestro ...");
  const result = sh("maestro", ["--device", serial, "test", ...maestroArgs], { stdio: "inherit" });
  process.exitCode = result.status ?? 1;
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await cleanup();
}
