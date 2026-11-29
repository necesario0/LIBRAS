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
