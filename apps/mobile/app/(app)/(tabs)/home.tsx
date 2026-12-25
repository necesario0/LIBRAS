import { useIsFocused, useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import type { NavigationProp } from "expo-router/react-navigation";
import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { Keyboard, ScrollView, StyleSheet, View } from "react-native";
import { memberCollege } from "@libras/shared";
import { circulationStrips } from "../../../src/my-books/myBooksRules";
import { api } from "../../../src/api";
import { useAuth, useMember } from "../../../src/auth/AuthContext";
import { useCirculation, useCirculationStore, useRefreshCirculation } from "../../../src/circulation/CirculationContext";
import { DimPressable } from "../../../src/components/DimPressable";
import { Reveal } from "../../../src/components/Reveal";
import { AnnouncementCarousel } from "../../../src/home/AnnouncementCarousel";
import { CirculationStrips } from "../../../src/home/CirculationStrips";
import { HomeHeader } from "../../../src/home/HomeHeader";
import { HomeShelves, ShelvesFailed, ShelvesLoading } from "../../../src/home/HomeShelves";
import { NotificationBell } from "../../../src/home/NotificationBell";
import { SearchBar } from "../../../src/home/SearchBar";
import { useFocusedFetch } from "../../../src/hooks/useFocusedFetch";
import { useRefreshControl } from "../../../src/hooks/useRefreshControl";
import { useScreenTop } from "../../../src/hooks/useScreenTop";
import { useTabBarSpace } from "../../../src/navigation/FloatingTabBar";
import { useHideTabBar } from "../../../src/navigation/TabBarVisibility";
import { useOpenBook } from "../../../src/navigation/useOpenBook";
import { useUnreadNotifications } from "../../../src/notifications/UnreadNotifications";
import { useOnboardingTourTarget } from "../../../src/onboarding/OnboardingTourContext";
import { createCatalogSearchStore } from "../../../src/search/catalogSearchStore";
import { recentSearches } from "../../../src/search/recent-searches-store";
import { SearchMode } from "../../../src/search/SearchMode";
import { StandingNotice } from "../../../src/standing/StandingNotice";
import { colors, contentColumn, spacing } from "../../../src/theme/tokens";

/**
 * Home for a signed-in Member: the Figma "Home dashboard" layout (node
 * 1032:1994) as the approved Tier 3 preview lays it out: the greeting and the
 * search bar, then the Announcements carousel (running ones first, then recent
 * past ones; nothing when there are none), then the shelves (New arrivals,
 * Popular in your college, Available now in your top Subject), drawn as grey
 * placeholders until they arrive (`ShelvesLoading`). A Member who is not in
 * Good standing reads that first, in the red `StandingNotice` above everything
 * else. Above the Announcement, a compact circulation strip names only what is
 * due soon (Holds ready for pickup, Loans due today or tomorrow) and opens its
 * segment of My Books. Overdue Loans are left to the `StandingNotice`. The bell
 * at the right of the header opens the Notifications screen, with a badge for
 * the unread count. Pulling Home down reads the shelves, Announcements, Good
 * standing, unread count, and the Loans and Holds behind the My Books dot.
 *
 * Tapping the search bar turns Home into search mode (`SearchMode`, driven by
 * `CatalogSearchStore`): Cancel and Android's back button return to Home.
 *
 * A Book page leads back here: `/home?author=<name>` searches for that author
 * and `/home?subject=<Subject>` browses that Subject.
 *
 * The avatar and greeting open the Profile tab.
 */
export default function HomeScreen() {
  const router = useRouter();
  const navigation = useNavigation<NavigationProp<{ home: { search?: string; author?: string; subject?: string } }>>();
  const member = useMember();
  const { request } = useAuth();
  const requestRef = useRef(request);
  requestRef.current = request;
  const tabBarSpace = useTabBarSpace();
  const screenTop = useScreenTop();
  const college = memberCollege(member);

  const searchStore = useMemo(
    () =>
      createCatalogSearchStore({
        port: {
          searchCatalog: (params) => requestRef.current((token) => api.searchCatalog(token, params)),
          suggestCatalog: (query) => requestRef.current((token) => api.suggestCatalog(token, query)),
          getSubjects: () => requestRef.current((token) => api.getSubjects(token)),
        },
        history: recentSearches,
        memberId: member.id,
        college,
      }),
    [member.id],
  );

  useEffect(() => {
    searchStore.setCollege(college);
  }, [searchStore, college]);

  useEffect(() => () => searchStore.dispose(), [searchStore]);
  const search = useSyncExternalStore(searchStore.subscribe, searchStore.get, searchStore.get);

  // `/home?search=1` opens search mode, once (the empty states of My Books link here); `author` and `subject` come from a Book page.
  const { search: searchParam, author, subject } = useLocalSearchParams<{ search?: string; author?: string; subject?: string }>();
  useEffect(() => {
    const opened = searchStore.openFromLink({ search: searchParam, author, subject });
    if (!opened) return;
    if (!searchStore.get().focusBar) Keyboard.dismiss();
    // This screen's navigation, not the router's: see `routerGlobalRef` in eslint.config.js.
    navigation.setParams({ search: undefined, author: undefined, subject: undefined });
  }, [searchStore, searchParam, author, subject, navigation]);

  // The shelves are read again each time Home comes into view, so they follow what was borrowed meanwhile.
  const home = useFocusedFetch({ request, fetch: api.getHome, failure: "The shelves could not be loaded." });
  const { unread, refresh: refreshUnread } = useUnreadNotifications();
  // Read with the shelves, so a Member who is not in Good standing learns it on Home, before the desk.
  useRefreshCirculation("clearance");
  const { loans, holds, goodStanding: standing } = useCirculation(["loans", "holds", "clearance"]);
  const circulation = useCirculationStore();
  const refreshControl = useRefreshControl([
    home.reload,
    refreshUnread,
    () => circulation.refresh("loans", "holds", "clearance"),
  ]);
  const strips = circulationStrips({
    loans: loans.status === "loaded" ? loans.loans : [],
    holds: holds.status === "loaded" ? holds.holds : [],
    now: new Date(),
  });

  // Search mode can stay open under another screen (Home is left through a Book sheet's links): the bar is hidden only while Home itself is showing.
  const homeShowing = useIsFocused();
  useHideTabBar(search.active && homeShowing);

  const openBookPage = useOpenBook();
  const searchBarTargetRef = useOnboardingTourTarget("search-bar");
  const bookResultsTargetRef = useOnboardingTourTarget("book-results");
  const openBook = useCallback(
    (id: string) => {
      // The Book page is a sheet over Home: put the keyboard away so it does not cover the page's actions.
      Keyboard.dismiss();
      openBookPage(id);
    },
    [openBookPage],
  );

  if (search.active) {
    return <SearchMode store={searchStore} snapshot={search} college={college} onOpenBook={openBook} />;
  }

  return (
    <View style={[styles.screen, { paddingTop: screenTop + 2 }]}>
      <View style={styles.header}>
        <DimPressable
          accessibilityRole="button"
          accessibilityLabel="Open Profile"
          onPress={() => router.navigate("/profile")}
          style={styles.profile}
          testID="home-profile"
        >
          <HomeHeader name={member} />
        </DimPressable>
        <NotificationBell unread={unread} onPress={() => router.push("/notifications")} />
      </View>
      <View style={styles.search}>
        {/* The tour rings the bar itself, not this row with its side gutters. */}
        <View ref={searchBarTargetRef} collapsable={false}>
          <SearchBar onPress={() => searchStore.open()} />
        </View>
      </View>
      <ScrollView
        style={styles.body}
        contentContainerStyle={[styles.bodyContent, { paddingBottom: tabBarSpace }]}
        showsVerticalScrollIndicator={false}
        refreshControl={refreshControl}
        testID="home-scroll"
      >
        {standing !== undefined && !standing.inGoodStanding ? (
          <View style={styles.standing}>
            <StandingNotice title="You can’t borrow right now" reasons={standing.reasons} from="tab" testID="home-standing" />
          </View>
        ) : null}
        <CirculationStrips strips={strips} onOpen={(segment) => router.navigate({ pathname: "/my-books", params: { segment } })} />
        {home.state.status === "loaded" && home.state.announcements.length > 0 ? (
          // The shelf below brings its own 24 of space, as in the preview, so the screen's gap is taken back here.
          <Reveal style={styles.banner}>
            <AnnouncementCarousel
              announcements={home.state.announcements}
              onOpen={(id) => router.push({ pathname: "/announcement", params: { id } })}
            />
          </Reveal>
        ) : null}
        {home.state.status === "loading" ? <ShelvesLoading /> : null}
        {home.state.status === "loaded" ? (
          // Fades in over the grey shelves, which stay drawn under it until the fade ends, so the Books arrive without a cut.
          // The tour's Book step rings the first shelf: one heading and its row of covers, all on screen.
          <Reveal under={<ShelvesLoading />}>
            <HomeShelves shelves={home.state.shelves} onOpenBook={openBook} firstShelfRef={bookResultsTargetRef} />
          </Reveal>
        ) : null}
        {home.state.status === "error" ? <ShelvesFailed message={home.state.message} onRetry={() => void home.reload()} /> : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  // A phone's column, centred, on a wider window (`contentColumn`).
  screen: { flex: 1, backgroundColor: colors.white, ...contentColumn },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm, paddingHorizontal: spacing.home },
  profile: { flexShrink: 1 },
  search: { paddingHorizontal: spacing.home, marginTop: 10 },
  banner: { marginHorizontal: -spacing.home, marginBottom: -spacing.md },
  standing: { marginTop: spacing.xs },
  body: { flex: 1, marginTop: spacing.lg },
  bodyContent: { paddingHorizontal: spacing.home, gap: spacing.md },
});
