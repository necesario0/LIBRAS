import * as SplashScreen from "expo-splash-screen";
import { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import { openInBrowser } from "../announcement/openLink";
import { Button } from "../components/Button";
import { Wordmark } from "../components/Wordmark";
import { useScreenTop } from "../hooks/useScreenTop";
import { colors, fontFamily, fontSize, lineHeightFor, spacing } from "../theme/tokens";

/**
 * Shown instead of the whole app when this version is older than the oldest one the library
 * supports (`GET /app/version`). Nothing else can be reached until the Member installs the
 * new version, which Update downloads in the phone's browser.
 */
export function UpdateRequired({ downloadUrl }: { downloadUrl: string }) {
  const screenTop = useScreenTop();

  // The answer can arrive while the launch screen still covers the app: this screen takes its place.
  useEffect(() => {
    void SplashScreen.hideAsync().catch(() => undefined);
  }, []);

  return (
    <View style={[styles.screen, { paddingTop: screenTop + spacing.lg }]} testID="update-required">
      <Wordmark />
      <Text style={styles.title} accessibilityRole="header">
        Update LIBRAS to keep using it
      </Text>
      <Text style={styles.message}>This version of the app is no longer supported. Download the new version, then open it to carry on.</Text>
      <View style={styles.action}>
        <Button label="Update" onPress={() => openInBrowser(downloadUrl)} testID="update-required-update" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white, alignItems: "center", paddingHorizontal: spacing.screen },
  title: {
    fontFamily: fontFamily.regular,
    fontSize: fontSize.subheading,
    lineHeight: lineHeightFor(fontSize.subheading),
    color: colors.black,
    textAlign: "center",
    marginTop: 96,
  },
  message: {
    fontFamily: fontFamily.regular,
    fontSize: fontSize.label,
    lineHeight: lineHeightFor(fontSize.label),
    color: colors.textMuted,
    textAlign: "center",
    marginTop: spacing.md,
    maxWidth: 300,
  },
  action: { alignSelf: "stretch", marginTop: spacing.xxl },
});
