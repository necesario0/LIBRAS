import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { dialogMotion, pressMotion, segmentMotion, sheetMotion, switchMotion, tabBarMotion, tabFocusMotion, toastMotion } from "../src/theme/motionPlan";

describe("the Motion Thesis, with full motion", () => {
  it("brings a bottom sheet up over 280 ms, slowing as it lands, and sends it down faster (180 ms, speeding up)", () => {
    const sheet = sheetMotion(false);
    assert.deepEqual(sheet.enter, { duration: 280, curve: "decelerate" });
    assert.deepEqual(sheet.exit, { duration: 180, curve: "accelerate" });
    assert.ok(sheet.travel > 0);
  });

  it("slides the switch knob over 180 ms, slowing as it lands", () => {
    assert.deepEqual(switchMotion(false), { duration: 180, curve: "decelerate" });
  });

  it("fades a toast in as it rises 12 over 180 ms", () => {
    assert.deepEqual(toastMotion(false), { move: { duration: 180, curve: "decelerate" }, rise: 12 });
  });

  it("fades a confirm dialog in as it grows from 0.96 over 180 ms", () => {
    assert.deepEqual(dialogMotion(false), { move: { duration: 180, curve: "decelerate" }, fromScale: 0.96 });
  });

  it("acknowledges a press within 120 ms: dims to 0.85, and a filled primary or accent button also shrinks to 0.98", () => {
    assert.deepEqual(pressMotion({ shrink: true, reduced: false }), { move: { duration: 120, curve: "decelerate" }, opacity: 0.85, scale: 0.98 });
    assert.deepEqual(pressMotion({ shrink: false, reduced: false }), { move: { duration: 120, curve: "decelerate" }, opacity: 0.85, scale: 1 });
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
    assert.equal(sheet.travel, 0);
  });

  it("switches the knob at once", () => {
    assert.equal(switchMotion(true).duration, 0);
  });

  it("fades a toast in over 150 ms without rising", () => {
    const toast = toastMotion(true);
    assert.equal(toast.move.duration, 150);
    assert.equal(toast.rise, 0);
  });

  it("fades a confirm dialog in over 150 ms without growing", () => {
    const dialog = dialogMotion(true);
    assert.equal(dialog.move.duration, 150);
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
});
