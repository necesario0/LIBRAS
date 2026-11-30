import { Pressable, StyleSheet, Text } from "react-native";
import { colors, fontFamily, fontSize, lineHeightFor, radii, spacing } from "../theme/tokens";
import { useCopy } from "./useCopy";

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
      hitSlop={{ top: 6, bottom: 6 }}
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
    paddingVertical: 6,
  },
  pressed: { opacity: 0.7 },
  label: { fontFamily: fontFamily.monoLabel, fontSize: fontSize.caption, lineHeight: lineHeightFor(fontSize.caption), color: colors.black },
  text: { fontFamily: fontFamily.mono, fontSize: fontSize.caption, lineHeight: lineHeightFor(fontSize.caption), color: colors.black },
});
