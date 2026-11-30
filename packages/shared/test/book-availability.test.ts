import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { bookAvailabilityLabel, bookQueueLabel } from "../src/index.ts";

describe("the availability tag of the Book page", () => {
  it("counts the Copies on the shelf out of all of them", () => {
    assert.equal(bookAvailabilityLabel({ availableCopies: 2, totalCopies: 3 }), "2 of 3 available");
    assert.equal(bookAvailabilityLabel({ availableCopies: 1, totalCopies: 1 }), "1 of 1 available");
  });

  it("says none is available when every Copy is out or set aside", () => {
    assert.equal(bookAvailabilityLabel({ availableCopies: 0, totalCopies: 4 }), "None available");
  });

  it("says the library has no Copy of a Book without any", () => {
    assert.equal(bookAvailabilityLabel({ availableCopies: 0, totalCopies: 0 }), "No copies");
  });
});

describe("the queue line of a Book with no Copy on the shelf", () => {
  const queue = (change: Partial<Parameters<typeof bookQueueLabel>[0]>) => ({
    availableCopies: 0,
    totalCopies: 3,
    waitingHoldCount: 2,
    earliestDueAt: null,
    hasOverdueLoan: false,
    ...change,
  });

  it("counts who waits and gives the library day the next Copy is due", () => {
    // Dec 3, 7:00 PM in Manila.
    assert.equal(bookQueueLabel(queue({ earliestDueAt: "2026-12-03T11:00:00.000Z" })), "2 waiting - next copy due Dec 3");
    assert.equal(bookQueueLabel(queue({ waitingHoldCount: 1, earliestDueAt: "2026-12-03T11:00:00.000Z" })), "1 waiting - next copy due Dec 3");
  });

  it("uses the library's calendar: 11 PM in UTC is already the next day in Manila", () => {
    assert.equal(bookQueueLabel(queue({ earliestDueAt: "2026-12-02T23:00:00.000Z" })), "2 waiting - next copy due Dec 3");
  });

  it("says a Copy is overdue instead of a date when one is past due", () => {
    assert.equal(bookQueueLabel(queue({ hasOverdueLoan: true, earliestDueAt: "2026-12-03T11:00:00.000Z" })), "2 waiting - copy overdue");
    assert.equal(bookQueueLabel(queue({ hasOverdueLoan: true })), "2 waiting - copy overdue");
  });

  it("gives the waiting count only when no Copy is out (they are set aside on the hold shelf)", () => {
    assert.equal(bookQueueLabel(queue({})), "2 waiting");
  });

  it("says no one waits yet", () => {
    assert.equal(bookQueueLabel(queue({ waitingHoldCount: 0, earliestDueAt: "2026-12-03T11:00:00.000Z" })), "No one waiting - next copy due Dec 3");
    assert.equal(bookQueueLabel(queue({ waitingHoldCount: 0 })), "No one waiting");
  });

  it("is not shown while a Copy is on the shelf, or for a Book the library has no Copy of", () => {
    assert.equal(bookQueueLabel(queue({ availableCopies: 1 })), null);
    assert.equal(bookQueueLabel(queue({ totalCopies: 0 })), null);
  });
});
