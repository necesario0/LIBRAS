import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Animated, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { animate, sheetMotion, sheetTravel } from "../theme/motion";
import { colors, contentColumn, fontFamily, fontSize, lineHeightFor, radii, spacing } from "../theme/tokens";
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
 * fades with it. It slides its own height, measured, so no part of it shows
 * before it moves or after it has gone down, and it starts once its window is
 * on screen, so the first frames of the slide are drawn. With reduced motion it crossfades
 * in 150 ms without moving.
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
  const { height: screenHeight } = useWindowDimensions();
  // Measured on its first layout; until then the sheet waits a whole screen down.
  const [sheetHeight, setSheetHeight] = useState<number | undefined>(undefined);
  const travel = sheetTravel({ reduced, sheetHeight, screenHeight });
  // 0 is closed (down, scrim clear), 1 is open.
  const progress = useRef(new Animated.Value(0)).current;
  // The window stays up after `visible` turns false, until the sheet has gone down.
  const [mounted, setMounted] = useState(visible);
  if (visible && !mounted) setMounted(true);
  // The slide starts once the window is on screen and the sheet has been measured:
  // started earlier, its first frames would pass before anything is drawn.
  const [windowShown, setWindowShown] = useState(false);
  const ready = windowShown && (reduced || sheetHeight !== undefined);

  useEffect(() => {
    const { enter, exit } = sheetMotion(reduced);
    if (visible) {
      if (ready) animate(progress, 1, enter).start();
      return;
    }
    animate(progress, 0, exit).start(({ finished }) => {
      if (!finished) return;
      setMounted(false);
      setWindowShown(false);
    });
  }, [visible, reduced, ready, progress]);

  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [travel, 0] });
  // Crossfading, the sheet fades with the scrim. Sliding, it is opaque as soon as it moves and hidden while at rest
  // below: a frame the window draws before the slide starts (its first frame, not yet edge to edge, or a frame
  // laid out around a closing keyboard) shows nothing, and neither does the last frame of the exit.
  const sheetOpacity = travel === 0 ? progress : progress.interpolate({ inputRange: [0, SHOWN_FROM, 1], outputRange: [0, 1, 1] });

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onShow={() => setWindowShown(true)}
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView behavior="padding" style={styles.root} pointerEvents={visible ? "auto" : "none"}>
        <Animated.View style={[styles.scrim, { opacity: progress }]}>
          <Pressable accessibilityRole="button" accessibilityLabel={closeLabel} onPress={onClose} style={styles.scrimTarget} testID={`${testID}-scrim`} />
        </Animated.View>
        <Animated.View
          style={[styles.sheet, { opacity: sheetOpacity, transform: [{ translateY }] }]}
          onLayout={(event) => setSheetHeight(event.nativeEvent.layout.height)}
          accessibilityViewIsModal
          testID={testID}
        >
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

/** The share of the slide after which a sliding sheet is drawn: at once, but not at rest below the screen. */
const SHOWN_FROM = 0.01;

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end" },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: colors.scrim },
  scrimTarget: { flex: 1 },
  sheet: {
    // A phone's column, centred, on a wider window.
    ...contentColumn,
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
