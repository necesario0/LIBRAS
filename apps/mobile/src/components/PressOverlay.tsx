import { Animated, StyleSheet } from "react-native";
import { colors } from "../theme/tokens";

/**
 * The darkening of a held chip when motion is reduced (`useChipPressFeedback`'s
 * `overlay`): a black layer over the chip, clear at rest. The chip clips it to
 * its corners (`overflow: "hidden"`). Nothing with full motion, where the chip
 * grows instead.
 */
export function PressOverlay({ style }: { style: { opacity: Animated.AnimatedInterpolation<number> } | null }) {
  if (style === null) return null;
  return <Animated.View style={[styles.overlay, style]} />;
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFill, backgroundColor: colors.black, pointerEvents: "none" },
});
