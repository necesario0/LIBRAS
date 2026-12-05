import { useSyncExternalStore } from "react";
import { AccessibilityInfo } from "react-native";
import { createReduceMotionStore } from "./reduceMotionStore";

const store = createReduceMotionStore(AccessibilityInfo);

/**
 * True when the Member turned on the system's reduce motion setting (Android:
 * "Remove animations"). Follows the setting while the app is open. Every
 * animation of the app reads it: with it on, movement gives way to a short
 * crossfade or no animation at all (DESIGN.md, Motion).
 */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(store.subscribe, store.get);
}
