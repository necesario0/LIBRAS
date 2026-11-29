import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { HOLD_STATUS_LABELS, formatLibraryDate, formatLibraryDateTime, holdPlaceInLine } from "@libras/shared";
import type { Hold, HoldStatus } from "@libras/shared";
import { BookCover } from "../components/BookCover";
import { RowAction, RowActions, RowConfirmation } from "../components/RowConfirmation";
import { StatusPill } from "../components/StatusPill";
import type { PillTone } from "../components/StatusPill";
import { colors, fontFamily, fontSize, lineHeightFor, radii, spacing } from "../theme/tokens";

/** What each status says, for its pill. */
const PILL_TONES: Readonly<Record<HoldStatus, PillTone>> = {
  waiting: "info",
  ready: "available",
  fulfilled: "success",
  expired: "neutral",
  cancelled: "neutral",
};

interface HoldRowProps {
  hold: Hold;
  /** Cancels the Hold. Rejects with a message safe to show. */
  onCancel: (hold: Hold) => Promise<void>;
  /** Opens the Digital ID, which the Member shows at the desk to pick up a ready Hold. */
  onShowDigitalId: () => void;
  /** Opens the Hold's Book page. */
  onOpenBook: (bookId: string) => void;
  /** Opens the calendar app on the end of a ready Hold's Pickup Window (Add to calendar). */
  onAddToCalendar: (hold: Hold) => void;
}

/**
 * One of the Member's Holds: the Book, its status and when the Hold was placed.
 * A waiting Hold says its place in line ("You are 2nd in line"), as the API
 * worked it out on this load, and that Faculty and staff are served first, so
 * the place can move back. A ready Hold says that a Copy is set aside and when the Pickup Window ends, in
 * the library's time. A waiting or ready Hold has a Cancel button that asks once
 * more: a waiting Hold leaves the queue, a ready one gives its Copy up. A
 * ready Hold also has Show my Digital ID, the way to pick it up, and Add to
 * calendar, which opens the phone's calendar app on the end of its Pickup Window.
 *
 * Tapping the Book (cover, text and pill) opens its Book page; the buttons sit
 * below, outside that tap.
 */
export function HoldRow({ hold, onCancel, onShowDigitalId, onOpenBook, onAddToCalendar }: HoldRowProps) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | undefined>(undefined);

  const cancel = async () => {
    setBusy(true);
    setFailure(undefined);
    try {
      await onCancel(hold);
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "Your hold could not be cancelled. Please try again.");
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.row} testID={`hold-${hold.id}`}>
      <Pressable accessibilityRole="button" onPress={() => onOpenBook(hold.bookId)} style={styles.main} testID="hold-open">
        <BookCover id={hold.bookId} width={36} height={52} radius={radii.coverSmall} />
        <View style={styles.text}>
          <Text style={styles.title} numberOfLines={2} testID="hold-title">
            {hold.bookTitle}
          </Text>
          <Text style={styles.authors} numberOfLines={1}>
            {hold.bookAuthors.length > 0 ? hold.bookAuthors.join("; ") : "Unknown author"}
          </Text>
          <Text style={styles.placed}>{`Placed ${formatLibraryDate(hold.placedAt)}`}</Text>
        </View>
        <StatusPill label={HOLD_STATUS_LABELS[hold.status]} tone={PILL_TONES[hold.status]} testID="hold-status" />
      </Pressable>

      {/* A number only: an API from before the place in line was added sends no queuePosition at all. */}
      {hold.status === "waiting" && typeof hold.queuePosition === "number" ? (
        <View style={styles.queue} testID="hold-queue">
          <Text style={styles.queueTitle} testID="hold-queue-position">
            {holdPlaceInLine(hold.queuePosition)}
          </Text>
          <Text style={styles.queueBody}>Faculty and staff are served first, so your place can move back.</Text>
        </View>
      ) : null}

      {hold.status === "ready" && hold.pickupEndsAt !== null ? (
        <View style={styles.pickup} testID="hold-pickup">
          <Text style={styles.pickupTitle}>A copy is set aside for you</Text>
          <Text style={styles.pickupBody}>
            {"Show your Digital ID at the library desk by "}
            <Text style={styles.pickupUntil}>
              {formatLibraryDateTime(hold.pickupEndsAt)}
            </Text>
            {" to borrow it. After that your hold expires."}
          </Text>
        </View>
      ) : null}

      {failure === undefined ? null : (
        <Text style={styles.failure} accessibilityRole="alert" testID="hold-cancel-error">
          {failure}
        </Text>
      )}

      {hold.status !== "waiting" && hold.status !== "ready" ? null : confirming ? (
        <RowConfirmation
          question={hold.status === "ready" ? "Give up the copy that is set aside for you?" : "Leave the queue for this book?"}
          confirm={{ label: "Yes, cancel", busyLabel: "Cancelling...", tone: "danger", testID: "hold-cancel-confirm" }}
          keep={{ label: "Keep hold", testID: "hold-cancel-keep" }}
          busy={busy}
          onConfirm={() => void cancel()}
          onKeep={() => setConfirming(false)}
        />
      ) : (
        <RowActions>
          {hold.status === "ready" ? <RowAction label="Show my Digital ID" fill onPress={onShowDigitalId} testID="hold-digital-id" /> : null}
          {hold.status === "ready" && hold.pickupEndsAt !== null ? (
            <RowAction label="Add to calendar" onPress={() => onAddToCalendar(hold)} testID="hold-calendar" />
          ) : null}
          <RowAction label="Cancel hold" onPress={() => setConfirming(true)} testID="hold-cancel" />
        </RowActions>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { paddingVertical: spacing.md, gap: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.surface },
  main: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md },
  text: { flex: 1, gap: 2 },
  title: { fontFamily: fontFamily.medium, fontSize: fontSize.label, lineHeight: lineHeightFor(fontSize.label), color: colors.black },
  authors: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, lineHeight: lineHeightFor(fontSize.caption), color: colors.textMuted },
  placed: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, lineHeight: lineHeightFor(fontSize.caption), color: colors.textMuted },
  pickup: { borderRadius: radii.panel, backgroundColor: colors.successSurface, paddingVertical: spacing.md, paddingHorizontal: spacing.lg, gap: 2 },
  pickupTitle: { fontFamily: fontFamily.semiBold, fontSize: fontSize.small, color: colors.availableText },
  pickupBody: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, lineHeight: 18, color: colors.textSecondary },
  queue: { borderRadius: radii.panel, backgroundColor: colors.selected, paddingVertical: spacing.md, paddingHorizontal: spacing.lg, gap: 2 },
  queueTitle: { fontFamily: fontFamily.semiBold, fontSize: fontSize.small, color: colors.primary },
  queueBody: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, lineHeight: 18, color: colors.textSecondary },
  pickupUntil: { fontFamily: fontFamily.semiBold, color: colors.black },
  failure: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, lineHeight: 18, color: colors.danger },
});
