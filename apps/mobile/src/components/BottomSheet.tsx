import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { Animated, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, fontFamily, fontSize, lineHeightFor, radii, spacing } from "../theme/tokens";
import { ToastOutlet } from "./ToastProvider";

/**
 * A bottom sheet over a dimmed screen, in the approved Tier 3 preview's style:
 * a pinned grabber and heading (with an optional action at its right, such as
 * Reset), scrollable content (capped at 86% of the screen), and an optional
 * pinned footer so primary actions stay reachable without scrolling. A toast
 * shown while it is open is drawn over it (`ToastOutlet`).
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
  const rise = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) return;
    rise.setValue(0);
    Animated.timing(rise, { toValue: 1, duration: 220, useNativeDriver: true }).start();
  }, [visible, rise]);

  const translateY = rise.interpolate({ inputRange: [0, 1], outputRange: [400, 0] });

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={styles.root}>
        <Pressable accessibilityLabel={closeLabel} onPress={onClose} style={styles.scrim} testID={`${testID}-scrim`} />
        <Animated.View style={[styles.sheet, { transform: [{ translateY }] }]} accessibilityViewIsModal testID={testID}>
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
