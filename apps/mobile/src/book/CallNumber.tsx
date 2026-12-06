import { Pressable, StyleSheet, Text } from "react-native";
import { colors, fontFamily, fontSize, lineHeightFor, minTouchTarget, radii, spacing } from "../theme/tokens";
import { useCopy } from "./useCopy";

const PILL_PADDING = 6;
/** Taps up to 48 dp tall around the pill, which is drawn smaller. */
const PILL_SLOP = (minTouchTarget - (lineHeightFor(fontSize.caption) + 2 * PILL_PADDING)) / 2;

/**
 * A Book's LC call number in its blue pill (Figma 1187:1479): where the Copy stands on the shelf.
 * The Book page and the Borrow sheet show it. Tapping it copies the call number, confirmed by a
 * toast named `toastTestID`. The parent decides how it lines up (on the Book page, centered with
 * Copy citation).
 */
export function CallNumber({ value, testID, toastTestID }: { value: string; testID?: string; toastTestID: string }) {
  const copy = useCopy(toastTestID);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Call number ${value}`}
      accessibilityHint="Copies the call number"
      onPress={() => void copy(value, "Call number copied")}
      hitSlop={{ top: PILL_SLOP, bottom: PILL_SLOP }}
      style={({ pressed }) => [styles.pill, pressed && styles.pressed]}
      testID={testID}
    >
      <Text style={styles.label}>CALL NO.</Text>
      <Text style={styles.text}>{value}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    borderRadius: radii.callNumber,
    backgroundColor: colors.callNumber,
    paddingHorizontal: 14,
    paddingVertical: PILL_PADDING,
  },
  pressed: { opacity: 0.7 },
  label: { fontFamily: fontFamily.monoLabel, fontSize: fontSize.caption, lineHeight: lineHeightFor(fontSize.caption), color: colors.black },
  text: { fontFamily: fontFamily.mono, fontSize: fontSize.caption, lineHeight: lineHeightFor(fontSize.caption), color: colors.black },
});
