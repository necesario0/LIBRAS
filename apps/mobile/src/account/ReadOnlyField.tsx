import { StyleSheet, Text, View } from "react-native";
import { colors, fontFamily, fontSize, lineHeightFor, spacing } from "../theme/tokens";

/** A read-only label and value row separated by a subtle divider (approved v2 preview). */
export function ReadOnlyField({ label, value, testID, last = false }: { label: string; value: string; testID: string; last?: boolean }) {
  return (
    <View style={[styles.row, !last && styles.divider]}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value} testID={testID}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { paddingVertical: spacing.md + 2, gap: spacing.xs },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.surface },
  label: { fontFamily: fontFamily.medium, fontSize: fontSize.label, lineHeight: lineHeightFor(fontSize.label), color: colors.textSecondary },
  value: { fontFamily: fontFamily.regular, fontSize: fontSize.body, lineHeight: lineHeightFor(fontSize.body), color: colors.ink },
});
