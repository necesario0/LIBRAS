import { IBMPlexMono_400Regular } from "@expo-google-fonts/ibm-plex-mono";
import {
  Montserrat_400Regular,
  Montserrat_500Medium,
  Montserrat_600SemiBold,
  Montserrat_700Bold,
  useFonts,
} from "@expo-google-fonts/montserrat";
import { RobotoMono_400Regular } from "@expo-google-fonts/roboto-mono";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { AuthProvider, useAuth } from "../src/auth/AuthContext";
import { E2E_SIGN_IN_ENABLED } from "../src/auth/e2eSignIn";
import { StartupError } from "../src/auth/StartupError";
import { colors } from "../src/theme/tokens";
import { UpdateBanner } from "../src/update/UpdateBanner";
import { UpdateRequired } from "../src/update/UpdateRequired";
import { useUpdateNotice } from "../src/update/useUpdateNotice";

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    IBMPlexMono_400Regular,
    RobotoMono_400Regular,
    Montserrat_400Regular,
    Montserrat_500Medium,
    Montserrat_600SemiBold,
    Montserrat_700Bold,
  });
  const fontsReady = fontsLoaded || fontError !== null;

  if (!fontsReady) return null;

  return (
    <AuthProvider>
      <StatusBar style="dark" />
      <UpdateGate>
        <Navigator />
      </UpdateGate>
    </AuthProvider>
  );
}

/**
 * The update notice (`src/update`), over every screen, signed in or not. An app older than the
 * oldest supported version shows only `UpdateRequired`; one behind the latest version shows the
 * app with `UpdateBanner` over the top until the Member dismisses it.
 */
function UpdateGate({ children }: { children: ReactNode }) {
  const { notice, dismiss } = useUpdateNotice();
  if (notice.kind === "required") return <UpdateRequired downloadUrl={notice.downloadUrl} />;
  return (
    <View style={styles.app}>
      {children}
      {notice.kind === "available" ? (
        <UpdateBanner latestVersion={notice.latestVersion} downloadUrl={notice.downloadUrl} onDismiss={dismiss} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ app: { flex: 1 } });

/**
 * The navigation guard. Screens are grouped by who may see them:
 * - `(app)`: the signed-in Member's screens. Reachable only while signed in;
 *   signing out (or a session that cannot be renewed) removes them from the
 *   navigator and sends the Member to the welcome screen, and a link to one of
 *   them while signed out goes nowhere.
 * - sign-in, sign-up and forgot-password: only while signed out.
 * - e2e-sign-in: only while signed out, and only in an end-to-end test build
 *   (`E2E_SIGN_IN_ENABLED`); in any other build a link to it goes nowhere.
 * - the root route, terms and status: always. The root route sends a signed-in
 *   Member to `/home` and shows the welcome screen to everyone else.
 * While the stored session is being checked at launch the splash screen stays up.
 */
function Navigator() {
  const { state, retry } = useAuth();
  const restoring = state.status === "restoring";
  const signedIn = state.status === "signedIn";

  useEffect(() => {
    if (!restoring) void SplashScreen.hideAsync();
  }, [restoring]);

  if (restoring) return null;
  if (state.status === "unavailable") return <StartupError message={state.message} onRetry={retry} />;

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.white } }}>
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
      <Stack.Screen name="index" />
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="sign-in" />
        <Stack.Screen name="sign-up" />
        <Stack.Screen name="forgot-password" />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn && E2E_SIGN_IN_ENABLED}>
        <Stack.Screen name="e2e-sign-in" />
      </Stack.Protected>
      <Stack.Screen name="terms" />
      <Stack.Screen name="status" />
    </Stack>
  );
}
