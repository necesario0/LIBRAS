import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Animated } from "react-native";
import type { StyleProp, ViewStyle } from "react-native";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { animate, revealMotion } from "../theme/motion";

/**
 * Content fading in where it arrives (DESIGN.md, Motion: reveal): shelves and
 * results after their loading state, a My Books segment just chosen. It fades
 * in over 200 ms, in 150 ms with reduced motion, and never moves: the loading
 * state already gave it its place. It fades in once, when it mounts; give it a
 * `key` to fade in again for new content.
 *
 * The fade starts on the content's first layout, once the native views exist,
 * not when React commits: mounting a long list keeps the UI thread busy for a
 * few frames, and a fade started before that would be over before its first
 * frame is drawn.
 */
export function Reveal({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion();
  // Read once: content that is already arriving keeps the way it started.
  const [motion] = useState(() => revealMotion(reduced));
  const [shown] = useState(() => new Animated.Value(0));

  const reveal = useRef<Animated.CompositeAnimation | undefined>(undefined);

  const onLayout = useCallback(() => {
    if (reveal.current !== undefined) return;
    reveal.current = animate(shown, 1, motion);
    reveal.current.start();
  }, [shown, motion]);

  useEffect(() => () => reveal.current?.stop(), []);

  return <Animated.View style={[style, { opacity: shown }]} onLayout={onLayout}>{children}</Animated.View>;
}
