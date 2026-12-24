import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CORNER_BASE, computeCoachmarkLayout, computeScrimPieces, sameRect, scrimPieces, spotlightCutout, toOverlayRect } from "../src/onboarding/tourGeometry";
import type { ScrimOps, SpotlightCutout } from "../src/onboarding/tourGeometry";
import { getTourSteps } from "../src/onboarding/tourController";

// The Medium_Phone emulator: 1080 x 2274 px at 2.625, so 411.4 x 866.3 dp, with a 24 dp status bar.
const PHONE = { width: 411.4, height: 866.3, margin: 4 };
const CARD_RADIUS = 16;

describe("spotlight cutout", () => {
  it("keeps the overlay's own window offset out of the target's position", () => {
    assert.deepEqual(toOverlayRect({ x: 30, y: 160, width: 100, height: 40 }, { x: 0, y: 24 }), {
      x: 30,
      y: 136,
      width: 100,
      height: 40,
    });
  });

  it("grows a target that fits on screen evenly on every side", () => {
    // The Home search bar: 18 dp from each side of the screen.
    const bar = { x: 18, y: 133, width: 375.4, height: 47 };
    const cutout = spotlightCutout(bar, { kind: "pill", pad: 6 }, PHONE, CARD_RADIUS);
    assert.deepEqual(cutout, { x: 12, y: 127, width: 387.4, height: 59, radius: 29.5 });
    assert.equal(cutout.x, PHONE.width - (cutout.x + cutout.width), "as much room on the left as on the right");
  });

  it("never lets the hole, and so its ring, leave the screen", () => {
    // A full-width wrapper, as the search bar's padded parent was: before, the hole began at 0 and ran 12 dp past the right edge.
    const wrapper = { x: 0, y: 133, width: 411.4, height: 47 };
    const cutout = spotlightCutout(wrapper, { kind: "pill", pad: 6 }, PHONE, CARD_RADIUS);
    assert.equal(cutout.x, PHONE.margin);
    assert.equal(cutout.x + cutout.width, PHONE.width - PHONE.margin);
  });

  it("brings a row that runs off one edge in to the same margin as the other side", () => {
    // The first Home shelf: its covers scroll under the right edge of the screen.
    const shelf = { x: 18, y: 213, width: 500, height: 280 };
    const cutout = spotlightCutout(shelf, { kind: "card", pad: 8 }, PHONE, CARD_RADIUS);
    assert.equal(cutout.x, 10);
    assert.ok(Math.abs(PHONE.width - (cutout.x + cutout.width) - 10) < 1e-9, "10 dp from the right edge as from the left");
    assert.equal(cutout.radius, CARD_RADIUS);
  });

  it("clips a target taller than the screen to the screen", () => {
    // The whole shelves column, as step 2 measured before: it ran under the tab bar and off the bottom.
    const column = { x: 18, y: 213, width: 375.4, height: 1400 };
    const cutout = spotlightCutout(column, { kind: "card", pad: 8 }, PHONE, CARD_RADIUS);
    assert.ok(cutout.y + cutout.height <= PHONE.height - PHONE.margin);
  });

  it("insets a tab's hole inside the floating tab bar", () => {
    // My Books in the 70 dp bar (68 dp inside its hairline), 14 dp from the screen's sides, 18 dp up.
    const tab = { x: 109.3, y: 781.3, width: 95.8, height: 68 };
    const step = getTourSteps(true).find((s) => s.id === "tab-my-books");
    assert.ok(step);
    const cutout = spotlightCutout(tab, { kind: step.highlightShape, pad: step.targetPad }, PHONE, CARD_RADIUS);
    assert.ok(cutout.y > tab.y && cutout.y + cutout.height < tab.y + tab.height, "the hole stays inside the bar");
    assert.ok(cutout.x > tab.x && cutout.x + cutout.width < tab.x + tab.width, "and inside its tab");
    assert.equal(cutout.radius, cutout.height / 2);
  });

  it("gives every step a pad that keeps a tab target inside the bar and the rest outside its target", () => {
    for (const canBorrow of [true, false]) {
      for (const step of getTourSteps(canBorrow)) {
        if (step.id.startsWith("tab-")) assert.ok(step.targetPad < 0, step.id);
        else assert.ok(step.targetPad > 0, step.id);
      }
    }
  });
});

describe("measuring a target", () => {
  it("treats sub-pixel jitter as the same place and a move as a change", () => {
    const a = { x: 10, y: 20, width: 30, height: 40 };
    assert.equal(sameRect(a, { ...a, y: 20.2 }), true);
    assert.equal(sameRect(a, { ...a, y: 44 }), false);
    assert.equal(sameRect(null, null), true);
    assert.equal(sameRect(a, null), false);
  });
});

describe("spotlight scrim pieces", () => {
  const bounds = { width: PHONE.width, height: PHONE.height };

  function covered(cutout: SpotlightCutout, px: number, py: number): boolean {
    const p = scrimPieces(cutout, bounds);
    const slab = (t: { translateX: number; translateY: number }) =>
      px >= t.translateX && px < t.translateX + bounds.width && py >= t.translateY && py < t.translateY + bounds.height;
    if (slab(p.above) || slab(p.below) || slab(p.left) || slab(p.right)) return true;
    // A corner piece covers its square except the quarter circle around the hole's inner corner.
    const corners = [
      { t: p.topLeft, cx: 1, cy: 1 },
      { t: p.topRight, cx: 0, cy: 1 },
      { t: p.bottomLeft, cx: 1, cy: 0 },
      { t: p.bottomRight, cx: 0, cy: 0 },
    ];
    return corners.some(({ t, cx, cy }) => {
      const size = CORNER_BASE * t.scale;
      const lx = px - t.translateX;
      const ly = py - t.translateY;
      if (lx < 0 || ly < 0 || lx >= size || ly >= size) return false;
      return Math.hypot(lx - cx * size, ly - cy * size) > size;
    });
  }

  function insideRoundedRect(c: SpotlightCutout, px: number, py: number): boolean {
    if (px < c.x || px >= c.x + c.width || py < c.y || py >= c.y + c.height) return false;
    const nx = Math.min(Math.max(px, c.x + c.radius), c.x + c.width - c.radius);
    const ny = Math.min(Math.max(py, c.y + c.radius), c.y + c.height - c.radius);
    return Math.hypot(px - nx, py - ny) <= c.radius;
  }

  for (const [name, cutout] of [
    ["a pill", { x: 12, y: 127, width: 387.4, height: 59, radius: 29.5 }],
    ["a card", { x: 10, y: 205, width: 391.4, height: 296, radius: 16 }],
    ["a tab", { x: 114.3, y: 786.3, width: 85.8, height: 58, radius: 29 }],
  ] as const) {
    it(`dims everything but the hole of ${name}`, () => {
      for (let py = 0.25; py < bounds.height; py += 1.5) {
        for (let px = 0.25; px < bounds.width; px += 1.5) {
          const hole = insideRoundedRect(cutout, px, py);
          // Points within a hair of the hole's curve are left to anti-aliasing.
          const nearEdge =
            insideRoundedRect({ ...cutout, x: cutout.x - 0.6, y: cutout.y - 0.6, width: cutout.width + 1.2, height: cutout.height + 1.2, radius: cutout.radius + 0.6 }, px, py) &&
            !insideRoundedRect({ ...cutout, x: cutout.x + 0.6, y: cutout.y + 0.6, width: cutout.width - 1.2, height: cutout.height - 1.2, radius: Math.max(0, cutout.radius - 0.6) }, px, py);
          if (nearEdge) continue;
          assert.equal(covered(cutout, px, py), !hole, `${name} at (${px}, ${py})`);
        }
      }
    });
  }
});

describe("coachmark placement", () => {
  it("puts the card below the first shelf without covering it", () => {
    const insets = { top: 24, bottom: 0 };
    const shelf = spotlightCutout({ x: 18, y: 213, width: 500, height: 280 }, { kind: "card", pad: 8 }, PHONE, CARD_RADIUS);
    const cardHeight = 230;
    const layout = computeCoachmarkLayout(shelf, PHONE, cardHeight, insets);
    assert.equal(layout.placement, "below");
    assert.ok(layout.top >= shelf.y + shelf.height);
    assert.ok(layout.top + cardHeight <= PHONE.height);
  });

  it("builds identical scrim formulas through a symbolic ScrimOps adapter", () => {
    const ops: ScrimOps<string> = {
      add: (a, b) => `(${a}+${b})`,
      sub: (a, b) => `(${a}-${b})`,
      scale: (a, factor) => `(${a}*${factor})`,
      offset: (a, delta) => `(${a}${delta >= 0 ? "+" : ""}${delta})`,
    };
    const pieces = computeScrimPieces({ x: "x", y: "y", width: "w", height: "h", radius: "r" }, { width: 400, height: 800 }, ops);
    assert.equal(pieces.above.translateY, "(y-800)");
    assert.equal(pieces.below.translateY, "(y+h)");
    assert.equal(pieces.left.translateX, "(x-400)");
    assert.equal(pieces.right.translateX, "(x+w)");
    assert.equal(pieces.topRight.translateX, "((x+w)-r)");
    assert.equal(pieces.bottomRight.translateY, "((y+h)-r)");
    assert.equal(pieces.topLeft.scale, `(r*${1 / CORNER_BASE})`);
  });
});
