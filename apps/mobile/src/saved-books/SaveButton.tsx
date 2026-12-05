import { useLayoutEffect, useRef, useState } from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { SavedFilledIcon, SavedTabIcon } from "../components/OutlineIcons";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { animate, saveMotion } from "../theme/motion";
import { colors, fontFamily, fontSize, lineHeightFor, minTouchTarget, radii, spacing } from "../theme/tokens";

/** The pill's drawn height; the tap around it is `minTouchTarget`. */
const HEIGHT = 38;
/** The pill's outline: grey when not saved, black when saved. */
const BORDER = 1;

/**
 * Save, at the top of the Book page (approved Tier 3 preview): a white pill
 * with an outlined bookmark; once saved it is yellow with a black outline and a
 * filled bookmark and reads Saved. Pressing it toggles. The pill is 38 pt high
 * and the tap 48: the extra spills over the row around it without moving it.
 *
 * Saving is the moment to confirm (DESIGN.md, Motion: save): the yellow fills
 * in over 240 ms as the bookmark pops to 1.2 and settles. Removing empties it
 * in 150 ms without a pop. With reduced motion the yellow crossfades in 150 ms
 * each way and the bookmark keeps its size. The pill takes its first state
 * without moving. The pill is as wide as "Saved" either way, so it does not
 * shift as it toggles.
 */
export function SaveButton({ saved, onPress }: { saved: boolean; onPress: () => void }) {
  const reduced = useReducedMotion();
  // 0 not saved, 1 saved; removing runs on to 2, which looks like 0, so the pop plays only on the way in.
  const [value] = useState(() => new Animated.Value(saved ? 1 : 0));
  const placed = useRef(saved);
  // Whether the yellow has finished filling in: read here rather than from the native value, which answers a frame late.
  const filled = useRef(saved);

  // Before the frame is drawn, so the colour starts to change in the frame where the label does.
  useLayoutEffect(() => {
    if (placed.current === saved) return;
    placed.current = saved;
    const motion = saveMotion(reduced);
    if (saved) {
      animate(value, 1, motion.save).start(({ finished }) => {
        filled.current = finished;
      });
      return;
    }
    if (!filled.current) {
      // Turned back before the yellow had filled in: it goes back the way it came.
      animate(value, 0, motion.unsave).start();
      return;
    }
    filled.current = false;
    animate(value, 2, motion.unsave).start(({ finished }) => {
      if (finished) value.setValue(0);
    });
  }, [saved, reduced, value]);

  const popScale = saveMotion(reduced).popScale;
  const fill = value.interpolate({ inputRange: [0, 1, 2], outputRange: [0, 1, 0] });
  const scale = value.interpolate({ inputRange: [0, 0.4, 1, 2], outputRange: [1, popScale, 1, 1] });

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: saved }}
      accessibilityLabel={saved ? "Saved. Remove from Saved books" : "Save this book"}
      onPress={onPress}
      style={styles.target}
      testID="book-save"
    >
      <View style={styles.button}>
        <View style={[styles.layer, styles.off]} />
        <Animated.View style={[styles.layer, styles.on, { opacity: fill }]} />
        <Animated.View style={{ transform: [{ scale }] }}>
          {saved ? <SavedFilledIcon color={colors.black} size={18} /> : <SavedTabIcon color={colors.black} size={18} />}
        </Animated.View>
        {/* Takes the width of the longer label, so the pill keeps its size (and place) as it toggles. */}
        <View>
          <Text style={[styles.label, styles.room]} importantForAccessibility="no" accessibilityElementsHidden>
            Saved
          </Text>
          <Text style={[styles.label, styles.shown]} testID="book-save-label">
            {saved ? "Saved" : "Save"}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  target: { height: minTouchTarget, justifyContent: "center", marginVertical: -(minTouchTarget - HEIGHT) / 2 },
  // The outline's room is kept by a clear border; the two layers under the content draw it, white and grey or yellow and black.
  button: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: HEIGHT,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pillButton,
    borderWidth: BORDER,
    borderColor: "transparent",
  },
  layer: { position: "absolute", top: -BORDER, right: -BORDER, bottom: -BORDER, left: -BORDER, borderRadius: radii.pillButton, borderWidth: BORDER },
  off: { borderColor: colors.panelBorder, backgroundColor: colors.white },
  on: { backgroundColor: colors.accent, borderColor: colors.black },
  room: { opacity: 0 },
  shown: { ...StyleSheet.absoluteFill, textAlign: "center" },
  label: { fontFamily: fontFamily.medium, fontSize: fontSize.small, lineHeight: lineHeightFor(fontSize.small), color: colors.black },
});
