import { useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from "react-native";
import { RETURNED_SEARCH_THRESHOLD, isCurrentLoan, returnedHistoryOpensExpanded, searchReturnedLoans } from "@libras/shared";
import type { Loan } from "@libras/shared";
import { useAuth } from "../auth/AuthContext";
import { useAddToCalendar } from "../calendar/addToCalendar";
import { Button } from "../components/Button";
import { OfflineStrip } from "../components/OfflineStrip";
import { BookOutlineIcon, ChevronDownIcon, ClearFieldIcon, MagnifierIcon } from "../components/OutlineIcons";
import { LoanRow } from "../loans/LoanRow";
import { loanFailureMessage, renewLoan } from "../loans/useLoans";
import type { LoansState } from "../loans/useLoans";
import { useTabBarSpace } from "../navigation/FloatingTabBar";
import { useOpenBook } from "../navigation/useOpenBook";
import { colors, controlHeight, fontFamily, fontSize, lineHeightFor, minTouchTarget, radii, spacing } from "../theme/tokens";
import { EmptyState } from "./EmptyState";
import { panelStyles as styles } from "./panelStyles";
import { Reveal } from "../components/Reveal";
import { DimPressable } from "../components/DimPressable";

/**
 * The Loans segment of My Books (the Tier 2 My Loans screen): the Copies the
 * Member has out, each with the day it was checked out and the day it is due,
 * overdue ones marked, and under them their past Loans, each with the day it
 * came back. A current Loan can be renewed from its row, or says why it cannot,
 * and one that is not overdue can be added to the phone's calendar.
 * Tapping a Loan's Book opens its Book page.
 *
 * The past Loans sit under a "Returned · N" header that folds them away: folded
 * at first while the Member has Loans out, open when nothing is out. Open, and
 * with more than five returned Loans, it has a search by words of the Book or
 * an author, on the phone.
 */
export function LoansSegment({ state, reload }: { state: LoansState; reload: () => Promise<void> }) {
  const { request } = useAuth();
  const openBook = useOpenBook();
  const calendar = useAddToCalendar(useTabBarSpace());
  // Undefined until the Member folds or opens the Returned history: until then it follows whether Loans are out.
  const [returnedOpen, setReturnedOpen] = useState<boolean | undefined>(undefined);
  const [returnedQuery, setReturnedQuery] = useState("");

  const renew = async (loan: Loan) => {
    try {
      await renewLoan(request, loan.id);
    } catch (error) {
      // The Loan may have changed since the list was loaded: show the refusal, then the fresh reason in the row.
      void reload();
      throw new Error(loanFailureMessage(error, "This book could not be renewed. Please try again."), { cause: error });
    }
    await reload();
  };

  const current = state.status === "loaded" ? state.loans.filter(isCurrentLoan) : [];
  const past = state.status === "loaded" ? state.loans.filter((loan) => !isCurrentLoan(loan)) : [];
  const overdue = current.filter((loan) => loan.overdue).length;
  const expanded = returnedOpen ?? returnedHistoryOpensExpanded(current.length);
  const searchable = past.length > RETURNED_SEARCH_THRESHOLD;
  const returnedShown = searchable ? searchReturnedLoans(past, returnedQuery) : past;

  // Already loaded when the segment is chosen: the list is there at once; it fades in only after its spinner.
  const [loadedOnArrival] = useState(state.status !== "loading");
  return (
    <View style={styles.segment} testID="loans-segment">
      <OfflineStrip state={state} testID="loans-offline" />
      {state.status === "loading" ? <ActivityIndicator color={colors.primary} style={styles.spinner} testID="loans-loading" /> : null}
      {state.status === "loading" ? null : (
        // Fades in where the spinner was, or as the segment is chosen (Motion: reveal).
        <Reveal style={styles.segment} instant={loadedOnArrival}>
          {state.status === "error" ? (
            <View style={[styles.panel, styles.failed]} testID="loans-error">
              <Text style={[styles.panelTitle, styles.failedTitle]} accessibilityRole="alert">
                Your borrowed books did not load
              </Text>
              <Text style={styles.panelBody}>{state.message}</Text>
              <Button label="Try again" radius={radii.formButton} onPress={() => void reload()} testID="loans-retry" />
            </View>
          ) : null}

          {state.status === "loaded" && state.loans.length === 0 ? (
            <EmptyState
              icon={<BookOutlineIcon color={colors.textMuted} size={28} />}
              title="Nothing borrowed yet"
              line="Open a book with an available copy and borrow it at the desk. It will be listed here."
              hint="Tip: Show your Digital ID at the circulation desk so a Librarian can scan your Copy and start a Loan."
              testID="loans-empty"
            />
          ) : null}

          {overdue > 0 ? (
            <View style={[styles.panel, styles.failed]} testID="loans-overdue-notice">
              <Text style={[styles.panelTitle, styles.failedTitle]} accessibilityRole="alert">
                {overdue === 1 ? "1 book is overdue" : `${overdue} books are overdue`}
              </Text>
              <Text style={styles.failedNotice}>{`Please return ${overdue === 1 ? "it" : "them"} to the library desk as soon as you can.`}</Text>
            </View>
          ) : null}

          {current.length > 0 ? (
            <View testID="loans-current">
              <Text style={styles.section} testID="loans-current-count">
                {state.status === "loaded" && state.loanLimit > 0 ? `Borrowed now · ${current.length} of ${state.loanLimit} allowed` : "Borrowed now"}
              </Text>
              {current.map((loan) => (
                <LoanRow key={loan.id} loan={loan} onRenew={renew} onOpenBook={openBook} onAddToCalendar={calendar.loan} />
              ))}
            </View>
          ) : null}

          {current.length === 0 && past.length > 0 ? (
            <View style={styles.panel} testID="loans-none-current">
              <Text style={styles.panelTitle} accessibilityRole="header">
                Nothing borrowed right now
              </Text>
              <Text style={styles.notice}>The books you have returned are listed below.</Text>
            </View>
          ) : null}

          {past.length > 0 ? (
            <View testID="loans-past">
              <DimPressable
                accessibilityRole="button"
                accessibilityState={{ expanded }}
                accessibilityHint={expanded ? "Hides your returned books" : "Shows your returned books"}
                onPress={() => setReturnedOpen(!expanded)}
                style={returned.toggle}
                testID="loans-past-toggle"
              >
                <Text style={styles.section} testID="loans-past-count">{`Returned · ${past.length}`}</Text>
                <View style={expanded ? returned.chevronOpen : undefined}>
                  <ChevronDownIcon color={colors.textMuted} size={16} />
                </View>
              </DimPressable>

              {expanded && searchable ? (
                <View style={returned.field}>
                  <MagnifierIcon color={colors.textMuted} size={18} />
                  <TextInput
                    value={returnedQuery}
                    onChangeText={setReturnedQuery}
                    placeholder="Search returned books"
                    placeholderTextColor={colors.textMuted}
                    accessibilityLabel="Search your returned books by title or author"
                    returnKeyType="search"
                    autoCapitalize="none"
                    autoCorrect={false}
                    style={returned.input}
                    testID="loans-past-search"
                  />
                  {returnedQuery !== "" ? (
                    <DimPressable
                      accessibilityRole="button"
                      accessibilityLabel="Clear"
                      onPress={() => setReturnedQuery("")}
                      style={returned.clear}
                      testID="loans-past-search-clear"
                    >
                      <ClearFieldIcon color={colors.clearField} size={18} />
                    </DimPressable>
                  ) : null}
                </View>
              ) : null}

              {expanded && returnedShown.length === 0 ? (
                <Text style={returned.noMatch} testID="loans-past-no-match">{`No returned books match “${returnedQuery.trim()}”.`}</Text>
              ) : null}

              {expanded
                ? returnedShown.map((loan) => <LoanRow key={loan.id} loan={loan} onRenew={renew} onOpenBook={openBook} onAddToCalendar={calendar.loan} />)
                : null}
            </View>
          ) : null}
        </Reveal>
      )}
    </View>
  );
}

const returned = StyleSheet.create({
  // The whole header line is the tap, a full touch target tall, without moving the rows below.
  toggle: {
    minHeight: minTouchTarget,
    marginVertical: -(minTouchTarget - lineHeightFor(fontSize.small)) / 2,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  chevronOpen: { transform: [{ rotate: "180deg" }] },
  field: {
    height: controlHeight,
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingLeft: spacing.md,
    paddingRight: spacing.sm,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
  },
  input: { flex: 1, minWidth: 0, height: "100%", paddingVertical: 0, fontFamily: fontFamily.regular, fontSize: fontSize.label, color: colors.black },
  clear: { alignSelf: "stretch", width: minTouchTarget, marginRight: -spacing.sm, paddingRight: spacing.sm, alignItems: "flex-end", justifyContent: "center" },
  noMatch: { marginTop: spacing.md, fontFamily: fontFamily.regular, fontSize: fontSize.small, lineHeight: lineHeightFor(fontSize.small), color: colors.textMuted },
});
