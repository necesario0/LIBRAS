/** The part of React Native's `AccessibilityInfo` the store reads. */
export interface ReduceMotionSource {
  isReduceMotionEnabled: () => Promise<boolean>;
  addEventListener: (event: "reduceMotionChanged", handler: (on: boolean) => void) => { remove: () => void };
}

export interface ReduceMotionStore {
  /** True when the Member asked the system to reduce motion. False until the system answers. */
  get: () => boolean;
  /** Calls `listener` when the setting changes; returns the unsubscribe. Shaped for `useSyncExternalStore`. */
  subscribe: (listener: () => void) => () => void;
}

/**
 * Whether the system asks for reduced motion, shared by every component that
 * animates: one read and one `reduceMotionChanged` listener for the whole app,
 * held while at least one component subscribes. The last value is kept after
 * everyone leaves, so a component that mounts later starts from it.
 */
export function createReduceMotionStore(source: ReduceMotionSource): ReduceMotionStore {
  let reduced = false;
  const listeners = new Set<() => void>();
  let subscription: { remove: () => void } | undefined;
  // Bumped on every start and stop, so an answer that arrives too late is dropped.
  let generation = 0;

  const set = (next: boolean) => {
    if (next === reduced) return;
    reduced = next;
    listeners.forEach((listener) => listener());
  };

  const start = () => {
    generation += 1;
    const current = generation;
    let changed = false;
    subscription = source.addEventListener("reduceMotionChanged", (on) => {
      changed = true;
      set(on);
    });
    source.isReduceMotionEnabled().then(
      (on) => {
        // A change event is newer than the first read.
        if (current === generation && !changed) set(on);
      },
      () => {
        // Unreadable: keep full motion.
      },
    );
  };

  const stop = () => {
    generation += 1;
    subscription?.remove();
    subscription = undefined;
  };

  return {
    get: () => reduced,
    subscribe: (listener) => {
      listeners.add(listener);
      if (listeners.size === 1) start();
      return () => {
        if (!listeners.delete(listener)) return;
        if (listeners.size === 0) stop();
      };
    },
  };
}
