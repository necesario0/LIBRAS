import { PUBLISHED_YEAR_MAX, PUBLISHED_YEAR_MIN, libraryYear } from "@libras/shared";
import type { PublishedFilter } from "@libras/shared";
import { useEffect, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { BottomSheet } from "../components/BottomSheet";
import { ShowResultsButton } from "./ShowResultsButton";
import type { ResultsCount } from "./ShowResultsButton";
import { colors, controlHeight, fontFamily, fontSize, lineHeightFor, radii, segmentShadow, spacing } from "../theme/tokens";
import { DimPressable } from "../components/DimPressable";

/** The four Published choices, in order. */
const PUBLISHED_CHOICES = [
  { key: "any", label: "Any time" },
  { key: "last5", label: "Last 5 years" },
  { key: "last10", label: "Last 10 years" },
  { key: "custom", label: "Custom" },
] as const;
type PublishedChoice = (typeof PUBLISHED_CHOICES)[number]["key"];

function choiceOf(published: PublishedFilter): PublishedChoice {
  switch (published.kind) {
    case "any":
      return "any";
    case "between":
      return "custom";
    case "last":
      return published.years === 5 ? "last5" : "last10";
  }
}

/** A custom year as typed: a whole four-digit year, or undefined. */
function readYear(text: string): number | undefined {
  if (!/^\d{4}$/.test(text)) return undefined;
  const year = Number(text);
  return year >= PUBLISHED_YEAR_MIN && year <= PUBLISHED_YEAR_MAX ? year : undefined;
}

/**
 * The Published sheet, opened by the Published chip of search mode: Any time,
 * the last 5 or 10 years, or a Custom range of years (From and to, both
 * included, checked as they are typed). A choice applies at once; the button
 * under it closes the sheet and says how many results are left ("Done" before
 * any search). The scrim and Android back close it too.
 */
export function PublishedSheet({
  visible,
  published,
  onChange,
  onClose,
  results,
}: {
  visible: boolean;
  published: PublishedFilter;
  onChange: (published: PublishedFilter) => void;
  onClose: () => void;
  results: ResultsCount;
}) {
  const currentYear = libraryYear(new Date());
  const [fromText, setFromText] = useState("");
  const [toText, setToText] = useState("");

  // Each opening starts the custom range from what is applied (or the last ten years).
  useEffect(() => {
    if (!visible) return;
    setFromText(String(published.kind === "between" ? published.from : currentYear - 10));
    setToText(String(published.kind === "between" ? published.to : currentYear));
    // Only on opening: typing in the range must not reset it.
  }, [visible]);

  const from = readYear(fromText);
  const to = readYear(toText);
  const rangeValid = from !== undefined && to !== undefined && from <= to;

  const choose = (choice: PublishedChoice) => {
    switch (choice) {
      case "any":
        return onChange({ kind: "any" });
      case "last5":
        return onChange({ kind: "last", years: 5 });
      case "last10":
        return onChange({ kind: "last", years: 10 });
      case "custom":
        return onChange(rangeValid ? { kind: "between", from, to } : { kind: "between", from: currentYear - 10, to: currentYear });
    }
  };

  const editRange = (nextFrom: string, nextTo: string) => {
    setFromText(nextFrom);
    setToText(nextTo);
    const start = readYear(nextFrom);
    const end = readYear(nextTo);
    if (start !== undefined && end !== undefined && start <= end) onChange({ kind: "between", from: start, to: end });
  };

  return (
    <BottomSheet
      visible={visible}
      title="Published"
      onClose={onClose}
      closeLabel="Close Published"
      testID="published-sheet"
      footer={<ShowResultsButton results={results} onPress={onClose} testID="published-show" />}
    >
      <View style={styles.section}>
        <View style={styles.segments}>
          {PUBLISHED_CHOICES.map(({ key, label }) => {
            const on = choiceOf(published) === key;
            return (
              <DimPressable
                key={key}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                onPress={() => choose(key)}
                hitSlop={4}
                style={[styles.segment, on && styles.segmentOn]}
                testID={`filter-published-${key}`}
              >
                <Text style={[styles.segmentText, on && styles.segmentTextOn]}>{label}</Text>
              </DimPressable>
            );
          })}
        </View>
        {published.kind === "between" ? (
          <>
            <View style={styles.range}>
              <Text style={styles.rangeText}>From</Text>
              <TextInput
                accessibilityLabel="From year"
                selectTextOnFocus
                value={fromText}
                onChangeText={(text) => editRange(text, toText)}
                keyboardType="number-pad"
                maxLength={4}
                hitSlop={YEAR_HIT_SLOP}
                style={styles.year}
                testID="filter-published-from"
              />
              <Text style={styles.rangeText}>to</Text>
              <TextInput
                accessibilityLabel="To year"
                selectTextOnFocus
                value={toText}
                onChangeText={(text) => editRange(fromText, text)}
                keyboardType="number-pad"
                maxLength={4}
                hitSlop={YEAR_HIT_SLOP}
                style={styles.year}
                testID="filter-published-to"
              />
            </View>
            {rangeValid ? null : (
              <Text style={styles.error} testID="filter-published-error">
                Enter two four-digit years, the first not after the second.
              </Text>
            )}
          </>
        ) : null}
      </View>
    </BottomSheet>
  );
}

const YEAR_HIT_SLOP = { top: 2, bottom: 2, left: 0, right: 0 } as const;

const styles = StyleSheet.create({
  section: { marginTop: spacing.sm, gap: spacing.lg },
  segments: { flexDirection: "row", backgroundColor: colors.surface, borderRadius: radii.publishedChoices, padding: spacing.xs, gap: spacing.xs },
  segment: {
    flex: 1,
    minHeight: controlHeight,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.publishedChoice,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  segmentOn: { backgroundColor: colors.white, boxShadow: segmentShadow },
  segmentText: {
    fontFamily: fontFamily.medium,
    fontSize: fontSize.caption,
    lineHeight: lineHeightFor(fontSize.caption),
    color: colors.ink,
    textAlign: "center",
  },
  segmentTextOn: { fontFamily: fontFamily.semiBold },
  range: { flexDirection: "row", alignItems: "center", gap: 10 },
  rangeText: {
    fontFamily: fontFamily.medium,
    fontSize: fontSize.small,
    lineHeight: lineHeightFor(fontSize.small),
    color: colors.ink,
  },
  year: {
    flex: 1,
    height: controlHeight,
    borderRadius: radii.yearInput,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    paddingVertical: 0,
    textAlign: "center",
    fontFamily: fontFamily.medium,
    fontSize: fontSize.label,
    color: colors.ink,
  },
  error: {
    fontFamily: fontFamily.regular,
    fontSize: fontSize.caption,
    lineHeight: lineHeightFor(fontSize.caption),
    color: colors.danger,
  },
});
