import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { ActivityIndicator, Animated, BackHandler, FlatList, Keyboard, StyleSheet, Text, View } from "react-native";
import { catalogResultCount } from "@libras/shared";
import type { CatalogSearchRow, UmakCollege } from "@libras/shared";
import { useRevealWhen } from "../components/Reveal";
import { SearchResultRow } from "../home/BookResultRow";
import { LoadMore, NoResults, SearchFailed } from "../home/SearchMessage";
import { useScreenBottom, useScreenTop } from "../hooks/useScreenTop";
import { colors, contentColumn, fontFamily, fontSize, spacing } from "../theme/tokens";
import type { CatalogSearchSnapshot, CatalogSearchStore } from "./catalogSearchStore";
import { FiltersSheet } from "./FiltersSheet";
import { PublishedSheet } from "./PublishedSheet";
import { RecentSearches } from "./RecentSearches";
import { CHIP_TOUCH_INSET, SearchControls } from "./SearchControls";
import { SearchModeBar } from "./SearchModeBar";
import { Suggestions } from "./Suggestions";

interface SearchModeProps {
  store: CatalogSearchStore;
  snapshot: CatalogSearchSnapshot;
  college: UmakCollege | null;
  onOpenBook: (id: string) => void;
}

/**
 * Home's search mode view, driven entirely by `CatalogSearchStore`: the bar
 * with Cancel, the row of search controls, recent searches, suggestions, the
 * virtualized results list with Load more, and the Filters and Published
 * sheets. Android's back button closes search mode while Home is focused.
 */
export function SearchMode({ store, snapshot, college, onOpenBook }: SearchModeProps) {
  const screenTop = useScreenTop();
  const screenBottom = useScreenBottom();
  const { state, shown, active, focusBar, query, filters, effectiveFilters, sorts, typing, suggestions, recentSearches, sheet, subjectOptions, resultsCount } = snapshot;

  const closeSearch = useCallback(() => {
    Keyboard.dismiss();
    store.close();
  }, [store]);

  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
        closeSearch();
        return true;
      });
      return () => subscription.remove();
    }, [closeSearch]),
  );

  const submit = (text?: string) => {
    if (store.submit(text)) Keyboard.dismiss();
  };

  const openFilters = () => {
    Keyboard.dismiss();
    store.openSheet("filters");
  };

  const openPublished = () => {
    Keyboard.dismiss();
    store.openSheet("published");
  };

  const resultsShown = useRevealWhen(active && shown !== undefined);
  const resultsFade = { opacity: resultsShown };
  const renderResult = useCallback(
    ({ item }: { item: CatalogSearchRow }) => (
      <Animated.View style={{ opacity: resultsShown }}>
        <SearchResultRow row={item} onOpenBook={onOpenBook} />
      </Animated.View>
    ),
    [resultsShown, onOpenBook],
  );

  return (
    <View style={[styles.screen, { paddingTop: screenTop + 6 }]} testID="search-mode">
      <View style={styles.modeBar}>
        <SearchModeBar value={query} onChangeText={store.setQuery} onSubmit={() => submit()} onCancel={closeSearch} autoFocus={focusBar} />
      </View>

      {/* The controls stay above the list. Their Sort menu opens over the list, so their parent reaches the foot of the
          screen: Android leaves a view drawn outside its parent out of the accessibility tree (see SearchControls). */}
      <View style={[styles.body, styles.modeBody, styles.modeColumn]}>
        <SearchControls
          filters={effectiveFilters}
          sorts={[...sorts]}
          onChange={store.setFilters}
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
              {query.trim() === "" && !snapshot.submitted ? (
                <RecentSearches
                  searches={recentSearches}
                  onPick={submit}
                  onRemove={(entry) => void store.removeRecent(entry)}
                  onClear={() => void store.clearRecent()}
                />
              ) : null}

              {typing && query.trim() !== "" ? (
                <Suggestions query={query} suggestions={suggestions} onTitle={onOpenBook} onAuthor={submit} />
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

              {state.status === "empty" ? <NoResults query={state.query} filtered={snapshot.anyFilterOn} onClearFilters={store.clearFilters} /> : null}
              {state.status === "error" ? <SearchFailed message={state.message} onRetry={() => void store.retry()} /> : null}
            </View>
          }
          ListFooterComponent={
            shown !== undefined && state.status === "results" && state.next !== null ? (
              <Animated.View style={resultsFade}>
                <LoadMore state={state.more} onPress={() => void store.loadMore()} />
              </Animated.View>
            ) : undefined
          }
        />
      </View>

      <FiltersSheet
        visible={sheet === "filters"}
        filters={filters}
        onChange={store.setFilters}
        onReset={store.resetFilterSheet}
        onClose={store.closeSheet}
        subjects={subjectOptions}
        college={college}
        results={resultsCount}
      />
      <PublishedSheet
        visible={sheet === "published"}
        published={filters.published}
        onChange={(published) => store.setFilters({ published })}
        onClose={store.closeSheet}
        results={resultsCount}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white, ...contentColumn },
  modeBar: { paddingHorizontal: spacing.home, paddingVertical: 4 },
  body: { flex: 1, marginTop: spacing.lg },
  modeColumn: { paddingHorizontal: spacing.home, paddingTop: CHIP_TOUCH_INSET },
  modeList: { flex: 1, marginHorizontal: -spacing.home, marginTop: CHIP_TOUCH_INSET },
  modeListContent: { paddingHorizontal: spacing.home, paddingTop: spacing.md - CHIP_TOUCH_INSET },
  modeHeaderContent: { gap: spacing.md },
  modeBody: { marginTop: spacing.lg - CHIP_TOUCH_INSET },
  spinner: { marginTop: spacing.xl },
  count: { fontFamily: fontFamily.regular, fontSize: fontSize.resultNote, lineHeight: 15, color: colors.textMuted, marginTop: 2 },
});
