/** A measured rectangle in window or overlay coordinates. */
export interface SpotlightRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The hole the spotlight scrim leaves open around a tour target, in the overlay's coordinates. */
export interface SpotlightCutout extends SpotlightRect {
  /** Corner radius of the hole. */
  radius: number;
}

/** How a cutout is drawn around its target. */
export interface CutoutShape {
  /** "pill" rounds the short sides fully; "card" uses `cardRadius`. */
  kind: "pill" | "card";
  /** Space between the target's edge and the hole's edge. Negative insets the hole inside the target. */
  pad: number;
}

/** The overlay's size and the space the cutout and its ring must stay clear of at each edge. */
export interface SpotlightBounds {
  width: number;
  height: number;
  /** Smallest distance between the hole and an edge of the overlay, so the ring around it is never cut off. */
  margin: number;
}

/** Where the Paper White coachmark card sits relative to the cutout. */
export interface CoachmarkLayout {
  top: number;
  placement: "above" | "below" | "center";
}

const CARD_GAP = 16;

/**
 * The size of the corner pieces of the scrim, drawn once and scaled down to the
 * hole's radius. It is at least the largest radius a tour hole takes, so the
 * pieces only ever shrink and stay sharp.
 */
export const CORNER_BASE = 48;

/**
 * Turns a `measureInWindow` reading of a target into the overlay's coordinates.
 */
export function toOverlayRect(target: SpotlightRect, overlayOrigin: { x: number; y: number }): SpotlightRect {
  return {
    x: target.x - overlayOrigin.x,
    y: target.y - overlayOrigin.y,
    width: target.width,
    height: target.height,
  };
}

/** Keeps the span [start, start + size] inside [margin, extent - margin], mirroring the margin of the side that fits. */
function clampSpan(start: number, size: number, extent: number, margin: number): [number, number] {
  const end = start + size;
  const startOut = start < margin;
  const endOut = end > extent - margin;
  if (startOut && endOut) return [margin, Math.max(0, extent - margin * 2)];
  if (endOut) {
    const inset = Math.max(margin, start);
    return [start, Math.max(0, extent - inset - start)];
  }
  if (startOut) {
    const inset = Math.max(margin, extent - end);
    return [inset, Math.max(0, end - inset)];
  }
  return [start, size];
}

/**
 * The hole around a target: grown by `shape.pad`, then kept inside the overlay.
 */
export function spotlightCutout(
  target: SpotlightRect,
  shape: CutoutShape,
  bounds: SpotlightBounds,
  cardRadius: number,
): SpotlightCutout {
  const [x, width] = clampSpan(target.x - shape.pad, target.width + shape.pad * 2, bounds.width, bounds.margin);
  const [y, height] = clampSpan(target.y - shape.pad, target.height + shape.pad * 2, bounds.height, bounds.margin);
  const radius = shape.kind === "pill" ? height / 2 : Math.min(cardRadius, height / 2, width / 2);
  return { x, y, width, height, radius };
}

/** True when two measured rects differ by less than `tolerance` on every side. */
export function sameRect(a: SpotlightRect | null, b: SpotlightRect | null, tolerance = 0.5): boolean {
  if (a === null || b === null) return a === b;
  return (
    Math.abs(a.x - b.x) < tolerance &&
    Math.abs(a.y - b.y) < tolerance &&
    Math.abs(a.width - b.width) < tolerance &&
    Math.abs(a.height - b.height) < tolerance
  );
}

/**
 * Computes the vertical position of the Paper White coachmark card so it never
 * overlaps the spotlighted target cutout and stays within safe screen insets.
 */
export function computeCoachmarkLayout(
  target: SpotlightRect | null,
  window: { width: number; height: number },
  cardHeight: number,
  insets: { top: number; bottom: number },
): CoachmarkLayout {
  const minTop = insets.top + 12;
  const maxTop = Math.max(minTop, window.height - insets.bottom - cardHeight - 12);

  if (target === null) {
    const centered = Math.round((window.height - cardHeight) / 2);
    return {
      top: Math.min(maxTop, Math.max(minTop, centered)),
      placement: "center",
    };
  }

  const spaceBelow = window.height - insets.bottom - (target.y + target.height) - CARD_GAP;
  const spaceAbove = target.y - insets.top - CARD_GAP;

  if (spaceBelow >= cardHeight || spaceBelow >= spaceAbove) {
    const belowTop = target.y + target.height + CARD_GAP;
    return {
      top: Math.min(maxTop, Math.max(minTop, belowTop)),
      placement: "below",
    };
  }

  const aboveTop = target.y - CARD_GAP - cardHeight;
  return {
    top: Math.min(maxTop, Math.max(minTop, aboveTop)),
    placement: "above",
  };
}

/** Arithmetic operations used to compute scrim piece transforms over either plain numbers or `Animated` nodes. */
export interface ScrimOps<T> {
  add(a: T, b: T): T;
  sub(a: T, b: T): T;
  scale(a: T, factor: number): T;
  offset(a: T, delta: number): T;
}

/** Plain-number adapter for `computeScrimPieces`, used by tests and static geometry checks. */
export const NUMBER_SCRIM_OPS: ScrimOps<number> = {
  add: (a, b) => a + b,
  sub: (a, b) => a - b,
  scale: (a, factor) => a * factor,
  offset: (a, delta) => a + delta,
};

/**
 * The single source of truth for the scrim's four slab and four corner pieces.
 * Tests pass `NUMBER_SCRIM_OPS` and the overlay passes an `Animated` adapter,
 * so the exact formulas verified by unit tests run on the native driver.
 */
export function computeScrimPieces<T>(
  hole: { x: T; y: T; width: T; height: T; radius: T },
  bounds: { width: number; height: number },
  ops: ScrimOps<T>,
) {
  const cornerScale = ops.scale(hole.radius, 1 / CORNER_BASE);
  const right = ops.add(hole.x, hole.width);
  const bottom = ops.add(hole.y, hole.height);
  return {
    above: { translateY: ops.offset(hole.y, -bounds.height) },
    below: { translateY: bottom },
    left: { translateX: ops.offset(hole.x, -bounds.width) },
    right: { translateX: right },
    topLeft: { translateX: hole.x, translateY: hole.y, scale: cornerScale },
    topRight: { translateX: ops.sub(right, hole.radius), translateY: hole.y, scale: cornerScale },
    bottomLeft: { translateX: hole.x, translateY: ops.sub(bottom, hole.radius), scale: cornerScale },
    bottomRight: { translateX: ops.sub(right, hole.radius), translateY: ops.sub(bottom, hole.radius), scale: cornerScale },
  };
}

/** Plain-number scrim piece transforms for a cutout, used by geometry tests. */
export function scrimPieces(cutout: SpotlightCutout, bounds: { width: number; height: number }) {
  const p = computeScrimPieces(cutout, bounds, NUMBER_SCRIM_OPS);
  return {
    above: { translateX: 0, translateY: p.above.translateY },
    below: { translateX: 0, translateY: p.below.translateY },
    left: { translateX: p.left.translateX, translateY: 0 },
    right: { translateX: p.right.translateX, translateY: 0 },
    topLeft: p.topLeft,
    topRight: p.topRight,
    bottomLeft: p.bottomLeft,
    bottomRight: p.bottomRight,
  };
}
