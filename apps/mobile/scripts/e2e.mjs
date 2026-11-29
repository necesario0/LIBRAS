// Emulator end-to-end test: makes sure the API is up and an Android device is
// running, installs build/libras.apk and runs every Maestro flow in .maestro/.
// Needs the local database running (npm run db:start) and `npm run build:apk`
// done. Hold the shared database lock while this runs (see the README).
//
// Device: ANDROID_SERIAL if set, otherwise the first ABI-compatible connected
// device (preferring an emulator), otherwise the AVD named by LIBRAS_AVD
// (default Medium_Phone) is started and stopped again.
// Arguments name one or more flows to run (`sign-in smoke` runs .maestro/sign-in.yaml
// then .maestro/smoke.yaml on the same emulator); the default is all of them.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { apkAbis } from "./apk-abis.mjs";
import { isAbiCompatible, parseAdbDevices, resolveFlowTargets, selectCompatibleDevice } from "./e2e-helpers.mjs";
import { androidEnv } from "./env.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = join(root, "..", "..");
const { env, isWindows } = androidEnv();
const avd = process.env.LIBRAS_AVD ?? "Medium_Phone";
const apk = join(root, "build", "libras.apk");
const apiUrl = `http://127.0.0.1:${process.env.PORT ?? 3000}`;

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

/** The device's text size before the run, put back afterwards; null until it is read. */
let fontScaleBefore = null;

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
  if (fontScaleBefore !== null && serial) {
    sh("adb", ["-s", serial, "shell", "settings", "put", "system", "font_scale", fontScaleBefore], { timeout: 10_000 });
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
  const targets = resolveFlowTargets(join(root, ".maestro"), process.argv.slice(2), existsSync);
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
    const emulator = spawn("emulator", ["-avd", avd, "-no-snapshot", "-no-boot-anim", "-no-audio"], {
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

  // The flows run at the default text size, whatever the phone is set to. At a larger size a long
  // field's text is wider than the field, a tap lands mid-text and eraseText leaves the part after
  // the cursor, and screens scroll differently. The phone's own setting is put back afterwards
  // (cleanup); check larger text sizes by eye.
  const scale = adb("shell", "settings", "get", "system", "font_scale").stdout?.trim();
  fontScaleBefore = scale === undefined || scale === "" || scale === "null" ? "1.0" : scale;
  adb("shell", "settings", "put", "system", "font_scale", "1.0");

  // The API gives the app Announcement images at the local Supabase address (http://127.0.0.1:54321), which on the
  // device is the device itself: forward that port to this machine so the images load as they do from hosted Storage.
  const supabasePort = localSupabasePort();
  if (adb("reverse", `tcp:${supabasePort}`, `tcp:${supabasePort}`).status !== 0) throw new Error(`adb reverse of port ${supabasePort} failed`);

  console.log("Installing the APK ...");
  const install = spawnSync("adb", ["-s", serial, "install", "-r", apk], { env, stdio: "inherit", shell: isWindows });
  if (install.status !== 0) throw new Error("adb install failed");

  console.log("Running Maestro ...");
  // `npm run e2e -w @libras/mobile -- sign-in smoke` runs each named flow sequentially on the same emulator.
  for (const target of targets) {
    const result = sh("maestro", ["--device", serial, "test", target], { stdio: "inherit" });
    if ((result.status ?? 1) !== 0) {
      process.exitCode = result.status ?? 1;
      return;
    }
  }
  process.exitCode = 0;
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await cleanup();
}
