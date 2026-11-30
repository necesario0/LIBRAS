import { join } from "node:path";

/**
 * Parses `adb devices` stdout into `{ serial, state }` entries, skipping the
 * header line and blank lines.
 */
export function parseAdbDevices(stdout) {
  if (!stdout) return [];
  const lines = stdout.split(/\r?\n/).slice(1);
  const devices = [];
  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const parts = trimmed.split(/\s+/);
    if (parts.length >= 2) devices.push({ serial: parts[0], state: parts[1] });
  }
  return devices;
}

/**
 * Whether an APK's native ABIs can run on a device with the given ABI list.
 * Returns true when either list is unknown/empty so callers do not reject on
 * missing metadata.
 */
export function isAbiCompatible(apkAbiList, deviceAbiList) {
  if (!apkAbiList || apkAbiList.length === 0) return true;
  if (!deviceAbiList || deviceAbiList.length === 0) return true;
  return deviceAbiList.some((abi) => apkAbiList.includes(abi));
}

/**
 * Picks an online ADB device that can run the APK:
 * - When `onlyEmulators` is true (waiting for a freshly booted AVD), only
 *   `emulator-*` serials are considered.
 * - Otherwise `emulator-*` devices are checked before physical/TCP devices,
 *   and any device whose ABI list does not overlap `apkAbiList` is skipped.
 */
export function selectCompatibleDevice({
  devices,
  apkAbiList = null,
  getDeviceAbis = () => [],
  onlyEmulators = false,
  onSkip = () => {},
}) {
  const online = devices.filter((device) => device.state === "device");
  if (onlyEmulators) {
    return online.find((device) => device.serial.startsWith("emulator-"))?.serial ?? null;
  }

  const ordered = [
    ...online.filter((device) => device.serial.startsWith("emulator-")),
    ...online.filter((device) => !device.serial.startsWith("emulator-")),
  ];

  for (const device of ordered) {
    const deviceAbis = getDeviceAbis(device.serial);
    if (!isAbiCompatible(apkAbiList, deviceAbis)) {
      onSkip(device.serial, deviceAbis);
      continue;
    }
    return device.serial;
  }
  return null;
}

/**
 * Resolves CLI flow arguments into Maestro target paths and fails fast when
 * any requested flow file does not exist. With no arguments, runs the whole
 * `.maestro` folder.
 */
export function resolveFlowTargets(maestroDir, args, existsFn) {
  if (args.length === 0) return [maestroDir];
  const targets = args.map((name) => join(maestroDir, name.endsWith(".yaml") ? name : `${name}.yaml`));
  const missing = targets.filter((target) => !existsFn(target));
  if (missing.length > 0) {
    throw new Error(`Maestro flow not found: ${missing.join(", ")}`);
  }
  return targets;
}

/**
 * The arguments after `maestro test` for the CLI arguments of `npm run e2e`, so the whole run is one Maestro
 * invocation (one JVM, one driver install):
 * - none: every flow in `.maestro`;
 * - flow names (`sign-in smoke`): those flows, failing fast when one does not exist;
 * - `--tag <tag>` or `--tag=<tag>`, repeatable: every flow in `.maestro` tagged with any of them.
 * Flow names and tags cannot be mixed.
 */
export function maestroTestArgs(maestroDir, args, existsFn) {
  const tags = [];
  const flows = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--tag" || arg.startsWith("--tag=")) {
      const tag = arg === "--tag" ? args[++i] : arg.slice("--tag=".length);
      if (!tag || tag.startsWith("-")) throw new Error("--tag needs a tag, for example --tag smoke");
      tags.push(tag);
    } else if (arg.startsWith("-")) {
      throw new Error(`Unknown option ${arg}. Pass flow names or --tag <tag>.`);
    } else {
      flows.push(arg);
    }
  }
  if (tags.length > 0 && flows.length > 0) {
    throw new Error("Pass either flow names or --tag, not both.");
  }
  if (tags.length > 0) return ["--include-tags", tags.join(","), maestroDir];
  return resolveFlowTargets(maestroDir, flows, existsFn);
}

/**
 * The emulator command line for an AVD. It resumes from the Quick Boot snapshot, which takes seconds; set
 * LIBRAS_COLD_BOOT=1 to boot from scratch (slower, but clears a snapshot that went bad).
 *
 * It runs without a window, which also leaves out the host clipboard: with a window the emulator shares the
 * clipboard with the computer, and on API 26 a clipboard update from the computer that lands while the app
 * copies (the Book page's call number, ISBN and citations) crashes Android's clipboard service
 * (DeadSystemException), and every flow after it in the same Maestro run fails. Set LIBRAS_EMULATOR_WINDOW=1
 * to watch the run; turn off clipboard sharing in the emulator's Extended controls > Settings then.
 */
export function emulatorArgs(avd, env) {
  const coldBoot = env.LIBRAS_COLD_BOOT === "1" ? ["-no-snapshot"] : [];
  const window = env.LIBRAS_EMULATOR_WINDOW === "1" ? [] : ["-no-window"];
  return ["-avd", avd, ...coldBoot, ...window, "-no-boot-anim", "-no-audio"];
}

/**
 * The device settings a run uses, whatever the phone is set to; the runner puts the phone's own values back
 * afterwards.
 * - The default text size: at a larger size a long field's text is wider than the field, a tap lands mid-text
 *   and eraseText leaves the part after the cursor, and screens scroll differently. Check larger sizes by eye.
 * - No animations: Maestro waits for the screen to settle after each step, and with animations off it settles
 *   at once (the usual setting for UI tests).
 */
export function e2eDeviceSettings() {
  return [
    { namespace: "system", key: "font_scale", value: "1.0" },
    { namespace: "global", key: "window_animation_scale", value: "0" },
    { namespace: "global", key: "transition_animation_scale", value: "0" },
    { namespace: "global", key: "animator_duration_scale", value: "0" },
  ];
}
