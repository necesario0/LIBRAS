import { StyleSheet, Text, View } from "react-native";
import type { OfflineBookSummary as Summary } from "../cache/offlineCache";
import { BookCover } from "../components/BookCover";
import { Button } from "../components/Button";
import { colors, fontFamily, fontSize, lineHeightFor, radii, spacing } from "../theme/tokens";
import { BOOK_TOAST_ID } from "./BookInfo";
import { CallNumber } from "./CallNumber";

/**
 * The Book page when the library service cannot be reached and the page is not kept on the
 * phone, but the Member's Saved books, Loans or Holds name the Book: its title, authors and
 * call number, enough to find it on the shelf. Availability and the actions wait for a
 * connection; Try again reads the page again.
 */
export function OfflineBookSummary({ summary, onRetry }: { summary: Summary; onRetry: () => void }) {
  return (
    <View style={styles.summary} testID="book-offline-summary">
      <View style={styles.header}>
        <BookCover id={summary.bookId} width={72} height={104} radius={radii.coverSmall} />
        <View style={styles.text}>
          <Text style={styles.title} testID="book-detail-title">
            {summary.title}
          </Text>
          <Text style={styles.authors} testID="book-detail-authors">
            {summary.authors.length > 0 ? summary.authors.join("; ") : "Unknown author"}
          </Text>
          {summary.lcCallNumber === null ? null : (
            <View style={styles.callNumber}>
              <CallNumber value={summary.lcCallNumber} testID="book-call-number" toastTestID={BOOK_TOAST_ID} />
            </View>
          )}
        </View>
      </View>
      <View style={styles.panel}>
        <Text style={styles.panelBody}>Availability, borrowing and holds show here again once you are connected.</Text>
        <Button label="Try again" radius={radii.formButton} onPress={onRetry} testID="book-retry" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  summary: { gap: spacing.xl },
  header: { flexDirection: "row", alignItems: "flex-start", gap: spacing.lg },
  text: { flex: 1, minWidth: 0, gap: 6 },
  title: { fontFamily: fontFamily.semiBold, fontSize: fontSize.bookTitle, lineHeight: lineHeightFor(fontSize.bookTitle), letterSpacing: -0.8, color: colors.black },
  authors: { fontFamily: fontFamily.regular, fontSize: fontSize.small, lineHeight: lineHeightFor(fontSize.small), color: colors.textMuted },
  // The pill keeps its own width (the column would stretch it), as on the Book page and the Borrow sheet.
  callNumber: { marginTop: spacing.xs, alignItems: "flex-start" },
  panel: { borderWidth: 1, borderColor: colors.panelBorder, borderRadius: radii.panel, padding: spacing.lg, gap: spacing.md },
  panelBody: { fontFamily: fontFamily.regular, fontSize: fontSize.label, lineHeight: lineHeightFor(fontSize.label), color: colors.textSecondary },
});
