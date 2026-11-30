import { StyleSheet, Text, View } from "react-native";
import { offlineStripText } from "../cache/offlineCache";
import { colors, fontFamily, fontSize, lineHeightFor, radii, spacing } from "../theme/tokens";

/** When what a screen shows was kept on the phone: set only while the library service cannot be reached. */
export interface OfflineMark {
  updatedAt: string;
}

/**
 * The quiet strip over what a screen shows from the phone's offline cache when the
 * library service cannot be reached: "Offline - last updated 1:05 PM". Drawn from the
 * screen's state (`useFetch`, `useBook`): nothing unless it carries `offline`, so it
 * goes as soon as a fresh answer arrives.
 */
export function OfflineStrip({ state, testID }: { state: { status: string; offline?: OfflineMark | undefined }; testID: string }) {
  if (state.offline === undefined) return null;
  const { updatedAt } = state.offline;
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
