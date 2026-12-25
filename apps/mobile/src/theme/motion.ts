import { Animated, Easing } from "react-native";
import type { Curve, Move } from "./motionPlan";

export {
  chipPressMotion,
  dialogMotion,
  durations,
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
} from "./motionPlan";
export type { Curve, Move } from "./motionPlan";

/** The two curves of the Motion Thesis: things arriving slow into place, things leaving speed away. */
export const easings: Record<Curve, (value: number) => number> = {
  decelerate: Easing.out(Easing.cubic),
  accelerate: Easing.in(Easing.cubic),
  standard: Easing.inOut(Easing.ease),
};

/** An `Animated.timing` of `value` to `toValue` with a move of the Motion Thesis, on the native driver. */
export function animate(value: Animated.Value, toValue: number, move: Move): Animated.CompositeAnimation {
  return Animated.timing(value, { toValue, duration: move.duration, easing: easings[move.curve], useNativeDriver: true });
}
