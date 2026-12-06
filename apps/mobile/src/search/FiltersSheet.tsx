import { SUBJECT_LC_CLASSES } from "@libras/shared";
import type { CatalogSearchFilters, Subject, UmakCollege } from "@libras/shared";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { BottomSheet } from "../components/BottomSheet";
import { ChevronDownIcon } from "../components/OutlineIcons";
import { PressOverlay } from "../components/PressOverlay";
import { Toggle } from "../components/Toggle";
import { useChipPressFeedback } from "../hooks/usePressFeedback";
import { ShowResultsButton } from "./ShowResultsButton";
import type { ResultsCount } from "./ShowResultsButton";
import { colors, fontFamily, fontSize, lineHeightFor, minTouchTarget, radii, spacing } from "../theme/tokens";

/** What the Subject part of the sheet lists: still loading, failed, or the options (the college's first). */
export type SubjectOptions =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "loaded"; college: Subject[]; others: Subject[] };

/** Strips verbose "(not ...)" exclusion clauses for compact mobile chips without changing shared Subject data. */
function compactLcClasses(covers: string): string {
  return covers.replace(/\s*\(not [^)]+\)/g, "");
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * One Subject to filter by, a chip like `Chip`: a press grows it to 1.045 (a
 * transform, so the wrapped rows keep their layout), or darkens it with
 * reduced motion.
 */
function SubjectOption({ subject, on, onPress }: { subject: Subject; on: boolean; onPress: () => void }) {
  const classes = compactLcClasses(SUBJECT_LC_CLASSES[subject]);
  const press = useChipPressFeedback({ enabled: true });
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      accessibilityLabel={`${subject}, LC classes ${classes}`}
      hitSlop={4}
      onPress={onPress}
      {...press.handlers}
      style={[styles.option, on && styles.optionOn, press.style]}
      testID={`filter-subject-${subject}`}
    >
      <Text style={[styles.optionText, on && styles.optionTextOn]}>
        {subject}
        {"  "}
        <Text style={[styles.optionClasses, on && styles.optionClassesOn]}>{classes}</Text>
      </Text>
      <PressOverlay style={press.overlay} />
    </AnimatedPressable>
  );
}

/**
 * The Filters bottom sheet of search mode: the Latest edition only switch,
 * followed by Subjects that have Books (the Member's college's open by default,
 * with all other subjects behind an expandable row), and a pinned footer CTA
 * showing live result counts (or "Done" before any search).
 */
export function FiltersSheet({
  visible,
  filters,
  onChange,
  onReset,
  onClose,
  subjects,
  college,
  results,
}: {
  visible: boolean;
  filters: CatalogSearchFilters;
  onChange: (change: Partial<CatalogSearchFilters>) => void;
  onReset: () => void;
  onClose: () => void;
  subjects: SubjectOptions;
  /** The Member's college, whose Subjects come first; null for a Member with none. */
  college: UmakCollege | null;
  results: ResultsCount;
}) {
  const [allExpanded, setAllExpanded] = useState(false);
  const initializedForOpen = useRef(false);

  // Open with "All subjects" collapsed unless a filter from it is already active
  // (re-checks once if subjects finish loading after the sheet opens).
  useEffect(() => {
    if (!visible) {
      initializedForOpen.current = false;
      return;
    }
    if (initializedForOpen.current || subjects.status !== "loaded") return;
    initializedForOpen.current = true;
    setAllExpanded(filters.subjects.some((chosen) => subjects.others.includes(chosen)));
  }, [visible, subjects, filters.subjects]);

  const toggleSubject = (subject: Subject) => {
    const on = filters.subjects.includes(subject);
    onChange({ subjects: on ? filters.subjects.filter((chosen) => chosen !== subject) : [...filters.subjects, subject] });
  };

  const options = (list: readonly Subject[]) => (
    <View style={styles.options}>
      {list.map((subject) => (
        <SubjectOption key={subject} subject={subject} on={filters.subjects.includes(subject)} onPress={() => toggleSubject(subject)} />
      ))}
    </View>
  );

  const hasCollegeGroup = subjects.status === "loaded" && college !== null && subjects.college.length > 0;

  return (
    <BottomSheet
      visible={visible}
      title="Filters"
      onClose={onClose}
      closeLabel="Close filters"
      testID="filters-sheet"
      headAction={
        <Pressable accessibilityRole="button" onPress={onReset} hitSlop={12} testID="filters-reset">
          <Text style={styles.link}>Reset</Text>
        </Pressable>
      }
      footer={<ShowResultsButton results={results} onPress={onClose} testID="filters-show" />}
    >
      <View style={styles.toggleRow}>
        <View style={styles.toggleText}>
          <Text style={styles.toggleTitle}>Latest edition only</Text>
          <Text style={styles.toggleNote}>Older editions of the same book fold into one row.</Text>
        </View>
        <Toggle
          on={filters.latestEditionOnly}
          onPress={() => onChange({ latestEditionOnly: !filters.latestEditionOnly })}
          label="Latest edition only"
          testID="filter-latest-edition"
        />
      </View>

      <View style={styles.section}>
        <Text style={styles.label}>SUBJECT</Text>
        {subjects.status === "loading" ? <ActivityIndicator color={colors.primary} style={styles.spinner} testID="filters-subjects-loading" /> : null}
        {subjects.status === "error" ? (
          <Text style={styles.note} testID="filters-subjects-error">
            {subjects.message}
          </Text>
        ) : null}
        {hasCollegeGroup ? (
          <>
            <Text style={styles.groupLabel}>{`For ${college}`}</Text>
            {options(subjects.college)}
            {subjects.others.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: allExpanded }}
                onPress={() => setAllExpanded((open) => !open)}
                style={styles.expandRow}
                testID="filters-all-subjects-toggle"
              >
                <Text style={styles.expandLabel}>
                  {allExpanded ? `Hide all subjects (${subjects.others.length})` : `Show all subjects (${subjects.others.length})`}
                </Text>
                <View style={allExpanded ? styles.chevronOpen : undefined}>
                  <ChevronDownIcon color={colors.textMuted} size={18} />
                </View>
              </Pressable>
            ) : null}
            {allExpanded ? options(subjects.others) : null}
          </>
        ) : null}
        {subjects.status === "loaded" && !hasCollegeGroup ? options(subjects.others) : null}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  link: {
    fontFamily: fontFamily.semiBold,
    fontSize: fontSize.label,
    lineHeight: lineHeightFor(fontSize.label),
    color: colors.primary,
    paddingVertical: spacing.xs,
  },
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    paddingTop: spacing.xs,
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.surface,
  },
  toggleText: { flex: 1, gap: 2 },
  toggleTitle: {
    fontFamily: fontFamily.medium,
    fontSize: fontSize.listRow,
    lineHeight: lineHeightFor(fontSize.listRow),
    color: colors.ink,
  },
  toggleNote: {
    fontFamily: fontFamily.regular,
    fontSize: fontSize.caption,
    lineHeight: lineHeightFor(fontSize.caption),
    color: colors.textMuted,
  },
  section: { marginTop: spacing.lg, gap: spacing.sm },
  label: {
    fontFamily: fontFamily.semiBold,
    fontSize: fontSize.caption,
    lineHeight: lineHeightFor(fontSize.caption),
    letterSpacing: 0.6,
    color: colors.textMuted,
  },
  groupLabel: {
    fontFamily: fontFamily.regular,
    fontSize: fontSize.caption,
    lineHeight: lineHeightFor(fontSize.caption),
    color: colors.textMuted,
  },
  spinner: { alignSelf: "flex-start", marginVertical: spacing.sm },
  note: {
    fontFamily: fontFamily.regular,
    fontSize: fontSize.caption,
    lineHeight: lineHeightFor(fontSize.caption),
    color: colors.textSecondary,
  },
  options: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start", gap: spacing.sm },
  option: {
    maxWidth: "100%",
    minHeight: 40,
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    borderRadius: radii.option,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    // Clips the reduced-motion PressOverlay to the corners.
    overflow: "hidden",
  },
  optionOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  optionText: {
    fontFamily: fontFamily.regular,
    fontSize: fontSize.action,
    lineHeight: lineHeightFor(fontSize.action),
    color: colors.ink,
  },
  optionTextOn: { fontFamily: fontFamily.semiBold },
  optionClasses: {
    fontFamily: fontFamily.monoLabel,
    fontSize: fontSize.tag,
    lineHeight: lineHeightFor(fontSize.tag),
    color: colors.textMuted,
  },
  optionClassesOn: { color: colors.ink },
  expandRow: {
    marginTop: spacing.xs,
    minHeight: minTouchTarget,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.md + 2,
    borderRadius: radii.option,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  expandLabel: {
    fontFamily: fontFamily.semiBold,
    fontSize: fontSize.small,
    lineHeight: lineHeightFor(fontSize.small),
    color: colors.ink,
    flexShrink: 1,
  },
  chevronOpen: { transform: [{ rotate: "180deg" }] },
});
