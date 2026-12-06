import { StyleSheet, Text } from "react-native";
import { SearchIcon } from "../components/icons";
import { cardShadow, colors, fontFamily, fontSize, minTouchTarget, radii, spacing } from "../theme/tokens";
import { DimPressable } from "../components/DimPressable";

/**
 * The Home search bar: a pill with a neutral border and soft navy elevation,
 * the hint on the left, the magnifier on the right. Tapping opens search mode.
 */
export function SearchBar({ onPress }: { onPress: () => void }) {
  return (
    <DimPressable
      accessibilityRole="search"
      accessibilityLabel="Search the catalog by title, author, ISBN or call number"
      onPress={onPress}
      style={styles.bar}
      testID="search-open"
    >
      <Text style={styles.hint} numberOfLines={1}>
        Title, author, ISBN or call number
      </Text>
      <SearchIcon />
    </DimPressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    minHeight: minTouchTarget,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.pill,
    paddingLeft: spacing.lg,
    paddingRight: spacing.md,
    backgroundColor: colors.white,
    boxShadow: cardShadow,
  },
  hint: { flex: 1, fontFamily: fontFamily.regular, fontSize: fontSize.label, color: colors.textMuted },
});
