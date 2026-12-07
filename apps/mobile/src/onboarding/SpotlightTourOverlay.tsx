import { useCallback, useEffect, useRef, useState } from "react";
import type { ComponentRef } from "react";
import { AccessibilityInfo, Animated, BackHandler, Easing, Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, Mask, Rect } from "react-native-svg";
import { colors, fontFamily, fontSize, lineHeightFor, minTouchTarget, radii, spacing, tourCardShadow } from "../theme/tokens";
import { useOnboardingTour } from "./OnboardingTourContext";
import { computeCoachmarkLayout } from "./tourSteps";
import type { SpotlightRect } from "./tourSteps";

const TARGET_PAD = 6;
const RING_STROKE = 3;
const DEFAULT_CARD_HEIGHT = 210;

const EASE_STANDARD = Easing.bezier(0.2, 0, 0, 1);
const SPOTLIGHT_DURATION_MS = 280;
const CARD_MOVE_DURATION_MS = 260;
const ENTRANCE_DURATION_MS = 220;
const EXIT_DURATION_MS = 140;
const COPY_OUT_DURATION_MS = 120;
const COPY_IN_DURATION_MS = 160;
const REDUCED_FADE_DURATION_MS = 120;
const COPY_SLIDE_PX = 6;

const AnimatedRect = Animated.createAnimatedComponent(Rect);

/**
 * Full-screen Soft Navy Dim (`rgba(17, 28, 78, 0.44)`) spotlight overlay with
 * an SVG mask cutout that leaves the highlighted target completely undimmed,
 * a Heron Gold (`#FCBF49`) highlight ring, and a Paper White (`#FFFFFF`)
 * coachmark card with Back / Next / Done / Skip and Android Back support.
 */
export function SpotlightTourOverlay() {
  const { active, stepIndex, steps, getTargetRef, nextStep, prevStep, skipTour } = useOnboardingTour();
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const rootRef = useRef<ComponentRef<typeof View> | null>(null);
  const [targetRect, setTargetRect] = useState<SpotlightRect | null>(null);
  const [cardHeight, setCardHeight] = useState(DEFAULT_CARD_HEIGHT);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [mounted, setMounted] = useState(active);
  const [displayedStepIndex, setDisplayedStepIndex] = useState(stepIndex);

  const overlayOpacity = useRef(new Animated.Value(0)).current;
  const cardScale = useRef(new Animated.Value(0.97)).current;

  const spotX = useRef(new Animated.Value(0)).current;
  const spotY = useRef(new Animated.Value(0)).current;
  const spotW = useRef(new Animated.Value(0)).current;
  const spotH = useRef(new Animated.Value(0)).current;
  const spotR = useRef(new Animated.Value(0)).current;
  const hasSpotlightRef = useRef(false);

  const cardTranslateY = useRef(new Animated.Value(0)).current;
  const hasCardPosRef = useRef(false);

  const copyOpacity = useRef(new Animated.Value(1)).current;
  const copyTranslateX = useRef(new Animated.Value(0)).current;
  const prevStepIndexRef = useRef(stepIndex);
  const copyTransitionIdRef = useRef(0);

  const overlayAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const spotlightAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const cardPosAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const copyAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const measureIdRef = useRef(0);

  const step = steps[stepIndex];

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

  const measureTarget = useCallback(() => {
    if (!active || step === undefined) return;
    const targetRef = getTargetRef(step.id);
    const targetNode = targetRef?.current;
    if (!targetNode) {
      setTargetRect(null);
      return;
    }

    const measureId = ++measureIdRef.current;

    const runMeasure = (retriesLeft: number) => {
      if (measureId !== measureIdRef.current) return;
      targetNode.measureInWindow((tx, ty, tw, th) => {
        if (measureId !== measureIdRef.current) return;
        if ((tw === 0 || th === 0) && retriesLeft > 0) {
          requestAnimationFrame(() => runMeasure(retriesLeft - 1));
          return;
        }
        if (tw === 0 || th === 0) {
          setTargetRect(null);
          return;
        }
        const rootNode = rootRef.current;
        if (!rootNode) {
          setTargetRect({ x: tx, y: ty, width: tw, height: th });
          return;
        }
        rootNode.measureInWindow((rx, ry) => {
          if (measureId !== measureIdRef.current) return;
          setTargetRect({
            x: tx - rx,
            y: ty - ry,
            width: tw,
            height: th,
          });
        });
      });
    };

    runMeasure(4);
  }, [active, step, getTargetRef]);

  useEffect(() => {
    if (!active) {
      setTargetRect(null);
      return;
    }
    const frame = requestAnimationFrame(measureTarget);
    return () => cancelAnimationFrame(frame);
  }, [active, stepIndex, window.width, window.height, measureTarget]);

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
      hasSpotlightRef.current = false;
      hasCardPosRef.current = false;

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
  }, [active, mounted, reduceMotion, stepIndex, overlayOpacity, cardScale, copyOpacity, copyTranslateX]);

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

  const cutout =
    targetRect === null || step === undefined
      ? null
      : {
          x: Math.max(0, targetRect.x - TARGET_PAD),
          y: Math.max(0, targetRect.y - TARGET_PAD),
          width: targetRect.width + TARGET_PAD * 2,
          height: targetRect.height + TARGET_PAD * 2,
          radius: step.highlightShape === "pill" ? Math.round((targetRect.height + TARGET_PAD * 2) / 2) : radii.tourHighlight,
        };

  const layout = computeCoachmarkLayout(
    cutout === null ? null : { x: cutout.x, y: cutout.y, width: cutout.width, height: cutout.height },
    window,
    cardHeight,
    { top: insets.top, bottom: insets.bottom },
  );

  useEffect(() => {
    if (!active || cutout === null) return;
    spotlightAnimRef.current?.stop();

    if (!hasSpotlightRef.current || reduceMotion) {
      spotX.setValue(cutout.x);
      spotY.setValue(cutout.y);
      spotW.setValue(cutout.width);
      spotH.setValue(cutout.height);
      spotR.setValue(cutout.radius);
      hasSpotlightRef.current = true;
      return;
    }

    const anim = Animated.parallel([
      Animated.timing(spotX, {
        toValue: cutout.x,
        duration: SPOTLIGHT_DURATION_MS,
        easing: EASE_STANDARD,
        useNativeDriver: false,
      }),
      Animated.timing(spotY, {
        toValue: cutout.y,
        duration: SPOTLIGHT_DURATION_MS,
        easing: EASE_STANDARD,
        useNativeDriver: false,
      }),
      Animated.timing(spotW, {
        toValue: cutout.width,
        duration: SPOTLIGHT_DURATION_MS,
        easing: EASE_STANDARD,
        useNativeDriver: false,
      }),
      Animated.timing(spotH, {
        toValue: cutout.height,
        duration: SPOTLIGHT_DURATION_MS,
        easing: EASE_STANDARD,
        useNativeDriver: false,
      }),
      Animated.timing(spotR, {
        toValue: cutout.radius,
        duration: SPOTLIGHT_DURATION_MS,
        easing: EASE_STANDARD,
        useNativeDriver: false,
      }),
    ]);
    spotlightAnimRef.current = anim;
    anim.start();
  }, [active, cutout?.x, cutout?.y, cutout?.width, cutout?.height, cutout?.radius, reduceMotion, spotX, spotY, spotW, spotH, spotR]);

  useEffect(() => {
    if (!active) return;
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
  }, [active, layout.top, reduceMotion, cardTranslateY]);

  const displayStep = steps[displayedStepIndex] ?? step ?? steps[0];

  if (!mounted || displayStep === undefined) return null;

  const isLast = stepIndex === steps.length - 1;

  return (
    <Modal visible={mounted} transparent statusBarTranslucent animationType="none" onRequestClose={() => { handleBack(); }}>
      <Animated.View
        ref={rootRef}
        collapsable={false}
        style={[styles.root, { opacity: overlayOpacity }]}
        onLayout={measureTarget}
        testID="spotlight-tour-overlay"
      >
        <Svg width={window.width} height={window.height} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Defs>
            <Mask id="spotlight-cutout-mask">
              <Rect x={0} y={0} width={window.width} height={window.height} fill={colors.white} />
              {cutout !== null ? (
                <AnimatedRect
                  x={spotX}
                  y={spotY}
                  width={spotW}
                  height={spotH}
                  rx={spotR}
                  ry={spotR}
                  fill={colors.black}
                />
              ) : null}
            </Mask>
          </Defs>
          <Rect x={0} y={0} width={window.width} height={window.height} fill={colors.tourScrim} mask="url(#spotlight-cutout-mask)" />
          {cutout !== null ? (
            <AnimatedRect
              x={spotX}
              y={spotY}
              width={spotW}
              height={spotH}
              rx={spotR}
              ry={spotR}
              fill="none"
              stroke={colors.accent}
              strokeWidth={RING_STROKE}
            />
          ) : null}
        </Svg>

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

const styles = StyleSheet.create({
  root: {
    flex: 1,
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
