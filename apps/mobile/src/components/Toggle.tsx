import { useLayoutEffect, useRef } from "react";
import { Animated, Pressable, StyleSheet, View } from "react-native";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { animate, switchMotion } from "../theme/motion";
import { colors, minTouchTarget, radii, switchKnobShadow } from "../theme/tokens";

/** How far the knob travels from off to on: the track's inner width less the knob. */
const KNOB_TRAVEL = 18;
/** The drawn track. */
const TRACK = { width: 46, height: 28 };

/**
 * The on and off switch of the approved preview, drawn only (46 by 28, a white
 * knob): for a row that is itself the switch. The knob slides across in 180 ms,
 * slowing as it lands, and the track's blue fades in or out with it; with
 * reduced motion both jump. A tap while it slides
 * turns it around from where it is.
 */
export function SwitchTrack({ on }: { on: boolean }) {
  const reduced = useReducedMotion();
  const position = useRef(new Animated.Value(on ? 1 : 0)).current;

  useLayoutEffect(() => {
    const move = switchMotion(reduced);
    if (move.duration === 0) {
      position.stopAnimation();
      position.setValue(on ? 1 : 0);
      return;
    }
    animate(position, on ? 1 : 0, move).start();
  }, [on, reduced, position]);

  const translateX = position.interpolate({ inputRange: [0, 1], outputRange: [0, KNOB_TRAVEL] });

  // The blue of "on" is a layer that fades with the knob's travel, on the same value: the colour and the knob move
  // together, even when the screen is busy just after the tap.
  return (
    <View style={styles.track}>
      <Animated.View style={[styles.trackOn, { opacity: position }]} />
      <Animated.View style={[styles.knob, { transform: [{ translateX }] }]} />
    </View>
  );
}

/** The on and off switch of the approved preview, tappable on its own. */
export function Toggle({ on, onPress, label, testID }: { on: boolean; onPress: () => void; label: string; testID: string }) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: on }}
      onPress={onPress}
      style={styles.target}
      testID={testID}
    >
      <SwitchTrack on={on} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // 48 dp to tap around the drawn track, spilling over the space around it.
  target: {
    minWidth: minTouchTarget,
    minHeight: minTouchTarget,
    alignItems: "center",
    justifyContent: "center",
    marginVertical: -(minTouchTarget - TRACK.height) / 2,
    marginHorizontal: -(minTouchTarget - TRACK.width) / 2,
  },
  track: { ...TRACK, borderRadius: radii.switch, backgroundColor: colors.border, padding: 3 },
  trackOn: { ...StyleSheet.absoluteFill, borderRadius: radii.switch, backgroundColor: colors.primary },
  knob: { width: 22, height: 22, borderRadius: radii.switchKnob, backgroundColor: colors.white, boxShadow: switchKnobShadow },
});
