import { useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { RETURN_AT_DESK_NOTICE, formatLibraryDate, formatLibraryDay, formatLibraryTime, formatLoanDueAt, hasExactDueTime, libraryDaysBetween } from "@libras/shared";
import type { Loan } from "@libras/shared";
import badge from "../../assets/images/borrowed-badge.png";
import { useAuth } from "../../src/auth/AuthContext";
import { BookCover } from "../../src/components/BookCover";
import { useScreenTop } from "../../src/hooks/useScreenTop";
import { currentLoans, useLoans } from "../../src/loans/useLoans";
import { cardShadow, colors, fontFamily, fontSize, lineHeightFor, primaryButtonHeight, radii, spacing } from "../../src/theme/tokens";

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

function LoanCard({ loan, out, limit }: { loan: Loan; out: number; limit: number }) {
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
        <Fact label="Books borrowed" value={`${out} of ${limit}`} color={colors.black} testID="borrowed-count" />
      </View>
    </View>
  );
}

/**
 * "Successfully Borrowed" (Figma 617:3485): shown once the Librarian has
 * confirmed the Loan at the desk. The Digital ID screen opens it with the id of
 * the new Loan, and the details come from the API. Under the return reminder,
 * a line says where and when Books go back, written from the library hours of
 * the shared package (the same as Settings and the in-library due time).
 */
export default function BorrowedScreen() {
  const { loanId } = useLocalSearchParams<{ loanId: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const screenTop = useScreenTop();
  const { request } = useAuth();
  const { state } = useLoans(request);
  const loan = state.status === "loaded" ? state.loans.find((candidate) => candidate.id === loanId) : undefined;

  // Both close this screen and switch to their tab.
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
        {"Successfully\n"}
        <Text style={styles.highlight}>Borrowed</Text>
      </Text>
      <Text style={styles.subtitle}>The librarian scanned your code. Enjoy your book!</Text>

      {state.status === "loading" ? <ActivityIndicator color={colors.primary} style={styles.spinner} testID="borrowed-loading" /> : null}
      {state.status === "loaded" && loan !== undefined ? (
        <LoanCard loan={loan} out={currentLoans(state.loans).length} limit={state.loanLimit} />
      ) : null}

      <View style={styles.footer}>
        {loan !== undefined ? (
          <Text style={styles.reminder} testID="borrowed-reminder">
            {hasExactDueTime(loan.dueAt) ? "Please return it before " : "Please return it by "}
            <Text style={styles.reminderDate}>
              {hasExactDueTime(loan.dueAt) ? formatLibraryTime(loan.dueAt) : formatLibraryDay(loan.dueAt)}
            </Text>
            {hasExactDueTime(loan.dueAt) ? " today to avoid a fine." : " to avoid a fine."}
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
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            onPress={home}
            style={({ pressed }) => [styles.actionButton, styles.home, pressed && styles.pressed]}
            testID="borrowed-home"
          >
            <Text style={styles.actionLabel}>Home</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={myLoans}
            style={({ pressed }) => [styles.actionButton, styles.viewBooks, pressed && styles.viewBooksPressed]}
            testID="borrowed-my-loans"
          >
            <Text style={styles.actionLabel} numberOfLines={1}>
              View My Books
            </Text>
          </Pressable>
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
    width: 292,
  },
  highlight: { color: colors.availableText },
  subtitle: {
    fontFamily: fontFamily.regular,
    fontSize: fontSize.note,
    lineHeight: lineHeightFor(fontSize.note),
    color: colors.textMuted,
    textAlign: "center",
    width: 337,
    marginTop: spacing.sm,
  },
  spinner: { marginTop: 22, height: 120 },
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
  actions: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginTop: spacing.xs },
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
  viewBooksPressed: { opacity: 0.85 },
  actionLabel: { fontFamily: fontFamily.semiBold, fontSize: fontSize.note, lineHeight: lineHeightFor(fontSize.note), color: colors.ink },
});
