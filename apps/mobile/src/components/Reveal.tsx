import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Animated, StyleSheet, View } from "react-native";
import type { StyleProp, ViewStyle } from "react-native";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { animate, revealMotion } from "../theme/motion";

interface RevealProps {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /**
   * The loading state the content replaces (the grey Home shelves), drawn
   * under it and fading out as the content fades in, so the screen never dips
   * to white between the two and the grey never shows beside the arrived
   * content. Hidden from TalkBack and touch.
   */
  under?: ReactNode;
  /** Shown at once, without fading: content that was already there when this mounted (a My Books segment chosen again). */
  instant?: boolean;
}

/**
 * Content fading in where it arrives (DESIGN.md, Motion: reveal): shelves and
 * results after their loading state, a My Books segment's list once loaded. It
 * fades in over 200 ms, in 150 ms with reduced motion, and never moves: the
 * loading state already gave it its place. It fades in once, when it mounts;
 * give it a `key` to fade in again for new content.
 *
 * The fade starts a frame after the content is committed, once its native
 * view exists. Started earlier (on layout, which the new architecture reports
 * before the view is mounted), the native animation runs on nothing and the
 * content only appears, at full strength, when it ends.
 */
export function Reveal({ children, style, under, instant = false }: RevealProps) {
  const reduced = useReducedMotion();
  // Read once: content that is already arriving keeps the way it started.
  const [motion] = useState(() => revealMotion(reduced));
  const [shown] = useState(() => new Animated.Value(instant ? 1 : 0));
  const [revealed, setRevealed] = useState(instant);

  useEffect(() => {
    if (instant) return undefined;
    return scheduleReveal(shown, motion, (finished) => {
      if (finished) setRevealed(true);
    });
  }, [instant, shown, motion]);

  const content = (
    <Animated.View style={[under === undefined ? style : undefined, { opacity: shown }]}>
      {children}
    </Animated.View>
  );
  if (under === undefined) return content;
  return (
    <View style={style}>
      {revealed ? null : (
        // Fades out on the same value as the content fades in, so neither shows through the other at the end.
        <Animated.View
          style={[styles.under, { opacity: shown.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]}
          pointerEvents="none"
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
        >
          {under}
        </Animated.View>
      )}
      {content}
    </View>
  );
}

const styles = StyleSheet.create({
  under: { position: "absolute", top: 0, left: 0, right: 0 },
});

/**
 * The Reveal fade for content a list draws a row at a time (search results in
 * a FlatList, where one `Reveal` cannot wrap the rows): put the value on each
 * row's opacity. While `active` is false nothing is shown and the value waits
 * at 0; when it turns true the rows fade in together, a frame after they are
 * committed, as `Reveal` does. Rows added while it stays true (the next page)
 * arrive at full strength.
 */
export function useRevealWhen(active: boolean): Animated.Value {
  const reduced = useReducedMotion();
  const [shown] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!active) {
      shown.stopAnimation();
      shown.setValue(0);
      return undefined;
    }
    return scheduleReveal(shown, revealMotion(reduced));
  }, [active, shown, reduced]);

  return shown;
}

function scheduleReveal(
  shown: Animated.Value,
  motion: ReturnType<typeof revealMotion>,
  onFinished?: (finished: boolean) => void,
): () => void {
  const reveal = animate(shown, 1, motion);
  const frame = requestAnimationFrame(() => {
    reveal.start(({ finished }) => onFinished?.(finished));
  });
  return () => {
    cancelAnimationFrame(frame);
    reveal.stop();
  };
}
