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

export interface TourStore {
  isCompleted(memberId: string): Promise<boolean>;
  markCompleted(memberId: string): Promise<void>;
  resetCompleted(memberId: string): Promise<void>;
}

/**
 * Persists post-signup spotlight tour completion per Member (`onboarding-completed:v1:<memberId>`).
 * Storage errors are swallowed so a transient storage failure never blocks the Member.
 */
export function createTourStore(storage: TourStorage): TourStore {
  return {
    async isCompleted(memberId: string): Promise<boolean> {
      try {
        const value = await storage.getItem(onboardingKey(memberId));
        return value === "true";
      } catch {
        return false;
      }
    },
    async markCompleted(memberId: string): Promise<void> {
      try {
        await storage.setItem(onboardingKey(memberId), "true");
      } catch {
        // Ignore storage write failures.
      }
    },
    async resetCompleted(memberId: string): Promise<void> {
      try {
        await storage.removeItem(onboardingKey(memberId));
      } catch {
        // Ignore storage delete failures.
      }
    },
  };
}
