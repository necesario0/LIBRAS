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
  /** A press acknowledged: Button, Chip, a Filters sheet Subject option. */
  press: 120,
  /** A tab's icon settling as the tab becomes active. */
  tabFocus: 140,
  /** A change of state in place: the switch knob, a toast. */
  state: 180,
  /** A confirm dialog and its scrim coming in. */
  dialogEnter: 220,
  /** A confirm dialog going away: faster than it came, the answer is given. */
  dialogExit: 150,
  /** The My Books segment highlight gliding to the chosen segment. */
  segment: 200,
  /** The floating tab bar coming back. */
  tabBarShow: 220,
  /** The floating tab bar stepping aside: faster than it comes back. */
  tabBarHide: 180,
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

/** How far a toast rises as it fades in. */
const TOAST_RISE = 12;
/** How far the floating tab bar drops as it steps aside. */
const TAB_BAR_TRAVEL = 24;
/** The scale a tab's icon settles from when the tab becomes active. */
const TAB_FOCUS_FROM_SCALE = 0.92;
/** The scale a confirm dialog grows from: low enough that the growth reads through the fade. */
const DIALOG_FROM_SCALE = 0.9;
/** How a pressed button dims, and how a filled button shrinks. */
const PRESS_OPACITY = 0.85;
const PRESS_SCALE = 0.98;
/**
 * How a held chip grows. Dimming does not show on a white chip over a white
 * screen; growing shows on every chip.
 */
const CHIP_PRESS_SCALE = 1.05;
/** With reduced motion a held chip darkens instead: a black layer at this opacity. */
const CHIP_PRESS_OVERLAY = 0.08;

const arrive = (duration: number): Move => ({ duration, curve: "decelerate" });
const leave = (duration: number): Move => ({ duration, curve: "accelerate" });

/** A bottom sheet coming up and going down. */
export function sheetMotion(reduced: boolean): { enter: Move; exit: Move } {
  if (reduced) return { enter: arrive(durations.reduced), exit: leave(durations.reduced) };
  return { enter: arrive(durations.sheetEnter), exit: leave(durations.sheetExit) };
}

/**
 * How far a bottom sheet slides, 0 for a crossfade: its own measured height,
 * so it starts and ends just out of sight whatever its content. Until it has
 * been measured, a whole screen, so its first frame shows nothing.
 */
export function sheetTravel({
  reduced,
  sheetHeight,
  screenHeight,
}: {
  reduced: boolean;
  sheetHeight: number | undefined;
  screenHeight: number;
}): number {
  if (reduced) return 0;
  return sheetHeight ?? screenHeight;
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

/**
 * A confirm dialog: it comes in as it and its scrim fade in and it grows from
 * `fromScale`, and goes away the same way back, faster.
 */
export function dialogMotion(reduced: boolean): { enter: Move; exit: Move; fromScale: number } {
  if (reduced) return { enter: arrive(durations.reduced), exit: leave(durations.reduced), fromScale: 1 };
  return { enter: arrive(durations.dialogEnter), exit: leave(durations.dialogExit), fromScale: DIALOG_FROM_SCALE };
}

/** The My Books segment highlight moving to the chosen segment. A duration of 0 means it jumps. */
export function segmentMotion(reduced: boolean): Move {
  return arrive(reduced ? 0 : durations.segment);
}

/** The floating tab bar stepping aside and coming back: it fades and drops `travel` dp. */
export function tabBarMotion(reduced: boolean): { show: Move; hide: Move; travel: number } {
  if (reduced) return { show: arrive(durations.reduced), hide: leave(durations.reduced), travel: 0 };
  return { show: arrive(durations.tabBarShow), hide: leave(durations.tabBarHide), travel: TAB_BAR_TRAVEL };
}

/** A tab becoming active: its icon settles from `fromScale` (1: no settle). */
export function tabFocusMotion(reduced: boolean): { move: Move; fromScale: number } {
  return { move: arrive(durations.tabFocus), fromScale: reduced ? 1 : TAB_FOCUS_FROM_SCALE };
}

/** A button's press: how far it dims and shrinks while held. `shrink` is for filled buttons. */
export function pressMotion({ shrink, reduced }: { shrink: boolean; reduced: boolean }): { move: Move; opacity: number; scale: number } {
  return { move: arrive(durations.press), opacity: PRESS_OPACITY, scale: shrink && !reduced ? PRESS_SCALE : 1 };
}

/**
 * A chip's press: while held it grows to `scale`. With reduced motion it keeps
 * its size and a black layer over it rises to `overlay` opacity instead.
 */
export function chipPressMotion(reduced: boolean): { move: Move; scale: number; overlay: number } {
  if (reduced) return { move: arrive(durations.press), scale: 1, overlay: CHIP_PRESS_OVERLAY };
  return { move: arrive(durations.press), scale: CHIP_PRESS_SCALE, overlay: 0 };
}
