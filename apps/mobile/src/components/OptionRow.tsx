import { Animated, StyleSheet, Text, View } from "react-native";
import { useFill } from "../hooks/useFill";
import { colors, controlHeight, fontFamily, fontSize, radii, spacing } from "../theme/tokens";
import { DimPressable } from "./DimPressable";
import { CheckIcon } from "./icons";

interface OptionRowProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  testID: string;
  /** Greyed out and not selectable, with a short note on the right. */
  unavailableNote?: string;
}

/**
 * One row of the account type list: a radio and a label (Figma "Account type
 * list"). Choosing it fades its blue in, the row's and the radio's together,
 * over 180 ms (`useFill`); a row no longer chosen fades back to white.
 */
export function OptionRow({ label, selected, onPress, testID, unavailableNote }: OptionRowProps) {
  const unavailable = unavailableNote !== undefined;
  const fill = useFill(selected);
  return (
    <DimPressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled: unavailable }}
      disabled={unavailable}
      onPress={unavailable ? undefined : onPress}
      testID={testID}
      style={[styles.row, unavailable && styles.rowUnavailable]}
    >
      <Animated.View style={[styles.rowLayer, { opacity: fill }]} />
      <View style={styles.radio}>
        <Animated.View style={[styles.radioLayer, { opacity: fill }]}>
          <CheckIcon />
        </Animated.View>
      </View>
      <Text style={styles.label}>{label}</Text>
      {unavailable ? <Text style={styles.note}>{unavailableNote}</Text> : null}
    </DimPressable>
  );
}

/** The outline of a row and of its radio. */
const ROW_BORDER = 1;

const styles = StyleSheet.create({
  row: {
    height: controlHeight,
    borderRadius: radii.option,
    borderWidth: ROW_BORDER,
    borderColor: colors.border,
    backgroundColor: colors.white,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  // The chosen row's blue: over the row's own outline (offset by its width), so the outline turns blue with it.
  rowLayer: {
    position: "absolute",
    top: -ROW_BORDER,
    right: -ROW_BORDER,
    bottom: -ROW_BORDER,
    left: -ROW_BORDER,
    borderRadius: radii.option,
    borderWidth: ROW_BORDER,
    borderColor: colors.primary,
    backgroundColor: colors.selected,
  },
  rowUnavailable: { opacity: 0.55 },
  radio: {
    width: 24,
    height: 24,
    borderRadius: radii.radio,
    borderWidth: ROW_BORDER,
    borderColor: colors.border,
    backgroundColor: colors.white,
    alignItems: "center",
    justifyContent: "center",
  },
  // The chosen radio: filled blue with its check, over the white one's outline.
  radioLayer: {
    position: "absolute",
    top: -ROW_BORDER,
    right: -ROW_BORDER,
    bottom: -ROW_BORDER,
    left: -ROW_BORDER,
    borderRadius: radii.radio,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  label: { flex: 1, fontFamily: fontFamily.regular, fontSize: fontSize.body, color: colors.link },
  note: { fontFamily: fontFamily.regular, fontSize: fontSize.small, color: colors.textMuted },
});
