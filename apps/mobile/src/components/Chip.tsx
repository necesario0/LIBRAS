import type { ReactNode } from "react";
import { Animated, Pressable, StyleSheet, Text } from "react-native";
import { useChipPressFeedback } from "../hooks/usePressFeedback";
import { PressOverlay } from "./PressOverlay";
import { colors, fontFamily, fontSize, minTouchTarget, radii, spacing } from "../theme/tokens";

/** The chip's drawn height. */
export const CHIP_HEIGHT = 34;

/**
 * How far a chip's 48 pt tap reaches above and below the drawn chip. The tap
 * takes no room: the rows keep the spacing of the design. A screen that puts
 * chips at the top of a scroll view pads its content by this much, so the part
 * above the first row is inside the scroll view and can be tapped.
 */
export const CHIP_TOUCH_INSET = (minTouchTarget - CHIP_HEIGHT) / 2;

/**
 * A filter chip (approved Tier 3 preview): outlined white when off, yellow when
 * on, with an optional icon before the label and one after it. Without
 * `onPress` it is disabled. Search mode's controls and the Saved books filter
 * use it. A press grows the chip to 1.05 in 120 ms; with reduced motion it
 * darkens instead (`useChipPressFeedback`). The growth is a transform: the row
 * keeps its layout and the 48 pt tap stays where it was.
 */
export function Chip({
  on,
  label,
  onPress,
  icon,
  trailing,
  testID,
  expanded,
}: {
  on: boolean;
  label: string;
  onPress?: () => void;
  icon?: ReactNode;
  trailing?: ReactNode;
  testID: string;
  expanded?: boolean;
}) {
  const press = useChipPressFeedback({ enabled: onPress !== undefined });
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: on, expanded, disabled: onPress === undefined }}
      disabled={onPress === undefined}
      onPress={onPress}
      {...press.handlers}
      style={styles.chipTarget}
      testID={testID}
    >
      <Animated.View style={[styles.chip, on && styles.chipOn, press.style]}>
        {icon}
        <Text style={styles.chipText}>{label}</Text>
        {trailing}
        <PressOverlay style={press.overlay} />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chipTarget: { height: minTouchTarget, justifyContent: "center", marginVertical: -CHIP_TOUCH_INSET },
  chip: {
    height: CHIP_HEIGHT,
    paddingHorizontal: spacing.inset,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    // Clips the reduced-motion PressOverlay to the pill.
    overflow: "hidden",
  },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { fontFamily: fontFamily.medium, fontSize: fontSize.caption, lineHeight: 16, color: colors.black },
});
