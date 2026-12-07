import type { SpotlightRect } from "./tourSteps";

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

/**
 * Turns a `measureInWindow` reading of a target into the overlay's coordinates.
 * The target lives in the app's window and the overlay in its Modal's window,
 * so both are measured and the overlay root's own position is subtracted.
 */
export function toOverlayRect(target: SpotlightRect, overlayOrigin: { x: number; y: number }): SpotlightRect {
  return {
    x: target.x - overlayOrigin.x,
    y: target.y - overlayOrigin.y,
    width: target.width,
    height: target.height,
  };
}

/**
 * The hole around a target: the target grown by `shape.pad`, then kept inside
 * the overlay. A side that would leave the overlay (a shelf row that runs off
 * the right edge, say) is brought in to the same distance from its edge as the
 * opposite side, so the hole stays centred on what is visible and its ring is
 * drawn whole.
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

/** True when two measured rects differ by less than `tolerance` on every side: the target has not moved. */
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
 * The size of the corner pieces of the scrim, drawn once and scaled down to the
 * hole's radius. It is at least the largest radius a tour hole takes, so the
 * pieces only ever shrink and stay sharp.
 */
export const CORNER_BASE = 48;

/**
 * Where each piece of the scrim sits for a cutout, as plain numbers. The scrim
 * is four slabs as large as the overlay (above, below, left of and right of the
 * hole) plus four corner pieces that round the hole's corners. The overlay
 * drives the same sums with `Animated` values on the native driver, so the hole
 * glides by moving and scaling views, never by laying them out again; this is
 * the one place the sums are written down, and the tests check they leave
 * exactly the hole uncovered.
 */
export function scrimPieces(cutout: SpotlightCutout, bounds: { width: number; height: number }) {
  const { x, y, width: w, height: h, radius: r } = cutout;
  const scale = r / CORNER_BASE;
  return {
    // Slabs are bounds-sized; each is moved so one of its edges lies on an edge of the hole.
    above: { translateX: 0, translateY: y - bounds.height },
    below: { translateX: 0, translateY: y + h },
    left: { translateX: x - bounds.width, translateY: 0 },
    right: { translateX: x + w, translateY: 0 },
    // Corner pieces are CORNER_BASE squares scaled from their top left corner.
    topLeft: { translateX: x, translateY: y, scale },
    topRight: { translateX: x + w - r, translateY: y, scale },
    bottomLeft: { translateX: x, translateY: y + h - r, scale },
    bottomRight: { translateX: x + w - r, translateY: y + h - r, scale },
  };
}
