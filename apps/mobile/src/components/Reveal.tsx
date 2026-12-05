import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Animated, StyleSheet, View } from "react-native";
import type { StyleProp, ViewStyle } from "react-native";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { animate, revealMotion } from "../theme/motion";

interface RevealProps {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /**
   * The loading state the content replaces (the grey Home shelves), kept drawn
   * under it until the fade has ended, so the screen never dips to white
   * between the two. Hidden from TalkBack and touch.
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
 * The fade starts on the content's first layout, once the native views exist,
 * not when React commits: mounting a long list keeps the UI thread busy for a
 * few frames, and a fade started before that would be over before its first
 * frame is drawn.
 */
export function Reveal({ children, style, under, instant = false }: RevealProps) {
  const reduced = useReducedMotion();
  // Read once: content that is already arriving keeps the way it started.
  const [motion] = useState(() => revealMotion(reduced));
  const [shown] = useState(() => new Animated.Value(instant ? 1 : 0));
  const [revealed, setRevealed] = useState(instant);
  const reveal = useRef<Animated.CompositeAnimation | undefined>(undefined);

  const onLayout = useCallback(() => {
    if (instant || reveal.current !== undefined) return;
    reveal.current = animate(shown, 1, motion);
    reveal.current.start(({ finished }) => {
      if (finished) setRevealed(true);
    });
  }, [instant, shown, motion]);

  useEffect(() => () => reveal.current?.stop(), []);

  const content = (
    <Animated.View style={[under === undefined ? style : undefined, { opacity: shown }]} onLayout={onLayout}>
      {children}
    </Animated.View>
  );
  if (under === undefined) return content;
  return (
    <View style={style}>
      {revealed ? null : (
        <View style={styles.under} pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          {under}
        </View>
      )}
      {content}
    </View>
  );
}

const styles = StyleSheet.create({
  under: { position: "absolute", top: 0, left: 0, right: 0 },
});
