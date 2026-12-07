import { useRouter } from "expo-router";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ComponentRef, ReactNode, RefObject } from "react";
import type { View } from "react-native";
import { useMember } from "../auth/AuthContext";
import { SpotlightTourOverlay } from "./SpotlightTourOverlay";
import { getTourSteps } from "./tourSteps";
import type { TourStep, TourTargetId } from "./tourSteps";
import { tourStore } from "./tourStorage";

interface OnboardingTourValue {
  active: boolean;
  stepIndex: number;
  steps: readonly TourStep[];
  registerTarget: (id: TourTargetId, ref: RefObject<ComponentRef<typeof View> | null>) => () => void;
  getTargetRef: (id: TourTargetId) => RefObject<ComponentRef<typeof View> | null> | undefined;
  setCanBorrow: (value: boolean) => void;
  nextStep: () => void;
  prevStep: () => void;
  skipTour: () => void;
  replayTour: () => void;
}

const OnboardingTourContext = createContext<OnboardingTourValue | undefined>(undefined);

/**
 * Manages the 4-stop post-signup spotlight tour per Member (`onboarding-completed:v1:<memberId>`),
 * adapts copy for Account Types with a loan limit of 0 (Visitor/Alumni), and renders
 * `SpotlightTourOverlay` above the signed-in stack.
 */
export function OnboardingTourProvider({ children }: { children: ReactNode }) {
  const member = useMember();
  const router = useRouter();
  const defaultCanBorrow = member.accountType !== "visitor" && member.accountType !== "alumni";
  const [canBorrow, setCanBorrow] = useState<boolean>(defaultCanBorrow);
  const [active, setActive] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const targetsRef = useRef(new Map<TourTargetId, RefObject<ComponentRef<typeof View> | null>>());

  useEffect(() => {
    setCanBorrow(member.accountType !== "visitor" && member.accountType !== "alumni");
  }, [member.accountType]);

  useEffect(() => {
    let mounted = true;
    setActive(false);
    setStepIndex(0);
    void tourStore.isCompleted(member.id).then((completed) => {
      if (mounted && !completed) {
        setStepIndex(0);
        setActive(true);
      }
    });
    return () => {
      mounted = false;
    };
  }, [member.id]);

  const steps = useMemo(() => getTourSteps(canBorrow), [canBorrow]);

  const registerTarget = useCallback((id: TourTargetId, ref: RefObject<ComponentRef<typeof View> | null>) => {
    targetsRef.current.set(id, ref);
    return () => {
      if (targetsRef.current.get(id) === ref) {
        targetsRef.current.delete(id);
      }
    };
  }, []);

  const getTargetRef = useCallback((id: TourTargetId) => targetsRef.current.get(id), []);

  const completeTour = useCallback(() => {
    setActive(false);
    void tourStore.markCompleted(member.id);
  }, [member.id]);

  const nextStep = useCallback(() => {
    if (stepIndex + 1 >= steps.length) {
      completeTour();
      return;
    }
    setStepIndex((prev) => prev + 1);
  }, [stepIndex, steps.length, completeTour]);

  const prevStep = useCallback(() => {
    setStepIndex((prev) => Math.max(0, prev - 1));
  }, []);

  const skipTour = useCallback(() => {
    completeTour();
  }, [completeTour]);

  const replayTour = useCallback(() => {
    setStepIndex(0);
    setActive(true);
    router.navigate("/home");
  }, [router]);

  const value = useMemo<OnboardingTourValue>(
    () => ({
      active,
      stepIndex,
      steps,
      registerTarget,
      getTargetRef,
      setCanBorrow,
      nextStep,
      prevStep,
      skipTour,
      replayTour,
    }),
    [active, stepIndex, steps, registerTarget, getTargetRef, nextStep, prevStep, skipTour, replayTour],
  );

  return (
    <OnboardingTourContext.Provider value={value}>
      {children}
      <SpotlightTourOverlay />
    </OnboardingTourContext.Provider>
  );
}

/** Access the post-signup spotlight tour controls. */
export function useOnboardingTour(): OnboardingTourValue {
  const value = useContext(OnboardingTourContext);
  if (value === undefined) {
    throw new Error("useOnboardingTour must be used inside OnboardingTourProvider");
  }
  return value;
}

/**
 * Returns a `View` ref registered as a spotlight tour target for `id`.
 * Attach to a `View` with `collapsable={false}` so `measureInWindow` works on Android.
 */
export function useOnboardingTourTarget(id: TourTargetId): RefObject<ComponentRef<typeof View> | null> {
  const { registerTarget } = useOnboardingTour();
  const ref = useRef<ComponentRef<typeof View> | null>(null);
  useEffect(() => registerTarget(id, ref), [id, registerTarget]);
  return ref;
}
