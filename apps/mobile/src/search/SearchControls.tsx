import { CATALOG_SORTS, CATALOG_SORT_LABELS, activeFilterCount, publishedFilterLabel } from "@libras/shared";
import type { CatalogSearchFilters, CatalogSort } from "@libras/shared";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Animated, BackHandler, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { CHIP_HEIGHT, Chip } from "../components/Chip";
import { CalendarIcon, CheckIcon, ChevronDownIcon, CrossIcon, SlidersIcon, SortIcon } from "../components/OutlineIcons";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { animate, menuMotion } from "../theme/motion";
import { colors, fontFamily, fontSize, minTouchTarget, popupMenuShadow, radii, spacing } from "../theme/tokens";
import { DimPressable } from "../components/DimPressable";

export { CHIP_TOUCH_INSET } from "../components/Chip";

/** How far below the chips' top the Sort menu opens. */
const MENU_TOP = CHIP_HEIGHT + 8;
/** A filter chip under the row is drawn smaller still. */
const FILTER_CHIP_HEIGHT = 28;

/** One filter that is on, under the controls: tapping it turns that filter off. */
function FilterChip({ label, onRemove, testID }: { label: string; onRemove: () => void; testID: string }) {
  return (
    <DimPressable accessibilityRole="button" accessibilityLabel={`Remove ${label}`} onPress={onRemove} style={styles.filterChipTarget} testID={testID}>
      <View style={styles.filterChip}>
        <Text style={styles.filterChipText}>{label}</Text>
        <CrossIcon color={colors.primary} size={14} />
      </View>
    </DimPressable>
  );
}

/**
 * The row under the search bar in search mode (approved Tier 3 preview, with
 * the owner's changes of 2026-11-21): the Sort chip, which opens a menu of the
 * four orders just under it; the one-tap Available now chip; the Published
 * chip, which names the years chosen ("Published: Last 5 years") and opens the
 * Published sheet; and the Filters chip, which opens the Filters sheet and says
 * how many of its filters are on. The menu closes on a choice, on the Sort
 * chip, or on Android back.
 *
 * The row shows from the moment search mode opens, so filters can be chosen
 * before typing: with an empty bar a filter browses the catalog at once.
 * `sorts` are the orders the menu offers: a browse has no Best match, and
 * `filters.sort` is then the order it really runs with (Most borrowed).
 *
 * Under the row, each filter of the Filters sheet that is on shows as a chip
 * that removes it: each Subject, and "All editions" when Latest edition only is
 * off. Published has none: its chip already shows it.
 *
 * The menu opens over the results. It is not a child of the row but its next
 * sibling, placed by the row's position: Android leaves a view drawn outside
 * its parent's bounds out of the accessibility tree, so a menu hanging below
 * the row could be seen and tapped but never reached by TalkBack (or Maestro).
 * The parent must therefore reach as far down as the menu (Home's search-mode
 * content fills the screen) and must not clip it.
 *
 * The menu fades in as it drops 8 into place under the chip over 180 ms, and
 * fades out over 120 ms once closed (DESIGN.md, Motion: menu); with reduced
 * motion it only fades, in 150 ms each way. While it goes away it is drawn but
 * can no longer be pressed or reached by TalkBack.
 */
export function SearchControls({
  filters,
  sorts = CATALOG_SORTS,
  onChange,
  onOpenPublished,
  onOpenFilters,
}: {
  filters: CatalogSearchFilters;
  sorts?: readonly CatalogSort[];
  onChange: (change: Partial<CatalogSearchFilters>) => void;
  onOpenPublished: () => void;
  onOpenFilters: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  // Drawn from opening until it has gone away; `menuOpen` alone says whether it is open.
  const [menuDrawn, setMenuDrawn] = useState(false);
  // 0 out of sight, 1 in place: one value both ways, so reopening it while it goes turns it back.
  const [menuShown] = useState(() => new Animated.Value(0));
  const leaving = useRef(false);
  const reduced = useReducedMotion();
  const motion = menuMotion(reduced);
  // Where the row sits in its parent, so the menu can open just under the Sort chip.
  const [rowAt, setRowAt] = useState<{ x: number; y: number } | null>(null);
  const filterCount = activeFilterCount(filters);
  const published = filters.published.kind !== "any";

  // Android back closes the menu first (Home's own handler, registered earlier, would leave search mode).
  useFocusEffect(
    useCallback(() => {
      if (!menuOpen) return undefined;
      const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
        setMenuOpen(false);
        return true;
      });
      return () => subscription.remove();
    }, [menuOpen]),
  );

  useEffect(() => {
    const { enter, exit } = menuMotion(reduced);
    if (menuOpen) {
      leaving.current = false;
      setMenuDrawn(true);
      animate(menuShown, 1, enter).start();
      return;
    }
    // A choice already sent it away (choose): leave that exit running.
    if (leaving.current) {
      leaving.current = false;
      return;
    }
    animate(menuShown, 0, exit).start(({ finished }) => {
      if (finished) setMenuDrawn(false);
    });
  }, [menuOpen, menuShown, reduced]);

  const choose = (sort: CatalogSort) => {
    // The menu sets off on the press, before the new order is rendered, so it never waits on that render.
    leaving.current = true;
    animate(menuShown, 0, menuMotion(reduced).exit).start(({ finished }) => {
      if (finished) setMenuDrawn(false);
    });
    setMenuOpen(false);
    if (sort !== filters.sort) onChange({ sort });
  };

  return (
    <>
      <View onLayout={(event) => setRowAt({ x: event.nativeEvent.layout.x, y: event.nativeEvent.layout.y })}>
        {/* The chips wrap onto a second line when they do not fit, so none is ever pushed off the screen (owner decision, #65). */}
        <View style={styles.row} testID="search-controls-row">
          <Chip
            on
            label={CATALOG_SORT_LABELS[filters.sort]}
            onPress={() => setMenuOpen(!menuOpen)}
            expanded={menuOpen}
            icon={<SortIcon color={colors.black} size={15} />}
            trailing={<ChevronDownIcon color={colors.black} size={14} />}
            testID="search-sort"
          />
          <Chip
            on={filterCount > 0}
            label={filterCount > 0 ? `Filters (${filterCount})` : "Filters"}
            onPress={() => {
              setMenuOpen(false);
              onOpenFilters();
            }}
            icon={<SlidersIcon color={colors.black} size={15} />}
            testID="search-filters"
          />
          <Chip
            on={published}
            label={published ? `Published: ${publishedFilterLabel(filters.published)}` : "Published"}
            onPress={() => {
              setMenuOpen(false);
              onOpenPublished();
            }}
            icon={<CalendarIcon color={colors.black} size={15} />}
            trailing={<ChevronDownIcon color={colors.black} size={14} />}
            testID="search-published"
          />
          <Chip
            on={filters.availableNow}
            label="Available now"
            onPress={() => {
              setMenuOpen(false);
              onChange({ availableNow: !filters.availableNow });
            }}
            icon={filters.availableNow ? <CheckIcon color={colors.black} size={14} /> : undefined}
            testID="search-available-now"
          />
        </View>

        {filterCount > 0 ? (
          <View style={styles.filterChips} testID="search-filter-chips">
            {filters.subjects.map((subject) => (
              <FilterChip
                key={subject}
                label={subject}
                onRemove={() => onChange({ subjects: filters.subjects.filter((chosen) => chosen !== subject) })}
                testID={`search-filter-subject-${subject}`}
              />
            ))}
            {filters.latestEditionOnly ? null : (
              <FilterChip label="All editions" onRemove={() => onChange({ latestEditionOnly: true })} testID="search-filter-all-editions" />
            )}
          </View>
        ) : null}
      </View>

      {(menuOpen || menuDrawn) && rowAt !== null ? (
        <Animated.View
          style={[
            styles.menu,
            {
              left: rowAt.x,
              top: rowAt.y + MENU_TOP,
              opacity: menuShown,
              transform: [{ translateY: menuShown.interpolate({ inputRange: [0, 1], outputRange: [-motion.drop, 0] }) }],
            },
          ]}
          pointerEvents={menuOpen ? "auto" : "none"}
          importantForAccessibility={menuOpen ? "auto" : "no-hide-descendants"}
          accessibilityRole="menu"
          testID="search-sort-menu"
        >
          <Text style={styles.menuLabel}>SORT BY</Text>
          {sorts.map((sort) => {
            const chosen = sort === filters.sort;
            return (
              <Pressable
                key={sort}
                accessibilityRole="menuitem"
                accessibilityState={{ checked: chosen }}
                onPress={() => choose(sort)}
                style={[styles.option, chosen && styles.optionChosen]}
                testID={`search-sort-${sort}`}
              >
                <Text style={styles.optionText}>{CATALOG_SORT_LABELS[sort]}</Text>
                {chosen ? <CheckIcon color={colors.black} size={18} /> : null}
              </Pressable>
            );
          })}
        </Animated.View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  filterChips: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 },
  filterChipTarget: { height: minTouchTarget, justifyContent: "center", marginVertical: -(minTouchTarget - FILTER_CHIP_HEIGHT) / 2 },
  filterChip: {
    height: FILTER_CHIP_HEIGHT,
    borderRadius: radii.pill,
    backgroundColor: colors.selected,
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    paddingLeft: 10,
    paddingRight: spacing.xs,
  },
  filterChipText: { fontFamily: fontFamily.medium, fontSize: fontSize.caption, lineHeight: 16, color: colors.primary },
  // Above the count and the results that follow it, so the open menu covers them.
  menu: {
    position: "absolute",
    zIndex: 1,
    width: 230,
    backgroundColor: colors.white,
    borderRadius: radii.popupMenu,
    padding: spacing.sm,
    // Android draws an outer boxShadow from 9 (API 28) on; before that the menu would have no edge over the results.
    ...(Platform.OS === "android" && Platform.Version < 28 ? { elevation: 8 } : { boxShadow: popupMenuShadow }),
  },
  menuLabel: {
    fontFamily: fontFamily.semiBold,
    fontSize: fontSize.listLabel,
    lineHeight: 15,
    letterSpacing: 0.84,
    color: colors.textMuted,
    paddingHorizontal: spacing.inset,
    paddingTop: 6,
    paddingBottom: spacing.xs,
  },
  option: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 11,
    paddingHorizontal: spacing.inset,
    borderRadius: radii.menuOption,
  },
  optionChosen: { backgroundColor: colors.menuChosen },
  optionText: { fontFamily: fontFamily.regular, fontSize: fontSize.listRow, lineHeight: 19, color: colors.black },
});
