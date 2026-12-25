import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { counted, formatLibraryDate, formatLoanDueAt, formatPesos, goodStandingNotice, plural } from "@libras/shared";
import type { Clearance, GoodStanding } from "@libras/shared";
import { DimPressable } from "../components/DimPressable";
import { StatusPill } from "../components/StatusPill";
import type { PillTone } from "../components/StatusPill";
import { colors, fontFamily, fontSize, lineHeightFor, menuRowShadow, minTouchTarget, radii, spacing } from "../theme/tokens";
import type { ClearanceState } from "../circulation/circulationStore";
import { Reveal } from "../components/Reveal";

/** The drawn height of the Try again button. */
const RETRY_HEIGHT = 36;

interface ClearancePanelProps {
  state: ClearanceState;
  onRetry: () => void;
  /** Opens the Book page of a Loan still out or of an unsettled Fine. */
  onOpenBook: (bookId: string) => void;
}

interface LineProps {
  testID: string;
  /** Opens the Book; none when the API is from before Clearance named the Book. */
  onPress: (() => void) | undefined;
  title: string;
  note: string;
  /** The note in red: the Loan is overdue. */
  alert?: boolean;
  /** What is owed, on the right: a Fine has one, a Loan does not. */
  amountCentavos?: number;
}

/** One Loan still out or one unsettled Fine: the Book, then the Copy and the dates, with the amount for a Fine. Tapping it opens the Book. */
function Line({ testID, onPress, title, note, alert = false, amountCentavos }: LineProps) {
  return (
    <DimPressable
      accessibilityRole={onPress === undefined ? undefined : "button"}
      disabled={onPress === undefined}
      onPress={onPress}
      style={styles.line}
      testID={testID}
    >
      <View style={styles.lineText}>
        <Text style={styles.lineTitle} numberOfLines={2}>
          {title}
        </Text>
        <Text style={[styles.lineNote, alert && styles.overdue]}>{note}</Text>
      </View>
      {amountCentavos === undefined ? null : <Text style={styles.amount}>{formatPesos(amountCentavos)}</Text>}
    </DimPressable>
  );
}

function Blockers({
  clearance,
  goodStanding,
  onOpenBook,
}: {
  clearance: Clearance;
  goodStanding: GoodStanding;
  onOpenBook: (bookId: string) => void;
}) {
  const { loansOut, unsettledFines } = clearance;
  // A string only: an API from before Clearance named the Book sends no bookId at all.
  const opener = ({ bookId }: { bookId?: string }) => (typeof bookId === "string" ? () => onOpenBook(bookId) : undefined);
  return (
    <View style={styles.details}>
      {goodStanding.inGoodStanding ? (
        <Text style={styles.note}>To be cleared, return your loans and settle your fines at the library desk.</Text>
      ) : (
        <Text style={styles.standing} accessibilityRole="alert" testID="profile-good-standing">
          {goodStandingNotice(goodStanding.reasons)}
        </Text>
      )}
      {loansOut.length > 0 ? (
        <View style={styles.group} testID="profile-clearance-loans">
          <Text style={styles.groupTitle}>{`${plural(loansOut.length, "Loan")} still out`}</Text>
          {loansOut.map((loan) => (
            <Line
              key={loan.loanId}
              testID={`profile-clearance-loan-${loan.loanId}`}
              onPress={opener(loan)}
              title={loan.bookTitle}
              note={`Copy ${loan.accessionNumber} · ${loan.overdue ? "overdue, was due" : "due"} ${formatLoanDueAt(loan.dueAt)}`}
              alert={loan.overdue}
            />
          ))}
        </View>
      ) : null}
      {unsettledFines.length > 0 ? (
        <View style={styles.group} testID="profile-clearance-fines">
          <Text style={styles.groupTitle}>{`Unsettled ${plural(unsettledFines.length, "fine")}`}</Text>
          {unsettledFines.map((fine) => (
            <Line
              key={fine.loanId}
              testID={`profile-clearance-fine-${fine.loanId}`}
              onPress={opener(fine)}
              title={fine.bookTitle}
              note={`Copy ${fine.accessionNumber} · ${counted(fine.daysLate, "day")} late, returned ${formatLibraryDate(fine.returnedAt)}`}
              amountCentavos={fine.amountCentavos}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

/**
 * Clearance on Profile, between the My account and Change password rows: an
 * outlined panel as in the approved Tier 3 preview, with "Clearance" and the
 * status pill on one line and the details under it. Its text starts where the
 * rows' icons do. When the Member is not cleared it lists the Loans still out
 * and the unsettled Fines in the way; a Member who is not in Good standing
 * (which only a Member who is not cleared can be) reads first why they cannot
 * borrow, place a Hold or renew. The API works both out; this only shows them.
 * Tapping a Loan or a Fine opens its Book page.
 */
export function ClearancePanel({ state, onRetry, onOpenBook }: ClearancePanelProps) {
  const loaded = state.status === "loaded" ? state : undefined;
  const clearance = loaded?.clearance;
  const pill: { label: string; tone: PillTone } | undefined =
    clearance === undefined
      ? undefined
      : clearance.cleared
        ? { label: "Cleared", tone: "available" }
        : { label: "Not cleared", tone: "danger" };

  return (
    <View style={styles.card} testID="profile-clearance">
      <View style={styles.header}>
        <Text style={styles.label} accessibilityRole="header">
          Clearance
        </Text>
        {pill === undefined ? null : <StatusPill label={pill.label} tone={pill.tone} testID="profile-clearance-status" />}
      </View>

      {state.status === "loading" ? <ActivityIndicator color={colors.primary} style={styles.spinner} testID="profile-clearance-loading" /> : null}

      {state.status === "error" ? (
        <View style={styles.details} testID="profile-clearance-error">
          <Text style={styles.note} accessibilityRole="alert">
            {state.message}
          </Text>
          <DimPressable accessibilityRole="button" onPress={onRetry} style={styles.retryTarget} testID="profile-clearance-retry">
            <View style={styles.retry}>
              <Text style={styles.retryLabel}>Try again</Text>
            </View>
          </DimPressable>
        </View>
      ) : null}

      {loaded === undefined ? null : (
        // Fades in where the spinner was (Motion: reveal).
        <Reveal>
          {loaded.clearance.cleared ? (
            <View style={styles.details}>
              <Text style={styles.note} testID="profile-clearance-note">
                You have no loans out and no unsettled fines.
              </Text>
            </View>
          ) : (
            <Blockers clearance={loaded.clearance} goodStanding={loaded.goodStanding} onOpenBook={onOpenBook} />
          )}
        </Reveal>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.option,
    backgroundColor: colors.white,
    boxShadow: menuRowShadow,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
  },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  label: { fontFamily: fontFamily.medium, fontSize: fontSize.note, lineHeight: lineHeightFor(fontSize.note), color: colors.ink },
  spinner: { alignSelf: "flex-start", paddingVertical: spacing.xs },
  details: { gap: spacing.md },
  standing: {
    fontFamily: fontFamily.medium,
    fontSize: fontSize.caption,
    lineHeight: lineHeightFor(fontSize.caption) + 2,
    color: colors.danger,
    backgroundColor: colors.dangerSurface,
    borderRadius: radii.panel,
    padding: spacing.md,
  },
  note: { fontFamily: fontFamily.regular, fontSize: fontSize.small, lineHeight: lineHeightFor(fontSize.small), color: colors.textSubtle },
  group: { gap: spacing.sm },
  groupTitle: {
    fontFamily: fontFamily.semiBold,
    fontSize: fontSize.caption,
    lineHeight: lineHeightFor(fontSize.caption),
    letterSpacing: 0.6,
    textTransform: "uppercase",
    color: colors.textMuted,
  },
  line: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  lineText: { flex: 1, gap: 2 },
  lineTitle: { fontFamily: fontFamily.medium, fontSize: fontSize.label, lineHeight: lineHeightFor(fontSize.label), color: colors.black },
  lineNote: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, lineHeight: lineHeightFor(fontSize.caption), color: colors.textMuted },
  overdue: { fontFamily: fontFamily.semiBold, color: colors.danger },
  amount: { fontFamily: fontFamily.semiBold, fontSize: fontSize.label, lineHeight: lineHeightFor(fontSize.label), color: colors.danger },
  // 48 dp to tap around the 36 dp button, spilling over the space around it.
  retryTarget: { alignSelf: "flex-start", minHeight: minTouchTarget, justifyContent: "center", marginVertical: -(minTouchTarget - RETRY_HEIGHT) / 2 },
  retry: {
    height: RETRY_HEIGHT,
    borderRadius: radii.button,
    paddingHorizontal: spacing.lg,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
  },
  retryLabel: { fontFamily: fontFamily.medium, fontSize: fontSize.caption, lineHeight: lineHeightFor(fontSize.caption), color: colors.black },
});
