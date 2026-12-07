import { useCallback, useEffect, useRef, useState } from "react";
import type { ComponentRef } from "react";
import { BackHandler, Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, Mask, Rect } from "react-native-svg";
import { colors, fontFamily, fontSize, lineHeightFor, minTouchTarget, radii, spacing, tourCardShadow } from "../theme/tokens";
import { useOnboardingTour } from "./OnboardingTourContext";
import { computeCoachmarkLayout } from "./tourSteps";
import type { SpotlightRect } from "./tourSteps";

const TARGET_PAD = 6;
const RING_STROKE = 3;
const DEFAULT_CARD_HEIGHT = 210;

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

  const step = steps[stepIndex];

  const measureTarget = useCallback(() => {
    if (!active || step === undefined) return;
    const targetRef = getTargetRef(step.id);
    const targetNode = targetRef?.current;
    if (!targetNode) {
      setTargetRect(null);
      return;
    }

    const runMeasure = (retriesLeft: number) => {
      targetNode.measureInWindow((tx, ty, tw, th) => {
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

  if (!active || step === undefined) return null;

  const cutout =
    targetRect === null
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

  const isLast = stepIndex === steps.length - 1;

  return (
    <Modal visible={active} transparent statusBarTranslucent animationType="fade" onRequestClose={() => { handleBack(); }}>
      <View ref={rootRef} collapsable={false} style={styles.root} onLayout={measureTarget} testID="spotlight-tour-overlay">
        <Svg width={window.width} height={window.height} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Defs>
            <Mask id="spotlight-cutout-mask">
              <Rect x={0} y={0} width={window.width} height={window.height} fill={colors.white} />
              {cutout !== null ? (
                <Rect
                  x={cutout.x}
                  y={cutout.y}
                  width={cutout.width}
                  height={cutout.height}
                  rx={cutout.radius}
                  ry={cutout.radius}
                  fill={colors.black}
                />
              ) : null}
            </Mask>
          </Defs>
          <Rect x={0} y={0} width={window.width} height={window.height} fill={colors.tourScrim} mask="url(#spotlight-cutout-mask)" />
          {cutout !== null ? (
            <Rect
              x={cutout.x}
              y={cutout.y}
              width={cutout.width}
              height={cutout.height}
              rx={cutout.radius}
              ry={cutout.radius}
              fill="none"
              stroke={colors.accent}
              strokeWidth={RING_STROKE}
            />
          ) : null}
        </Svg>

        <View
          style={[styles.card, { top: layout.top }]}
          onLayout={(event) => {
            const h = event.nativeEvent.layout.height;
            if (h > 0 && Math.abs(h - cardHeight) > 2) setCardHeight(h);
          }}
          testID="tour-card"
        >
          <View style={styles.topRow}>
            <Text style={styles.stepLabel} testID="tour-step-label">
              {`Step ${step.stepNumber} of ${step.totalSteps}`}
            </Text>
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

          <Text style={styles.title} accessibilityRole="header" testID="tour-title">
            {step.title}
          </Text>
          <Text style={styles.body} testID="tour-body">
            {step.body}
          </Text>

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
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  card: {
    position: "absolute",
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
