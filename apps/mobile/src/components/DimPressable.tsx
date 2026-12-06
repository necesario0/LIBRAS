import { useCallback } from "react";
import { Animated, Pressable } from "react-native";
import type { GestureResponderEvent, PressableProps, StyleProp, ViewStyle } from "react-native";
import { usePressFeedback } from "../hooks/usePressFeedback";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type DimPressableProps = Omit<PressableProps, "style"> & {
  style?: StyleProp<ViewStyle>;
  /** A filled button: it also shrinks to 0.98 while held, as `Button` does (not with reduced motion). */
  shrink?: boolean;
};

/**
 * A Pressable that acknowledges a press the way buttons do (DESIGN.md, Motion:
 * press): it dims to 0.85 in 120 ms while held, with reduced motion too. For
 * the surfaces that open something (a list row, a shelf cover, a tab, the
 * search bar, the back button): it dims itself, so its layout, testID and
 * accessibility props stay exactly as a plain Pressable's. A disabled one, or
 * one without `onPress`, does not dim.
 */
export function DimPressable({ style, disabled, shrink = false, onPressIn, onPressOut, ...rest }: DimPressableProps) {
  const enabled = disabled !== true && rest.onPress != null;
  const press = usePressFeedback({ shrink, enabled });
  const { onPressIn: dimIn, onPressOut: dimOut } = press.handlers;

  const handlePressIn = useCallback(
    (event: GestureResponderEvent) => {
      dimIn();
      onPressIn?.(event);
    },
    [dimIn, onPressIn],
  );
  const handlePressOut = useCallback(
    (event: GestureResponderEvent) => {
      dimOut();
      onPressOut?.(event);
    },
    [dimOut, onPressOut],
  );

  return <AnimatedPressable {...rest} disabled={disabled} onPressIn={handlePressIn} onPressOut={handlePressOut} style={[style, press.style]} />;
}
