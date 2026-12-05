import { Animated, Pressable, StyleSheet, Text } from "react-native";
import { usePressFeedback } from "../hooks/usePressFeedback";
import { callToActionHeight, colors, fontFamily, fontSize, radii } from "../theme/tokens";

interface CallToActionProps {
  label: string;
  onPress: () => void;
  testID?: string;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * The yellow call to action of the borrow flow: "Borrow" on a Book (Figma
 * 609:1066) and "View My Books" (Figma 617:3570). A filled button: a press
 * dims it to 0.85 and shrinks it to 0.98 in 120 ms (no shrink with reduced
 * motion).
 */
export function CallToAction({ label, onPress, testID }: CallToActionProps) {
  const press = usePressFeedback({ shrink: true, enabled: true });
  return (
    <AnimatedPressable accessibilityRole="button" onPress={onPress} {...press.handlers} style={[styles.button, press.style]} testID={testID}>
      <Text style={styles.label} numberOfLines={1}>
        {label}
      </Text>
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  button: {
    height: callToActionHeight,
    borderRadius: radii.callToAction,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  label: { fontFamily: fontFamily.semiBold, fontSize: fontSize.subheading, letterSpacing: -0.8, color: colors.black },
});
