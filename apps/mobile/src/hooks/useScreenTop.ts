import { useSafeAreaInsets } from "react-native-safe-area-context";
import { spacing, statusBarHeight } from "../theme/tokens";

/**
 * How far down the content of a screen starts. The Figma frames reserve 62 pt
 * for the iPhone status bar and position everything from there; an Android
 * status bar is shorter, so the design's space is kept, never less.
 */
export function useScreenTop(): number {
  const { top } = useSafeAreaInsets();
  return Math.max(top, statusBarHeight);
}

/**
 * Bottom padding that clears Android's 3-button navigation bar (or gesture bar)
 * plus a consistent breathing room (`spacing.xxl` by default).
 */
export function useScreenBottom(extra: number = spacing.xxl): number {
  const { bottom } = useSafeAreaInsets();
  return bottom + extra;
}
