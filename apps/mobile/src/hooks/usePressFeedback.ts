import { useCallback, useMemo, useState } from "react";
import { Animated } from "react-native";
import { animate, chipPressMotion, pressMotion } from "../theme/motion";
import type { Move } from "../theme/motion";
import { useReducedMotion } from "./useReducedMotion";

/**
 * One `Animated.Value` per control, made once (not on every render): 0 at rest,
 * 1 while held. `enabled` false leaves a press unanswered.
 */
function usePressed(enabled: boolean, move: Move) {
  const [pressed] = useState(() => new Animated.Value(0));
  const onPressIn = useCallback(() => {
    if (enabled) animate(pressed, 1, move).start();
  }, [enabled, pressed, move]);
  const onPressOut = useCallback(() => {
    animate(pressed, 0, move).start();
  }, [pressed, move]);
  const handlers = useMemo(() => ({ onPressIn, onPressOut }), [onPressIn, onPressOut]);
  return { pressed, handlers };
}

/**
 * The press acknowledgment of the Motion Thesis for buttons: while held, a
 * button dims to 0.85 and, with `shrink` (filled buttons), shrinks to 0.98.
 * Reduced motion keeps the dimming and drops the shrink. Spread `handlers` on
 * the Pressable and put `style` on the animated view that should react.
 */
export function usePressFeedback({ shrink, enabled }: { shrink: boolean; enabled: boolean }) {
  const reduced = useReducedMotion();
  const motion = useMemo(() => pressMotion({ shrink, reduced }), [shrink, reduced]);
  const { pressed, handlers } = usePressed(enabled, motion.move);

  const style = useMemo(() => {
    const opacity = pressed.interpolate({ inputRange: [0, 1], outputRange: [1, motion.opacity] });
    if (motion.scale === 1) return { opacity };
    const scale = pressed.interpolate({ inputRange: [0, 1], outputRange: [1, motion.scale] });
    return { opacity, transform: [{ scale }] };
  }, [pressed, motion.opacity, motion.scale]);

  return { style, handlers };
}

/**
 * The press of a chip (Chip, the Filters sheet's Subject options): while held
 * it grows to 1.045, which shows on a white chip as well as a yellow one. With
 * reduced motion it keeps its size and darkens instead: put `overlay` (null
 * with full motion) on a `PressOverlay` inside the chip. Spread `handlers` on
 * the Pressable and put `style` on the view that should grow.
 */
export function useChipPressFeedback({ enabled }: { enabled: boolean }) {
  const reduced = useReducedMotion();
  const motion = useMemo(() => chipPressMotion(reduced), [reduced]);
  const { pressed, handlers } = usePressed(enabled, motion.move);

  const style = useMemo(() => {
    if (motion.scale === 1) return {};
    return { transform: [{ scale: pressed.interpolate({ inputRange: [0, 1], outputRange: [1, motion.scale] }) }] };
  }, [pressed, motion.scale]);
  const overlay = useMemo(() => {
    if (motion.overlay === 0) return null;
    return { opacity: pressed.interpolate({ inputRange: [0, 1], outputRange: [0, motion.overlay] }) };
  }, [pressed, motion.overlay]);

  return { style, overlay, handlers };
}
