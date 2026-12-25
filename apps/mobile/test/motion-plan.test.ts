import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  chipPressMotion,
  dialogMotion,
  fillMotion,
  menuMotion,
  pressMotion,
  revealMotion,
  saveMotion,
  segmentMotion,
  sheetMotion,
  sheetTravel,
  skeletonPulse,
  switchMotion,
  tabBarMotion,
  tabFocusMotion,
  toastMotion,
  tourMotion,
} from "../src/theme/motionPlan";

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

  it("fades a toast in as it rises 12 over 180 ms, and takes it away faster the same way back (150 ms, speeding up)", () => {
    assert.deepEqual(toastMotion(false), {
      enter: { duration: 180, curve: "decelerate" },
      exit: { duration: 150, curve: "accelerate" },
      rise: 12,
    });
  });

  it("fills a Book's Save in yellow over 240 ms as its bookmark pops to 1.2 and settles, and empties it faster (150 ms), changing from its first frame", () => {
    // The pill stays where it is: emptying must show at once, so it slows into place rather than speeding away.
    assert.deepEqual(saveMotion(false), {
      save: { duration: 240, curve: "decelerate" },
      unsave: { duration: 150, curve: "decelerate" },
      popScale: 1.2,
    });
  });

  it("fades a chip's yellow or an account type's blue in over 180 ms as it is chosen, and out the same way", () => {
    // The chip stays where it is: its yellow going must show from the first frame, as its check does.
    assert.deepEqual(fillMotion(false), { on: { duration: 180, curve: "decelerate" }, off: { duration: 180, curve: "decelerate" } });
  });

  it("pulses the grey Home shelves down to 0.55 and back, 700 ms each way, easing in and out, while they wait", () => {
    assert.deepEqual(skeletonPulse(false), { half: { duration: 700, curve: "standard" }, dimTo: 0.55 });
  });

  it("fades content in over 200 ms where it arrives (shelves, results, a My Books segment), without moving it", () => {
    assert.deepEqual(revealMotion(false), { duration: 200, curve: "decelerate" });
  });

  it("drops the Sort menu 8 into place over 180 ms as it fades in, and fades it out faster (150 ms, speeding up)", () => {
    // 150, not 120: at 120 the exit drew a single frame on the emulator, too short to read.
    assert.deepEqual(menuMotion(false), {
      enter: { duration: 180, curve: "decelerate" },
      exit: { duration: 150, curve: "accelerate" },
      drop: 8,
    });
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

  it("grows a held chip to 1.045 within 120 ms (the owner asked for 10% less than 1.05), so the press shows on a white chip too, without darkening it", () => {
    assert.deepEqual(chipPressMotion(false), { move: { duration: 120, curve: "decelerate" }, scale: 1.045, overlay: 0 });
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

  it("fades a toast in and out over 150 ms without moving it", () => {
    const toast = toastMotion(true);
    assert.equal(toast.enter.duration, 150);
    assert.equal(toast.exit.duration, 150);
    assert.equal(toast.rise, 0);
  });

  it("crossfades a Book's Save to and from yellow over 150 ms without the bookmark popping", () => {
    const save = saveMotion(true);
    assert.equal(save.save.duration, 150);
    assert.equal(save.unsave.duration, 150);
    assert.equal(save.popScale, 1);
  });

  it("crossfades a chosen chip or account type over 150 ms", () => {
    const fill = fillMotion(true);
    assert.equal(fill.on.duration, 150);
    assert.equal(fill.off.duration, 150);
  });

  it("keeps the grey Home shelves still", () => {
    assert.equal(skeletonPulse(true).dimTo, 1);
  });

  it("fades arriving content in over 150 ms", () => {
    assert.equal(revealMotion(true).duration, 150);
  });

  it("fades the Sort menu in and out over 150 ms without dropping it", () => {
    const menu = menuMotion(true);
    assert.equal(menu.enter.duration, 150);
    assert.equal(menu.exit.duration, 150);
    assert.equal(menu.drop, 0);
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

  it("runs the onboarding tour with full motion or jumps/crossfades when reduced", () => {
    const full = tourMotion(false);
    assert.deepEqual(full.enter, { duration: 220, curve: "decelerate" });
    assert.deepEqual(full.exit, { duration: 140, curve: "accelerate" });
    assert.deepEqual(full.spotlight, { duration: 280, curve: "decelerate" });
    assert.deepEqual(full.cardMove, { duration: 260, curve: "decelerate" });
    assert.deepEqual(full.copyOut, { duration: 120, curve: "accelerate" });
    assert.deepEqual(full.copyIn, { duration: 160, curve: "decelerate" });
    assert.deepEqual(full.ringOut, { duration: 120, curve: "accelerate" });
    assert.deepEqual(full.ringIn, { duration: 160, curve: "decelerate" });
    assert.equal(full.cardFromScale, 0.97);
    assert.equal(full.copySlidePx, 6);

    const reduced = tourMotion(true);
    assert.deepEqual(reduced.enter, { duration: 120, curve: "decelerate" });
    assert.deepEqual(reduced.exit, { duration: 120, curve: "accelerate" });
    assert.deepEqual(reduced.spotlight, { duration: 0, curve: "decelerate" });
    assert.deepEqual(reduced.cardMove, { duration: 0, curve: "decelerate" });
    assert.deepEqual(reduced.copyOut, { duration: 120, curve: "accelerate" });
    assert.deepEqual(reduced.copyIn, { duration: 120, curve: "decelerate" });
    assert.deepEqual(reduced.ringOut, { duration: 0, curve: "accelerate" });
    assert.deepEqual(reduced.ringIn, { duration: 0, curve: "decelerate" });
    assert.equal(reduced.cardFromScale, 1);
    assert.equal(reduced.copySlidePx, 0);
  });
});
