import { useFocusEffect, useIsFocused, useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import type { NavigationProp } from "expo-router/react-navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, BackHandler, FlatList, Keyboard, ScrollView, StyleSheet, Text, View } from "react-native";
import type { CatalogSearchRow } from "@libras/shared";
import { useAuth, useMember } from "../../../src/auth/AuthContext";
import { api } from "../../../src/api";
import { useCatalogSearch } from "../../../src/catalog/useCatalogSearch";
import { useClearance } from "../../../src/clearance/useClearance";
import { useFetch, useFocusedFetch } from "../../../src/hooks/useFocusedFetch";
import { useRefreshControl } from "../../../src/hooks/useRefreshControl";
import { useScreenBottom, useScreenTop } from "../../../src/hooks/useScreenTop";
import { useMyBooks } from "../../../src/my-books/MyBooksContext";
import { useHideTabBar } from "../../../src/navigation/TabBarVisibility";
import { useTabBarSpace } from "../../../src/navigation/FloatingTabBar";
import { useOpenBook } from "../../../src/navigation/useOpenBook";
import { SearchResultRow } from "../../../src/home/BookResultRow";
import { AnnouncementCarousel } from "../../../src/home/AnnouncementCarousel";
import { CirculationStrips } from "../../../src/home/CirculationStrips";
import { HomeHeader } from "../../../src/home/HomeHeader";
import { HomeShelves, ShelvesFailed, ShelvesLoading } from "../../../src/home/HomeShelves";
import { NotificationBell } from "../../../src/home/NotificationBell";
import { SearchBar } from "../../../src/home/SearchBar";
import { LoadMore, NoResults, SearchFailed } from "../../../src/home/SearchMessage";
import { FiltersSheet } from "../../../src/search/FiltersSheet";
import type { SubjectOptions } from "../../../src/search/FiltersSheet";
import { PublishedSheet } from "../../../src/search/PublishedSheet";
import type { ResultsCount } from "../../../src/search/ShowResultsButton";
import { RecentSearches } from "../../../src/search/RecentSearches";
import { CHIP_TOUCH_INSET, SearchControls } from "../../../src/search/SearchControls";
import { SearchModeBar } from "../../../src/search/SearchModeBar";
import { Suggestions } from "../../../src/search/Suggestions";
import { useRecentSearches } from "../../../src/search/useRecentSearches";
import { useSuggestions } from "../../../src/search/useSuggestions";
import { Reveal, useRevealWhen } from "../../../src/components/Reveal";
import { useUnreadNotifications } from "../../../src/notifications/UnreadNotifications";
import { useOnboardingTourTarget } from "../../../src/onboarding/OnboardingTourContext";
import { StandingNotice } from "../../../src/standing/StandingNotice";
import { colors, contentColumn, fontFamily, fontSize, spacing } from "../../../src/theme/tokens";
import {
  DEFAULT_CATALOG_SEARCH_FILTERS,
  anyFilterOn,
  catalogResultCount,
  catalogSortsFor,
  circulationStrips,
  effectiveCatalogSort,
  memberCollege,
  subjectFilterOptions,
  subjectSchema,
} from "@libras/shared";
import { DimPressable } from "../../../src/components/DimPressable";

/**
 * Home for a signed-in Member: the Figma "Home dashboard" layout (node
 * 1032:1994) as the approved Tier 3 preview lays it out: the greeting and the
 * search bar, then the Announcements carousel (running ones first, then recent
 * past ones; nothing when there are none), then the shelves (New arrivals, Popular in your college,
 * Available now in your top Subject), drawn as grey placeholders until they
 * arrive (`ShelvesLoading`). A Member who is not in Good standing reads that
 * first, in the red `StandingNotice` above everything else. Loans, Holds and the Digital ID have
 * their own tabs, so Home is about finding Books; above the Announcement, a
 * compact circulation strip names only what is due soon (Holds ready for
 * pickup, Loans due today or tomorrow) and opens its segment of My Books.
 * Overdue Loans are left to the `StandingNotice`. There is no menu. The bell at
 * the right of the header opens the Notifications screen, with a badge for the
 * unread count, read again whenever Home comes into view or the app returns to
 * the foreground. Pulling Home down reads all of it again: the shelves and the
 * Announcement, Good standing, the unread count and the Loans and Holds behind
 * the My Books dot.
 *
 * Tapping the search bar turns Home into search mode (it is a state of Home,
 * not another route): the bar moves up with a Cancel button, the tab bar steps
 * aside, and the screen shows the row of search controls (Sort, Available now,
 * Published, Filters) and under it the Member's recent searches, then
 * suggestions while typing, then the results once a search is submitted, a
 * page at a time ("Showing 20 of 64 results" and Load more). With an empty bar,
 * turning a filter on browses the catalog by the filters alone, Most borrowed
 * first (Best match needs words, so the Sort menu leaves it out until words are
 * typed). Cancel and the Android back button return to Home.
 *
 * A Book page leads back here: `/home?author=<name>` searches for that author
 * and `/home?subject=<Subject>` browses that Subject, each with the other
 * filters cleared and without popping the keyboard over the results.
 *
 * The avatar and greeting open the Profile tab.
 */
export default function HomeScreen() {
  const router = useRouter();
  const navigation = useNavigation<NavigationProp<{ home: { search?: string; author?: string; subject?: string } }>>();
  const member = useMember();
  const { request } = useAuth();
  const tabBarSpace = useTabBarSpace();
  const screenBottom = useScreenBottom();
  const screenTop = useScreenTop();
  const search = useCatalogSearch(request);
  const [searchOn, setSearchOn] = useState(false);
  // Search mode focuses its bar when the Member opens it, but not when a Book page's link opens it with results to read.
  const [focusBar, setFocusBar] = useState(true);
  const [sheet, setSheet] = useState<"filters" | "published" | null>(null);
  const recent = useRecentSearches(member.id, searchOn);
  const linkActions = useRef({ startOver: search.startOver, addRecent: recent.add });
  linkActions.current = { startOver: search.startOver, addRecent: recent.add };
  // `/home?search=1` opens search mode, once (the empty states of My Books link here); `author` and `subject` come from a Book page.
  const { search: searchParam, author, subject } = useLocalSearchParams<{ search?: string; author?: string; subject?: string }>();
  useEffect(() => {
    const subjectLink = subject === undefined ? undefined : subjectSchema.safeParse(subject).data;
    if (searchParam !== "1" && author === undefined && subjectLink === undefined) return;
    setSearchOn(true);
    const authorLink = author !== undefined && author.trim() !== "" ? author : undefined;
    if (authorLink !== undefined || subjectLink !== undefined) {
      // Results to read, not words to type: no keyboard and no sheet over them.
      Keyboard.dismiss();
      setFocusBar(false);
      setSheet(null);
    }
    if (authorLink !== undefined) {
      linkActions.current.startOver(authorLink, DEFAULT_CATALOG_SEARCH_FILTERS);
      linkActions.current.addRecent(authorLink);
    } else if (subjectLink !== undefined) {
      linkActions.current.startOver("", { ...DEFAULT_CATALOG_SEARCH_FILTERS, subjects: [subjectLink] });
    }
    // This screen's navigation, not the router's: see `routerGlobalRef` in eslint.config.js.
    navigation.setParams({ search: undefined, author: undefined, subject: undefined });
  }, [searchParam, author, subject, navigation]);
  const typing = searchOn && !search.submitted;
  const suggestions = useSuggestions(request, search.query, typing);
  const { state } = search;
  const college = memberCollege(member);
  // The shelves are read again each time Home comes into view, so they follow what was borrowed meanwhile.
  const home = useFocusedFetch({ request, fetch: api.getHome, failure: "The shelves could not be loaded." });
  const subjects = useFetch({ request, fetch: api.getSubjects, failure: "The subjects could not be loaded. Close the filters and try again." });
  const { unread, refresh: refreshUnread } = useUnreadNotifications();
  // Read with the shelves, so a Member who is not in Good standing learns it on Home, before the desk.
  const { state: clearance, reload: reloadClearance } = useClearance(request);
  const standing = clearance.status === "loaded" ? clearance.goodStanding : undefined;
  const myBooks = useMyBooks();
  const refreshControl = useRefreshControl([home.reload, reloadClearance, refreshUnread, myBooks.reload]);
  const strips = circulationStrips({
    loans: myBooks.loans.status === "loaded" ? myBooks.loans.loans : [],
    holds: myBooks.holds.status === "loaded" ? myBooks.holds.holds : [],
    now: new Date(),
  });

  // Search mode can stay open under another screen (Home is left through a Book sheet's links): the bar is hidden only while Home itself is showing.
  const homeShowing = useIsFocused();
  useHideTabBar(searchOn && homeShowing);

  const closeSearch = useCallback(() => {
    Keyboard.dismiss();
    search.reset();
    setSheet(null);
    setSearchOn(false);
    setFocusBar(true);
  }, [search]);

  const openSearch = () => {
    setSearchOn(true);
    // Filters left on from last time browse again at once.
    search.resume();
  };

  const openFilters = () => {
    Keyboard.dismiss();
    setSheet("filters");
    void subjects.reload();
  };

  const openPublished = () => {
    Keyboard.dismiss();
    setSheet("published");
  };

  /** Turns every filter off, Available now and Published too; the sort stays. */
  const clearFilters = () => search.setFilters({ ...DEFAULT_CATALOG_SEARCH_FILTERS, sort: search.filters.sort });

  // What the sheets' button says: "Done" while no search or browse is shown (a change then waits for the next search), else the live count.
  const resultsCount: ResultsCount = !search.submitted
    ? { kind: "no-search" }
    : state.status === "results"
      ? { kind: "counted", total: state.response.total }
      : state.status === "empty"
        ? { kind: "counted", total: 0 }
        : { kind: "counting" };

  const subjectOptions: SubjectOptions =
    subjects.state.status === "loaded"
      ? { status: "loaded", ...subjectFilterOptions(subjects.state.subjects, college) }
      : subjects.state.status === "error"
        ? { status: "error", message: subjects.state.message }
        : { status: "loading" };

  // Android's back button leaves search mode (the tabs' own back would leave the app from Home).
  useFocusEffect(
    useCallback(() => {
      if (!searchOn) return undefined;
      const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
        closeSearch();
        return true;
      });
      return () => subscription.remove();
    }, [searchOn, closeSearch]),
  );

  const submit = (text?: string) => {
    const submitted = (text ?? search.query).trim();
    if (submitted === "") return;
    Keyboard.dismiss();
    search.submit(submitted);
    recent.add(submitted);
  };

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

  const shown = state.status === "results" ? state.response : state.status === "loading" ? state.previous : undefined;
  // The results fade in where the spinner was; a new search keeps the last results up while it loads, so they fade in only after a spinner.
  const resultsShown = useRevealWhen(searchOn && shown !== undefined);
  const resultsFade = { opacity: resultsShown };
  const renderResult = useCallback(
    ({ item }: { item: CatalogSearchRow }) => (
      <Animated.View style={{ opacity: resultsShown }}>
        <SearchResultRow row={item} onOpenBook={openBook} />
      </Animated.View>
    ),
    [resultsShown, openBook],
  );

  if (!searchOn) {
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
            <SearchBar onPress={openSearch} />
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

  return (
    <View style={[styles.screen, { paddingTop: screenTop + 6 }]} testID="search-mode">
      <View style={styles.modeBar}>
        <SearchModeBar value={search.query} onChangeText={search.setQuery} onSubmit={() => submit()} onCancel={closeSearch} autoFocus={focusBar} />
      </View>

      {/* The controls stay above the list. Their Sort menu opens over the list, so their parent reaches the foot of the
          screen: Android leaves a view drawn outside its parent out of the accessibility tree (see SearchControls). */}
      <View style={[styles.body, styles.modeBody, styles.modeColumn]}>
        <SearchControls
          filters={{ ...search.filters, sort: effectiveCatalogSort(search.query, search.filters) }}
          sorts={catalogSortsFor(search.query, search.filters)}
          onChange={search.setFilters}
          onOpenPublished={openPublished}
          onOpenFilters={openFilters}
        />
        {/* Only the rows on screen and near it are drawn, however many pages Load more has added. */}
        <FlatList
          style={styles.modeList}
          contentContainerStyle={[styles.modeListContent, { paddingBottom: screenBottom }]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          data={shown?.results ?? []}
          keyExtractor={(row) => row.id}
          renderItem={renderResult}
          ListHeaderComponent={
            <View style={styles.modeHeaderContent}>
              {search.query.trim() === "" && !search.submitted ? (
                <RecentSearches searches={recent.searches} onPick={submit} onRemove={recent.remove} onClear={recent.clear} />
              ) : null}

              {typing && search.query.trim() !== "" ? (
                <Suggestions query={search.query} suggestions={suggestions} onTitle={openBook} onAuthor={submit} />
              ) : null}

              {state.status === "loading" && shown === undefined ? (
                <ActivityIndicator color={colors.primary} style={styles.spinner} testID="search-loading" />
              ) : null}

              {shown !== undefined ? (
                <Animated.View style={resultsFade} testID="search-results">
                  <Text style={styles.count} testID="search-count">
                    {catalogResultCount(shown)}
                  </Text>
                </Animated.View>
              ) : null}

              {state.status === "empty" ? <NoResults query={state.query} filtered={anyFilterOn(search.filters)} onClearFilters={clearFilters} /> : null}
              {state.status === "error" ? <SearchFailed message={state.message} onRetry={search.retry} /> : null}
            </View>
          }
          ListFooterComponent={
            shown !== undefined && state.status === "results" && state.next !== null ? (
              <Animated.View style={resultsFade}>
                <LoadMore state={state.more} onPress={search.loadMore} />
              </Animated.View>
            ) : undefined
          }
        />
      </View>

      <FiltersSheet
        visible={sheet === "filters"}
        filters={search.filters}
        onChange={search.setFilters}
        onReset={() => search.setFilters({ subjects: [], latestEditionOnly: DEFAULT_CATALOG_SEARCH_FILTERS.latestEditionOnly })}
        onClose={() => setSheet(null)}
        subjects={subjectOptions}
        college={college}
        results={resultsCount}
      />
      <PublishedSheet
        visible={sheet === "published"}
        published={search.filters.published}
        onChange={(published) => search.setFilters({ published })}
        onClose={() => setSheet(null)}
        results={resultsCount}
      />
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
  modeBar: { paddingHorizontal: spacing.home, paddingVertical: 4 },
  body: { flex: 1, marginTop: spacing.lg },
  bodyContent: { paddingHorizontal: spacing.home, gap: spacing.md },
  // The column of search mode, to the foot of the screen so the Sort menu fits inside it even over one result (see SearchControls).
  modeColumn: { paddingHorizontal: spacing.home, paddingTop: CHIP_TOUCH_INSET },
  // The list runs to the screen's edges under the controls, so rows scroll under the edge; its content puts the gutter back.
  // It starts below the chips' taps, which reach under them (see SearchControls), and its content keeps the screen's gap.
  modeList: { flex: 1, marginHorizontal: -spacing.home, marginTop: CHIP_TOUCH_INSET },
  modeListContent: { paddingHorizontal: spacing.home, paddingTop: spacing.md - CHIP_TOUCH_INSET },
  modeHeaderContent: { gap: spacing.md },
  // The chips' taps reach above them (see SearchControls): the scroll view starts that much higher, so the chips stay where they were.
  modeBody: { marginTop: spacing.lg - CHIP_TOUCH_INSET },
  spinner: { marginTop: spacing.xl },
  count: { fontFamily: fontFamily.regular, fontSize: fontSize.resultNote, lineHeight: 15, color: colors.textMuted, marginTop: 2 },
});
