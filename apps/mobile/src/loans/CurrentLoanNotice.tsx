import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { formatLoanDueAt } from "@libras/shared";
import type { Loan } from "@libras/shared";
import { colors, fontFamily, fontSize, lineHeightFor, minTouchTarget, radii, spacing } from "../theme/tokens";

/** The Member's current Loan of this Book, if they have one: the Book page tells them before they borrow or queue again. */
export function currentLoanOf(loans: readonly Loan[] | undefined, bookId: string): Loan | undefined {
  return loans?.find((loan) => loan.returnedAt === null && loan.bookId === bookId);
}

/**
 * A quiet notice on the Book page when the Member already has a Copy of this
 * Book out: when it is due, and the way to it in My Books (the Borrow segment).
 * Above "Borrow at the desk" when a Copy is on the shelf; in place of "Place a
 * hold" when none is, since the API refuses a Hold on a Book the Member has out.
 */
export function CurrentLoanNotice({ loan }: { loan: Loan }) {
  const router = useRouter();
  return (
    <View style={styles.notice} testID="book-current-loan">
      <Text style={styles.title} accessibilityRole="header">
        You have this book out
      </Text>
      <Text style={styles.body} testID="book-current-loan-due">
        {loan.overdue ? `It was due ${formatLoanDueAt(loan.dueAt)} and is overdue.` : `It is due back ${formatLoanDueAt(loan.dueAt)}.`}
      </Text>
      <Pressable
        accessibilityRole="link"
        onPress={() => router.dismissTo({ pathname: "/my-books", params: { segment: "loans" } })}
        style={({ pressed }) => [styles.link, pressed && styles.pressed]}
        testID="book-current-loan-link"
      >
        <Text style={styles.linkText}>See it in My Books</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  notice: { backgroundColor: colors.surface, borderRadius: radii.panel, paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: spacing.xs, gap: spacing.xs },
  title: { fontFamily: fontFamily.semiBold, fontSize: fontSize.body, lineHeight: lineHeightFor(fontSize.body), color: colors.black },
  body: { fontFamily: fontFamily.regular, fontSize: fontSize.label, lineHeight: lineHeightFor(fontSize.label), color: colors.textSecondary },
  link: { alignSelf: "flex-start", minHeight: minTouchTarget, justifyContent: "center" },
  pressed: { opacity: 0.6 },
  linkText: { fontFamily: fontFamily.semiBold, fontSize: fontSize.label, lineHeight: lineHeightFor(fontSize.label), color: colors.primary },
});
