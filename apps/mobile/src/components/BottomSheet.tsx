import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Animated, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { animate, sheetMotion } from "../theme/motion";
import { colors, fontFamily, fontSize, lineHeightFor, radii, spacing } from "../theme/tokens";
import { ToastOutlet } from "./ToastProvider";

/**
 * A bottom sheet over a dimmed screen, in the approved Tier 3 preview's style:
 * a pinned grabber and heading (with an optional action at its right, such as
 * Reset), scrollable content (capped at 86% of the screen), and an optional
 * pinned footer so primary actions stay reachable without scrolling. A toast
 * shown while it is open is drawn over it (`ToastOutlet`).
 *
 * The focal motion of the Motion Thesis: the sheet comes up over 280 ms,
 * slowing as it lands, and goes down in 180 ms, speeding away, while the scrim
 * fades with it. With reduced motion it crossfades in 150 ms without moving.
 * Opening it again while it goes down turns it around from where it is.
 */
export function BottomSheet({
  visible,
  title,
  headAction,
  footer,
  onClose,
  closeLabel,
  testID,
  children,
}: {
  visible: boolean;
  title: string;
  /** Drawn at the right of the heading. */
  headAction?: ReactNode;
  /** Pinned below the scrollable content so actions stay visible at all text sizes. */
  footer?: ReactNode;
  onClose: () => void;
  /** What a screen reader says for the scrim, which closes the sheet: "Close filters". */
  closeLabel: string;
  /** The sheet's id; the scrim gets `<testID>-scrim` and the heading `<testID>-title`. */
  testID: string;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const motion = sheetMotion(reduced);
  // 0 is closed (down, scrim clear), 1 is open.
  const progress = useRef(new Animated.Value(0)).current;
  // The window stays up after `visible` turns false, until the sheet has gone down.
  const [mounted, setMounted] = useState(visible);
  if (visible && !mounted) setMounted(true);

  useEffect(() => {
    const { enter, exit } = sheetMotion(reduced);
    if (visible) {
      animate(progress, 1, enter).start();
      return;
    }
    animate(progress, 0, exit).start(({ finished }) => {
      if (finished) setMounted(false);
    });
  }, [visible, reduced, progress]);

  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [motion.travel, 0] });
  // Sliding, the sheet stays opaque; crossfading, it fades with the scrim.
  const sheetOpacity = motion.travel === 0 ? progress : 1;

  return (
    <Modal visible={mounted} transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={styles.root} pointerEvents={visible ? "auto" : "none"}>
        <Animated.View style={[styles.scrim, { opacity: progress }]}>
          <Pressable accessibilityLabel={closeLabel} onPress={onClose} style={styles.scrimTarget} testID={`${testID}-scrim`} />
        </Animated.View>
        <Animated.View style={[styles.sheet, { opacity: sheetOpacity, transform: [{ translateY }] }]} accessibilityViewIsModal testID={testID}>
          <View style={styles.header}>
            <View style={styles.grab} />
            <View style={styles.head}>
              <Text style={styles.title} accessibilityRole="header" testID={`${testID}-title`}>
                {title}
              </Text>
              {headAction}
            </View>
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[styles.content, footer === undefined && { paddingBottom: insets.bottom + 30 }]}
          >
            {children}
          </ScrollView>
          {footer === undefined ? null : (
            <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.lg }]}>{footer}</View>
          )}
        </Animated.View>
        {/* The sheet is a window of its own: a toast shown while it is open is drawn in it, over the sheet. */}
        <ToastOutlet />
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end" },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: colors.scrim },
  scrimTarget: { flex: 1 },
  sheet: {
    maxHeight: "86%",
    backgroundColor: colors.white,
    borderTopLeftRadius: radii.sheet,
    borderTopRightRadius: radii.sheet,
    overflow: "hidden",
  },
  header: { paddingTop: 10, paddingHorizontal: 22, paddingBottom: spacing.sm },
  content: { paddingHorizontal: 22, paddingBottom: spacing.md },
  footer: {
    paddingTop: spacing.md,
    paddingHorizontal: 22,
    borderTopWidth: 1,
    borderTopColor: colors.surface,
    backgroundColor: colors.white,
  },
  grab: { alignSelf: "center", width: 44, height: 5, borderRadius: radii.grabber, backgroundColor: colors.grabber, marginBottom: 14 },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: {
    fontFamily: fontFamily.semiBold,
    fontSize: fontSize.name,
    lineHeight: lineHeightFor(fontSize.name),
    letterSpacing: -0.8,
    color: colors.black,
  },
});
