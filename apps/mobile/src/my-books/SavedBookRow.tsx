import { StyleSheet, Text, View } from "react-native";
import { bookAvailabilityLabel } from "@libras/shared";
import type { SavedBook } from "@libras/shared";
import { BookCover } from "../components/BookCover";
import { SavedFilledIcon } from "../components/OutlineIcons";
import { StatusPill } from "../components/StatusPill";
import { colors, fontFamily, fontSize, lineHeightFor, minTouchTarget, radii, spacing } from "../theme/tokens";
import { DimPressable } from "../components/DimPressable";

/** The Saved icon of the remove button. */
const REMOVE_ICON = 22;

interface SavedBookRowProps {
  book: SavedBook;
  onOpen: (book: SavedBook) => void;
  onRemove: (book: SavedBook) => void;
}

/**
 * One Saved book (approved Tier 3 preview): the cover, the title, the author,
 * the call number (where it stands on the shelf, when the catalog has one) and
 * the availability pill. Tapping the row opens the Book; the filled bookmark
 * at the right removes it from Saved.
 */
export function SavedBookRow({ book, onOpen, onRemove }: SavedBookRowProps) {
  const available = book.availableCopies > 0;
  const { lcCallNumber } = book;
  return (
    <View style={styles.row} testID={`saved-${book.bookId}`}>
      <DimPressable accessibilityRole="button" onPress={() => onOpen(book)} style={styles.open} testID="saved-open">
        <BookCover id={book.bookId} width={36} height={52} radius={radii.coverSmall} />
        <View style={styles.text}>
          <Text style={styles.title} numberOfLines={2} testID="saved-title">
            {book.title}
          </Text>
          <Text style={styles.authors} numberOfLines={1}>
            {book.authors.length > 0 ? book.authors.join("; ") : "Unknown author"}
          </Text>
          {lcCallNumber !== null && lcCallNumber !== "" ? (
            <Text style={styles.callNumber} accessibilityLabel={`Call number ${lcCallNumber}`} testID="saved-call-number">
              <Text style={styles.callNumberLabel}>CALL NO. </Text>
              {lcCallNumber}
            </Text>
          ) : null}
          <View style={styles.pill}>
            <StatusPill label={bookAvailabilityLabel(book)} tone={available ? "available" : "neutral"} testID="saved-availability" />
          </View>
        </View>
      </DimPressable>
      <DimPressable
        accessibilityRole="button"
        accessibilityLabel={`Remove ${book.title} from Saved`}
        onPress={() => onRemove(book)}
        style={styles.remove}
        testID="saved-remove"
      >
        <SavedFilledIcon color={colors.black} size={REMOVE_ICON} />
      </DimPressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.surface },
  open: { flex: 1, flexDirection: "row", gap: spacing.md, minWidth: 0 },
  text: { flex: 1, gap: 3 },
  title: { fontFamily: fontFamily.medium, fontSize: fontSize.label, lineHeight: lineHeightFor(fontSize.label), color: colors.black },
  authors: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, lineHeight: lineHeightFor(fontSize.caption), color: colors.textMuted },
  callNumber: { fontFamily: fontFamily.mono, fontSize: fontSize.caption, lineHeight: lineHeightFor(fontSize.caption), color: colors.black },
  callNumberLabel: { fontFamily: fontFamily.monoLabel, color: colors.textMuted },
  pill: { alignSelf: "flex-start", marginTop: spacing.xs },
  // 48 dp to tap; the margin keeps the icon where 4 dp of padding put it, at the row's top right.
  remove: { width: minTouchTarget, height: minTouchTarget, alignItems: "center", justifyContent: "center", margin: spacing.xs - (minTouchTarget - REMOVE_ICON) / 2 },
});
