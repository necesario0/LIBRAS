import type { ReactNode } from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { usePressFeedback } from "../hooks/usePressFeedback";
import { colors, fontFamily, fontSize, radii, spacing } from "../theme/tokens";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * The small outlined button of a list row that starts an action on it (approved
 * Tier 3 preview): Renew a Loan, Cancel a Hold. `fill` is the yellow one, for
 * the action the row is waiting for: Show my Digital ID on a ready Hold.
 * A press dims it to 0.85; the yellow one also shrinks to 0.98.
 */
export function RowAction({ label, onPress, testID, fill = false }: { label: string; onPress: () => void; testID: string; fill?: boolean }) {
  const press = usePressFeedback({ shrink: fill, enabled: true });
  return (
    <AnimatedPressable
      accessibilityRole="button"
      hitSlop={8}
      onPress={onPress}
      {...press.handlers}
      style={[styles.small, fill && styles.smallFill, press.style]}
      testID={testID}
    >
      <Text style={styles.actionLabel}>{label}</Text>
    </AnimatedPressable>
  );
}

/** Row actions side by side. */
export function RowActions({ children }: { children: ReactNode }) {
  return <View style={styles.actions}>{children}</View>;
}

interface RowConfirmationProps {
  /** What is about to happen, asked once more. */
  question: ReactNode;
  /** The answer that goes ahead, its words while it runs, and its colour: blue for a gain, red for a loss. */
  confirm: { label: string; busyLabel: string; tone: "primary" | "danger"; testID: string };
  /** The answer that keeps things as they are. */
  keep: { label: string; testID: string };
  /** The action is running: both answers are disabled. */
  busy: boolean;
  onConfirm: () => void;
  onKeep: () => void;
  testID?: string;
  questionTestID?: string;
}

/**
 * The question a list row asks before it acts, with the two answers side by
 * side, in place of the row's action button (`RowAction`). My Loans asks it
 * before a Renewal, My Holds before a Hold is cancelled. A press dims an
 * answer to 0.85; the filled confirm answer also shrinks to 0.98.
 */
export function RowConfirmation({ question, confirm, keep, busy, onConfirm, onKeep, testID, questionTestID }: RowConfirmationProps) {
  const danger = confirm.tone === "danger";
  const confirmPress = usePressFeedback({ shrink: true, enabled: !busy });
  const keepPress = usePressFeedback({ shrink: false, enabled: !busy });
  return (
    <View style={styles.confirm} testID={testID}>
      <Text style={styles.question} testID={questionTestID}>
        {question}
      </Text>
      <View style={styles.actions}>
        <AnimatedPressable
          accessibilityRole="button"
          disabled={busy}
          hitSlop={5}
          onPress={onConfirm}
          {...confirmPress.handlers}
          style={[styles.action, danger ? styles.actionDanger : styles.actionPrimary, confirmPress.style, busy && styles.busy]}
          testID={confirm.testID}
        >
          <Text style={[styles.actionLabel, styles.actionStrongLabel]}>{busy ? confirm.busyLabel : confirm.label}</Text>
        </AnimatedPressable>
        <AnimatedPressable
          accessibilityRole="button"
          disabled={busy}
          hitSlop={5}
          onPress={onKeep}
          {...keepPress.handlers}
          style={[styles.action, styles.actionMuted, keepPress.style]}
          testID={keep.testID}
        >
          <Text style={styles.actionLabel}>{keep.label}</Text>
        </AnimatedPressable>
      </View>
    </View>
  );
}

/** The part of a question to stand out, such as the new due date. */
export function RowConfirmationEmphasis({ children }: { children: ReactNode }) {
  return <Text style={styles.emphasis}>{children}</Text>;
}

const styles = StyleSheet.create({
  confirm: { gap: spacing.sm },
  question: { fontFamily: fontFamily.regular, fontSize: fontSize.caption, lineHeight: 18, color: colors.textSecondary },
  emphasis: { fontFamily: fontFamily.semiBold, color: colors.black },
  // Three actions (a ready Hold's) wrap onto a second line on a narrow phone or at a large font size.
  actions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  action: { minHeight: 38, borderRadius: radii.pill, paddingHorizontal: spacing.lg, alignItems: "center", justifyContent: "center" },
  small: {
    height: 32,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  smallFill: { backgroundColor: colors.accent, borderColor: colors.accent },
  actionMuted: { backgroundColor: colors.surface },
  actionPrimary: { backgroundColor: colors.primary },
  actionDanger: { backgroundColor: colors.danger },
  actionLabel: { fontFamily: fontFamily.medium, fontSize: fontSize.caption, lineHeight: 16, color: colors.black },
  actionStrongLabel: { color: colors.white },
  busy: { opacity: 0.6 },
});
