import { useFocusEffect, useLocalSearchParams, useNavigation } from "expo-router";
import type { NavigationProp } from "expo-router/react-navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { myBooksStartSegment } from "@libras/shared";
import type { MyBooksSegment } from "@libras/shared";
import { useAuth } from "../../../src/auth/AuthContext";
import { useClearance } from "../../../src/clearance/useClearance";
import { useRefreshControl } from "../../../src/hooks/useRefreshControl";
import { useScreenTop } from "../../../src/hooks/useScreenTop";
import { HoldsSegment } from "../../../src/my-books/HoldsSegment";
import { LoansSegment } from "../../../src/my-books/LoansSegment";
import { SavedSegment } from "../../../src/my-books/SavedSegment";
import type { SavedSegmentHandle } from "../../../src/my-books/SavedSegment";
import { useMyBooks } from "../../../src/my-books/MyBooksContext";
import { SegmentControl } from "../../../src/my-books/SegmentControl";
import type { Segment } from "../../../src/my-books/SegmentControl";
import { useTabBarSpace } from "../../../src/navigation/FloatingTabBar";
import { colors, contentColumn, fontFamily, fontSize, lineHeightFor, spacing } from "../../../src/theme/tokens";

/** `/my-books?segment=holds` opens My Books on that segment, once. */
function segmentParam(value: string | string[] | undefined): MyBooksSegment | undefined {
  return value === "loans" || value === "holds" || value === "saved" ? value : undefined;
}

/**
 * The My Books tab, laid out as the approved Tier 3 preview. For a Member who
 * can borrow: the Loans and Holds segments, the former My Loans and My Holds
 * screens with every action they had (Renew, Cancel Hold, Show my Digital ID).
 * It opens on Holds when a Hold is ready and on Loans otherwise, each time the
 * tab comes into focus, unless a link names the segment
 * (`/my-books?segment=loans`). A segment that needs the Member has a dot, as
 * the tab has.
 *
 * A Member who cannot borrow (a loan limit of zero) has no segments: the tab
 * is "Saved" and shows only Saved books. Everyone else has Saved as the third
 * segment. Removing a Saved book shows a message with Undo at the foot.
 *
 * Pulling the screen down reads everything again, whichever segment shows:
 * the Loans and Holds, Good standing and the Saved books.
 */
export default function MyBooksScreen() {
  const navigation = useNavigation<NavigationProp<{ "my-books": { segment?: string } }>>();
  const params = useLocalSearchParams<{ segment?: string }>();
  const { loans, holds, canBorrow, inLibraryOnly, attention, reload } = useMyBooks();
  const { request } = useAuth();
  const { state: clearance, reload: reloadClearance } = useClearance(request);
  const goodStanding = clearance.status === "loaded" ? clearance.goodStanding : undefined;
  const screenTop = useScreenTop();
  const tabBarSpace = useTabBarSpace();
  const [chosen, setChosen] = useState<MyBooksSegment | undefined>(undefined);
  // The Loans and Holds fetched on this visit have arrived: the segment to open on is decided from them, then kept.
  const [fresh, setFresh] = useState(false);
  const linked = segmentParam(params.segment);
  const savedSegment = useRef<SavedSegmentHandle>(null);
  const reloadSaved = useCallback(async () => {
    await savedSegment.current?.reload();
  }, []);
  const refreshControl = useRefreshControl([reload, reloadClearance, reloadSaved], screenTop);

  // A link that names a segment wins once.
  useEffect(() => {
    if (linked === undefined) return;
    setChosen(linked);
    // This screen's navigation, not the router's: see `routerGlobalRef` in eslint.config.js.
    navigation.setParams({ segment: undefined });
  }, [linked, navigation]);

  // Clear the chosen segment when the Member moves to another tab, not when opening a modal (such as a Book) over it.
  useEffect(() => {
    const unsubscribe = navigation.addListener("state", () => {
      const state = navigation.getState();
      const active = state?.routes[state.index]?.name;
      if (active !== "my-books") setChosen(undefined);
    });
    return unsubscribe;
  }, [navigation]);

  // Each visit fetches again and, once that is back, opens on what is urgent; leaving to another tab forgets the choice.
  useFocusEffect(
    useCallback(() => {
      let visiting = true;
      void reload().finally(() => {
        if (visiting) setFresh(true);
      });
      return () => {
        visiting = false;
        setFresh(false);
        const state = navigation.getState();
        const active = state?.routes[state.index]?.name;
        if (active !== "my-books") setChosen(undefined);
      };
    }, [navigation, reload]),
  );

  const saved = canBorrow === false;
  const start = holds.status === "loaded" ? myBooksStartSegment(holds.holds, { inLibraryOnly }) : holds.status === "error" ? "loans" : undefined;
  useEffect(() => {
    // Kept once decided, so cancelling the ready Hold does not move the Member to Loans under their finger.
    if (fresh && chosen === undefined && start !== undefined) setChosen(start);
  }, [fresh, chosen, start]);
  const selected = inLibraryOnly && (chosen ?? linked ?? start) === "holds" ? "loans" : (chosen ?? linked ?? start);

  const segments: readonly Segment<MyBooksSegment>[] = inLibraryOnly
    ? [
        { key: "loans", label: "Borrow", dot: attention.loans, testID: "my-books-loans" },
        { key: "saved", label: "Saved", dot: false, testID: "my-books-saved" },
      ]
    : [
        { key: "loans", label: "Borrow", dot: attention.loans, testID: "my-books-loans" },
        { key: "holds", label: "Holds", dot: attention.holds, testID: "my-books-holds" },
        { key: "saved", label: "Saved", dot: false, testID: "my-books-saved" },
      ];

  return (
    <View style={styles.screen}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingTop: screenTop, paddingBottom: tabBarSpace }]}
        showsVerticalScrollIndicator={false}
        // The Returned search's clear button clears on the first tap, with the keyboard up.
        keyboardShouldPersistTaps="handled"
        refreshControl={refreshControl}
        testID="my-books-scroll"
      >
        <Text style={styles.title} accessibilityRole="header" testID="my-books-title">
          {saved ? "Saved books" : "My Books"}
        </Text>

        {saved ? (
          <SavedSegment ref={savedSegment} />
        ) : (
          <>
            <View style={styles.segments}>
              <SegmentControl segments={segments} selected={selected} onSelect={setChosen} />
            </View>
            {selected === undefined ? <ActivityIndicator color={colors.primary} style={styles.spinner} testID="my-books-loading" /> : null}
            {/* Each segment fades its content in as it is chosen (Motion: reveal). */}
            {selected === "loans" ? <LoansSegment state={loans} reload={reload} /> : null}
            {selected === "holds" ? <HoldsSegment state={holds} reload={reload} goodStanding={goodStanding} /> : null}
            {selected === "saved" ? <SavedSegment ref={savedSegment} /> : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  // A phone's column, centred, on a wider window (`contentColumn`).
  screen: { flex: 1, backgroundColor: colors.white, ...contentColumn },
  scroll: { flex: 1 },
  content: { paddingHorizontal: spacing.home },
  title: { marginTop: 10, fontFamily: fontFamily.semiBold, fontSize: fontSize.heading, letterSpacing: -1.4, lineHeight: lineHeightFor(fontSize.heading), color: colors.black },
  segments: { marginTop: 18, marginBottom: spacing.sm },
  spinner: { marginTop: spacing.xl },
});
