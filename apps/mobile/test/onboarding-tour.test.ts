import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createTourController, getTourSteps, onboardingKey, type TourStorage } from "../src/onboarding/tourController";
import { computeCoachmarkLayout } from "../src/onboarding/tourGeometry";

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
    const controller = createTourController(storage);

    assert.equal(await controller.isCompleted("m1"), false);
    await controller.markCompleted("m1");
    assert.equal(entries.get(onboardingKey("m1")), "true");
    assert.equal(await controller.isCompleted("m1"), true);
    assert.equal(await controller.isCompleted("m2"), false);

    await controller.resetCompleted("m1");
    assert.equal(await controller.isCompleted("m1"), false);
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
    const controller = createTourController(failing);
    assert.equal(await controller.isCompleted("m1"), false);
    await controller.markCompleted("m1");
    await controller.resetCompleted("m1");
  });

  it("drives the full tour lifecycle: auto-start, step navigation, completion, replay, and setCanBorrow", async () => {
    const { storage } = memoryTourStorage();
    const controller = createTourController(storage);

    await controller.startForMember("m1", true);
    assert.equal(controller.get().active, true);
    assert.equal(controller.get().stepIndex, 0);

    controller.prevStep();
    assert.equal(controller.get().stepIndex, 0);

    controller.nextStep();
    assert.equal(controller.get().stepIndex, 1);

    controller.setCanBorrow(false);
    assert.equal(controller.get().canBorrow, false);
    assert.match(controller.get().steps[1]?.title ?? "", /Check Copies and save Books/);

    controller.nextStep();
    controller.nextStep();
    controller.nextStep(); // finishes last step -> inactive + persisted
    assert.equal(controller.get().active, false);
    assert.equal(await controller.isCompleted("m1"), true);

    await controller.startForMember("m1", true);
    assert.equal(controller.get().active, false);

    controller.replayTour();
    assert.equal(controller.get().active, true);
    assert.equal(controller.get().stepIndex, 0);

    controller.skipTour();
    assert.equal(controller.get().active, false);
  });

  it("honors skipNextSignIn once and clears on cancelSkipNextSignIn", async () => {
    const { storage } = memoryTourStorage();
    const controller = createTourController(storage);

    controller.skipNextSignIn();
    controller.cancelSkipNextSignIn();
    await controller.startForMember("m-show", true);
    assert.equal(controller.get().active, true);

    controller.skipNextSignIn();
    await controller.startForMember("m-skip", true);
    assert.equal(controller.get().active, false);
    assert.equal(await controller.isCompleted("m-skip"), true);

    await controller.startForMember("m-next", true);
    assert.equal(controller.get().active, true);
  });

  it("ignores stale storage reads after dispose (StrictMode-safe)", async () => {
    let resolveRead!: (value: string | null) => void;
    const storage: TourStorage = {
      getItem: () => new Promise<string | null>((resolve) => (resolveRead = resolve)),
      setItem: async () => undefined,
      removeItem: async () => undefined,
    };
    const controller = createTourController(storage);

    const pending = controller.startForMember("m1", true);
    controller.dispose();
    resolveRead(null);
    await pending;
    assert.equal(controller.get().active, false);
  });

  it("keeps skipNextSignIn effective across StrictMode double startForMember and resets active on dispose", async () => {
    let resolveWrite!: () => void;
    const storage: TourStorage = {
      getItem: async () => null,
      setItem: () => new Promise<void>((resolve) => (resolveWrite = resolve)),
      removeItem: async () => undefined,
    };
    const controller = createTourController(storage);

    controller.skipNextSignIn();
    const first = controller.startForMember("m-strict", true);
    controller.dispose();
    await controller.startForMember("m-strict", true);
    assert.equal(controller.get().active, false);
    resolveWrite();
    await first;

    controller.replayTour();
    assert.equal(controller.get().active, true);
    controller.dispose();
    assert.equal(controller.get().active, false);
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
