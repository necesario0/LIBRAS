import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ComponentRef } from "react";
import { AccessibilityInfo, Animated, BackHandler, Easing, Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import type { ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, fontFamily, fontSize, lineHeightFor, minTouchTarget, radii, spacing, tourCardShadow, tourScrimOpacity } from "../theme/tokens";
import { useOnboardingTour } from "./OnboardingTourContext";
import { CORNER_BASE, sameRect, spotlightCutout, toOverlayRect } from "./spotlightGeometry";
import type { SpotlightCutout } from "./spotlightGeometry";
import { computeCoachmarkLayout } from "./tourSteps";
import type { SpotlightRect } from "./tourSteps";

const RING_STROKE = 3;
/** The hole and its ring keep this far from the overlay's edges. */
const EDGE_MARGIN = RING_STROKE + 1;
const DEFAULT_CARD_HEIGHT = 210;
/** How far each corner piece of the scrim reaches over the slabs beside it, before scaling (see `ScrimCorner`). */
const CORNER_BLEED = 6;

const EASE_STANDARD = Easing.bezier(0.2, 0, 0, 1);
const SPOTLIGHT_DURATION_MS = 280;
const CARD_MOVE_DURATION_MS = 260;
const ENTRANCE_DURATION_MS = 220;
const EXIT_DURATION_MS = 140;
const COPY_OUT_DURATION_MS = 120;
const COPY_IN_DURATION_MS = 160;
const RING_OUT_DURATION_MS = 120;
const RING_IN_DURATION_MS = 160;
const REDUCED_FADE_DURATION_MS = 120;
const COPY_SLIDE_PX = 6;

/** A target is read again this often while the tour is up, so the ring follows it if anything moves it. */
const REMEASURE_INTERVAL_MS = 300;
/** At most this many frames are spent waiting for a target to hold still before its last place is used. */
const SETTLE_MAX_FRAMES = 30;

type HostView = ComponentRef<typeof View>;
type AnimatedTransform = NonNullable<Animated.WithAnimatedValue<ViewStyle>["transform"]>;

function measureInWindow(node: HostView): Promise<SpotlightRect> {
  return new Promise((resolve) => {
    node.measureInWindow((x, y, width, height) => resolve({ x, y, width, height }));
  });
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

/**
 * Full-screen Soft Navy Dim spotlight overlay that leaves the highlighted target
 * completely undimmed, a Heron Gold (`#FCBF49`) highlight ring, and a Paper
 * White (`#FFFFFF`) coachmark card with Back / Next / Done / Skip and Android
 * Back support.
 *
 * The scrim is built from views that only move and scale (see `scrimPieces`),
 * so the hole glides from one target to the next on the native driver and the
 * JS thread does no work per frame. The ring fades out while the hole moves and
 * fades back in once it has landed, laid out at the new target's exact size.
 *
 * Targets are measured until two readings a frame apart agree, then read again
 * every `REMEASURE_INTERVAL_MS` while the tour is up, so the ring catches up
 * with a target that moved (shelves loading, the tab bar settling, rotation).
 */
export function SpotlightTourOverlay() {
  const { active, stepIndex, steps, getTargetRef, nextStep, prevStep, skipTour } = useOnboardingTour();
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const rootRef = useRef<HostView | null>(null);
  const [rootSize, setRootSize] = useState<{ width: number; height: number } | null>(null);
  const [target, setTarget] = useState<{ stepIndex: number; rect: SpotlightRect | null } | null>(null);
  const [cardHeight, setCardHeight] = useState(DEFAULT_CARD_HEIGHT);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [mounted, setMounted] = useState(active);
  const [displayedStepIndex, setDisplayedStepIndex] = useState(stepIndex);
  const [ring, setRing] = useState<SpotlightCutout | null>(null);

  const overlayOpacity = useRef(new Animated.Value(0)).current;
  const cardScale = useRef(new Animated.Value(0.97)).current;

  // The hole, in overlay coordinates. Native driver only: it is read through `scrimPieces`' sums below.
  const holeX = useRef(new Animated.Value(0)).current;
  const holeY = useRef(new Animated.Value(0)).current;
  const holeW = useRef(new Animated.Value(0)).current;
  const holeH = useRef(new Animated.Value(0)).current;
  const holeR = useRef(new Animated.Value(0)).current;
  const ringOpacity = useRef(new Animated.Value(0)).current;
  const shownCutoutRef = useRef<{ stepIndex: number; cutout: SpotlightCutout | null } | null>(null);
  const ringFadeInRef = useRef(false);

  const cardTranslateY = useRef(new Animated.Value(0)).current;
  const hasCardPosRef = useRef(false);

  const copyOpacity = useRef(new Animated.Value(1)).current;
  const copyTranslateX = useRef(new Animated.Value(0)).current;
  const prevStepIndexRef = useRef(stepIndex);
  const copyTransitionIdRef = useRef(0);

  const overlayAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const spotlightAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const ringAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const cardPosAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const copyAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const measureIdRef = useRef(0);

  const step = steps[stepIndex];
  const bounds = rootSize ?? window;

  useEffect(() => {
    let isMounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (isMounted) setReduceMotion(enabled);
      })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduceMotion);
    return () => {
      isMounted = false;
      sub.remove();
    };
  }, []);

  /** One reading of the current step's target in the overlay's coordinates, or null when it is not on screen. */
  const readTarget = useCallback(async (): Promise<SpotlightRect | null> => {
    if (step === undefined) return null;
    const targetNode = getTargetRef(step.id)?.current;
    const rootNode = rootRef.current;
    if (!targetNode || !rootNode) return null;
    const [rect, root] = await Promise.all([measureInWindow(targetNode), measureInWindow(rootNode)]);
    if (rect.width === 0 || rect.height === 0) return null;
    return toOverlayRect(rect, root);
  }, [step, getTargetRef]);

  /**
   * Reads the target until two readings a frame apart agree, so a target still
   * moving (a list laying out, the tab bar sliding back) is not caught mid-way.
   */
  const measureTarget = useCallback(async () => {
    if (!active) return;
    const measureId = ++measureIdRef.current;
    const forStep = stepIndex;
    let last = await readTarget();
    for (let frame = 0; frame < SETTLE_MAX_FRAMES; frame++) {
      await nextFrame();
      if (measureId !== measureIdRef.current) return;
      const next = await readTarget();
      if (measureId !== measureIdRef.current) return;
      const settled = sameRect(last, next);
      last = next;
      if (settled && next !== null) break;
    }
    if (measureId !== measureIdRef.current) return;
    setTarget((prev) => (prev !== null && prev.stepIndex === forStep && sameRect(prev.rect, last) ? prev : { stepIndex: forStep, rect: last }));
  }, [active, stepIndex, readTarget]);

  useEffect(() => {
    if (!active || !mounted) {
      measureIdRef.current++;
      return undefined;
    }
    void measureTarget();
    const interval = setInterval(() => void measureTarget(), REMEASURE_INTERVAL_MS);
    return () => {
      clearInterval(interval);
      measureIdRef.current++;
    };
  }, [active, mounted, measureTarget, bounds.width, bounds.height]);

  const handleBack = useCallback(() => {
    if (!active) return false;
    if (stepIndex > 0) {
      prevStep();
    } else {
      skipTour();
    }
    return true;
  }, [active, stepIndex, prevStep, skipTour]);

  useEffect(() => {
    if (!active) return undefined;
    const subscription = BackHandler.addEventListener("hardwareBackPress", handleBack);
    return () => subscription.remove();
  }, [active, handleBack]);

  useEffect(() => {
    if (active) {
      overlayAnimRef.current?.stop();
      setMounted(true);
      setDisplayedStepIndex(stepIndex);
      prevStepIndexRef.current = stepIndex;
      copyOpacity.setValue(1);
      copyTranslateX.setValue(0);
      shownCutoutRef.current = null;
      hasCardPosRef.current = false;
      setTarget(null);

      if (reduceMotion) {
        cardScale.setValue(1);
        const anim = Animated.timing(overlayOpacity, {
          toValue: 1,
          duration: REDUCED_FADE_DURATION_MS,
          easing: EASE_STANDARD,
          useNativeDriver: true,
        });
        overlayAnimRef.current = anim;
        anim.start();
      } else {
        cardScale.setValue(0.97);
        const anim = Animated.parallel([
          Animated.timing(overlayOpacity, {
            toValue: 1,
            duration: ENTRANCE_DURATION_MS,
            easing: EASE_STANDARD,
            useNativeDriver: true,
          }),
          Animated.timing(cardScale, {
            toValue: 1,
            duration: ENTRANCE_DURATION_MS,
            easing: EASE_STANDARD,
            useNativeDriver: true,
          }),
        ]);
        overlayAnimRef.current = anim;
        anim.start();
      }
      return;
    }

    if (mounted) {
      overlayAnimRef.current?.stop();
      spotlightAnimRef.current?.stop();
      ringAnimRef.current?.stop();
      cardPosAnimRef.current?.stop();
      copyAnimRef.current?.stop();

      const anim = Animated.timing(overlayOpacity, {
        toValue: 0,
        duration: reduceMotion ? REDUCED_FADE_DURATION_MS : EXIT_DURATION_MS,
        easing: EASE_STANDARD,
        useNativeDriver: true,
      });
      overlayAnimRef.current = anim;
      anim.start(({ finished }) => {
        if (finished) {
          setMounted(false);
        }
      });
    }
    // Only a change of `active` starts or ends the tour. A step change must not run this again: it would replay
    // the entrance and mark the step as already shown, so the hole, the card and the copy would jump instead of moving.
  }, [active]);

  useEffect(() => {
    if (!active || stepIndex === prevStepIndexRef.current) return;
    const direction = stepIndex > prevStepIndexRef.current ? 1 : -1;
    prevStepIndexRef.current = stepIndex;
    const transitionId = ++copyTransitionIdRef.current;
    copyAnimRef.current?.stop();

    if (reduceMotion) {
      copyTranslateX.setValue(0);
      setDisplayedStepIndex(stepIndex);
      copyOpacity.setValue(0);
      const anim = Animated.timing(copyOpacity, {
        toValue: 1,
        duration: REDUCED_FADE_DURATION_MS,
        easing: EASE_STANDARD,
        useNativeDriver: true,
      });
      copyAnimRef.current = anim;
      anim.start();
      return;
    }

    const outAnim = Animated.parallel([
      Animated.timing(copyOpacity, {
        toValue: 0,
        duration: COPY_OUT_DURATION_MS,
        easing: EASE_STANDARD,
        useNativeDriver: true,
      }),
      Animated.timing(copyTranslateX, {
        toValue: -COPY_SLIDE_PX * direction,
        duration: COPY_OUT_DURATION_MS,
        easing: EASE_STANDARD,
        useNativeDriver: true,
      }),
    ]);
    copyAnimRef.current = outAnim;
    outAnim.start(({ finished }) => {
      if (!finished || transitionId !== copyTransitionIdRef.current) return;
      setDisplayedStepIndex(stepIndex);
      copyTranslateX.setValue(COPY_SLIDE_PX * direction);
      const inAnim = Animated.parallel([
        Animated.timing(copyOpacity, {
          toValue: 1,
          duration: COPY_IN_DURATION_MS,
          easing: EASE_STANDARD,
          useNativeDriver: true,
        }),
        Animated.timing(copyTranslateX, {
          toValue: 0,
          duration: COPY_IN_DURATION_MS,
          easing: EASE_STANDARD,
          useNativeDriver: true,
        }),
      ]);
      copyAnimRef.current = inAnim;
      inAnim.start();
    });
  }, [active, stepIndex, reduceMotion, copyOpacity, copyTranslateX]);

  // The step's target as measured, once it belongs to the step on screen; until then the last hole stays put.
  const targetRect = target !== null && target.stepIndex === stepIndex ? target.rect : undefined;
  const cutout = useMemo(() => {
    if (targetRect === undefined) return undefined;
    if (targetRect === null || step === undefined) return null;
    return spotlightCutout(
      targetRect,
      { kind: step.highlightShape, pad: step.targetPad },
      { width: bounds.width, height: bounds.height, margin: EDGE_MARGIN },
      radii.tourHighlight,
    );
  }, [targetRect, step, bounds.width, bounds.height]);

  useEffect(() => {
    if (!active || cutout === undefined) return;
    const shown = shownCutoutRef.current;
    if (shown !== null && shown.stepIndex === stepIndex && sameCutout(shown.cutout, cutout)) return;
    shownCutoutRef.current = { stepIndex, cutout };
    spotlightAnimRef.current?.stop();
    ringAnimRef.current?.stop();
    ringFadeInRef.current = false;

    // No target: the scrim closes over the screen's middle and the ring goes.
    const hole = cutout ?? { x: bounds.width / 2, y: bounds.height / 2, width: 0, height: 0, radius: 0 };
    const jumpTo = () => {
      holeX.setValue(hole.x);
      holeY.setValue(hole.y);
      holeW.setValue(hole.width);
      holeH.setValue(hole.height);
      holeR.setValue(hole.radius);
    };

    // The first hole of the tour, a correction within a step (the target moved under it), or reduced motion: no glide.
    if (shown === null || shown.cutout === null || shown.stepIndex === stepIndex || reduceMotion) {
      jumpTo();
      setRing(cutout);
      ringOpacity.setValue(cutout === null ? 0 : 1);
      return;
    }

    const glide = (value: Animated.Value, toValue: number) =>
      Animated.timing(value, { toValue, duration: SPOTLIGHT_DURATION_MS, easing: EASE_STANDARD, useNativeDriver: true });
    const anim = Animated.parallel([
      glide(holeX, hole.x),
      glide(holeY, hole.y),
      glide(holeW, hole.width),
      glide(holeH, hole.height),
      glide(holeR, hole.radius),
      Animated.timing(ringOpacity, { toValue: 0, duration: RING_OUT_DURATION_MS, easing: EASE_STANDARD, useNativeDriver: true }),
    ]);
    spotlightAnimRef.current = anim;
    anim.start(({ finished }) => {
      if (!finished || spotlightAnimRef.current !== anim) return;
      // Lay the ring out at the new hole while it is invisible; it fades in once that layout is on screen.
      ringFadeInRef.current = cutout !== null;
      setRing(cutout);
    });
  }, [active, stepIndex, cutout, reduceMotion, bounds.width, bounds.height, holeX, holeY, holeW, holeH, holeR, ringOpacity]);

  useEffect(() => {
    if (!ringFadeInRef.current) return undefined;
    ringFadeInRef.current = false;
    // A frame after the new layout is committed, so the fade runs on the ring at its new place.
    const frame = requestAnimationFrame(() => {
      const anim = Animated.timing(ringOpacity, { toValue: 1, duration: RING_IN_DURATION_MS, easing: EASE_STANDARD, useNativeDriver: true });
      ringAnimRef.current = anim;
      anim.start();
    });
    return () => cancelAnimationFrame(frame);
  }, [ring, ringOpacity]);

  const layout = computeCoachmarkLayout(cutout ?? null, bounds, cardHeight, { top: insets.top, bottom: insets.bottom });

  useEffect(() => {
    if (!active || cutout === undefined) return;
    cardPosAnimRef.current?.stop();

    if (!hasCardPosRef.current || reduceMotion) {
      cardTranslateY.setValue(layout.top);
      hasCardPosRef.current = true;
      return;
    }

    const anim = Animated.timing(cardTranslateY, {
      toValue: layout.top,
      duration: CARD_MOVE_DURATION_MS,
      easing: EASE_STANDARD,
      useNativeDriver: true,
    });
    cardPosAnimRef.current = anim;
    anim.start();
  }, [active, cutout, layout.top, reduceMotion, cardTranslateY]);

  // The scrim's pieces, driven by the hole's values with the sums of `scrimPieces`.
  const pieces = useMemo(() => {
    const scale = Animated.multiply(holeR, 1 / CORNER_BASE);
    const right = Animated.add(holeX, holeW);
    const bottom = Animated.add(holeY, holeH);
    return {
      above: [{ translateY: Animated.add(holeY, -bounds.height) }],
      below: [{ translateY: bottom }],
      left: [{ translateX: Animated.add(holeX, -bounds.width) }],
      right: [{ translateX: right }],
      topLeft: [{ translateX: holeX }, { translateY: holeY }, { scale }],
      topRight: [{ translateX: Animated.subtract(right, holeR) }, { translateY: holeY }, { scale }],
      bottomLeft: [{ translateX: holeX }, { translateY: Animated.subtract(bottom, holeR) }, { scale }],
      bottomRight: [{ translateX: Animated.subtract(right, holeR) }, { translateY: Animated.subtract(bottom, holeR) }, { scale }],
    };
  }, [holeX, holeY, holeW, holeH, holeR, bounds.width, bounds.height]);

  const displayStep = steps[displayedStepIndex] ?? step ?? steps[0];

  if (!mounted || displayStep === undefined) return null;

  const isLast = stepIndex === steps.length - 1;
  const slab = { width: bounds.width, height: bounds.height };

  return (
    <Modal visible={mounted} transparent statusBarTranslucent animationType="none" onRequestClose={() => { handleBack(); }}>
      <Animated.View
        ref={rootRef}
        collapsable={false}
        style={[styles.root, { opacity: overlayOpacity }]}
        onLayout={(event) => {
          const { width, height } = event.nativeEvent.layout;
          setRootSize((prev) => (prev !== null && prev.width === width && prev.height === height ? prev : { width, height }));
        }}
        testID="spotlight-tour-overlay"
      >
        {/* Solid ink at one opacity for the whole group, so where pieces overlap the dim is still even. */}
        <View style={styles.scrim} pointerEvents="none" needsOffscreenAlphaCompositing>
          <Animated.View style={[styles.slab, slab, { transform: pieces.above }]} />
          <Animated.View style={[styles.slab, slab, { transform: pieces.below }]} />
          <Animated.View style={[styles.slab, slab, { transform: pieces.left }]} />
          <Animated.View style={[styles.slab, slab, { transform: pieces.right }]} />
          <ScrimCorner transform={pieces.topLeft} centerX={CORNER_BASE} centerY={CORNER_BASE} />
          <ScrimCorner transform={pieces.topRight} centerX={0} centerY={CORNER_BASE} />
          <ScrimCorner transform={pieces.bottomLeft} centerX={CORNER_BASE} centerY={0} />
          <ScrimCorner transform={pieces.bottomRight} centerX={0} centerY={0} />
        </View>
        {ring !== null ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.ring,
              {
                left: ring.x - RING_STROKE,
                top: ring.y - RING_STROKE,
                width: ring.width + RING_STROKE * 2,
                height: ring.height + RING_STROKE * 2,
                borderRadius: ring.radius + RING_STROKE,
                opacity: ringOpacity,
              },
            ]}
            testID="tour-ring"
          />
        ) : null}

        <Animated.View
          style={[styles.card, { transform: [{ translateY: cardTranslateY }, { scale: cardScale }] }]}
          onLayout={(event) => {
            const h = event.nativeEvent.layout.height;
            if (h > 0 && Math.abs(h - cardHeight) > 2) setCardHeight(h);
          }}
          testID="tour-card"
        >
          <View style={styles.topRow}>
            <Animated.View style={{ opacity: copyOpacity, transform: [{ translateX: copyTranslateX }] }}>
              <Text style={styles.stepLabel} testID="tour-step-label">
                {`Step ${displayStep.stepNumber} of ${displayStep.totalSteps}`}
              </Text>
            </Animated.View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Skip onboarding tour"
              onPress={skipTour}
              style={styles.skipButton}
              testID="tour-skip"
            >
              <Text style={styles.skipText}>Skip</Text>
            </Pressable>
          </View>

          <Animated.View style={{ opacity: copyOpacity, transform: [{ translateX: copyTranslateX }] }}>
            <Text style={styles.title} accessibilityRole="header" testID="tour-title">
              {displayStep.title}
            </Text>
            <Text style={styles.body} testID="tour-body">
              {displayStep.body}
            </Text>
          </Animated.View>

          <View style={styles.footer}>
            <View style={styles.dots}>
              {steps.map((s, idx) => (
                <View key={s.id} style={[styles.dot, idx === stepIndex ? styles.dotActive : styles.dotInactive]} />
              ))}
            </View>

            <View style={styles.actions}>
              {stepIndex > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Previous step"
                  onPress={prevStep}
                  style={({ pressed }) => [styles.backButton, pressed && styles.buttonPressed]}
                  testID="tour-back"
                >
                  <Text style={styles.backText}>Back</Text>
                </Pressable>
              ) : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={isLast ? "Done" : "Next step"}
                onPress={nextStep}
                style={({ pressed }) => [styles.nextButton, pressed && styles.nextPressed]}
                testID="tour-next"
              >
                <Text style={styles.nextText}>{isLast ? "Done" : "Next"}</Text>
              </Pressable>
            </View>
          </View>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

/**
 * One corner of the scrim's hole: a `CORNER_BASE` square of ink with a quarter
 * circle of radius `CORNER_BASE` cut from it, centred on the square's corner at
 * (`centerX`, `centerY`). It is a ring view clipped by its box, so it is drawn
 * as vectors and stays sharp as it scales down to the hole's radius.
 *
 * The box reaches `CORNER_BLEED` past the square on its two outer sides, over
 * the slabs next to it. Without that the slab's edge and the corner's edge fall
 * on the same fraction of a pixel, and their two anti-aliased edges leave a
 * light seam along the hole; overlapping ink cannot darken (the scrim is
 * composited as one layer).
 */
function ScrimCorner({ transform, centerX, centerY }: { transform: AnimatedTransform; centerX: number; centerY: number }) {
  const bleedLeft = centerX === CORNER_BASE ? CORNER_BLEED : 0;
  const bleedTop = centerY === CORNER_BASE ? CORNER_BLEED : 0;
  return (
    <Animated.View
      style={[
        styles.corner,
        {
          left: -bleedLeft,
          top: -bleedTop,
          // Scaled about the square's own top left corner, which `transform` places on the hole.
          transformOrigin: [bleedLeft, bleedTop, 0],
          transform,
        },
      ]}
    >
      <View style={[styles.cornerRing, { left: bleedLeft + centerX - CORNER_BASE * 2, top: bleedTop + centerY - CORNER_BASE * 2 }]} />
    </Animated.View>
  );
}

function sameCutout(a: SpotlightCutout | null, b: SpotlightCutout | null): boolean {
  if (a === null || b === null) return a === b;
  return sameRect(a, b) && Math.abs(a.radius - b.radius) < 0.5;
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scrim: {
    ...StyleSheet.absoluteFill,
    opacity: tourScrimOpacity,
  },
  slab: {
    position: "absolute",
    left: 0,
    top: 0,
    backgroundColor: colors.tourScrimInk,
  },
  corner: {
    position: "absolute",
    width: CORNER_BASE + CORNER_BLEED,
    height: CORNER_BASE + CORNER_BLEED,
    overflow: "hidden",
  },
  // A circle of inner radius CORNER_BASE and outer radius 2 * CORNER_BASE, which covers the square's far corner.
  cornerRing: {
    position: "absolute",
    width: CORNER_BASE * 4,
    height: CORNER_BASE * 4,
    borderRadius: CORNER_BASE * 2,
    borderWidth: CORNER_BASE,
    borderColor: colors.tourScrimInk,
  },
  ring: {
    position: "absolute",
    borderWidth: RING_STROKE,
    borderColor: colors.accent,
  },
  card: {
    position: "absolute",
    top: 0,
    left: spacing.home,
    right: spacing.home,
    backgroundColor: colors.white,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    boxShadow: tourCardShadow,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  stepLabel: {
    fontFamily: fontFamily.semiBold,
    fontSize: fontSize.caption,
    lineHeight: lineHeightFor(fontSize.caption),
    color: colors.primary,
  },
  skipButton: {
    minHeight: minTouchTarget,
    minWidth: minTouchTarget,
    alignItems: "flex-end",
    justifyContent: "center",
    marginVertical: -spacing.sm,
  },
  skipText: {
    fontFamily: fontFamily.medium,
    fontSize: fontSize.small,
    lineHeight: lineHeightFor(fontSize.small),
    color: colors.textMuted,
  },
  title: {
    marginTop: spacing.xs,
    fontFamily: fontFamily.semiBold,
    fontSize: fontSize.subheading,
    lineHeight: lineHeightFor(fontSize.subheading),
    color: colors.brandInk,
  },
  body: {
    marginTop: spacing.sm,
    fontFamily: fontFamily.regular,
    fontSize: fontSize.label,
    lineHeight: lineHeightFor(fontSize.label),
    color: colors.textBody,
  },
  footer: {
    marginTop: spacing.lg,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  dots: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: radii.pill,
  },
  dotActive: {
    width: 18,
    backgroundColor: colors.primary,
  },
  dotInactive: {
    backgroundColor: colors.border,
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  backButton: {
    minHeight: minTouchTarget,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.white,
  },
  backText: {
    fontFamily: fontFamily.semiBold,
    fontSize: fontSize.small,
    lineHeight: lineHeightFor(fontSize.small),
    color: colors.black,
  },
  nextButton: {
    minHeight: minTouchTarget,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.pill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primary,
  },
  nextText: {
    fontFamily: fontFamily.semiBold,
    fontSize: fontSize.small,
    lineHeight: lineHeightFor(fontSize.small),
    color: colors.white,
  },
  buttonPressed: {
    backgroundColor: colors.surface,
  },
  nextPressed: {
    opacity: 0.88,
  },
});
