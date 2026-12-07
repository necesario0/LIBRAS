import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeCoachmarkLayout, getTourSteps } from "../src/onboarding/tourSteps";
import { createTourStore, onboardingKey, type TourStorage } from "../src/onboarding/tourStore";

function memoryTourStorage(): { storage: TourStorage; entries: Map<string, string> } {
  const entries = new Map<string, string>();
  return {
    entries,
    storage: {
      getItem: async (key) => entries.get(key) ?? null,
      setItem: async (key, value) => {
        entries.set(key, value);
      },
      removeItem: async (key) => {
        entries.delete(key);
      },
    },
  };
}

describe("post-signup onboarding spotlight tour", () => {
  it("persists completion per Member using onboarding-completed:v1:<memberId>", async () => {
    const { storage, entries } = memoryTourStorage();
    const store = createTourStore(storage);

    assert.equal(await store.isCompleted("m1"), false);
    await store.markCompleted("m1");
    assert.equal(entries.get(onboardingKey("m1")), "true");
    assert.equal(await store.isCompleted("m1"), true);
    assert.equal(await store.isCompleted("m2"), false);

    await store.resetCompleted("m1");
    assert.equal(await store.isCompleted("m1"), false);
  });

  it("handles storage failures gracefully without throwing", async () => {
    const failing: TourStorage = {
      getItem: async () => {
        throw new Error("read failed");
      },
      setItem: async () => {
        throw new Error("write failed");
      },
      removeItem: async () => {
        throw new Error("delete failed");
      },
    };
    const store = createTourStore(failing);
    assert.equal(await store.isCompleted("m1"), false);
    await store.markCompleted("m1");
    await store.resetCompleted("m1");
  });

  it("returns 4 adapted stops for borrowing Members and Visitor/Alumni Members", () => {
    const borrowingSteps = getTourSteps(true);
    const visitorSteps = getTourSteps(false);

    assert.equal(borrowingSteps.length, 4);
    assert.equal(visitorSteps.length, 4);
    assert.deepEqual(
      borrowingSteps.map((s) => s.id),
      ["search-bar", "book-results", "tab-my-books", "tab-digital-id"],
    );
    assert.match(borrowingSteps[1]?.title ?? "", /Borrow or place a Hold/);
    assert.match(visitorSteps[1]?.title ?? "", /Check Copies and save Books/);
    assert.match(visitorSteps[2]?.body ?? "", /loan limit of 0/);

    const forbidden = /\b(patron|borrower|reservation|qr|bookmark|wishlist|category|genre)\b/i; // glossary-ok
    for (const step of [...borrowingSteps, ...visitorSteps]) {
      assert.equal(forbidden.test(step.title), false, `Forbidden term in title: ${step.title}`);
      assert.equal(forbidden.test(step.body), false, `Forbidden term in body: ${step.body}`);
      assert.equal(step.title.includes("\u2014"), false);
      assert.equal(step.body.includes("\u2014"), false);
    }
  });

  it("places coachmark card below top targets and above bottom tab targets without overlap", () => {
    const window = { width: 400, height: 840 };
    const insets = { top: 44, bottom: 24 };
    const cardHeight = 200;

    const searchTarget = { x: 18, y: 120, width: 364, height: 52 };
    const topLayout = computeCoachmarkLayout(searchTarget, window, cardHeight, insets);
    assert.equal(topLayout.placement, "below");
    assert.ok(topLayout.top >= searchTarget.y + searchTarget.height);

    const tabTarget = { x: 110, y: 740, width: 88, height: 64 };
    const bottomLayout = computeCoachmarkLayout(tabTarget, window, cardHeight, insets);
    assert.equal(bottomLayout.placement, "above");
    assert.ok(bottomLayout.top + cardHeight <= tabTarget.y);

    const centerLayout = computeCoachmarkLayout(null, window, cardHeight, insets);
    assert.equal(centerLayout.placement, "center");
  });
});
