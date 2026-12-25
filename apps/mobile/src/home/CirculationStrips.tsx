import { StyleSheet, Pressable, Text, View } from "react-native";
import type { CirculationSegment, CirculationStrip } from "../my-books/myBooksRules";
import { BookOutlineIcon, ChevronRightIcon, ClockIcon } from "../components/OutlineIcons";
import { colors, fontFamily, fontSize, lineHeightFor, minTouchTarget, radii, spacing } from "../theme/tokens";

/** Each strip in the colours My Books gives the same thing: green for a Copy set aside, blue for a due date. */
const LOOK: Readonly<Record<CirculationSegment, { surface: string; ink: string }>> = {
  holds: { surface: colors.successSurface, ink: colors.availableText },
  loans: { surface: colors.selected, ink: colors.primary },
};

/**
 * The circulation strip on Home (`circulationStrips`): one compact line for
 * the Holds ready for pickup and one for the Loans due today or tomorrow, each
 * opening its segment of My Books. Nothing when nothing is due soon.
 */
export function CirculationStrips({ strips, onOpen }: { strips: readonly CirculationStrip[]; onOpen: (segment: CirculationSegment) => void }) {
  if (strips.length === 0) return null;
  return (
    <View style={styles.strips} testID="home-strips">
      {strips.map((strip) => {
        const look = LOOK[strip.segment];
        const Icon = strip.segment === "holds" ? BookOutlineIcon : ClockIcon;
        return (
          <Pressable
            key={strip.segment}
            accessibilityRole="button"
            accessibilityHint={strip.segment === "holds" ? "Opens your holds in My Books" : "Opens your borrowed books in My Books"}
            onPress={() => onOpen(strip.segment)}
            style={({ pressed }) => [styles.strip, { backgroundColor: look.surface }, pressed && styles.pressed]}
            testID={`home-strip-${strip.segment}`}
          >
            <Icon color={look.ink} size={18} />
            <Text style={[styles.text, { color: look.ink }]} testID={`home-strip-${strip.segment}-text`}>
              {strip.text}
            </Text>
            <ChevronRightIcon color={look.ink} size={16} />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  strips: { gap: spacing.sm },
  strip: {
    minHeight: minTouchTarget,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radii.panel,
  },
  pressed: { opacity: 0.7 },
  text: { flex: 1, fontFamily: fontFamily.semiBold, fontSize: fontSize.small, lineHeight: lineHeightFor(fontSize.small) },
});
