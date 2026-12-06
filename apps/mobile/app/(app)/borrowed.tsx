import { useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, Animated, Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  RETURN_AT_DESK_NOTICE,
  borrowedHeading,
  borrowedReminder,
  formatLibraryDate,
  formatLibraryTime,
  formatLoanDueAt,
  hasExactDueTime,
  libraryDaysBetween,
} from "@libras/shared";
import type { Loan } from "@libras/shared";
import badge from "../../assets/images/borrowed-badge.png";
import { useAuth } from "../../src/auth/AuthContext";
import { useAddToCalendar } from "../../src/calendar/addToCalendar";
import { BookCover } from "../../src/components/BookCover";
import { Reveal } from "../../src/components/Reveal";
import { RowAction } from "../../src/components/RowConfirmation";
import { usePressFeedback } from "../../src/hooks/usePressFeedback";
import { useScreenTop } from "../../src/hooks/useScreenTop";
import { useDeskSessionLoans } from "../../src/loans/useLoans";
import { cardShadow, colors, fontFamily, fontSize, lineHeightFor, primaryButtonHeight, radii, spacing } from "../../src/theme/tokens";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

function Fact({ label, value, color, testID }: { label: string; value: string; color: string; testID: string }) {
  return (
    <View style={styles.fact}>
      <Text style={styles.factLabel}>{label}</Text>
      <Text style={[styles.factValue, { color }]} testID={testID}>
        {value}
      </Text>
    </View>
  );
}

function LoanCard({ loan, out, limit, onAddToCalendar }: { loan: Loan; out: number; limit: number; onAddToCalendar: (loan: Loan) => void }) {
  const days = libraryDaysBetween(loan.checkedOutAt, loan.dueAt);
  const sameDay = hasExactDueTime(loan.dueAt);
  return (
    <View style={styles.card} testID="borrowed-card">
      <View style={styles.book}>
        <View style={styles.cover}>
          <BookCover id={loan.bookId} width={59} height={88} radius={radii.cover} />
        </View>
        <View style={styles.bookText}>
          <Text style={styles.bookTitle} numberOfLines={3} testID="borrowed-title">
            {loan.bookTitle}
          </Text>
          <Text style={styles.bookAuthor} numberOfLines={1}>
            {loan.bookAuthors.length > 0 ? loan.bookAuthors.join("; ") : "Unknown author"}
          </Text>
        </View>
      </View>
      <View style={styles.rule} />
      <View style={styles.facts}>
        <Fact label="Borrowed on" value={formatLibraryDate(loan.checkedOutAt)} color={colors.black} testID="borrowed-on" />
        <Fact label="Return by" value={formatLoanDueAt(loan.dueAt)} color={colors.primary} testID="borrowed-due" />
        <Fact
          label="Time left"
          value={sameDay ? `Until ${formatLibraryTime(loan.dueAt)}` : days === 1 ? "1 day" : `${days} days`}
          color={colors.availableText}
          testID="borrowed-time-left"
        />
        <Fact label="Books borrowed" value={`${out} of ${limit} allowed`} color={colors.black} testID="borrowed-count" />
      </View>
      <View style={styles.cardAction}>
        <RowAction label="Add to calendar" onPress={() => onAddToCalendar(loan)} testID="borrowed-calendar" />
      </View>
    </View>
  );
}

/**
 * "Successfully Borrowed" (Figma 617:3485): shown once the Librarian has
 * confirmed the Loan at the desk. The Digital ID screen (or the Borrow sheet)
 * opens it with the id of the new Loan, and the details come from the API.
 * Under the return reminder, a line says where and when Books go back, written
 * from the library hours of the shared package (the same as Settings and the
 * in-library due time).
 *
 * A Member may borrow more than one Copy in the same Desk session: while the
 * screen is open it keeps asking the API (`useDeskSessionLoans`), and each
 * Loan the Librarian confirms next is stacked on top, newest first, each with
 * the count of Books out once it was confirmed; the heading becomes "2 Books
 * Borrowed". Each Book can be added to the phone's calendar. Show Digital ID
 * again goes back to the Digital ID for the next Copy.
 */
export default function BorrowedScreen() {
  const { loanId } = useLocalSearchParams<{ loanId: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const screenTop = useScreenTop();
  const { request } = useAuth();
  const { state, session } = useDeskSessionLoans(request, loanId);
  const calendar = useAddToCalendar();
  // View My Books is the filled button of the screen: a press dims and shrinks it.
  const viewBooksPress = usePressFeedback({ shrink: true, enabled: true });
  const heading = borrowedHeading(session.length);
  const reminder = borrowedReminder(session.map((row) => row.loan));

  // All three close this screen and switch to their tab.
  const digitalId = () => router.dismissTo("/digital-id");
  const home = () => router.dismissTo("/home");
  const myLoans = () => router.dismissTo({ pathname: "/my-books", params: { segment: "loans" } });

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={[styles.screen, { paddingTop: screenTop + 12, paddingBottom: insets.bottom + 25 }]}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.badge}>
        <Image source={badge} style={styles.badgeImage} accessibilityIgnoresInvertColors />
      </View>
      <Text style={styles.title} accessibilityRole="header" testID="borrowed-heading">
        {`${heading.lead}\n`}
        <Text style={styles.highlight}>{heading.highlight}</Text>
      </Text>
      <Text style={styles.subtitle}>{`The librarian scanned your code. Enjoy your ${session.length > 1 ? "books" : "book"}!`}</Text>

      {state.status === "loading" ? <ActivityIndicator color={colors.primary} style={styles.spinner} testID="borrowed-loading" /> : null}
      {state.status === "loaded" ? (
        // The cards fade in where the spinner was (Motion: reveal); stretched like the cards themselves.
        <Reveal style={styles.cards}>
          {session.map((row) => (
            <LoanCard key={row.loan.id} loan={row.loan} out={row.borrowedCount} limit={state.loanLimit} onAddToCalendar={calendar.loan} />
          ))}
        </Reveal>
      ) : null}

      <View style={styles.footer}>
        {reminder !== null ? (
          <Text style={styles.reminder} testID="borrowed-reminder">
            {reminder.lead}
            <Text style={styles.reminderDate}>{reminder.emphasis}</Text>
            {reminder.tail}
          </Text>
        ) : state.status !== "loading" ? (
          <Text style={styles.reminder} testID="borrowed-reminder">
            You can find it in My Books.
          </Text>
        ) : null}
        {state.status !== "loading" ? (
          <Text style={styles.notice} testID="borrowed-hours">
            {RETURN_AT_DESK_NOTICE}
          </Text>
        ) : null}
        <Pressable
          accessibilityRole="button"
          onPress={digitalId}
          style={({ pressed }) => [styles.actionButton, styles.home, styles.again, pressed && styles.pressed]}
          testID="borrowed-digital-id"
        >
          <Text style={styles.actionLabel}>Show Digital ID again</Text>
        </Pressable>
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            onPress={home}
            style={({ pressed }) => [styles.actionButton, styles.home, pressed && styles.pressed]}
            testID="borrowed-home"
          >
            <Text style={styles.actionLabel}>Home</Text>
          </Pressable>
          <AnimatedPressable
            accessibilityRole="button"
            onPress={myLoans}
            {...viewBooksPress.handlers}
            style={[styles.actionButton, styles.viewBooks, viewBooksPress.style]}
            testID="borrowed-my-loans"
          >
            <Text style={styles.actionLabel} numberOfLines={1}>
              View My Books
            </Text>
          </AnimatedPressable>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: colors.white },
  screen: { flexGrow: 1, alignItems: "center", paddingHorizontal: spacing.home },
  // The design shows the middle of a larger square picture: the frame clips it to the badge.
  badge: { width: 80, height: 83, overflow: "hidden" },
  badgeImage: { position: "absolute", left: -60.78, top: -59.35, width: 201.26, height: 202.2 },
  title: {
    fontFamily: fontFamily.medium,
    fontSize: fontSize.headline,
    lineHeight: lineHeightFor(fontSize.headline),
    letterSpacing: -0.8,
    color: colors.black,
    textAlign: "center",
    maxWidth: 292,
    alignSelf: "center",
  },
  highlight: { color: colors.availableText },
  subtitle: {
    fontFamily: fontFamily.regular,
    fontSize: fontSize.note,
    lineHeight: lineHeightFor(fontSize.note),
    color: colors.textMuted,
    textAlign: "center",
    // At most the Figma's width, narrower on a smaller phone (a fixed width ran off a 360 dp screen).
    maxWidth: 337,
    alignSelf: "center",
    marginTop: spacing.sm,
  },
  spinner: { marginTop: 22, height: 120 },
  cards: { alignSelf: "stretch" },
  card: {
    alignSelf: "stretch",
    marginTop: spacing.lg + spacing.xs,
    padding: spacing.lg + spacing.xs,
    gap: spacing.lg,
    borderRadius: radii.option,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    boxShadow: cardShadow,
  },
  book: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  cover: {
    borderRadius: radii.cover,
    backgroundColor: colors.white,
  },
  bookText: { flex: 1 },
  bookTitle: { fontFamily: fontFamily.medium, fontSize: fontSize.subheading, lineHeight: lineHeightFor(fontSize.subheading), color: colors.ink },
  bookAuthor: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, lineHeight: lineHeightFor(fontSize.caption), color: colors.textMuted, marginTop: spacing.xs },
  rule: { height: 1, backgroundColor: colors.border },
  cardAction: { flexDirection: "row" },
  facts: { gap: spacing.md },
  fact: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md },
  factLabel: { fontFamily: fontFamily.regular, fontSize: fontSize.note, lineHeight: lineHeightFor(fontSize.note), color: colors.textMuted },
  factValue: { fontFamily: fontFamily.medium, fontSize: fontSize.note, lineHeight: lineHeightFor(fontSize.note) },
  footer: { alignSelf: "stretch", marginTop: 22, gap: spacing.md },
  reminder: { fontFamily: fontFamily.regular, fontSize: fontSize.note, lineHeight: lineHeightFor(fontSize.note), color: colors.textMuted, textAlign: "center" },
  reminderDate: { color: colors.ink, fontFamily: fontFamily.medium },
  notice: {
    fontFamily: fontFamily.regular,
    fontSize: fontSize.caption,
    lineHeight: lineHeightFor(fontSize.caption),
    color: colors.textMuted,
    textAlign: "center",
  },
  actions: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  again: { flex: 0, marginTop: spacing.xs },
  actionButton: {
    flex: 1,
    minHeight: primaryButtonHeight,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    alignItems: "center",
    justifyContent: "center",
  },
  home: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  viewBooks: {
    backgroundColor: colors.accent,
  },
  pressed: { backgroundColor: colors.surface },
  actionLabel: { fontFamily: fontFamily.semiBold, fontSize: fontSize.note, lineHeight: lineHeightFor(fontSize.note), color: colors.ink },
});
