import { useLayoutEffect, useRef } from "react";
import type { ReactNode } from "react";
import { ActivityIndicator, Animated, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { animate, dialogMotion } from "../theme/motion";
import { colors, fontFamily, fontSize, lineHeightFor, minTouchTarget, radii, spacing } from "../theme/tokens";
import { KeyboardAvoiding } from "./KeyboardAvoiding";

interface ConfirmDialogProps {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  /** The label of the button that backs out. Default "Cancel". */
  cancelLabel?: string;
  /** Keep the cancel button compact so a longer confirm label gets the remaining width. */
  compactCancel?: boolean;
  /** Leave the dialog without doing anything: the cancel button, the scrim and Android's back button. */
  onCancel: () => void;
  onConfirm: () => void;
  /** What the dialog asks for under the message, such as a password field. */
  children?: ReactNode;
  /** The confirmed action is running: both buttons are off and the confirm button shows a spinner. */
  busy?: boolean;
  /** An error to show under the message, such as "could not be reached". */
  error?: string;
  /** `danger` fills the confirm button in red: an action that cannot be undone (Delete account). */
  tone?: "normal" | "danger";
  /** Names the dialog; its message is `<testID>-message` and its buttons `<testID>-cancel` and `<testID>-confirm`. */
  testID: string;
}

/**
 * A question with two answers: a white dialog over the dimmed screen with a
 * neutral outlined cancel button and one filled confirm button (yellow, or red
 * for destructive actions that cannot be undone).
 *
 * The scrim fades in with the window; the dialog fades in as it grows from
 * 0.96 over 180 ms. With reduced motion it only fades, in 150 ms.
 */
export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel,
  cancelLabel = "Cancel",
  compactCancel = false,
  onCancel,
  onConfirm,
  children,
  busy = false,
  error,
  tone = "normal",
  testID,
}: ConfirmDialogProps) {
  const danger = tone === "danger";
  const reduced = useReducedMotion();
  const motion = dialogMotion(reduced);
  const shown = useRef(new Animated.Value(0)).current;

  // Before the window draws, so an earlier opening never shows for a frame.
  // Closing leaves the dialog as it is: the window fades out with it.
  useLayoutEffect(() => {
    if (!visible) return;
    shown.setValue(0);
    animate(shown, 1, dialogMotion(reduced).move).start();
  }, [visible, reduced, shown]);

  const scale = shown.interpolate({ inputRange: [0, 1], outputRange: [motion.fromScale, 1] });

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={busy ? undefined : onCancel}>
      <KeyboardAvoiding style={styles.scrim}>
        <Animated.View
          style={[styles.dialog, { opacity: shown, transform: [{ scale }] }]}
          accessibilityViewIsModal
          accessibilityRole="alert"
          testID={testID}
        >
          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          <Text style={styles.message} testID={`${testID}-message`}>
            {message}
          </Text>
          {children}
          {error === undefined ? null : (
            <Text style={styles.error} accessibilityRole="alert" testID={`${testID}-error`}>
              {error}
            </Text>
          )}
          <View style={styles.buttons}>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={onCancel}
              style={[styles.button, styles.cancel, compactCancel && styles.cancelCompact]}
              testID={`${testID}-cancel`}
            >
              <Text style={styles.cancelLabel}>{cancelLabel}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={onConfirm}
              style={[styles.button, danger ? styles.dangerConfirm : styles.confirm]}
              testID={`${testID}-confirm`}
            >
              {busy ? (
                <ActivityIndicator color={danger ? colors.white : colors.ink} />
              ) : (
                <Text style={[styles.confirmLabel, danger && styles.dangerLabel]}>{confirmLabel}</Text>
              )}
            </Pressable>
          </View>
        </Animated.View>
      </KeyboardAvoiding>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: colors.scrim, alignItems: "center", justifyContent: "center", paddingHorizontal: 22 },
  dialog: { width: "100%", maxWidth: 364, backgroundColor: colors.white, borderRadius: radii.card, paddingTop: spacing.xl, paddingBottom: 20, paddingHorizontal: 22, gap: 10 },
  title: { fontFamily: fontFamily.semiBold, fontSize: fontSize.subheading, lineHeight: 26, letterSpacing: -0.6, color: colors.ink },
  message: { fontFamily: fontFamily.regular, fontSize: fontSize.label, lineHeight: 20, color: colors.textSubtle },
  error: { fontFamily: fontFamily.regular, fontSize: fontSize.small, lineHeight: 18, color: colors.danger },
  buttons: { flexDirection: "row", gap: 10, marginTop: 10 },
  button: {
    flex: 1,
    minHeight: minTouchTarget,
    borderRadius: radii.pill,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.md,
  },
  cancel: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  cancelCompact: { flex: 0, minWidth: 92, paddingHorizontal: spacing.lg },
  cancelLabel: { fontFamily: fontFamily.semiBold, fontSize: fontSize.label, lineHeight: lineHeightFor(fontSize.label), color: colors.ink },
  confirm: { backgroundColor: colors.confirm },
  confirmLabel: { fontFamily: fontFamily.semiBold, fontSize: fontSize.label, lineHeight: lineHeightFor(fontSize.label), color: colors.ink, textAlign: "center" },
  dangerConfirm: { backgroundColor: colors.danger },
  dangerLabel: { color: colors.white },
});
