import { useRouter } from "expo-router";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ComponentRef, ReactNode, RefObject } from "react";
import type { View } from "react-native";
import { useMember } from "../auth/AuthContext";
import { SpotlightTourOverlay } from "./SpotlightTourOverlay";
import { takeTourSkip } from "./tourSkip";
import { getTourSteps } from "./tourSteps";
import type { TourStep, TourTargetId } from "./tourSteps";
import { tourStore } from "./tourStorage";

type TargetRef = RefObject<ComponentRef<typeof View> | null>;

/**
 * What the screens under the tour need: register their targets, tell the tour
 * whether the Member can borrow, replay it. None of it changes from one step to
 * the next, so a step change never re-renders Home, the tab bar or the tabs.
 */
interface OnboardingTourControls {
  registerTarget: (id: TourTargetId, ref: TargetRef) => () => void;
  getTargetRef: (id: TourTargetId) => TargetRef | undefined;
  setCanBorrow: (value: boolean) => void;
  replayTour: () => void;
}

/** The tour itself, read only by the overlay. */
interface OnboardingTourState {
  active: boolean;
  stepIndex: number;
  steps: readonly TourStep[];
  nextStep: () => void;
  prevStep: () => void;
  skipTour: () => void;
}

const ControlsContext = createContext<OnboardingTourControls | undefined>(undefined);
const StateContext = createContext<OnboardingTourState | undefined>(undefined);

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
  const targetsRef = useRef(new Map<TourTargetId, TargetRef>());

  useEffect(() => {
    setCanBorrow(member.accountType !== "visitor" && member.accountType !== "alumni");
  }, [member.accountType]);

  useEffect(() => {
    let mounted = true;
    setActive(false);
    setStepIndex(0);
    if (takeTourSkip()) {
      // An end-to-end test signed in without asking for the tour (see tourSkip.ts).
      void tourStore.markCompleted(member.id);
      return undefined;
    }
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

  const registerTarget = useCallback((id: TourTargetId, ref: TargetRef) => {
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

  const replayTour = useCallback(() => {
    setStepIndex(0);
    setActive(true);
    router.navigate("/home");
  }, [router]);

  const controls = useMemo<OnboardingTourControls>(
    () => ({ registerTarget, getTargetRef, setCanBorrow, replayTour }),
    [registerTarget, getTargetRef, replayTour],
  );

  const state = useMemo<OnboardingTourState>(
    () => ({ active, stepIndex, steps, nextStep, prevStep, skipTour: completeTour }),
    [active, stepIndex, steps, nextStep, prevStep, completeTour],
  );

  return (
    <ControlsContext.Provider value={controls}>
      <StateContext.Provider value={state}>
        {children}
        <SpotlightTourOverlay />
      </StateContext.Provider>
    </ControlsContext.Provider>
  );
}

/** Register targets, set whether the Member can borrow, or replay the tour. Stable across steps. */
export function useOnboardingTourControls(): OnboardingTourControls {
  const value = useContext(ControlsContext);
  if (value === undefined) {
    throw new Error("useOnboardingTourControls must be used inside OnboardingTourProvider");
  }
  return value;
}

/** The current tour, its step and its Back / Next / Skip actions, with the target registry. */
export function useOnboardingTour(): OnboardingTourState & OnboardingTourControls {
  const controls = useOnboardingTourControls();
  const state = useContext(StateContext);
  if (state === undefined) {
    throw new Error("useOnboardingTour must be used inside OnboardingTourProvider");
  }
  return { ...state, ...controls };
}

/**
 * Returns a `View` ref registered as a spotlight tour target for `id`.
 * Attach it to the `View` whose edges the ring should follow (the visible
 * control, not a padded wrapper), with `collapsable={false}` so
 * `measureInWindow` works on Android.
 */
export function useOnboardingTourTarget(id: TourTargetId): TargetRef {
  const { registerTarget } = useOnboardingTourControls();
  const ref = useRef<ComponentRef<typeof View> | null>(null);
  useEffect(() => registerTarget(id, ref), [id, registerTarget]);
  return ref;
}
