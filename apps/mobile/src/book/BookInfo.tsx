import { Pressable, StyleSheet, Text, View } from "react-native";
import { ACCOUNT_TYPE_LABELS, bookAvailabilityLabel, bookQueueLabel, canBorrow, isInLibraryOnlyAccount } from "@libras/shared";
import type { AccountType, BookDetail, Subject } from "@libras/shared";
import { CallNumber } from "./CallNumber";
import { BookCover } from "../components/BookCover";
import { RowAction } from "../components/RowConfirmation";
import { BookTexts } from "./BookTexts";
import { useCopy } from "./useCopy";
import { colors, fontFamily, fontSize, lineHeightFor, minTouchTarget, radii, spacing } from "../theme/tokens";

/** The toast the Book page confirms a copy with. */
export const BOOK_TOAST_ID = "book-toast";

/** The cover on the Book page (approved Tier 3 preview). */
const COVER = { width: 112, height: 164 } as const;

/** A tag under the authors: the edition, the year, availability, or the Subject. */
function Tag({ label, tone = "plain", testID }: { label: string; tone?: "plain" | "available" | "none" | "subject"; testID: string }) {
  return (
    <View style={[styles.tag, tone === "available" && styles.availableTag, tone === "none" && styles.noneTag, tone === "subject" && styles.subjectTag]}>
      <Text
        style={[
          styles.tagText,
          tone === "available" && styles.availableText,
          tone === "none" && styles.noneText,
          tone === "subject" && styles.subjectText,
        ]}
        testID={testID}
      >
        {label}
      </Text>
    </View>
  );
}

/**
 * The body of the Book sheet, laid out as the approved Tier 3 preview (style
 * from Figma 609:1066): the cover beside the title, the authors and the tags
 * (edition, year, how many Copies are available, and the Subject pill), then
 * the call number, the ISBN, the summary and contents, and the note for an
 * Account Type that cannot borrow. The title and the authors wrap as far as they need to; the tags
 * always come after them, never over them.
 *
 * For academic work: each author searches the catalog for that author (`onAuthor`) and the
 * Subject pill browses the Subject (`onSubject`); the call number and the ISBN copy on a tap,
 * and Copy citation (`onCopyCitation`) offers APA and MLA. With no Copy on the shelf, the line
 * under the tags tells every Account Type how many wait and when a Copy should be back.
 */
export function BookInfo({
  book,
  accountType,
  onAuthor,
  onSubject,
  onCopyCitation,
}: {
  book: BookDetail;
  accountType: AccountType;
  onAuthor: (author: string) => void;
  onSubject: (subject: Subject) => void;
  onCopyCitation: () => void;
}) {
  const available = book.availableCopies > 0;
  const copy = useCopy(BOOK_TOAST_ID);
  // A number only: an API from before #85 sends no queue counts at all (as with a Hold's queuePosition).
  const { waitingHoldCount }: { waitingHoldCount?: number } = book;
  const queue = typeof waitingHoldCount === "number" ? bookQueueLabel(book, new Date()) : null;
  const subject = book.subject;
  return (
    <>
      <View style={styles.top}>
        <View style={styles.header}>
          <View style={styles.cover}>
            <BookCover id={book.id} width={COVER.width} height={COVER.height} radius={radii.cover} />
          </View>
          <View style={styles.headerText}>
            <Text style={styles.title} testID="book-detail-title">
              {book.title}
            </Text>
            {book.authors.length > 0 ? (
              <View style={styles.authorList} testID="book-detail-authors">
                {book.authors.map((author, index) => (
                  <Pressable
                    key={`${index}-${author}`}
                    accessibilityRole="link"
                    accessibilityHint="Searches the catalog for this author"
                    onPress={() => onAuthor(author)}
                    hitSlop={{ top: 6, bottom: 6 }}
                    style={({ pressed }) => pressed && styles.pressed}
                    testID={`book-author-${index}`}
                  >
                    <Text style={[styles.authors, styles.author]}>{index < book.authors.length - 1 ? `${author};` : author}</Text>
                  </Pressable>
                ))}
              </View>
            ) : (
              <Text style={styles.authors} testID="book-detail-authors">
                Unknown author
              </Text>
            )}
            <View style={styles.tags}>
              {book.edition === null ? null : <Tag label={book.edition} testID="book-edition" />}
              {book.publicationYear === null ? null : <Tag label={String(book.publicationYear)} testID="book-year" />}
              <Tag label={bookAvailabilityLabel(book)} tone={available ? "available" : "none"} testID="book-availability-pill" />
              {subject === null ? null : (
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel={`Subject ${subject}`}
                  accessibilityHint="Shows the most borrowed books in this subject"
                  onPress={() => onSubject(subject)}
                  hitSlop={{ top: 6, bottom: 6 }}
                  style={({ pressed }) => [styles.subjectLink, pressed && styles.pressed]}
                  testID="book-subject-link"
                >
                  <Tag label={subject} tone="subject" testID="book-subject" />
                </Pressable>
              )}
            </View>
            {queue === null ? null : (
              <Text style={styles.queue} testID="book-queue">
                {queue}
              </Text>
            )}
          </View>
        </View>

        <View style={styles.classification}>
          {book.lcCallNumber === null ? null : <CallNumber value={book.lcCallNumber} testID="book-call-number" toastTestID={BOOK_TOAST_ID} />}
          <RowAction label="Copy citation" onPress={onCopyCitation} testID="book-copy-citation" />
        </View>
      </View>

      {book.isbn === null ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`ISBN ${book.isbn}`}
          accessibilityHint="Copies the ISBN"
          onPress={() => void copy(book.isbn ?? "", "ISBN copied")}
          style={({ pressed }) => [styles.details, pressed && styles.pressed]}
          testID="book-isbn"
        >
          <Text style={styles.detailsHeading}>ISBN</Text>
          <Text style={styles.detailsBody}>{book.isbn}</Text>
        </Pressable>
      )}

      <BookTexts book={book} />

      {!canBorrow(accountType) ? (
        <View style={styles.note} testID="cannot-borrow-note">
          <Text style={styles.noteTitle} accessibilityRole="header">
            {`${ACCOUNT_TYPE_LABELS[accountType]} accounts cannot borrow`}
          </Text>
          <Text style={styles.noteBody}>
            You can look at every book and see which Copies are available, to plan a visit to the library. Borrowing is for UMAK Students, Faculty and NTP / Employees.
          </Text>
        </View>
      ) : isInLibraryOnlyAccount(accountType) && book.availableCopies === 0 ? (
        <View style={styles.note} testID="in-library-unavailable-note">
          <Text style={styles.noteTitle} accessibilityRole="header">
            {`${ACCOUNT_TYPE_LABELS[accountType]} in-library borrowing`}
          </Text>
          <Text style={styles.noteBody}>
            No Copy is available on the shelf right now. You can save this Book and borrow it at the desk for in-library reading once a Copy is returned.
          </Text>
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  top: { gap: spacing.lg },
  header: { flexDirection: "row", alignItems: "flex-start", gap: spacing.lg },
  cover: {
    borderRadius: radii.cover,
    elevation: 4,
    backgroundColor: colors.white,
    shadowColor: colors.shadow,
    shadowOpacity: 0.25,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 4 },
  },
  headerText: { flex: 1, minWidth: 0, gap: 6 },
  title: {
    fontFamily: fontFamily.semiBold,
    fontSize: fontSize.bookTitle,
    lineHeight: lineHeightFor(fontSize.bookTitle),
    letterSpacing: -0.8,
    color: colors.black,
  },
  authors: { fontFamily: fontFamily.regular, fontSize: fontSize.small, lineHeight: lineHeightFor(fontSize.small), color: colors.textMuted },
  // Each author is a link of its own; they wrap like the words of one line.
  authorList: { flexDirection: "row", flexWrap: "wrap", columnGap: 5 },
  author: { color: colors.primary },
  pressed: { opacity: 0.6 },
  subjectLink: { maxWidth: "100%" },
  queue: { fontFamily: fontFamily.medium, fontSize: fontSize.small, lineHeight: lineHeightFor(fontSize.small), color: colors.textSecondary, marginTop: 2 },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 2 },
  tag: {
    borderRadius: radii.tag,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.inset - 1,
    paddingVertical: 3,
    maxWidth: "100%",
  },
  tagText: { fontFamily: fontFamily.medium, fontSize: fontSize.tag, lineHeight: lineHeightFor(fontSize.tag), color: colors.black },
  availableTag: { backgroundColor: colors.availableSurface, borderColor: colors.availableSurface },
  availableText: { color: colors.availableText },
  noneTag: { backgroundColor: colors.pill, borderColor: colors.pill },
  noneText: { color: colors.textMuted },
  subjectTag: { backgroundColor: colors.selected, borderColor: colors.selected },
  subjectText: { fontFamily: fontFamily.semiBold, color: colors.brandInk },
  // The call number and Copy citation side by side, under each other on a narrow screen.
  classification: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10, minHeight: minTouchTarget },
  details: { gap: 7, alignSelf: "flex-start" },
  detailsHeading: { fontFamily: fontFamily.regular, fontSize: fontSize.body, lineHeight: lineHeightFor(fontSize.body), letterSpacing: -0.64, color: colors.black },
  detailsBody: { fontFamily: fontFamily.regular, fontSize: fontSize.body, lineHeight: lineHeightFor(fontSize.body), letterSpacing: -0.64, color: colors.textBody },
  note: { borderWidth: 1, borderColor: colors.panelBorder, borderRadius: radii.panel, padding: spacing.lg, gap: spacing.sm },
  noteTitle: { fontFamily: fontFamily.semiBold, fontSize: fontSize.body, lineHeight: lineHeightFor(fontSize.body), color: colors.black },
  noteBody: { fontFamily: fontFamily.regular, fontSize: fontSize.label, lineHeight: lineHeightFor(fontSize.label), color: colors.textSecondary },
});
