import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { HOLD_STATUS_LABELS, canPlaceHold, formatLibraryDateTime } from "@libras/shared";
import type { AccountType, BookDetail } from "@libras/shared";
import { useCirculation, useCirculationStore } from "../circulation/CirculationContext";
import { Button } from "../components/Button";
import { CurrentLoanNotice } from "../loans/CurrentLoanNotice";
import { StandingNotice } from "../standing/StandingNotice";
import { colors, fontFamily, fontSize, radii, spacing } from "../theme/tokens";

/**
 * The Hold action of the Book page. It appears only for a Member who can
 * borrow and only when the Book has no available Copy. With a Hold already
 * active it shows where the Member stands instead of a second button: for a
 * ready Hold, until when the Copy is set aside and the way to the Digital ID.
 * A Member who is not in Good standing gets the red `StandingNotice` in place
 * of the button, as the Borrow action, Home and the Digital ID do.
 *
 * A Member who already has a Copy of this Book out cannot hold it (the API
 * refuses): they read `CurrentLoanNotice` in place of "Place a hold". So does
 * a Visitor or Alumni Member with a same-day Loan of it, who has no Holds at
 * all. Nothing shows until both the Holds and the Loans are known, so the
 * button never flashes before the notice.
 */
export function HoldAction({
  book,
  accountType,
  onPlaced,
}: {
  book: BookDetail;
  accountType: AccountType;
  /** Called once a Hold is placed, so the Book page can read its queue again. */
  onPlaced: () => void;
}) {
  const router = useRouter();
  const { loans, holds: state, goodStanding, currentLoanFor, activeHoldFor } = useCirculation(["loans", "holds", "clearance"]);
  const store = useCirculationStore();
  const [placing, setPlacing] = useState(false);
  const [failure, setFailure] = useState<string | undefined>(undefined);

  if (book.availableCopies > 0 || loans.status === "loading") return null;
  const currentLoan = currentLoanFor(book.id);
  if (!canPlaceHold(accountType)) return currentLoan ? <CurrentLoanNotice loan={currentLoan} /> : null;
  if (state.status === "loading") return null;

  const existing = activeHoldFor(book.id);

  if (existing) {
    return (
      <View style={styles.panel} testID="hold-placed">
        <Text style={styles.title} accessibilityRole="header">
          {`You have a hold on this book: ${HOLD_STATUS_LABELS[existing.status].toLowerCase()}`}
        </Text>
        <Text style={styles.body}>
          {existing.status === "ready"
            ? `A copy is set aside for you${
                existing.pickupEndsAt === null ? "" : ` until ${formatLibraryDateTime(existing.pickupEndsAt)}`
              }. Show your Digital ID at the library desk to borrow it.`
            : "You are in the queue. You will be told when a copy is set aside for you."}
        </Text>
        {existing.status === "ready" ? (
          <Button label="Show my Digital ID" radius={radii.formButton} onPress={() => router.dismissTo("/digital-id")} testID="hold-digital-id" />
        ) : null}
        <Button label="See my holds" tone="muted" radius={radii.formButton} onPress={() => router.dismissTo({ pathname: "/my-books", params: { segment: "holds" } })} testID="hold-see-all" />
      </View>
    );
  }

  if (currentLoan) return <CurrentLoanNotice loan={currentLoan} />;

  if (goodStanding && !goodStanding.inGoodStanding) {
    return <StandingNotice title="You can’t place a hold right now" reasons={goodStanding.reasons} from="pushed" testID="hold-not-in-good-standing" />;
  }

  const place = async () => {
    setPlacing(true);
    setFailure(undefined);
    try {
      await store.placeHold(book.id);
      onPlaced();
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "Your hold could not be placed. Please try again.");
    } finally {
      setPlacing(false);
    }
  };

  return (
    <View style={styles.panel} testID="hold-action">
      <Text style={styles.title} accessibilityRole="header">
        No copy is available right now
      </Text>
      <Text style={styles.body}>Place a hold to join the queue. You will be told when a copy is set aside for you.</Text>
      {failure === undefined ? null : (
        <Text style={styles.failure} accessibilityRole="alert" testID="hold-error">
          {failure}
        </Text>
      )}
      <Button label="Place a hold" radius={radii.formButton} onPress={() => void place()} loading={placing} testID="hold-place" />
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderWidth: 1, borderColor: colors.panelBorder, borderRadius: radii.panel, padding: spacing.lg, gap: spacing.sm },
  title: { fontFamily: fontFamily.semiBold, fontSize: fontSize.body, color: colors.black },
  body: { fontFamily: fontFamily.regular, fontSize: fontSize.label, color: colors.textSecondary, marginBottom: spacing.sm },
  failure: { fontFamily: fontFamily.regular, fontSize: fontSize.label, color: colors.danger, marginBottom: spacing.xs },
});
