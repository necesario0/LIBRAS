import { StyleSheet, Text, View } from "react-native";
import { offlineStripText } from "../cache/offlineCache";
import { colors, fontFamily, fontSize, lineHeightFor, radii, spacing } from "../theme/tokens";

/**
 * The quiet strip over what a screen shows from the phone's offline cache when the
 * library service cannot be reached: "Offline - last updated 1:05 PM". It goes as
 * soon as a fresh answer arrives.
 */
export function OfflineStrip({ updatedAt, testID }: { updatedAt: string; testID: string }) {
  return (
    <View style={styles.strip} accessibilityLiveRegion="polite" testID={testID}>
      <Text style={styles.text} testID={`${testID}-text`}>
        {offlineStripText(updatedAt, new Date())}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { alignSelf: "stretch", borderRadius: radii.panel, backgroundColor: colors.surface, paddingVertical: spacing.sm, paddingHorizontal: spacing.md },
  text: { fontFamily: fontFamily.medium, fontSize: fontSize.small, lineHeight: lineHeightFor(fontSize.small), color: colors.textSecondary },
});
