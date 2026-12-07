import { useEffect, useRef } from "react";
import type { ComponentRef, Ref } from "react";
import { Animated, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import type { BookSearchResult, HomeShelf } from "@libras/shared";
import { BookCover, coverColor } from "../components/BookCover";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { animate, skeletonPulse } from "../theme/motion";
import { colors, coverInk, fontFamily, fontSize, lineHeightFor, radii, shelfCover, spacing } from "../theme/tokens";
import { DimPressable } from "../components/DimPressable";
import { TextLink } from "../components/TextLink";

/** "Cruz, Isagani" becomes "Cruz"; with more authors, "Cruz et al."; no author, "Unknown author". */
export function shelfAuthor(authors: readonly string[]): string {
  const first = authors[0];
  if (first === undefined) return "Unknown author";
  return `${first.split(",")[0]?.trim() ?? first}${authors.length > 1 ? " et al." : ""}`;
}

/**
 * A Book on a shelf: its cover with the title printed on it, then the title and
 * the author. Tapping it opens the Book page. The cover is a picture of fixed
 * size, so the title on it grows with the phone's text size only up to
 * `COVER_TEXT_SCALE`; with the room that leaves, and a hyphen where a word still
 * does not fit, no word breaks mid-word. The title under the cover always takes
 * two lines of room, so the authors of a shelf line up.
 */
function ShelfBook({ book, shelf, onOpen }: { book: BookSearchResult; shelf: HomeShelf["kind"]; onOpen: (id: string) => void }) {
  const { fontScale } = useWindowDimensions();
  const dark = coverColor(book.id) === coverInk.darkOn;
  return (
    <DimPressable
      accessibilityRole="button"
      accessibilityLabel={`${book.title}, ${shelfAuthor(book.authors)}`}
      onPress={() => onOpen(book.id)}
      style={styles.book}
      testID={`shelf-${shelf}-book-${book.id}`}
    >
      <View>
        <BookCover id={book.id} width={shelfCover.width} height={shelfCover.height} radius={radii.cover} />
        <View style={styles.coverTitle} pointerEvents="none">
          <Text
            style={[styles.coverText, { color: dark ? coverInk.dark : coverInk.light }]}
            numberOfLines={5}
            maxFontSizeMultiplier={COVER_TEXT_SCALE}
            android_hyphenationFrequency="full"
          >
            {book.title}
          </Text>
        </View>
      </View>
      <Text
        style={[styles.title, { minHeight: 2 * TITLE_LINE * fontScale }]}
        numberOfLines={2}
        android_hyphenationFrequency="full"
        testID="shelf-book-title"
      >
        {book.title}
      </Text>
      <Text style={styles.author} numberOfLines={1}>
        {shelfAuthor(book.authors)}
      </Text>
    </DimPressable>
  );
}

/** The line height of a title under a cover. */
const TITLE_LINE = lineHeightFor(fontSize.resultNote);

/** The most the title printed on a cover grows with the phone's text size. */
const COVER_TEXT_SCALE = 1.15;

/** One shelf (approved Tier 3 preview): a heading, a one-line explanation and a horizontal row of covers. */
function Shelf({ shelf, onOpenBook, viewRef }: { shelf: HomeShelf; onOpenBook: (id: string) => void; viewRef?: Ref<ComponentRef<typeof View>> }) {
  return (
    <View ref={viewRef} collapsable={viewRef === undefined} style={styles.shelf} testID={`shelf-${shelf.kind}`}>
      <View style={styles.heading}>
        <Text style={styles.headingText} accessibilityRole="header" testID={`shelf-${shelf.kind}-title`}>
          {shelf.title}
        </Text>
        <Text style={styles.subtitle}>{shelf.subtitle}</Text>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
        style={styles.rowScroll}
        testID={`shelf-${shelf.kind}-row`}
      >
        {shelf.books.map((book) => (
          <ShelfBook key={book.id} book={book} shelf={shelf.kind} onOpen={onOpenBook} />
        ))}
      </ScrollView>
    </View>
  );
}

/** The shelves of Home, in the order the API sends them. Nothing is drawn for a shelf the API left out. */
export function HomeShelves({
  shelves,
  onOpenBook,
  firstShelfRef,
}: {
  shelves: readonly HomeShelf[];
  onOpenBook: (id: string) => void;
  /** Attached to the first shelf, the onboarding tour's Book step target. */
  firstShelfRef?: Ref<ComponentRef<typeof View>>;
}) {
  return (
    <View testID="home-shelves">
      {shelves.map((shelf, index) => (
        <Shelf key={shelf.kind} shelf={shelf} onOpenBook={onOpenBook} viewRef={index === 0 ? firstShelfRef : undefined} />
      ))}
    </View>
  );
}

/** How many covers a placeholder shelf draws: more than fit, so the row runs off the edge like a real one. */
const SKELETON_BOOKS = 4;

/**
 * Two shelves drawn in grey while Home fetches the real ones, in their exact
 * size and place, so the screen has its shape from the first frame and nothing
 * moves when the Books arrive. They pulse gently unless the phone asks for
 * reduced motion.
 */
export function ShelvesLoading() {
  const reduced = useReducedMotion();
  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const { half, dimTo } = skeletonPulse(reduced);
    if (dimTo === 1) {
      pulse.setValue(1);
      return undefined;
    }
    const loop = Animated.loop(Animated.sequence([animate(pulse, dimTo, half), animate(pulse, 1, half)]));
    loop.start();
    return () => loop.stop();
  }, [pulse, reduced]);

  return (
    <Animated.View style={{ opacity: pulse }} testID="home-shelves-loading" accessibilityLabel="Loading the shelves">
      {[0, 1].map((shelf) => (
        <View key={shelf} style={styles.shelf}>
          <View style={styles.heading}>
            <View style={[styles.block, styles.blockHeading]} />
            <View style={[styles.block, styles.blockSubtitle]} />
          </View>
          <View style={[styles.rowScroll, styles.row, styles.skeletonRow]}>
            {Array.from({ length: SKELETON_BOOKS }, (_, book) => (
              <View key={book} style={styles.book}>
                <View style={[styles.block, styles.blockCover]} />
                <View style={[styles.block, styles.blockTitle]} />
                <View style={[styles.block, styles.blockAuthor]} />
              </View>
            ))}
          </View>
        </View>
      ))}
    </Animated.View>
  );
}

/** The shelves could not be loaded: one quiet line and a way to try again. Home still works without them. */
export function ShelvesFailed({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View style={styles.failed} testID="home-shelves-error">
      <Text style={styles.failedText}>{message}</Text>
      <TextLink accessibilityRole="button" label="Try again" onPress={onRetry} textStyle={styles.retry} style={styles.retryTarget} testID="home-shelves-retry" />
    </View>
  );
}

const styles = StyleSheet.create({
  shelf: { marginTop: spacing.xl },
  heading: { gap: 2 },
  headingText: {
    fontFamily: fontFamily.semiBold,
    fontSize: fontSize.subheading,
    lineHeight: lineHeightFor(fontSize.subheading),
    letterSpacing: -0.9,
    color: colors.black,
  },
  subtitle: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, lineHeight: lineHeightFor(fontSize.caption), color: colors.textMuted },
  // The row runs to the screen's edges: it cancels the screen's side gutter and puts it back as padding, so covers scroll under the edge.
  rowScroll: { marginHorizontal: -spacing.home, marginTop: spacing.inset },
  row: { paddingHorizontal: spacing.home, paddingBottom: 6, gap: spacing.md },
  book: { width: shelfCover.width, gap: 5 },
  coverTitle: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, justifyContent: "flex-end", paddingTop: spacing.sm, paddingBottom: spacing.sm, paddingRight: 7, paddingLeft: 16 },
  coverText: { fontFamily: fontFamily.semiBold, fontSize: fontSize.resultNote, lineHeight: lineHeightFor(fontSize.resultNote), letterSpacing: -0.2 },
  title: { fontFamily: fontFamily.medium, fontSize: fontSize.resultNote, lineHeight: TITLE_LINE, color: colors.black },
  author: { fontFamily: fontFamily.regular, fontSize: fontSize.micro, lineHeight: lineHeightFor(fontSize.micro), color: colors.textMuted },
  // The placeholders take the sizes of what they stand for: a cover, two lines of title, one of author.
  skeletonRow: { flexDirection: "row", overflow: "hidden" },
  block: { backgroundColor: colors.surface, borderRadius: radii.coverSmall },
  blockHeading: { width: 150, height: lineHeightFor(fontSize.subheading) },
  blockSubtitle: { width: 210, height: lineHeightFor(fontSize.caption) - 3, marginTop: 3 },
  blockCover: { width: shelfCover.width, height: shelfCover.height, borderRadius: radii.cover },
  blockTitle: { width: shelfCover.width - 14, height: lineHeightFor(fontSize.resultNote) - 3 },
  blockAuthor: { width: shelfCover.width / 2, height: lineHeightFor(fontSize.micro) - 3 },
  failed: { marginTop: spacing.xl, gap: spacing.xs, paddingHorizontal: spacing.xs },
  failedText: { fontFamily: fontFamily.regular, fontSize: fontSize.label, lineHeight: lineHeightFor(fontSize.label), color: colors.textMuted },
  retryTarget: { alignSelf: "flex-start" },
  retry: { fontFamily: fontFamily.medium, fontSize: fontSize.label, lineHeight: lineHeightFor(fontSize.label), color: colors.primary },
});
