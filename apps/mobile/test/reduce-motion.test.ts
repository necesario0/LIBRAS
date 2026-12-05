import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createReduceMotionStore } from "../src/hooks/reduceMotionStore";

/** A stand-in for React Native's `AccessibilityInfo`: the test settles the first read and fires changes. */
function system() {
  const reads: { resolve: (on: boolean) => void; reject: (error: unknown) => void }[] = [];
  const handlers = new Set<(on: boolean) => void>();
  return {
    source: {
      isReduceMotionEnabled: () => new Promise<boolean>((resolve, reject) => reads.push({ resolve, reject })),
      addEventListener: (_event: "reduceMotionChanged", handler: (on: boolean) => void) => {
        handlers.add(handler);
        return { remove: () => handlers.delete(handler) };
      },
    },
    answer: (index: number, on: boolean) => reads[index]?.resolve(on),
    fail: (index: number) => reads[index]?.reject(new Error("unavailable")),
    change: (on: boolean) => handlers.forEach((handler) => handler(on)),
    reads: () => reads.length,
    listeners: () => handlers.size,
  };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

describe("whether the Member asked the system to reduce motion", () => {
  it("assumes full motion until the system answers", () => {
    const store = createReduceMotionStore(system().source);
    assert.equal(store.get(), false);
  });

  it("takes the system's answer and tells every subscriber", async () => {
    const os = system();
    const store = createReduceMotionStore(os.source);
    const seen: boolean[] = [];
    store.subscribe(() => seen.push(store.get()));

    os.answer(0, true);
    await settle();

    assert.equal(store.get(), true);
    assert.deepEqual(seen, [true]);
  });

  it("follows the setting when the Member changes it while the app is open", async () => {
    const os = system();
    const store = createReduceMotionStore(os.source);
    store.subscribe(() => {});
    os.answer(0, false);
    await settle();

    os.change(true);
    assert.equal(store.get(), true);
    os.change(false);
    assert.equal(store.get(), false);
  });

  it("keeps a change that arrives before the first read answers", async () => {
    const os = system();
    const store = createReduceMotionStore(os.source);
    store.subscribe(() => {});

    os.change(true);
    os.answer(0, false);
    await settle();

    assert.equal(store.get(), true);
  });

  it("stays at full motion when the system cannot be read", async () => {
    const os = system();
    const store = createReduceMotionStore(os.source);
    store.subscribe(() => {});

    os.fail(0);
    await settle();

    assert.equal(store.get(), false);
  });

  it("reads the system once however many components ask", () => {
    const os = system();
    const store = createReduceMotionStore(os.source);
    store.subscribe(() => {});
    store.subscribe(() => {});

    assert.equal(os.reads(), 1);
    assert.equal(os.listeners(), 1);
  });

  it("stops listening when the last component unsubscribes", () => {
    const os = system();
    const store = createReduceMotionStore(os.source);
    const first = store.subscribe(() => {});
    const second = store.subscribe(() => {});

    first();
    assert.equal(os.listeners(), 1);
    second();
    assert.equal(os.listeners(), 0);
  });

  it("does not tell a component that has unsubscribed", async () => {
    const os = system();
    const store = createReduceMotionStore(os.source);
    const seen: boolean[] = [];
    const unsubscribe = store.subscribe(() => seen.push(store.get()));
    unsubscribe();

    os.answer(0, true);
    await settle();

    assert.deepEqual(seen, []);
  });

  it("reads the system again when a component subscribes after everyone had left", async () => {
    const os = system();
    const store = createReduceMotionStore(os.source);
    store.subscribe(() => {})();

    store.subscribe(() => {});
    os.answer(1, true);
    await settle();

    assert.equal(os.reads(), 2);
    assert.equal(store.get(), true);
  });
});
