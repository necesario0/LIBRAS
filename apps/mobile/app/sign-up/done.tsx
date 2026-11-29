import { useRouter } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useScreenTop } from "../../src/hooks/useScreenTop";
import { BookIllustration } from "../../src/components/BookIllustration";
import { Button } from "../../src/components/Button";
import { useSignUp } from "../../src/sign-up/SignUpContext";
import { colors, fontFamily, fontSize, lineHeightFor, radii, spacing } from "../../src/theme/tokens";

/**
 * The account is active. There is no Figma frame for this moment (the design
 * goes straight to Home), so it is built in the style of the onboarding frames.
 */
export default function DoneScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const screenTop = useScreenTop();
  const { member, reset } = useSignUp();

  function onContinue() {
    reset();
    router.dismissAll();
    router.replace("/");
  }

  return (
    <View style={[styles.screen, { paddingTop: screenTop + 18, paddingBottom: insets.bottom + 25 }]}>
      <View>
        <BookIllustration width={133} height={90} />
      </View>
      <Text style={styles.title} accessibilityRole="header" testID="done-title">
        {`Welcome, ${member?.firstName ?? "Member"}!`}
      </Text>
      <Text style={styles.message} testID="done-message">
        Your email is verified and your account is active. You can use LIBRAS right away.
      </Text>
      <View style={styles.action}>
        <Button label="Continue" radius={radii.formButton} onPress={onContinue} testID="done-continue" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white, alignItems: "center", paddingHorizontal: spacing.screen },
  title: {
    fontFamily: fontFamily.medium,
    fontSize: fontSize.title,
    lineHeight: lineHeightFor(fontSize.title),
    letterSpacing: -0.5,
    color: colors.black,
    textAlign: "center",
    marginTop: spacing.xl,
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
  action: { alignSelf: "stretch", marginTop: "auto" },
});
