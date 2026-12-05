import { ActivityIndicator, Animated, Pressable, StyleSheet, Text } from "react-native";
import { usePressFeedback } from "../hooks/usePressFeedback";
import { colors, fontFamily, minTouchTarget, outlineButtonHeight, radii, spacing, typography } from "../theme/tokens";

type Tone = "primary" | "accent" | "muted" | "outline";

interface ButtonProps {
  label: string;
  onPress: () => void;
  testID?: string;
  /**
   * Blue (default), the yellow "SIGN UP" of the welcome screen, the grey
   * secondary button, or the tall black-outlined button of the borrow flow
   * ("Cancel request", Figma 617:3265).
   */
  tone?: Tone;
  /** Corner radius. The Figma frames use a pill (default), 28 on forms and 16 on the account type screen. */
  radius?: number;
  disabled?: boolean;
  /** Shows a spinner in place of the label and ignores presses. */
  loading?: boolean;
}

const background: Record<Tone, string> = {
  primary: colors.primary,
  accent: colors.accent,
  muted: colors.surface,
  outline: colors.white,
};

const textColor: Record<Tone, string> = {
  primary: colors.white,
  accent: colors.black,
  muted: colors.black,
  outline: colors.black,
};

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * The Figma buttons: a block with a centred label. A press dims it to 0.85 in
 * 120 ms; the filled blue and yellow ones also shrink to 0.98 (not with
 * reduced motion).
 */
export function Button({ label, onPress, testID, tone = "primary", radius = radii.button, disabled, loading }: ButtonProps) {
  const inactive = disabled === true || loading === true;
  const press = usePressFeedback({ shrink: tone === "primary" || tone === "accent", enabled: !inactive });
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: loading === true }}
      onPress={inactive ? undefined : onPress}
      {...press.handlers}
      testID={testID}
      style={[
        styles.button,
        press.style,
        { backgroundColor: background[tone], borderRadius: radius },
        tone === "outline" && styles.outline,
        disabled === true && styles.disabled,
      ]}
    >
      {loading === true ? (
        <ActivityIndicator color={textColor[tone]} />
      ) : (
        <Text style={[tone === "outline" ? styles.outlineLabel : styles.label, { color: textColor[tone] }]}>{label}</Text>
      )}
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: minTouchTarget,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "stretch",
  },
  outline: { minHeight: outlineButtonHeight, borderWidth: 1, borderColor: colors.black },
  disabled: { opacity: 0.5 },
  label: { ...typography.body, fontFamily: fontFamily.semiBold },
  outlineLabel: { ...typography.note, fontFamily: fontFamily.semiBold },
});
