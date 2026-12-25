import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Loan } from "@libras/shared";
import { borrowedHeading, borrowedReminder, deskSessionLoans } from "../src/loans/deskSessionLoans";

const MINUTE_MS = 60_000;
// 18 Nov 2026, 10:00 in Manila.
const START = Date.parse("2026-11-18T02:00:00.000Z");

/** A Loan confirmed `minutes` after START, still out unless `returned`. */
function loan(name: string, minutes: number, fields: { returned?: boolean; dueAt?: string } = {}): Loan {
  return {
    id: name,
    bookId: crypto.randomUUID(),
    bookTitle: `Book ${name}`,
    bookAuthors: [],
    lcCallNumber: null,
    accessionNumber: "TX0001",
    checkedOutAt: new Date(START + minutes * MINUTE_MS).toISOString(),
    dueAt: fields.dueAt ?? "2026-11-25T15:59:59.999Z",
    returnedAt: fields.returned === true ? "2026-11-18T05:00:00.000Z" : null,
    overdue: false,
    renewalCount: 0,
    renewal: null,
    fine: null,
  };
}

const ids = (rows: ReturnType<typeof deskSessionLoans>) => rows.map((row) => row.loan.id);

describe("the Loans of one Desk session on Successfully Borrowed", () => {
  it("is the Loan the screen opened with when it is the only one", () => {
    const rows = deskSessionLoans([loan("a", 0)], "a");
    assert.deepEqual(ids(rows), ["a"]);
    assert.equal(rows[0]?.borrowedCount, 1);
  });

  it("is nothing when the Loan the screen opened with is not in the list", () => {
    assert.deepEqual(deskSessionLoans([loan("a", 0)], "missing"), []);
  });

  it("adds each Loan confirmed later in the same Desk session, newest first", () => {
    assert.deepEqual(ids(deskSessionLoans([loan("a", 0), loan("b", 2), loan("c", 5)], "a")), ["c", "b", "a"]);
  });

  it("follows the Desk session as each Loan moves its end on, past ten minutes from the first", () => {
    // Each Copy is within ten minutes of the one before it: one Desk session.
    assert.deepEqual(ids(deskSessionLoans([loan("a", 0), loan("b", 9), loan("c", 18)], "a")), ["c", "b", "a"]);
  });

  it("leaves out a Loan confirmed more than ten minutes after the Desk session's last one", () => {
    assert.deepEqual(ids(deskSessionLoans([loan("a", 0), loan("b", 4), loan("later", 15)], "a")), ["b", "a"]);
  });

  it("includes Loans of the Desk session confirmed before the one the screen opened with", () => {
    // Show Digital ID again: the next Loan opens the screen, and the earlier ones of the visit stay on it.
    assert.deepEqual(ids(deskSessionLoans([loan("earlier", -60), loan("a", 0), loan("b", 3)], "b")), ["b", "a"]);
  });

  it("leaves out Loans already returned", () => {
    assert.deepEqual(ids(deskSessionLoans([loan("a", 0), loan("b", 2, { returned: true }), loan("c", 4)], "a")), ["c", "a"]);
  });

  it("counts, for each Loan, the Copies the Member had out once it was confirmed", () => {
    const rows = deskSessionLoans([loan("before", -2000), loan("a", 0), loan("b", 2)], "a");
    assert.deepEqual(
      rows.map((row) => [row.loan.id, row.borrowedCount]),
      [
        ["b", 3],
        ["a", 2],
      ],
    );
  });
});

describe("the heading of Successfully Borrowed", () => {
  it("is Successfully Borrowed for one Book", () => {
    assert.deepEqual(borrowedHeading(1), { lead: "Successfully", highlight: "Borrowed" });
    assert.deepEqual(borrowedHeading(0), { lead: "Successfully", highlight: "Borrowed" });
  });

  it("counts the Books of the Desk session from the second one on", () => {
    assert.deepEqual(borrowedHeading(2), { lead: "2 Books", highlight: "Borrowed" });
    assert.deepEqual(borrowedHeading(3), { lead: "3 Books", highlight: "Borrowed" });
  });
});

describe("the return reminder of Successfully Borrowed", () => {
  it("gives the due day of one take-home Loan", () => {
    assert.deepEqual(borrowedReminder([loan("a", 0)]), { lead: "Please return it by ", emphasis: "Nov 25", tail: " to avoid a fine." });
  });

  it("speaks of them, by the earliest due day, for more than one", () => {
    const later = loan("b", 2, { dueAt: "2026-11-26T15:59:59.999Z" });
    assert.deepEqual(borrowedReminder([later, loan("a", 0)]), { lead: "Please return them by ", emphasis: "Nov 25", tail: " to avoid a fine." });
  });

  it("gives the closing time of same-day in-library Loans", () => {
    const inLibrary = [loan("a", 0, { dueAt: "2026-11-18T11:00:00.000Z" }), loan("b", 2, { dueAt: "2026-11-18T11:00:00.000Z" })];
    assert.deepEqual(borrowedReminder(inLibrary.slice(0, 1)), { lead: "Please return it before ", emphasis: "7:00 PM", tail: " today to avoid a fine." });
    assert.deepEqual(borrowedReminder(inLibrary), { lead: "Please return them before ", emphasis: "7:00 PM", tail: " today to avoid a fine." });
  });

  it("is nothing without a Loan", () => {
    assert.equal(borrowedReminder([]), null);
  });
});
