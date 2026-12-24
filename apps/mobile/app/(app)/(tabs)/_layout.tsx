import { Tabs } from "expo-router/js-tabs";
import { useEffect } from "react";
import { useCirculation, useCirculationStore } from "../../../src/circulation/CirculationContext";
import { FloatingTabBar } from "../../../src/navigation/FloatingTabBar";
import { TabBarVisibilityProvider } from "../../../src/navigation/TabBarVisibility";
import { useOnboardingTourControls } from "../../../src/onboarding/OnboardingTourContext";
import { BooksTabIcon, DigitalIdTabIcon, HomeTabIcon, ProfileTabIcon, SavedTabIcon } from "../../../src/components/OutlineIcons";
import { colors } from "../../../src/theme/tokens";

/** The tab screens open on Home: Android's back button on another tab returns to it. */
export const unstable_settings = { initialRouteName: "home" };

/**
 * The four tabs of the signed-in app, under the floating tab bar
 * (`FloatingTabBar`): Home, My Books, Digital ID and Profile. There is no
 * drawer. A Member who cannot borrow (a loan limit of zero in their Loan
 * Policy) sees the My Books tab as "Saved". Until the Loans have loaded the
 * tab shows as My Books, the case for most Members, so the bar is whole from
 * the first frame.
 *
 * The tabs and pushed screens share the Member's circulation and standing
 * (`CirculationProvider` in `app/(app)/_layout.tsx`), refreshed when a tab
 * comes into focus; the My Books tab gets a dot when a Hold is ready, or a
 * Loan is due tomorrow or overdue.
 */
export default function TabsLayout() {
  return (
    <TabBarVisibilityProvider>
      <AppTabs />
    </TabBarVisibilityProvider>
  );
}

function AppTabs() {
  const { canBorrow, attention } = useCirculation(["loans", "holds"]);
  const store = useCirculationStore();
  const { setCanBorrow } = useOnboardingTourControls();
  const saved = canBorrow === false;

  useEffect(() => {
    if (canBorrow !== undefined) {
      setCanBorrow(canBorrow);
    }
  }, [canBorrow, setCanBorrow]);

  return (
    <Tabs
      tabBar={(props) => <FloatingTabBar {...props} />}
      backBehavior="firstRoute"
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.white } }}
      screenListeners={({ route }) => ({
        focus: () => {
          // My Books refreshes all slices in its own focus effect so it can decide the start segment once per visit.
          if (route.name !== "my-books") void store.refresh("loans", "holds");
        },
      })}
    >
      <Tabs.Screen
        name="home"
        options={{ title: "Home", tabBarIcon: (icon) => <HomeTabIcon {...icon} />, tabBarButtonTestID: "tab-home" }}
      />
      <Tabs.Screen
        name="my-books"
        options={{
          title: saved ? "Saved" : "My Books",
          tabBarIcon: (icon) => (saved ? <SavedTabIcon {...icon} /> : <BooksTabIcon {...icon} />),
          tabBarButtonTestID: "tab-my-books",
          tabBarBadge: attention.loans || attention.holds ? "" : undefined,
        }}
      />
      <Tabs.Screen
        name="digital-id"
        options={{ title: "Digital ID", tabBarIcon: (icon) => <DigitalIdTabIcon {...icon} />, tabBarButtonTestID: "tab-digital-id" }}
      />
      <Tabs.Screen
        name="profile"
        options={{ title: "Profile", tabBarIcon: (icon) => <ProfileTabIcon {...icon} />, tabBarButtonTestID: "tab-profile" }}
      />
    </Tabs>
  );
}
