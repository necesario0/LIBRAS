import { Redirect, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useAuth } from "../src/auth/AuthContext";
import { E2E_SIGN_IN_ENABLED, e2eSignInCredentials, e2eSignInShowsTour } from "../src/auth/e2eSignIn";
import { onboardingTour } from "../src/onboarding/OnboardingTourContext";
import { colors, spacing, typography } from "../src/theme/tokens";

/**
 * For the emulator tests only: `libras://e2e-sign-in?email=...&password=...`
 * signs that Member in without typing into the sign-in form, which
 * `sign-in.yaml` and `change-password.yaml` still test (see
 * `.maestro/subflows/fast-sign-in.yaml`).
 *
 * A build without the end-to-end flag, or against an https API, never signs in
 * here: the navigation guard keeps the route off the stack and this screen
 * sends anyone who still lands on it to the root route. The link is also off
 * while signed in, like the sign-in screen.
 *
 * Once signed in, the guard drops this screen and the root route replaces it
 * with Home, so the email and password in the link leave the navigation
 * history. Nothing here logs them; a failure shows only the API's message.
 *
 * The Member lands on Home without the onboarding tour, which every flow would
 * otherwise have to dismiss, unless the link carries `tour=1`
 * (`onboarding-tour.yaml`).
 */
export default function E2eSignInScreen() {
  const params = useLocalSearchParams();
  const { signIn } = useAuth();
  const [failure, setFailure] = useState<string | undefined>();
  const started = useRef(false);
  const credentials = E2E_SIGN_IN_ENABLED ? e2eSignInCredentials(params) : undefined;
  const showTour = e2eSignInShowsTour(params);

  useEffect(() => {
    if (credentials === undefined || started.current) return;
    started.current = true;
    if (!showTour) onboardingTour.skipNextSignIn();
    signIn(credentials).catch((error: unknown) => {
      onboardingTour.cancelSkipNextSignIn();
      setFailure(error instanceof Error ? error.message : "Sign-in failed.");
    });
  }, [credentials, signIn, showTour]);

  if (credentials === undefined) return <Redirect href="/" />;

  return (
    <View style={styles.screen} testID="e2e-sign-in">
      {failure === undefined ? (
        <ActivityIndicator color={colors.primary} />
      ) : (
        <Text style={styles.error} testID="e2e-sign-in-error">{`E2E sign-in failed: ${failure}`}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.screen, backgroundColor: colors.white },
  error: { ...typography.body, color: colors.danger, textAlign: "center" },
});
