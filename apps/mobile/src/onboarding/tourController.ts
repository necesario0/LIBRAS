export const ONBOARDING_KEY_PREFIX = "onboarding-completed:v1:";

export function onboardingKey(memberId: string): string {
  return `${ONBOARDING_KEY_PREFIX}${memberId}`;
}

/** Minimal AsyncStorage-compatible interface for per-Member onboarding persistence. */
export interface TourStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export type TourTargetId = "search-bar" | "book-results" | "tab-my-books" | "tab-digital-id";

export interface TourStep {
  id: TourTargetId;
  stepNumber: number;
  totalSteps: number;
  title: string;
  body: string;
  highlightShape: "pill" | "card";
  /**
   * Space in dp between the target's edge and the highlight's. The search bar and
   * the shelf are ringed from outside; a tab is ringed from inside, so its pill
   * stays within the floating tab bar instead of spilling over its edge.
   */
  targetPad: number;
}

const TOTAL_STEPS = 4;
/** A tab fills the 68 dp inside of the floating tab bar; 5 dp in keeps the ring's outer edge clear of the bar's. */
const TAB_TARGET_PAD = -5;

/**
 * Returns the 4 spotlight tour stops adapted for whether the Member can borrow
 * (a Loan Policy loan limit above 0).
 */
export function getTourSteps(canBorrow: boolean): readonly TourStep[] {
  return [
    {
      id: "search-bar",
      stepNumber: 1,
      totalSteps: TOTAL_STEPS,
      title: "Find Books fast",
      body: "Search the catalog by title, author, or Subject, and filter by what is available now.",
      highlightShape: "pill",
      targetPad: 6,
    },
    {
      id: "book-results",
      stepNumber: 2,
      totalSteps: TOTAL_STEPS,
      title: canBorrow ? "Borrow or place a Hold" : "Check Copies and save Books",
      body: canBorrow
        ? "Open any Book to see available Copies to borrow at the desk, or place a Hold when all Copies are out."
        : "Open any Book to check Copies for on-site reading, or tap Save to keep it on your private list.",
      highlightShape: "card",
      targetPad: 8,
    },
    {
      id: "tab-my-books",
      stepNumber: 3,
      totalSteps: TOTAL_STEPS,
      title: canBorrow ? "Track Loans, Holds, and Saved" : "Your Saved books",
      body: canBorrow
        ? "Check your active Loans, renew eligible Books, follow your Holds, and revisit Saved books here."
        : "Your Loan Policy has a loan limit of 0, so this tab keeps your Saved books ready for your next visit.",
      highlightShape: "pill",
      targetPad: TAB_TARGET_PAD,
    },
    {
      id: "tab-digital-id",
      stepNumber: 4,
      totalSteps: TOTAL_STEPS,
      title: "Show your Digital ID",
      body: canBorrow
        ? "Present this 1D code at the circulation desk so a Librarian can lend Copies to your account."
        : "Present this 1D code at the circulation desk when a Librarian verifies your Member account.",
      highlightShape: "pill",
      targetPad: TAB_TARGET_PAD,
    },
  ];
}

export interface TourSnapshot {
  readonly active: boolean;
  readonly stepIndex: number;
  readonly canBorrow: boolean;
  readonly steps: readonly TourStep[];
}

export interface TourController {
  get(): TourSnapshot;
  subscribe(listener: () => void): () => void;
  startForMember(memberId: string, defaultCanBorrow: boolean): Promise<void>;
  setCanBorrow(value: boolean): void;
  nextStep(): void;
  prevStep(): void;
  skipTour(): void;
  replayTour(): void;
  skipNextSignIn(): void;
  cancelSkipNextSignIn(): void;
  isCompleted(memberId: string): Promise<boolean>;
  markCompleted(memberId: string): Promise<void>;
  resetCompleted(memberId: string): Promise<void>;
  dispose(): void;
}

/**
 * Consolidates the 4-stop onboarding tour lifecycle, copy adaptation, per-Member
 * completion persistence, and one-shot E2E sign-in skip behind one pure store.
 * Zero React or React Native imports so every transition is testable in Node.
 */
export function createTourController(storage: TourStorage): TourController {
  let active = false;
  let stepIndex = 0;
  let canBorrow = true;
  let steps = getTourSteps(canBorrow);
  let activeMemberId: string | undefined;
  let pendingSkip = false;
  let epoch = 0;
  const completedInMemory = new Set<string>();
  const listeners = new Set<() => void>();

  function buildSnapshot(): TourSnapshot {
    return { active, stepIndex, canBorrow, steps };
  }

  let snapshot = buildSnapshot();

  function emit(): void {
    snapshot = buildSnapshot();
    for (const listener of [...listeners]) listener();
  }

  async function isCompleted(memberId: string): Promise<boolean> {
    try {
      const value = await storage.getItem(onboardingKey(memberId));
      return value === "true";
    } catch {
      return false;
    }
  }

  async function markCompleted(memberId: string): Promise<void> {
    completedInMemory.add(memberId);
    try {
      await storage.setItem(onboardingKey(memberId), "true");
    } catch {
      // Ignore storage write failures.
    }
  }

  async function resetCompleted(memberId: string): Promise<void> {
    completedInMemory.delete(memberId);
    try {
      await storage.removeItem(onboardingKey(memberId));
    } catch {
      // Ignore storage delete failures.
    }
  }

  function completeCurrentTour(): void {
    active = false;
    emit();
    if (activeMemberId !== undefined) void markCompleted(activeMemberId);
  }

  return {
    get: () => snapshot,

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    async startForMember(memberId, defaultCanBorrow) {
      const runEpoch = ++epoch;
      activeMemberId = memberId;
      active = false;
      stepIndex = 0;
      if (canBorrow !== defaultCanBorrow) {
        canBorrow = defaultCanBorrow;
        steps = getTourSteps(canBorrow);
      }
      emit();

      if (pendingSkip) {
        pendingSkip = false;
        completedInMemory.add(memberId);
        await markCompleted(memberId);
        return;
      }

      if (completedInMemory.has(memberId)) return;

      const completed = await isCompleted(memberId);
      if (runEpoch !== epoch) return;
      if (!completed) {
        stepIndex = 0;
        active = true;
        emit();
      } else {
        completedInMemory.add(memberId);
      }
    },

    setCanBorrow(value) {
      if (canBorrow === value) return;
      canBorrow = value;
      steps = getTourSteps(value);
      emit();
    },

    nextStep() {
      if (!active) return;
      if (stepIndex + 1 >= steps.length) {
        completeCurrentTour();
        return;
      }
      stepIndex += 1;
      emit();
    },

    prevStep() {
      if (!active) return;
      const next = Math.max(0, stepIndex - 1);
      if (next === stepIndex) return;
      stepIndex = next;
      emit();
    },

    skipTour() {
      if (!active) return;
      completeCurrentTour();
    },

    replayTour() {
      stepIndex = 0;
      active = true;
      emit();
    },

    skipNextSignIn() {
      pendingSkip = true;
    },

    cancelSkipNextSignIn() {
      pendingSkip = false;
    },

    isCompleted,
    markCompleted,
    resetCompleted,

    dispose() {
      epoch++;
      active = false;
      stepIndex = 0;
      activeMemberId = undefined;
      snapshot = buildSnapshot();
    },
  };
}
