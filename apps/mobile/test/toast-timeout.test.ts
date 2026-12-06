import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { TOAST_MS, TOAST_WITH_ACTION_MS, toastTimeout } from "../src/components/toastTimeout";

describe("toastTimeout", () => {
  it("keeps a message 2.5 s and one with an action 5 s", () => {
    assert.equal(toastTimeout({ hasAction: false, screenReader: false }), TOAST_MS);
    assert.equal(toastTimeout({ hasAction: true, screenReader: false }), TOAST_WITH_ACTION_MS);
    assert.equal(TOAST_MS, 2500);
    assert.equal(TOAST_WITH_ACTION_MS, 5000);
  });

  it("takes the caller's own duration", () => {
    assert.equal(toastTimeout({ hasAction: false, screenReader: false, durationMs: 4000 }), 4000);
  });

  it("keeps a toast with an action up while a screen reader is on, so its action can be reached", () => {
    assert.equal(toastTimeout({ hasAction: true, screenReader: true }), undefined);
    assert.equal(toastTimeout({ hasAction: true, screenReader: true, durationMs: 4000 }), undefined);
  });

  it("still times out a plain message with a screen reader on: it is read aloud and has nothing to press", () => {
    assert.equal(toastTimeout({ hasAction: false, screenReader: true }), TOAST_MS);
  });
});
