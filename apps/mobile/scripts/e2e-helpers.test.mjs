import assert from "node:assert/strict";
import { join } from "node:path";
import { describe, it } from "node:test";
import {
  emulatorArgs,
  e2eDeviceSettings,
  isAbiCompatible,
  maestroTestArgs,
  parseAdbDevices,
  resolveFlowTargets,
  selectCompatibleDevice,
} from "./e2e-helpers.mjs";

describe("parseAdbDevices", () => {
  it("parses online, offline, and CRLF lines while skipping the header", () => {
    const raw = [
      "List of devices attached",
      "192.168.1.16:5555\toffline",
      "emulator-5554\tdevice",
      "",
    ].join("\r\n");

    assert.deepEqual(parseAdbDevices(raw), [
      { serial: "192.168.1.16:5555", state: "offline" },
      { serial: "emulator-5554", state: "device" },
    ]);
  });

  it("returns an empty array for empty stdout", () => {
    assert.deepEqual(parseAdbDevices(""), []);
    assert.deepEqual(parseAdbDevices("List of devices attached\n\n"), []);
  });
});

describe("isAbiCompatible", () => {
  it("matches when at least one ABI overlaps and rejects mismatches", () => {
    assert.equal(isAbiCompatible(["x86"], ["x86", "armeabi-v7a"]), true);
    assert.equal(isAbiCompatible(["x86"], ["armeabi-v7a", "armeabi"]), false);
    assert.equal(isAbiCompatible(null, ["armeabi-v7a"]), true);
    assert.equal(isAbiCompatible(["x86"], []), true);
  });
});

describe("selectCompatibleDevice", () => {
  it("skips an ABI-incompatible wireless phone and returns null so the emulator boots", () => {
    const skipped = [];
    const selected = selectCompatibleDevice({
      devices: [{ serial: "192.168.1.16:5555", state: "device" }],
      apkAbiList: ["x86"],
      getDeviceAbis: () => ["armeabi-v7a", "armeabi"],
      onSkip: (serial, abis) => skipped.push({ serial, abis }),
    });

    assert.equal(selected, null);
    assert.deepEqual(skipped, [{ serial: "192.168.1.16:5555", abis: ["armeabi-v7a", "armeabi"] }]);
  });

  it("prefers an online emulator over a compatible physical device", () => {
    const selected = selectCompatibleDevice({
      devices: [
        { serial: "192.168.1.16:5555", state: "device" },
        { serial: "emulator-5554", state: "device" },
      ],
      apkAbiList: ["arm64-v8a", "x86"],
      getDeviceAbis: (serial) => (serial === "emulator-5554" ? ["x86"] : ["arm64-v8a"]),
    });

    assert.equal(selected, "emulator-5554");
  });

  it("ignores non-emulator devices when waiting for a newly booted AVD", () => {
    const selected = selectCompatibleDevice({
      devices: [
        { serial: "192.168.1.16:5555", state: "device" },
        { serial: "emulator-5554", state: "offline" },
      ],
      onlyEmulators: true,
    });
    assert.equal(selected, null);

    const ready = selectCompatibleDevice({
      devices: [
        { serial: "192.168.1.16:5555", state: "device" },
        { serial: "emulator-5554", state: "device" },
      ],
      onlyEmulators: true,
    });
    assert.equal(ready, "emulator-5554");
  });
});

describe("resolveFlowTargets", () => {
  const dir = join("apps", "mobile", ".maestro");

  it("defaults to the whole .maestro directory when no arguments are given", () => {
    assert.deepEqual(resolveFlowTargets(dir, [], () => true), [dir]);
  });

  it("resolves multiple flow names in order with or without .yaml", () => {
    assert.deepEqual(resolveFlowTargets(dir, ["smoke", "holds.yaml"], () => true), [
      join(dir, "smoke.yaml"),
      join(dir, "holds.yaml"),
    ]);
  });

  it("throws before boot when any requested flow does not exist", () => {
    assert.throws(
      () => resolveFlowTargets(dir, ["smoke", "missing-flow"], (path) => path.endsWith("smoke.yaml")),
      /Maestro flow not found:.*missing-flow\.yaml/,
    );
  });
});

describe("maestroTestArgs", () => {
  const dir = join("apps", "mobile", ".maestro");
  const exists = () => true;

  it("runs the whole .maestro directory in one invocation when no arguments are given", () => {
    assert.deepEqual(maestroTestArgs(dir, [], exists), [dir]);
  });

  it("runs every named flow in one invocation", () => {
    assert.deepEqual(maestroTestArgs(dir, ["sign-in", "smoke.yaml"], exists), [
      join(dir, "sign-in.yaml"),
      join(dir, "smoke.yaml"),
    ]);
  });

  it("turns --tag into --include-tags over the whole directory", () => {
    assert.deepEqual(maestroTestArgs(dir, ["--tag", "smoke"], exists), ["--include-tags", "smoke", dir]);
  });

  it("accepts --tag=<tag> and joins repeated tags with commas", () => {
    assert.deepEqual(maestroTestArgs(dir, ["--tag=home", "--tag", "search"], exists), [
      "--include-tags",
      "home,search",
      dir,
    ]);
  });

  it("rejects --tag without a tag", () => {
    assert.throws(() => maestroTestArgs(dir, ["--tag"], exists), /--tag needs a tag/);
    assert.throws(() => maestroTestArgs(dir, ["--tag="], exists), /--tag needs a tag/);
    assert.throws(() => maestroTestArgs(dir, ["--tag", "--tag", "smoke"], exists), /--tag needs a tag/);
  });

  it("rejects tags mixed with flow names, which would be ambiguous", () => {
    assert.throws(() => maestroTestArgs(dir, ["sign-in", "--tag", "auth"], exists), /either flow names or --tag/);
  });

  it("rejects an unknown option instead of reading it as a flow name", () => {
    assert.throws(() => maestroTestArgs(dir, ["--tags", "smoke"], exists), /Unknown option --tags/);
  });
});

describe("emulatorArgs", () => {
  it("uses Quick Boot and no window by default", () => {
    assert.deepEqual(emulatorArgs("Medium_Phone", {}), ["-avd", "Medium_Phone", "-no-window", "-no-boot-anim", "-no-audio"]);
  });

  it("cold boots without the snapshot when LIBRAS_COLD_BOOT=1", () => {
    assert.deepEqual(emulatorArgs("Medium_Phone", { LIBRAS_COLD_BOOT: "1" }), [
      "-avd",
      "Medium_Phone",
      "-no-snapshot",
      "-no-window",
      "-no-boot-anim",
      "-no-audio",
    ]);
  });

  it("shows the window when LIBRAS_EMULATOR_WINDOW=1", () => {
    assert.deepEqual(emulatorArgs("Medium_Phone", { LIBRAS_EMULATOR_WINDOW: "1" }), ["-avd", "Medium_Phone", "-no-boot-anim", "-no-audio"]);
  });
});

describe("e2eDeviceSettings", () => {
  it("sets the default text size and turns the three animation scales off", () => {
    assert.deepEqual(e2eDeviceSettings(), [
      { namespace: "system", key: "font_scale", value: "1.0" },
      { namespace: "global", key: "window_animation_scale", value: "0" },
      { namespace: "global", key: "transition_animation_scale", value: "0" },
      { namespace: "global", key: "animator_duration_scale", value: "0" },
    ]);
  });
});
