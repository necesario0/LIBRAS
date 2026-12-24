import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Hold, HoldStatus, Loan } from "@libras/shared";
import { circulationStrips } from "../src/my-books/myBooksRules";

// Wednesday 18 Nov 2026, 10:00 in Manila.
const NOW = new Date("2026-11-18T02:00:00.000Z");

/** The end of a library day in Manila, as the API writes a take-home due date. */
const endOfLibraryDay = (day: string) => new Date(`${day}T23:59:59.999+08:00`).toISOString();

function loan(dueAt: string, fields: { overdue?: boolean; returned?: boolean } = {}): Loan {
  return {
    id: crypto.randomUUID(),
    bookId: crypto.randomUUID(),
    bookTitle: "Operating System Concepts",
    bookAuthors: ["Silberschatz, Abraham"],
    lcCallNumber: null,
    accessionNumber: "TX0001",
    checkedOutAt: "2026-11-11T02:00:00.000Z",
    dueAt,
    returnedAt: fields.returned === true ? "2026-11-17T02:00:00.000Z" : null,
    overdue: fields.overdue ?? false,
    renewalCount: 0,
    renewal: null,
    fine: null,
  };
}

function hold(status: HoldStatus, pickupEndsAt: string | null = null): Hold {
  return {
    id: crypto.randomUUID(),
    bookId: crypto.randomUUID(),
    bookTitle: "Introduction to Algorithms",
    bookAuthors: ["Cormen, Thomas H."],
    lcCallNumber: null,
    status,
    placedAt: "2026-11-15T02:00:00.000Z",
    pickupEndsAt,
    queuePosition: status === "waiting" ? 1 : null,
  };
}

describe("the circulation strips on Home", () => {
  it("are none with nothing ready and nothing due soon", () => {
    const loans = [loan(endOfLibraryDay("2026-11-25")), loan(endOfLibraryDay("2026-11-18"), { returned: true })];
    assert.deepEqual(circulationStrips({ loans, holds: [hold("waiting"), hold("expired")], now: NOW }), []);
  });

  it("name a ready Hold and the weekday and time its Pickup Window ends, leading to Holds", () => {
    // Thursday 19 Nov, 5:00 PM in Manila.
    const strips = circulationStrips({ loans: [], holds: [hold("ready", "2026-11-19T09:00:00.000Z")], now: NOW });
    assert.deepEqual(strips, [{ segment: "holds", text: "1 hold ready for pickup - by Thu 5:00 PM" }]);
  });

  it("count every ready Hold and give the earliest end of a Pickup Window", () => {
    const holds = [hold("ready", "2026-11-21T03:00:00.000Z"), hold("waiting"), hold("ready", "2026-11-20T09:00:00.000Z")];
    assert.deepEqual(circulationStrips({ loans: [], holds, now: NOW }), [{ segment: "holds", text: "2 holds ready for pickup - by Fri 5:00 PM" }]);
  });

  it("say today when the Pickup Window ends later today", () => {
    const strips = circulationStrips({ loans: [], holds: [hold("ready", "2026-11-18T09:00:00.000Z")], now: NOW });
    assert.deepEqual(strips, [{ segment: "holds", text: "1 hold ready for pickup - by 5:00 PM today" }]);
  });

  it("name a take-home Loan due tomorrow by the library's calendar, leading to Loans", () => {
    const strips = circulationStrips({ loans: [loan(endOfLibraryDay("2026-11-19"))], holds: [], now: NOW });
    assert.deepEqual(strips, [{ segment: "loans", text: "1 book due tomorrow" }]);
  });

  it("name a take-home Loan due today", () => {
    const strips = circulationStrips({ loans: [loan(endOfLibraryDay("2026-11-18")), loan(endOfLibraryDay("2026-11-18"))], holds: [], now: NOW });
    assert.deepEqual(strips, [{ segment: "loans", text: "2 books due today" }]);
  });

  it("give the closing time of a same-day in-library Loan", () => {
    const strips = circulationStrips({ loans: [loan("2026-11-18T11:00:00.000Z")], holds: [], now: NOW });
    assert.deepEqual(strips, [{ segment: "loans", text: "1 book due today by 7:00 PM" }]);
  });

  it("put the Loans due today first and add those due tomorrow", () => {
    const loans = [loan(endOfLibraryDay("2026-11-19")), loan(endOfLibraryDay("2026-11-18")), loan(endOfLibraryDay("2026-11-19"))];
    assert.deepEqual(circulationStrips({ loans, holds: [], now: NOW }), [{ segment: "loans", text: "1 book due today, 2 tomorrow" }]);
  });

  it("count tomorrow in Manila, not in UTC", () => {
    // 00:30 on 19 Nov in Manila (16:30 UTC on the 18th): a Loan due on the 20th is due tomorrow.
    const pastMidnight = new Date("2026-11-18T16:30:00.000Z");
    assert.deepEqual(circulationStrips({ loans: [loan(endOfLibraryDay("2026-11-20"))], holds: [], now: pastMidnight }), [
      { segment: "loans", text: "1 book due tomorrow" },
    ]);
  });

  it("leave out overdue Loans, which the Good standing notice already names", () => {
    const loans = [loan(endOfLibraryDay("2026-11-16"), { overdue: true }), loan("2026-11-18T01:00:00.000Z")];
    assert.deepEqual(circulationStrips({ loans, holds: [], now: NOW }), []);
  });

  it("show the ready Holds above the Loans due soon", () => {
    const strips = circulationStrips({
      loans: [loan(endOfLibraryDay("2026-11-19"))],
      holds: [hold("ready", "2026-11-19T09:00:00.000Z")],
      now: NOW,
    });
    assert.deepEqual(
      strips.map((strip) => strip.segment),
      ["holds", "loans"],
    );
  });
});
