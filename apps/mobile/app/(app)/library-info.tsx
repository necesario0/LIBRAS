import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Linking, ScrollView, StyleSheet, Text, View } from "react-native";
import { libraryStatusAt } from "@libras/shared";
import { StatusPill } from "../../src/components/StatusPill";
import { useToast } from "../../src/components/ToastProvider";
import { useScreenBottom, useScreenTop } from "../../src/hooks/useScreenTop";
import { PushedHeader } from "../../src/navigation/PushedHeader";
import { LIBRARY_INFO, LIBRARY_INFO_NOTE, libraryInfoHasExamples } from "../../src/settings/library-info";
import { FactTable, SectionLabel } from "../../src/settings/SettingsParts";
import type { Fact } from "../../src/settings/SettingsParts";
import { colors, fontFamily, fontSize, spacing } from "../../src/theme/tokens";

const MINUTE_MS = 60_000;

/** The time now, read again at the start of every minute while the screen is in focus. */
function useMinuteClock(): Date {
  const [now, setNow] = useState(() => new Date());
  useFocusEffect(
    useCallback(() => {
      setNow(new Date());
      let timer: ReturnType<typeof setTimeout>;
      const tick = () => {
        timer = setTimeout(() => {
          setNow(new Date());
          tick();
        }, MINUTE_MS - (Date.now() % MINUTE_MS));
      };
      tick();
      return () => clearTimeout(timer);
    }, []),
  );
  return now;
}

/**
 * Library info (approved Tier 3 preview): whether the library is open now (a
 * pill worked out from the hours in Manila time, kept current every minute),
 * then the opening hours, where the library is and how to reach it, as static
 * text (`LIBRARY_INFO`). An email address or phone number opens the mail app or
 * the dialer; "To confirm" opens nothing. The values are examples until the
 * library supplies the real ones, and the screen says so.
 */
export default function LibraryInfoScreen() {
  const screenTop = useScreenTop();
  const screenBottom = useScreenBottom();
  const status = libraryStatusAt(useMinuteClock());
  const { showToast } = useToast();

  const open = useCallback(
    (link: string) => {
      Linking.openURL(link).catch(() => {
        showToast({ message: "No app on this phone can open it", testID: "library-info-toast" });
      });
    },
    [showToast],
  );

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: screenTop, paddingBottom: screenBottom }]}
        showsVerticalScrollIndicator={false}
      >
        <PushedHeader title="Library info" testID="library-info-back" />
        <View style={styles.body}>
          <View style={styles.status}>
            <StatusPill label={status.label} tone={status.open ? "available" : "neutral"} size={fontSize.small} testID="library-info-status" />
          </View>
          {LIBRARY_INFO.map((section) => (
            <View key={section.title}>
              <SectionLabel>{section.title}</SectionLabel>
              <FactTable
                facts={section.facts.map(({ label, value, link }): Fact => ({ label, value, onPress: link === null ? undefined : () => open(link) }))}
                testID={`library-info-${section.title.toLowerCase().replaceAll(" ", "-")}`}
              />
            </View>
          ))}
          {libraryInfoHasExamples ? (
            <Text style={styles.note} testID="library-info-note">
              {LIBRARY_INFO_NOTE}
            </Text>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  content: { paddingBottom: spacing.xxl },
  body: { paddingHorizontal: spacing.home, marginTop: 6 },
  status: { flexDirection: "row", marginTop: spacing.md, marginHorizontal: spacing.xs },
  note: { marginTop: 12, marginHorizontal: spacing.xs, fontFamily: fontFamily.regular, fontSize: fontSize.resultNote, lineHeight: 16, color: colors.textMuted },
});
