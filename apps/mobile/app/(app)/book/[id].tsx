import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Animated, BackHandler, PanResponder, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CITATION_STYLE_LABELS, bookSheetSnapBounds, clampBookSheetTop, resolveBookSheetRelease } from "@libras/shared";
import type { BookSheetPosition, Subject } from "@libras/shared";
import { useAuth, useMember } from "../../../src/auth/AuthContext";
import { BOOK_TOAST_ID, BookInfo } from "../../../src/book/BookInfo";
import { CitationSheet } from "../../../src/book/CitationSheet";
import { OfflineBookSummary } from "../../../src/book/OfflineBookSummary";
import { OtherEditions } from "../../../src/book/OtherEditions";
import { useCopy } from "../../../src/book/useCopy";
import { useBook } from "../../../src/catalog/useBook";
import { useClearance } from "../../../src/clearance/useClearance";
import { Button } from "../../../src/components/Button";
import { Reveal } from "../../../src/components/Reveal";
import { useReducedMotion } from "../../../src/hooks/useReducedMotion";
import { OfflineStrip } from "../../../src/components/OfflineStrip";
import { useToast } from "../../../src/components/ToastProvider";
import { CloseIcon } from "../../../src/components/icons";
import { useGoBack } from "../../../src/hooks/useGoBack";
import { HoldAction } from "../../../src/holds/HoldAction";
import { BorrowAction } from "../../../src/loans/BorrowAction";
import { useLoans } from "../../../src/loans/useLoans";
import { SaveAction } from "../../../src/saved-books/SaveAction";
import { colors, contentMaxWidth, fontFamily, fontSize, radii, spacing } from "../../../src/theme/tokens";
import { DimPressable } from "../../../src/components/DimPressable";

/**
 * A Book, opened from a search result or shelf: the Figma "Book detail" sheet
 * (node 609:1066) over the screen that opened it. Dragging the top grabber up
 * expands the sheet to fullscreen; dragging it down returns to the default
 * height or dismisses the sheet.
 *
 * Behind the sheet the screen is dimmed (`sheetScrim`), which fades in once the
 * sheet is up and fades with it as it is dragged down. Every way of closing it
 * (drag, the close button, the dimmed area, Android's back button) slides the
 * sheet down first, so the dimming fades out instead of sliding off with the
 * screen.
 *
 * An author or the Subject pill leads to Home's search (the sheet slides away
 * first): the author searched, or the Subject browsed. Another edition opens
 * in place of this sheet, so sheets never stack.
 *
 * When the library service cannot be reached, the sheet shows the page kept on
 * the phone (one of the last 30 opened) under an "Offline - last updated ..."
 * strip, or a summary (title, authors, call number) of a Book the Member has
 * saved, borrowed or held. A kept page still says the Member has the Book out
 * or holds it, from the Loans and Holds kept on the phone. Save, Borrow and
 * Hold still go to the library service and say so when they cannot reach it:
 * nothing is written offline.
 */
export default function BookScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const member = useMember();
  const { request } = useAuth();
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { state, retry, refresh } = useBook(request, id, member.id);
  // Whether the Member may borrow or place a Hold now; until it loads (or if it fails) the actions show as usual.
  const { state: standing } = useClearance(request);
  const goodStanding = standing.status === "loaded" ? standing.goodStanding : undefined;
  // The Member's Loans and Loan Policy, for Borrow and Hold (and whether this Book is already out with them).
  const { state: loans } = useLoans(request);
  const close = useGoBack();
  const router = useRouter();
  const { showToast } = useToast();
  const showMessage = useCallback((text: string) => showToast({ message: text, testID: BOOK_TOAST_ID }), [showToast]);
  const copy = useCopy(BOOK_TOAST_ID);
  const [citing, setCiting] = useState(false);

  const bounds = useMemo(() => bookSheetSnapBounds(height), [height]);
  const [position, setPosition] = useState<Exclude<BookSheetPosition, "closed">>("default");
  const positionRef = useRef<Exclude<BookSheetPosition, "closed">>("default");
  positionRef.current = position;
  const boundsRef = useRef(bounds);
  boundsRef.current = bounds;

  const sheetTop = useRef(new Animated.Value(bounds.defaultTop)).current;
  const currentTop = useRef(bounds.defaultTop);
  const dragStartTop = useRef(bounds.defaultTop);
  const scrollY = useRef(0);
  const closingRef = useRef(false);
  const closeRef = useRef(close);
  closeRef.current = close;
  // Where the sheet goes once it has slid away, when a link leads elsewhere: undefined goes back.
  const leaveToRef = useRef<(() => void) | undefined>(undefined);
  // With reduced motion the sheet jumps between its heights and leaves at once (DESIGN.md, the Reduced Motion Rule).
  const reduced = useReducedMotion();
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;

  useEffect(() => {
    const sub = sheetTop.addListener(({ value }) => {
      currentTop.current = value;
    });
    return () => sheetTop.removeListener(sub);
  }, [sheetTop]);

  useEffect(() => {
    if (closingRef.current) return;
    const target = positionRef.current === "expanded" ? bounds.fullTop : bounds.defaultTop;
    sheetTop.setValue(target);
    currentTop.current = target;
  }, [bounds.defaultTop, bounds.fullTop, sheetTop]);

  const snapTo = useCallback(
    (next: BookSheetPosition) => {
      const b = boundsRef.current;
      if (next === "closed") {
        if (closingRef.current) return;
        closingRef.current = true;
        if (reducedRef.current) {
          (leaveToRef.current ?? closeRef.current)();
          return;
        }
        Animated.timing(sheetTop, { toValue: b.closedTop, duration: 180, useNativeDriver: true }).start(() => {
          (leaveToRef.current ?? closeRef.current)();
        });
        return;
      }
      setPosition(next);
      positionRef.current = next;
      const toValue = next === "expanded" ? b.fullTop : b.defaultTop;
      if (reducedRef.current) sheetTop.setValue(toValue);
      else Animated.spring(sheetTop, { toValue, useNativeDriver: true, bounciness: 3, speed: 16 }).start();
    },
    [sheetTop],
  );

  const dismiss = useCallback(() => snapTo("closed"), [snapTo]);

  /** Slides the sheet away, then opens Home's search with these words or this Subject. */
  const leaveToSearch = (params: { author: string } | { subject: Subject }) => {
    leaveToRef.current = () => router.dismissTo({ pathname: "/home", params });
    dismiss();
  };

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      dismiss();
      return true;
    });
    return () => sub.remove();
  }, [dismiss]);

  // The screen slides up with the sheet; the dimming waits until it is nearly there, so it never slides.
  const scrimIn = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(scrimIn, { toValue: 1, duration: 220, delay: 180, useNativeDriver: true }).start();
  }, [scrimIn]);
  const scrimOpacity = Animated.multiply(
    scrimIn,
    sheetTop.interpolate({ inputRange: [bounds.defaultTop, bounds.closedTop], outputRange: [1, 0], extrapolate: "clamp" }),
  );

  const makeDragResponder = (allowMove: (dx: number, dy: number) => boolean) =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gesture) => allowMove(gesture.dx, gesture.dy),
      onMoveShouldSetPanResponderCapture: (_, gesture) => allowMove(gesture.dx, gesture.dy),
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        dragStartTop.current = currentTop.current;
        sheetTop.stopAnimation((value) => {
          dragStartTop.current = value;
          currentTop.current = value;
        });
      },
      onPanResponderMove: (_, gesture) => {
        const next = clampBookSheetTop(dragStartTop.current + gesture.dy, boundsRef.current.closedTop);
        sheetTop.setValue(next);
      },
      onPanResponderRelease: (_, gesture) => {
        const b = boundsRef.current;
        const releaseTop = clampBookSheetTop(dragStartTop.current + gesture.dy, b.closedTop);
        snapTo(
          resolveBookSheetRelease({
            state: positionRef.current,
            top: releaseTop,
            velocityY: gesture.vy,
            height: b.closedTop,
          }),
        );
      },
      onPanResponderTerminate: () => {
        snapTo(positionRef.current);
      },
    });

  const handlePan = useRef(makeDragResponder((dx, dy) => Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx))).current;
  const bodyPan = useRef(makeDragResponder((dx, dy) => scrollY.current <= 1 && dy > 10 && Math.abs(dy) > Math.abs(dx))).current;

  // The sheet is the window's full height and slides on the native thread (translateY): nothing is laid out again while it
  // moves. When expanded it squares its corners and moves its contents below the status bar.
  const span = Math.max(1, bounds.defaultTop);
  const statusBarShift = sheetTop.interpolate({ inputRange: [0, span], outputRange: [insets.top, 0], extrapolate: "clamp" });
  // How much of the sheet is below the window where it rests (its lower part at the default height, the status bar's shift
  // when expanded): the page scrolls that much further, so its end can still be read. It changes only when the sheet snaps.
  const hiddenBelow = position === "expanded" ? insets.top : bounds.defaultTop;

  return (
    <View style={styles.screen}>
      {position === "expanded" ? null : (
        <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, { opacity: scrimOpacity }]}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={dismiss} style={StyleSheet.absoluteFill} testID="book-backdrop" />
        </Animated.View>
      )}
      <Animated.View
        style={[
          styles.sheet,
          position === "expanded" && styles.sheetExpanded,
          { transform: [{ translateY: sheetTop }] },
        ]}
        testID="book-sheet"
      >
        <Animated.View style={[styles.contents, { transform: [{ translateY: statusBarShift }] }]}>
          <View style={styles.handleArea} {...handlePan.panHandlers} testID="book-grabber">
            <View style={styles.grabber} />
            <View style={styles.top}>
              {state.status === "loaded" ? (
                <SaveAction
                  bookId={state.book.id}
                  accountType={member.accountType}
                  initiallySaved={state.saved}
                  onMessage={showMessage}
                  onSaved={() => void refresh()}
                  offline={state.offline !== undefined}
                />
              ) : null}
              <DimPressable accessibilityRole="button" accessibilityLabel="Close" onPress={dismiss} hitSlop={8} testID="book-close">
                <CloseIcon />
              </DimPressable>
            </View>
          </View>
          <View style={styles.body} {...bodyPan.panHandlers}>
            <ScrollView
              contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xl + hiddenBelow }]}
              onScroll={(event) => {
                scrollY.current = event.nativeEvent.contentOffset.y;
              }}
              scrollEventThrottle={16}
              showsVerticalScrollIndicator={false}
            >
              {state.status === "loading" ? <ActivityIndicator color={colors.primary} style={styles.spinner} testID="book-loading" /> : null}
              <OfflineStrip state={state} testID="book-offline" />
              {state.status === "summary" ? <OfflineBookSummary summary={state.summary} onRetry={retry} /> : null}
              {state.status === "loaded" ? (
                <>
                  {/* Fades in where the spinner was (Motion: reveal), with the page's own gap between its parts. */}
                  <Reveal style={styles.parts}>
                    <BookInfo
                      book={state.book}
                      accountType={member.accountType}
                      onAuthor={(author) => leaveToSearch({ author })}
                      onSubject={(subject) => leaveToSearch({ subject })}
                      onCopyCitation={() => setCiting(true)}
                    />
                    <BorrowAction book={state.book} accountType={member.accountType} goodStanding={goodStanding} loans={loans} />
                    <HoldAction book={state.book} accountType={member.accountType} goodStanding={goodStanding} loans={loans} onPlaced={() => void refresh()} />
                    <OtherEditions editions={state.book.otherEditions} onOpen={(other) => router.replace({ pathname: "/book/[id]", params: { id: other } })} />
                  </Reveal>
                  <CitationSheet
                    book={state.book}
                    visible={citing}
                    onClose={() => setCiting(false)}
                    onPick={(style, text) => {
                      setCiting(false);
                      void copy(text, `${CITATION_STYLE_LABELS[style]} citation copied`);
                    }}
                  />
                </>
              ) : null}
              {state.status === "missing" ? (
                <View style={styles.message} testID="book-missing">
                  <Text style={styles.messageTitle} accessibilityRole="header">
                    Book not found
                  </Text>
                  <Text style={styles.messageBody}>{state.message}</Text>
                  <Button label="Back to search" radius={radii.formButton} onPress={dismiss} testID="book-missing-back" />
                </View>
              ) : null}
              {state.status === "error" ? (
                <View style={[styles.message, styles.failed]} testID="book-error">
                  <Text style={[styles.messageTitle, styles.failedTitle]} accessibilityRole="alert">
                    This Book did not open
                  </Text>
                  <Text style={styles.messageBody}>{state.message}</Text>
                  <Button label="Try again" radius={radii.formButton} onPress={retry} testID="book-retry" />
                </View>
              ) : null}
            </ScrollView>
          </View>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Centres the sheet in a window wider than its column.
  screen: { flex: 1, alignItems: "center" },
  scrim: { backgroundColor: colors.sheetScrim },
  sheet: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: "100%",
    maxWidth: contentMaxWidth,
    backgroundColor: colors.white,
    elevation: 24,
    shadowColor: colors.shadow,
    shadowOpacity: 0.25,
    shadowRadius: 27,
    shadowOffset: { width: 9, height: 4 },
    overflow: "hidden",
    borderTopLeftRadius: radii.sheet,
    borderTopRightRadius: radii.sheet,
  },
  sheetExpanded: { borderTopLeftRadius: 0, borderTopRightRadius: 0 },
  contents: { flex: 1 },
  handleArea: { backgroundColor: colors.white },
  grabber: { alignSelf: "center", marginTop: 10, width: 56, height: 10, borderRadius: radii.grabber, backgroundColor: colors.grabber },
  // Save and the close button share the row under the grabber (Save alone at the top right in the approved preview).
  top: { flexDirection: "row", justifyContent: "flex-end", alignItems: "center", gap: spacing.md, paddingHorizontal: 20, paddingTop: 2, paddingBottom: 4 },
  body: { flex: 1 },
  content: { paddingTop: spacing.md, paddingHorizontal: spacing.xl, gap: spacing.xl },
  parts: { gap: spacing.xl },
  spinner: { marginTop: spacing.xxl },
  message: { borderWidth: 1, borderColor: colors.panelBorder, borderRadius: radii.panel, padding: spacing.lg, gap: spacing.sm, marginTop: spacing.xl },
  failed: { borderColor: colors.error },
  messageTitle: { fontFamily: fontFamily.semiBold, fontSize: fontSize.body, color: colors.black },
  failedTitle: { color: colors.danger },
  messageBody: { fontFamily: fontFamily.regular, fontSize: fontSize.label, color: colors.textSecondary, marginBottom: spacing.sm },
});
