import { useLayoutEffect, useRef, useState } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";
import { DimPressable } from "../components/DimPressable";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { animate, segmentMotion } from "../theme/motion";
import { colors, fontFamily, fontSize, radii, spacing } from "../theme/tokens";

/** One segment: what it is called, whether it needs the Member (a red dot), and its test id. */
export interface Segment<Key extends string> {
  key: Key;
  label: string;
  dot: boolean;
  testID: string;
}

interface SegmentControlProps<Key extends string> {
  segments: readonly Segment<Key>[];
  /** The segment shown, or undefined while My Books does not know yet which to open on. */
  selected: Key | undefined;
  onSelect: (key: Key) => void;
}

/**
 * The segment control of My Books (approved Tier 3 preview): equal segments
 * in a grey pill, the selected one yellow with a black outline. A segment that
 * needs the Member has the same red dot as the My Books tab.
 *
 * The yellow is one highlight under the segments that glides to the chosen
 * one in 200 ms, slowing as it lands, so the Member sees where they moved.
 * It takes its place without moving the first time (and after the width
 * changes); with reduced motion it always jumps. Nothing is highlighted while
 * `selected` is undefined.
 */
export function SegmentControl<Key extends string>({ segments, selected, onSelect }: SegmentControlProps<Key>) {
  const reduced = useReducedMotion();
  const [width, setWidth] = useState(0);
  const offset = useRef(new Animated.Value(0)).current;
  // The step the highlight was last placed with; undefined while it is not placed.
  const placedStep = useRef<number | undefined>(undefined);
  // Where a press already sent the highlight, so the commit that follows does not start the glide again.
  const heading = useRef<number | undefined>(undefined);

  const count = segments.length;
  const index = segments.findIndex((segment) => segment.key === selected);
  // Each segment's width plus the gap after it, from the control's measured width.
  const segmentWidth = width > 0 && count > 0 ? (width - 2 * SEGMENT_INSET - SEGMENT_GAP * (count - 1)) / count : 0;
  const step = segmentWidth + SEGMENT_GAP;
  const highlighted = segmentWidth > 0 && index >= 0;

  // Before the frame is drawn, so the highlight never shows in its old place.
  useLayoutEffect(() => {
    if (!highlighted) {
      placedStep.current = undefined;
      return;
    }
    const target = index * step;
    const move = segmentMotion(reduced);
    if (placedStep.current !== step || move.duration === 0) {
      placedStep.current = step;
      offset.stopAnimation();
      offset.setValue(target);
      return;
    }
    if (heading.current === target) {
      heading.current = undefined;
      return;
    }
    animate(offset, target, move).start();
  }, [highlighted, index, step, reduced, offset]);

  return (
    <View style={styles.control} accessibilityRole="tablist" onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      {highlighted ? (
        <Animated.View pointerEvents="none" style={[styles.highlight, { width: segmentWidth, transform: [{ translateX: offset }] }]} />
      ) : null}
      {segments.map((segment, i) => {
        const on = segment.key === selected;
        return (
          <DimPressable
            key={segment.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={segment.dot ? `${segment.label}, needs your attention` : segment.label}
            hitSlop={4}
            onPress={() => {
              // The highlight sets off on the press, before the new segment's content is rendered, so it leads the change.
              const move = segmentMotion(reduced);
              if (highlighted && placedStep.current === step && move.duration > 0 && i !== index) {
                heading.current = i * step;
                animate(offset, i * step, move).start();
              }
              onSelect(segment.key);
            }}
            // Until the control is measured the segment draws its own yellow, so the first frame shows the choice.
            style={[styles.segment, on && segmentWidth === 0 && styles.on]}
            testID={segment.testID}
          >
            <Text style={styles.label}>{segment.label}</Text>
            {segment.dot ? <View style={styles.dot} testID={`${segment.testID}-dot`} /> : null}
          </DimPressable>
        );
      })}
    </View>
  );
}

const DOT = 7;
/** The grey around the segments and between them. */
const SEGMENT_INSET = spacing.xs;
const SEGMENT_GAP = spacing.xs;

const styles = StyleSheet.create({
  control: { flexDirection: "row", gap: SEGMENT_GAP, padding: SEGMENT_INSET, borderRadius: radii.segments, backgroundColor: colors.surface },
  highlight: {
    position: "absolute",
    top: SEGMENT_INSET,
    bottom: SEGMENT_INSET,
    left: SEGMENT_INSET,
    borderRadius: radii.segment,
    backgroundColor: colors.accent,
  },
  segment: {
    flex: 1,
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    borderRadius: radii.segment,
    borderWidth: 1,
    borderColor: "transparent",
  },
  on: { backgroundColor: colors.accent, borderColor: colors.accent },
  label: { fontFamily: fontFamily.medium, fontSize: fontSize.small, lineHeight: 17, color: colors.black },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: colors.danger },
});
