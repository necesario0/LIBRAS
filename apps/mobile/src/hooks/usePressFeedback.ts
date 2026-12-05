import { useCallback, useMemo, useRef } from "react";
import { Animated } from "react-native";
import { animate, pressMotion } from "../theme/motion";
import { useReducedMotion } from "./useReducedMotion";

/**
 * The press acknowledgment of the Motion Thesis: while held, a control dims to
 * 0.85 and, with `shrink` (filled primary and accent buttons), shrinks to 0.98.
 * Reduced motion keeps the dimming and drops the shrink. Spread `handlers` on
 * the Pressable and put `style` on the animated view that should react.
 */
export function usePressFeedback({ shrink, enabled }: { shrink: boolean; enabled: boolean }) {
  const reduced = useReducedMotion();
  const pressed = useRef(new Animated.Value(0)).current;
  const motion = useMemo(() => pressMotion({ shrink, reduced }), [shrink, reduced]);

  const onPressIn = useCallback(() => {
    if (enabled) animate(pressed, 1, motion.move).start();
  }, [enabled, pressed, motion.move]);
  const onPressOut = useCallback(() => {
    animate(pressed, 0, motion.move).start();
  }, [pressed, motion.move]);

  const style = useMemo(() => {
    const opacity = pressed.interpolate({ inputRange: [0, 1], outputRange: [1, motion.opacity] });
    if (motion.scale === 1) return { opacity };
    const scale = pressed.interpolate({ inputRange: [0, 1], outputRange: [1, motion.scale] });
    return { opacity, transform: [{ scale }] };
  }, [pressed, motion.opacity, motion.scale]);

  return { style, handlers: { onPressIn, onPressOut } };
}
