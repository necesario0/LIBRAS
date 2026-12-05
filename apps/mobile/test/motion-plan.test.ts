import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { chipPressMotion, dialogMotion, pressMotion, segmentMotion, sheetMotion, sheetTravel, switchMotion, tabBarMotion, tabFocusMotion, toastMotion } from "../src/theme/motionPlan";

describe("the Motion Thesis, with full motion", () => {
  it("brings a bottom sheet up over 280 ms, slowing as it lands, and sends it down faster (180 ms, speeding up)", () => {
    const sheet = sheetMotion(false);
    assert.deepEqual(sheet.enter, { duration: 280, curve: "decelerate" });
    assert.deepEqual(sheet.exit, { duration: 180, curve: "accelerate" });
  });

  it("slides a bottom sheet its own height, so none of it shows before it moves or after it has gone down", () => {
    // The Filters sheet is about 516 dp tall: a shorter slide would leave its top showing at rest below.
    assert.equal(sheetTravel({ reduced: false, sheetHeight: 516, screenHeight: 914 }), 516);
    assert.equal(sheetTravel({ reduced: false, sheetHeight: 786, screenHeight: 914 }), 786);
  });

  it("starts a bottom sheet a whole screen down until it has been measured, so its first frame shows nothing", () => {
    assert.equal(sheetTravel({ reduced: false, sheetHeight: undefined, screenHeight: 914 }), 914);
  });

  it("slides the switch knob over 180 ms, slowing as it lands", () => {
    assert.deepEqual(switchMotion(false), { duration: 180, curve: "decelerate" });
  });

  it("fades a toast in as it rises 12 over 180 ms", () => {
    assert.deepEqual(toastMotion(false), { move: { duration: 180, curve: "decelerate" }, rise: 12 });
  });

  it("grows a confirm dialog in from 0.9 over 220 ms as it and its scrim fade in, and takes it away faster (150 ms, speeding up)", () => {
    assert.deepEqual(dialogMotion(false), {
      enter: { duration: 220, curve: "decelerate" },
      exit: { duration: 150, curve: "accelerate" },
      fromScale: 0.9,
    });
  });

  it("acknowledges a press within 120 ms: dims to 0.85, and a filled primary or accent button also shrinks to 0.98", () => {
    assert.deepEqual(pressMotion({ shrink: true, reduced: false }), { move: { duration: 120, curve: "decelerate" }, opacity: 0.85, scale: 0.98 });
    assert.deepEqual(pressMotion({ shrink: false, reduced: false }), { move: { duration: 120, curve: "decelerate" }, opacity: 0.85, scale: 1 });
  });

  it("grows a held chip to 1.05 within 120 ms, so the press shows on a white chip too, without darkening it", () => {
    assert.deepEqual(chipPressMotion(false), { move: { duration: 120, curve: "decelerate" }, scale: 1.05, overlay: 0 });
  });

  it("glides the My Books segment highlight to the chosen segment over 200 ms, slowing as it lands", () => {
    assert.deepEqual(segmentMotion(false), { duration: 200, curve: "decelerate" });
  });

  it("brings the tab bar back up 24 over 220 ms as it fades in, and sends it down faster (180 ms, speeding up)", () => {
    assert.deepEqual(tabBarMotion(false), {
      show: { duration: 220, curve: "decelerate" },
      hide: { duration: 180, curve: "accelerate" },
      travel: 24,
    });
  });

  it("settles a tab's icon from 0.92 within 140 ms when the tab becomes active", () => {
    assert.deepEqual(tabFocusMotion(false), { move: { duration: 140, curve: "decelerate" }, fromScale: 0.92 });
  });
});

describe("the Motion Thesis, when the Member asked to reduce motion", () => {
  it("crossfades a bottom sheet over 150 ms each way without moving it", () => {
    const sheet = sheetMotion(true);
    assert.equal(sheet.enter.duration, 150);
    assert.equal(sheet.exit.duration, 150);
    assert.equal(sheetTravel({ reduced: true, sheetHeight: 516, screenHeight: 914 }), 0);
  });

  it("switches the knob at once", () => {
    assert.equal(switchMotion(true).duration, 0);
  });

  it("fades a toast in over 150 ms without rising", () => {
    const toast = toastMotion(true);
    assert.equal(toast.move.duration, 150);
    assert.equal(toast.rise, 0);
  });

  it("fades a confirm dialog and its scrim in and out over 150 ms without growing", () => {
    const dialog = dialogMotion(true);
    assert.equal(dialog.enter.duration, 150);
    assert.equal(dialog.exit.duration, 150);
    assert.equal(dialog.fromScale, 1);
  });

  it("moves the My Books segment highlight at once", () => {
    assert.equal(segmentMotion(true).duration, 0);
  });

  it("fades the tab bar out and in over 150 ms without moving it", () => {
    const bar = tabBarMotion(true);
    assert.equal(bar.show.duration, 150);
    assert.equal(bar.hide.duration, 150);
    assert.equal(bar.travel, 0);
  });

  it("does not scale a tab's icon when the tab becomes active", () => {
    assert.equal(tabFocusMotion(true).fromScale, 1);
  });

  it("still dims a pressed button to 0.85 but never shrinks it", () => {
    const press = pressMotion({ shrink: true, reduced: true });
    assert.equal(press.opacity, 0.85);
    assert.equal(press.scale, 1);
  });

  it("does not grow a held chip but darkens it with a black overlay at 0.08, which shows on white and yellow chips alike", () => {
    const press = chipPressMotion(true);
    assert.equal(press.scale, 1);
    assert.equal(press.overlay, 0.08);
  });
});
