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
  // Dec 1, 10:00 AM in Manila: before every due date below.
  const NOW = new Date("2026-12-01T02:00:00.000Z");
  const label = (book: Parameters<typeof bookQueueLabel>[0], now = NOW) => bookQueueLabel(book, now);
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
    assert.equal(label(queue({ earliestDueAt: "2026-12-03T11:00:00.000Z" })), "2 waiting - next copy due Dec 3");
    assert.equal(label(queue({ waitingHoldCount: 1, earliestDueAt: "2026-12-03T11:00:00.000Z" })), "1 waiting - next copy due Dec 3");
  });

  it("uses the library's calendar: 11 PM in UTC is already the next day in Manila", () => {
    assert.equal(label(queue({ earliestDueAt: "2026-12-02T23:00:00.000Z" })), "2 waiting - next copy due Dec 3");
  });

  it("says a Copy is overdue instead of a date when one is past due", () => {
    assert.equal(label(queue({ hasOverdueLoan: true, earliestDueAt: "2026-12-03T11:00:00.000Z" })), "2 waiting - copy overdue");
    assert.equal(label(queue({ hasOverdueLoan: true })), "2 waiting - copy overdue");
  });

  it("never gives a date in the past: a due date the clock has passed reads as an overdue Copy", () => {
    // A page kept offline or left open: the API said Dec 3, 7:00 PM, and it is now Dec 4 in Manila.
    const dueDec3 = queue({ earliestDueAt: "2026-12-03T11:00:00.000Z" });
    assert.equal(label(dueDec3, new Date("2026-12-04T01:00:00.000Z")), "2 waiting - copy overdue");
    assert.equal(label(queue({ waitingHoldCount: 0, earliestDueAt: "2026-12-03T11:00:00.000Z" }), new Date("2026-12-03T11:00:01.000Z")), "No one waiting - copy overdue");
    // Still due later the same day: the date stands.
    assert.equal(label(dueDec3, new Date("2026-12-03T10:59:59.000Z")), "2 waiting - next copy due Dec 3");
  });

  it("gives the waiting count only when no Copy is out (they are set aside on the hold shelf)", () => {
    assert.equal(label(queue({})), "2 waiting");
  });

  it("says no one waits yet", () => {
    assert.equal(label(queue({ waitingHoldCount: 0, earliestDueAt: "2026-12-03T11:00:00.000Z" })), "No one waiting - next copy due Dec 3");
    assert.equal(label(queue({ waitingHoldCount: 0 })), "No one waiting");
  });

  it("is not shown while a Copy is on the shelf, or for a Book the library has no Copy of", () => {
    assert.equal(label(queue({ availableCopies: 1 })), null);
    assert.equal(label(queue({ totalCopies: 0 })), null);
  });
});
