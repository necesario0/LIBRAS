import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { ActivityIndicator, Animated, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { usePressFeedback } from "../hooks/usePressFeedback";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { animate, dialogMotion } from "../theme/motion";
import { colors, fontFamily, fontSize, lineHeightFor, minTouchTarget, radii, spacing } from "../theme/tokens";
import { KeyboardAvoiding } from "./KeyboardAvoiding";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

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
 * The dialog fades in as it grows from 0.9 over 220 ms, slowing as it lands,
 * while the scrim fades in with it; it goes away the same way back in 150 ms,
 * speeding away, and the window stays up until it has gone. With reduced
 * motion both only fade, in 150 ms. It starts once its window is on screen,
 * so the growth is drawn. Opening it again while it goes away turns it around
 * from where it is. A press dims a button to 0.85; the filled
 * confirm button also shrinks to 0.98.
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
  // 0 is gone (scrim clear, dialog small and clear), 1 is shown.
  const [shown] = useState(() => new Animated.Value(0));
  // The window stays up after `visible` turns false, until the dialog has gone.
  const [mounted, setMounted] = useState(visible);
  if (visible && !mounted) setMounted(true);
  // The growth starts once the window is on screen: started earlier, it is over before anything is drawn.
  const [windowShown, setWindowShown] = useState(false);
  const cancelPress = usePressFeedback({ shrink: false, enabled: !busy });
  const confirmPress = usePressFeedback({ shrink: true, enabled: !busy });

  useEffect(() => {
    const { enter, exit } = dialogMotion(reduced);
    if (visible) {
      if (windowShown) animate(shown, 1, enter).start();
      return;
    }
    animate(shown, 0, exit).start(({ finished }) => {
      if (!finished) return;
      setMounted(false);
      setWindowShown(false);
    });
  }, [visible, reduced, windowShown, shown]);

  const scale = shown.interpolate({ inputRange: [0, 1], outputRange: [motion.fromScale, 1] });

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onShow={() => setWindowShown(true)}
      onRequestClose={busy ? undefined : onCancel}
    >
      <KeyboardAvoiding style={[styles.root, !visible && styles.leaving]}>
        <Animated.View style={[styles.scrim, { opacity: shown }]} />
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
            <AnimatedPressable
              accessibilityRole="button"
              disabled={busy}
              onPress={onCancel}
              {...cancelPress.handlers}
              style={[styles.button, styles.cancel, compactCancel && styles.cancelCompact, cancelPress.style]}
              testID={`${testID}-cancel`}
            >
              <Text style={styles.cancelLabel}>{cancelLabel}</Text>
            </AnimatedPressable>
            <AnimatedPressable
              accessibilityRole="button"
              disabled={busy}
              onPress={onConfirm}
              {...confirmPress.handlers}
              style={[styles.button, danger ? styles.dangerConfirm : styles.confirm, confirmPress.style]}
              testID={`${testID}-confirm`}
            >
              {busy ? (
                <ActivityIndicator color={danger ? colors.white : colors.ink} />
              ) : (
                <Text style={[styles.confirmLabel, danger && styles.dangerLabel]}>{confirmLabel}</Text>
              )}
            </AnimatedPressable>
          </View>
        </Animated.View>
      </KeyboardAvoiding>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 22 },
  // Going away, it takes no more taps.
  leaving: { pointerEvents: "none" },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: colors.scrim },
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
