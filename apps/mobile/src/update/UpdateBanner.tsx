import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { openInBrowser } from "../announcement/openLink";
import { Button } from "../components/Button";
import { DimPressable } from "../components/DimPressable";
import { CrossIcon } from "../components/OutlineIcons";
import { cardShadow, colors, contentColumn, fontFamily, fontSize, lineHeightFor, minTouchTarget, radii, spacing } from "../theme/tokens";

interface UpdateBannerProps {
  latestVersion: string;
  downloadUrl: string;
  onDismiss: () => void;
}

/**
 * The card over the top of every screen when a newer version of the app is out
 * (`GET /app/version`). Update downloads it in the phone's browser; the cross hides
 * the card until a version newer than `latestVersion` is released.
 */
export function UpdateBanner({ latestVersion, downloadUrl, onDismiss }: UpdateBannerProps) {
  const { top } = useSafeAreaInsets();
  return (
    <View style={[styles.wrap, { top: top + spacing.sm }]} pointerEvents="box-none">
      <View style={styles.card} accessibilityLiveRegion="polite" testID="update-banner">
        <View style={styles.heading}>
          <View style={styles.text}>
            <Text style={styles.title}>A new version of LIBRAS is ready</Text>
            <Text style={styles.detail}>Version {latestVersion}</Text>
          </View>
          <DimPressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss"
            accessibilityHint="Hides this until the next version"
            onPress={onDismiss}
            style={styles.dismiss}
            testID="update-banner-dismiss"
          >
            <CrossIcon color={colors.textMuted} size={18} />
          </DimPressable>
        </View>
        <Button label="Update" onPress={() => openInBrowser(downloadUrl)} testID="update-banner-update" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: spacing.lg, right: spacing.lg },
  card: {
    ...contentColumn,
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.card,
    backgroundColor: colors.white,
    // The border keeps the card apart from a white screen where Android draws no shadow (before Android 9).
    borderWidth: 1,
    borderColor: colors.border,
    boxShadow: cardShadow,
  },
  heading: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm },
  text: { flex: 1, gap: spacing.xs },
  title: { fontFamily: fontFamily.semiBold, fontSize: fontSize.body, lineHeight: lineHeightFor(fontSize.body), color: colors.ink },
  detail: { fontFamily: fontFamily.regular, fontSize: fontSize.small, lineHeight: lineHeightFor(fontSize.small), color: colors.textSecondary },
  // A 48 dp tap around the 18 pt cross, pulled up and in so the cross lines up with the title.
  dismiss: {
    width: minTouchTarget,
    height: minTouchTarget,
    alignItems: "center",
    justifyContent: "center",
    marginTop: -spacing.md,
    marginRight: -spacing.md,
  },
});
