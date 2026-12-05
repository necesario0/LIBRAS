import { useEffect, useRef } from "react";
import { Animated, Pressable, StyleSheet, View } from "react-native";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { animate, switchMotion } from "../theme/motion";
import { colors, radii, switchKnobShadow } from "../theme/tokens";

/** How far the knob travels from off to on: the track's inner width less the knob. */
const KNOB_TRAVEL = 18;

/**
 * The on and off switch of the approved preview, drawn only (46 by 28, a white
 * knob): for a row that is itself the switch. The knob slides across in 180 ms,
 * slowing as it lands; with reduced motion it jumps. A tap while it slides
 * turns it around from where it is.
 */
export function SwitchTrack({ on }: { on: boolean }) {
  const reduced = useReducedMotion();
  const position = useRef(new Animated.Value(on ? 1 : 0)).current;

  useEffect(() => {
    const move = switchMotion(reduced);
    if (move.duration === 0) {
      position.stopAnimation();
      position.setValue(on ? 1 : 0);
      return;
    }
    animate(position, on ? 1 : 0, move).start();
  }, [on, reduced, position]);

  const translateX = position.interpolate({ inputRange: [0, 1], outputRange: [0, KNOB_TRAVEL] });

  return (
    <View style={[styles.track, on && styles.trackOn]}>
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
      hitSlop={8}
      testID={testID}
    >
      <SwitchTrack on={on} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  track: { width: 46, height: 28, borderRadius: radii.switch, backgroundColor: colors.border, padding: 3 },
  trackOn: { backgroundColor: colors.primary },
  knob: { width: 22, height: 22, borderRadius: radii.switchKnob, backgroundColor: colors.white, boxShadow: switchKnobShadow },
});
