import { StyleSheet, Text } from "react-native";
import type { PressableProps, StyleProp, TextStyle, ViewStyle } from "react-native";
import { minTouchTarget } from "../theme/tokens";
import { DimPressable } from "./DimPressable";

type TextLinkProps = Omit<PressableProps, "style" | "children" | "hitSlop"> & {
  label: string;
  /** The label's text style. It must set `lineHeight`: the tap spills evenly above and below that line. */
  textStyle: StyleProp<TextStyle>;
  style?: StyleProp<ViewStyle>;
  /**
   * True (the default): the tap spills over the space around the line, so the
   * link takes no more room than its text. False: the link takes its full
   * 48 dp in the layout, for links stacked close together or next to a field,
   * whose taps would otherwise overlap.
   */
  spill?: boolean;
};

/**
 * A text link or a text-only action ("Try again", "Resend code"): the label
 * alone, drawn at its own line height, with a 48 dp tap. The tap spills over
 * the space around the line through a negative margin, so the link takes no
 * more room in its layout than its text. It dims while held, like a button
 * (DESIGN.md, Motion: press).
 */
export function TextLink({ label, textStyle, style, spill: spills = true, ...rest }: TextLinkProps) {
  const line = StyleSheet.flatten(textStyle)?.lineHeight ?? minTouchTarget;
  const spill = spills ? Math.max(0, (minTouchTarget - line) / 2) : 0;
  // A margin the caller sets above or below the link stays; the spill comes off it.
  const own = StyleSheet.flatten(style) ?? {};
  const marginTop = numberOrZero(own.marginTop ?? own.marginVertical ?? own.margin) - spill;
  const marginBottom = numberOrZero(own.marginBottom ?? own.marginVertical ?? own.margin) - spill;
  return (
    <DimPressable {...rest} style={[styles.target, style, { marginTop, marginBottom }]}>
      <Text style={textStyle}>{label}</Text>
    </DimPressable>
  );
}

function numberOrZero(value: unknown): number {
  return typeof value === "number" ? value : 0;
}

const styles = StyleSheet.create({
  target: { minHeight: minTouchTarget, minWidth: minTouchTarget, justifyContent: "center" },
});
