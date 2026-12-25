import AsyncStorage from "@react-native-async-storage/async-storage";
import { useRouter } from "expo-router";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import type { ComponentRef, ReactNode, RefObject } from "react";
import type { View } from "react-native";
import { useMember } from "../auth/AuthContext";
import { useCirculation } from "../circulation/CirculationContext";
import { SpotlightTourOverlay } from "./SpotlightTourOverlay";
import { createTourController } from "./tourController";
import type { TourSnapshot, TourTargetId } from "./tourController";

type TargetRef = RefObject<ComponentRef<typeof View> | null>;

/** The single app-wide onboarding tour controller backed by AsyncStorage. */
export const onboardingTour = createTourController({
  getItem: (key) => AsyncStorage.getItem(key),
  setItem: (key, value) => AsyncStorage.setItem(key, value),
  removeItem: (key) => AsyncStorage.removeItem(key),
});

/**
 * Stable controls for screens under the tour: register targets or replay it.
 * Never changes across steps, so step changes never re-render Home or the tabs.
 */
interface OnboardingTourControls {
  registerTarget: (id: TourTargetId, ref: TargetRef) => () => void;
  getTargetRef: (id: TourTargetId) => TargetRef | undefined;
  replayTour: () => void;
}

interface OnboardingTourState extends TourSnapshot {
  nextStep: () => void;
  prevStep: () => void;
  skipTour: () => void;
}

const ControlsContext = createContext<OnboardingTourControls | undefined>(undefined);

/**
 * Manages the 4-stop post-signup spotlight tour per Member using
 * `onboardingTour` and `useCirculation(["loans"])` for the real Loan Policy.
 */
export function OnboardingTourProvider({ children }: { children: ReactNode }) {
  const member = useMember();
  const router = useRouter();
  const { canBorrow } = useCirculation(["loans"]);
  const targetsRef = useRef(new Map<TourTargetId, TargetRef>());
  const fallbackCanBorrow = member.accountType !== "visitor" && member.accountType !== "alumni";

  useEffect(() => {
    void onboardingTour.startForMember(member.id, fallbackCanBorrow);
    return () => {
      onboardingTour.dispose();
    };
  }, [member.id]);

  useEffect(() => {
    onboardingTour.setCanBorrow(canBorrow ?? fallbackCanBorrow);
  }, [canBorrow, fallbackCanBorrow]);

  const registerTarget = useCallback((id: TourTargetId, ref: TargetRef) => {
    targetsRef.current.set(id, ref);
    return () => {
      if (targetsRef.current.get(id) === ref) {
        targetsRef.current.delete(id);
      }
    };
  }, []);

  const getTargetRef = useCallback((id: TourTargetId) => targetsRef.current.get(id), []);

  const replayTour = useCallback(() => {
    onboardingTour.replayTour();
    router.navigate("/home");
  }, [router]);

  const controls = useMemo<OnboardingTourControls>(
    () => ({ registerTarget, getTargetRef, replayTour }),
    [registerTarget, getTargetRef, replayTour],
  );

  return (
    <ControlsContext.Provider value={controls}>
      {children}
      <SpotlightTourOverlay />
    </ControlsContext.Provider>
  );
}

/** Register targets or replay the tour. Stable across steps. */
export function useOnboardingTourControls(): OnboardingTourControls {
  const value = useContext(ControlsContext);
  if (value === undefined) {
    throw new Error("useOnboardingTourControls must be used inside OnboardingTourProvider");
  }
  return value;
}

/** The current tour state and Back / Next / Skip actions, with the target registry. */
export function useOnboardingTour(): OnboardingTourState & OnboardingTourControls {
  const controls = useOnboardingTourControls();
  const snapshot = useSyncExternalStore(onboardingTour.subscribe, onboardingTour.get, onboardingTour.get);
  return useMemo(
    () => ({
      ...snapshot,
      nextStep: onboardingTour.nextStep,
      prevStep: onboardingTour.prevStep,
      skipTour: onboardingTour.skipTour,
      ...controls,
    }),
    [snapshot, controls],
  );
}

/**
 * Returns a `View` ref registered as a spotlight tour target for `id`.
 */
export function useOnboardingTourTarget(id: TourTargetId): TargetRef {
  const { registerTarget } = useOnboardingTourControls();
  const ref = useRef<ComponentRef<typeof View> | null>(null);
  useEffect(() => registerTarget(id, ref), [id, registerTarget]);
  return ref;
}
