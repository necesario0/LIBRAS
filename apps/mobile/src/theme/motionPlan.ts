/**
 * The Motion Thesis of the mobile app (DESIGN.md, Motion): how long each
 * moving part takes and how it moves, with full motion and when the Member
 * asked the system to reduce motion. Plain values with no React Native import,
 * so the unit tests can read them; `motion.ts` adds the easing curves and the
 * components animate with both.
 *
 * Only transform and opacity move, on the native driver.
 */

/** Milliseconds. */
export const durations = {
  /** A press acknowledged: Button, Chip. */
  press: 120,
  /** A change of state in place: the switch knob, a toast, a confirm dialog. */
  state: 180,
  /** A bottom sheet coming up. */
  sheetEnter: 280,
  /** A bottom sheet going down: faster than it came, it is no longer the focus. */
  sheetExit: 180,
  /** Any opacity crossfade standing in for movement when motion is reduced. */
  reduced: 150,
} as const;

/** `decelerate` slows into place (things arriving); `accelerate` speeds away (things leaving). */
export type Curve = "decelerate" | "accelerate";

export interface Move {
  duration: number;
  curve: Curve;
}

/** How far a bottom sheet travels up from below, in dp (the distance of the earlier 220 ms slide). */
const SHEET_TRAVEL = 400;
/** How far a toast rises as it fades in. */
const TOAST_RISE = 12;
/** The scale a confirm dialog grows from. */
const DIALOG_FROM_SCALE = 0.96;
/** How a pressed control dims, and how a filled primary or accent button shrinks. */
const PRESS_OPACITY = 0.85;
const PRESS_SCALE = 0.98;

const arrive = (duration: number): Move => ({ duration, curve: "decelerate" });
const leave = (duration: number): Move => ({ duration, curve: "accelerate" });

/** A bottom sheet: `travel` is the distance it slides, 0 for a crossfade. */
export function sheetMotion(reduced: boolean): { enter: Move; exit: Move; travel: number } {
  if (reduced) return { enter: arrive(durations.reduced), exit: leave(durations.reduced), travel: 0 };
  return { enter: arrive(durations.sheetEnter), exit: leave(durations.sheetExit), travel: SHEET_TRAVEL };
}

/** The switch knob sliding between off and on. A duration of 0 means it jumps. */
export function switchMotion(reduced: boolean): Move {
  return arrive(reduced ? 0 : durations.state);
}

/** A toast appearing: it fades in and rises `rise` dp. */
export function toastMotion(reduced: boolean): { move: Move; rise: number } {
  if (reduced) return { move: arrive(durations.reduced), rise: 0 };
  return { move: arrive(durations.state), rise: TOAST_RISE };
}

/** A confirm dialog appearing: it fades in and grows from `fromScale`. */
export function dialogMotion(reduced: boolean): { move: Move; fromScale: number } {
  if (reduced) return { move: arrive(durations.reduced), fromScale: 1 };
  return { move: arrive(durations.state), fromScale: DIALOG_FROM_SCALE };
}

/** A press: how far the control dims and shrinks while held. `shrink` is for filled primary and accent buttons. */
export function pressMotion({ shrink, reduced }: { shrink: boolean; reduced: boolean }): { move: Move; opacity: number; scale: number } {
  return { move: arrive(durations.press), opacity: PRESS_OPACITY, scale: shrink && !reduced ? PRESS_SCALE : 1 };
}
