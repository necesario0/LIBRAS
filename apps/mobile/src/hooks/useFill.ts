import { useLayoutEffect, useRef, useState } from "react";
import { Animated } from "react-native";
import { animate, fillMotion } from "../theme/motion";
import { useReducedMotion } from "./useReducedMotion";

/**
 * The colour of a chosen control fading in and out (DESIGN.md, Motion: fill):
 * one `Animated.Value`, 1 while `on` and 0 while not, for the opacity of the
 * layer that carries the chosen colour. It takes its first state without
 * fading; a change turns it around from where it is.
 */
export function useFill(on: boolean): Animated.Value {
  const reduced = useReducedMotion();
  const [fill] = useState(() => new Animated.Value(on ? 1 : 0));
  const placed = useRef(on);

  // Before the frame is drawn, so the colour starts to change in the frame where the label does.
  useLayoutEffect(() => {
    if (placed.current === on) return;
    placed.current = on;
    const motion = fillMotion(reduced);
    animate(fill, on ? 1 : 0, on ? motion.on : motion.off).start();
  }, [on, reduced, fill]);

  return fill;
}
