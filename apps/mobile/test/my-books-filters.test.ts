import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Loan } from "@libras/shared";
import { RETURNED_SEARCH_THRESHOLD, returnedHistoryOpensExpanded, searchReturnedLoans } from "../src/my-books/myBooksRules";

function returned(id: string, bookTitle: string, bookAuthors: string[]): Loan {
  return {
    id,
    bookId: crypto.randomUUID(),
    bookTitle,
    bookAuthors,
    lcCallNumber: null,
    accessionNumber: "TX0001",
    checkedOutAt: "2026-11-01T02:00:00.000Z",
    dueAt: "2026-11-08T15:59:59.999Z",
    returnedAt: "2026-11-07T02:00:00.000Z",
    overdue: false,
    renewalCount: 0,
    renewal: null,
    fine: null,
  };
}

describe("the Returned history of My Books", () => {
  it("opens collapsed while the Member has Loans out, expanded when none", () => {
    assert.equal(returnedHistoryOpensExpanded(2), false);
    assert.equal(returnedHistoryOpensExpanded(0), true);
  });

  it("offers a search from more than five returned Loans", () => {
    assert.equal(RETURNED_SEARCH_THRESHOLD, 5);
  });

  const loans = [
    returned("1", "Operating System Concepts", ["Silberschatz, Abraham"]),
    returned("2", "Introduction to Algorithms", ["Cormen, Thomas H."]),
    returned("3", "Física Universitaria", ["Sears, Francis"]),
  ];

  it("finds returned Loans by words of the Book or an author, ignoring case and accents", () => {
    assert.deepEqual(
      searchReturnedLoans(loans, "algorithms").map((loan) => loan.id),
      ["2"],
    );
    assert.deepEqual(
      searchReturnedLoans(loans, "CORMEN").map((loan) => loan.id),
      ["2"],
    );
    assert.deepEqual(
      searchReturnedLoans(loans, "fisica").map((loan) => loan.id),
      ["3"],
    );
  });

  it("needs every word typed, in any order", () => {
    assert.deepEqual(
      searchReturnedLoans(loans, "concepts silberschatz").map((loan) => loan.id),
      ["1"],
    );
    assert.deepEqual(searchReturnedLoans(loans, "concepts cormen"), []);
  });

  it("matches the start of a word, so a half-typed word already finds it", () => {
    assert.deepEqual(
      searchReturnedLoans(loans, "oper sys").map((loan) => loan.id),
      ["1"],
    );
  });

  it("keeps every returned Loan for an empty search", () => {
    assert.equal(searchReturnedLoans(loans, "   ").length, 3);
  });
});
