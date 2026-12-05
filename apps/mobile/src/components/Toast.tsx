import { useEffect, useRef } from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { animate, toastMotion } from "../theme/motion";
import { colors, fontFamily, fontSize, lineHeightFor, radii, spacing } from "../theme/tokens";

/** The vertical padding of the toast and the line height of its text. */
const TOAST_PADDING = spacing.inset;
const TOAST_LINE = lineHeightFor(fontSize.small);

/**
 * The height of a one-line toast. A screen whose last line would sit where the
 * toast lands reserves this much (plus its gap) below that line.
 */
export const TOAST_HEIGHT = TOAST_PADDING * 2 + TOAST_LINE;

interface ToastProps {
  message: string;
  /** A text button in the toast, such as Undo. */
  action?: { label: string; onPress: () => void; testID: string };
  /** How far the toast floats above the bottom of its screen. */
  bottom: number;
  testID: string;
}

/**
 * The short message at the foot of a screen (approved Tier 3 preview): a dark
 * pill with the message and, when there is one, a yellow text button. Screens
 * do not draw it themselves: they call `useToast()` and `ToastProvider` draws
 * it and decides how long it stays.
 *
 * It fades in as it rises 12 over 180 ms; with reduced motion it only fades,
 * in 150 ms. A new toast is a new mount, so it arrives the same way.
 */
export function Toast({ message, action, bottom, testID }: ToastProps) {
  const reduced = useReducedMotion();
  // Read once: a toast that is already arriving keeps the way it started.
  const motion = useRef(toastMotion(reduced)).current;
  const shown = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    animate(shown, 1, motion.move).start();
  }, [shown, motion]);

  const translateY = shown.interpolate({ inputRange: [0, 1], outputRange: [motion.rise, 0] });

  return (
    <View style={[styles.wrap, { bottom }]} pointerEvents="box-none">
      <Animated.View
        style={[styles.toast, { opacity: shown, transform: [{ translateY }] }]}
        accessibilityLiveRegion="polite"
        testID={testID}
      >
        <Text style={styles.text}>{message}</Text>
        {action === undefined ? null : (
          <Pressable accessibilityRole="button" hitSlop={10} onPress={action.onPress} testID={action.testID}>
            <Text style={styles.action}>{action.label}</Text>
          </Pressable>
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: spacing.screen, right: spacing.screen, alignItems: "center" },
  toast: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingVertical: TOAST_PADDING,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.pillButton,
    backgroundColor: colors.ink,
  },
  text: { fontFamily: fontFamily.regular, fontSize: fontSize.small, lineHeight: TOAST_LINE, color: colors.white },
  action: { fontFamily: fontFamily.semiBold, fontSize: fontSize.small, lineHeight: TOAST_LINE, color: colors.accent },
});
