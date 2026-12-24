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
  /** A change of state in place: the switch knob, a toast coming in. */
  state: 180,
  /** A toast going away: faster than it came. */
  toastExit: 150,
  /** A Book's Save filling yellow as its bookmark pops: the "it worked" of saving. */
  saveOn: 240,
  /** A Book's Save emptying: faster, and without the pop. */
  saveOff: 150,
  /** A chip's yellow or an account type's blue fading in or out as it is chosen. */
  fill: 180,
  /** Half a pulse of the grey Home shelves while they wait: dimming, or coming back. */
  skeletonHalf: 700,
  /** Content fading in where it arrives: shelves and results after loading, a My Books segment. */
  reveal: 200,
  /** The Sort menu dropping in under its chip. */
  menuEnter: 180,
  /** The Sort menu going away: faster than it came, the choice is made. */
  menuExit: 150,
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
  /** Spotlight onboarding tour overlay entrance and exit. */
  tourEnter: 220,
  tourExit: 140,
  /** Spotlight cutout gliding between targets. */
  tourSpotlight: 280,
  /** Coachmark card sliding between positions. */
  tourCardMove: 260,
  /** Coachmark step copy exiting and entering. */
  tourCopyOut: 120,
  tourCopyIn: 160,
  /** Spotlight ring fading out before glide and back in after layout. */
  tourRingOut: 120,
  tourRingIn: 160,
  /** Quick crossfade standing in for tour movement when motion is reduced. */
  tourReducedFade: 120,
} as const;

/**
 * `decelerate` slows into place (things arriving); `accelerate` speeds away
 * (things leaving); `standard` eases in and out, for a loop that neither
 * arrives nor leaves (the waiting shelves' pulse).
 */
export type Curve = "decelerate" | "accelerate" | "standard";

export interface Move {
  duration: number;
  curve: Curve;
}

/** How far a toast rises as it fades in. */
const TOAST_RISE = 12;
/** How far the floating tab bar drops as it steps aside. */
const TAB_BAR_TRAVEL = 24;
/** How far the waiting Home shelves dim at the low point of their pulse. */
const SKELETON_DIM = 0.55;
/** How far the Sort menu drops into place as it fades in. */
const MENU_DROP = 8;
/** How large a Book's bookmark pops as it is saved, before it settles back. */
const SAVE_POP_SCALE = 1.2;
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
const CHIP_PRESS_SCALE = 1.045;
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

/** A toast coming in as it fades in and rises `rise` dp, and going away the same way back, faster. */
export function toastMotion(reduced: boolean): { enter: Move; exit: Move; rise: number } {
  if (reduced) return { enter: arrive(durations.reduced), exit: leave(durations.reduced), rise: 0 };
  return { enter: arrive(durations.state), exit: leave(durations.toastExit), rise: TOAST_RISE };
}

/**
 * A Book's Save: saving fills it yellow as its bookmark pops to `popScale` and
 * settles; removing empties it, faster, with no pop (1: no pop).
 */
export function saveMotion(reduced: boolean): { save: Move; unsave: Move; popScale: number } {
  // Emptying decelerates too: the pill stays put, so the change must show from its first frame.
  if (reduced) return { save: arrive(durations.reduced), unsave: arrive(durations.reduced), popScale: 1 };
  return { save: arrive(durations.saveOn), unsave: arrive(durations.saveOff), popScale: SAVE_POP_SCALE };
}

/** Content fading in, in place, where it arrives: after loading, or a My Books segment just chosen. */
export function revealMotion(reduced: boolean): Move {
  return arrive(reduced ? durations.reduced : durations.reveal);
}

/** The Sort menu: it fades in as it drops `drop` dp into place, and fades out faster. */
export function menuMotion(reduced: boolean): { enter: Move; exit: Move; drop: number } {
  if (reduced) return { enter: arrive(durations.reduced), exit: leave(durations.reduced), drop: 0 };
  return { enter: arrive(durations.menuEnter), exit: leave(durations.menuExit), drop: MENU_DROP };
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

/** A chip or an account type being chosen: its colour fades in, and fades out when it is no longer chosen. */
export function fillMotion(reduced: boolean): { on: Move; off: Move } {
  // Both ways decelerate: the control stays put, so its colour must start to change on the first frame.
  if (reduced) return { on: arrive(durations.reduced), off: arrive(durations.reduced) };
  return { on: arrive(durations.fill), off: arrive(durations.fill) };
}

/** The grey Home shelves while they wait: they dim to `dimTo` and come back, `half` each way (1: they stay still). */
export function skeletonPulse(reduced: boolean): { half: Move; dimTo: number } {
  return { half: { duration: durations.skeletonHalf, curve: "standard" }, dimTo: reduced ? 1 : SKELETON_DIM };
}

/** The spotlight onboarding tour overlay: entrance, exit, spotlight glide, card slide, copy crossfade, and ring fade. */
export function tourMotion(reduced: boolean): {
  enter: Move;
  exit: Move;
  spotlight: Move;
  cardMove: Move;
  copyOut: Move;
  copyIn: Move;
  ringOut: Move;
  ringIn: Move;
  cardFromScale: number;
  copySlidePx: number;
} {
  if (reduced) {
    return {
      enter: arrive(durations.tourReducedFade),
      exit: leave(durations.tourReducedFade),
      spotlight: arrive(0),
      cardMove: arrive(0),
      copyOut: leave(durations.tourReducedFade),
      copyIn: arrive(durations.tourReducedFade),
      ringOut: leave(0),
      ringIn: arrive(0),
      cardFromScale: 1,
      copySlidePx: 0,
    };
  }
  return {
    enter: arrive(durations.tourEnter),
    exit: leave(durations.tourExit),
    spotlight: arrive(durations.tourSpotlight),
    cardMove: arrive(durations.tourCardMove),
    copyOut: leave(durations.tourCopyOut),
    copyIn: arrive(durations.tourCopyIn),
    ringOut: leave(durations.tourRingOut),
    ringIn: arrive(durations.tourRingIn),
    cardFromScale: 0.97,
    copySlidePx: 6,
  };
}
