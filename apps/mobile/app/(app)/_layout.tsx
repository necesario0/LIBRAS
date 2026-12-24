import { Stack } from "expo-router";
import { CirculationProvider } from "../../src/circulation/CirculationContext";
import { ToastProvider } from "../../src/components/ToastProvider";
import { UnreadNotificationsProvider } from "../../src/notifications/UnreadNotifications";
import { OnboardingTourProvider } from "../../src/onboarding/OnboardingTourContext";
import { usePushNotifications } from "../../src/push/usePushNotifications";
import { useReducedMotion } from "../../src/hooks/useReducedMotion";
import { colors } from "../../src/theme/tokens";

/** A link straight to a pushed screen still has the tabs under it, so back leads somewhere. */
export const unstable_settings = { initialRouteName: "(tabs)" };

/**
 * The signed-in Member's screens. The root layout only mounts this group while
 * a Member is signed in (a navigation guard, `Stack.Protected`), so nothing
 * inside needs its own sign-in check.
 *
 * At the bottom of this stack are the tabs (`(tabs)/_layout.tsx`: Home, My
 * Books, Digital ID, Profile). Every other screen here is pushed over them and
 * so covers the floating tab bar; each has its back button at the top left
 * (`PushedHeader`), and Android's back button does the same.
 *
 * It also registers the phone for push notifications and opens the screen a
 * tapped one is about (`usePushNotifications`), draws the one toast every
 * screen and sheet here shows through `useToast()` (`ToastProvider`), and keeps
 * the one unread Notifications count the Home bell and Notifications share
 * (`UnreadNotificationsProvider`).
 */
export default function AppLayout() {
  usePushNotifications();
  // The Book sheet's route slides up and down; react-native-screens plays that slide even with
  // Android's "Remove animations" on, so with reduced motion it opens and closes at once.
  const reduced = useReducedMotion();
  return (
    <UnreadNotificationsProvider>
      <ToastProvider>
        <CirculationProvider>
          <OnboardingTourProvider>
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.white } }}>
              <Stack.Screen name="(tabs)" />
              {/* A Book opens as a sheet over the screen that opened it, as in the Figma "Book detail" frame. */}
              <Stack.Screen
                name="book/[id]"
                options={{
                  presentation: "transparentModal",
                  animation: reduced ? "none" : "slide_from_bottom",
                  contentStyle: { backgroundColor: "transparent" },
                }}
              />
            </Stack>
          </OnboardingTourProvider>
        </CirculationProvider>
      </ToastProvider>
    </UnreadNotificationsProvider>
  );
}
