import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { availableSavedBooks } from "../src/index.ts";
import type { SavedBook } from "../src/index.ts";

function saved(title: string, availableCopies: number): SavedBook {
  return { bookId: title, title, authors: [], lcCallNumber: null, availableCopies, totalCopies: 2, savedAt: "2026-11-15T02:00:00.000Z" };
}

describe("the Available now filter of Saved books", () => {
  it("keeps the Saved books with a Copy on the shelf, in their order", () => {
    const books = [saved("A", 1), saved("B", 0), saved("C", 3)];
    assert.deepEqual(
      availableSavedBooks(books).map((book) => book.title),
      ["A", "C"],
    );
  });

  it("is empty when no Saved book has a Copy on the shelf", () => {
    assert.deepEqual(availableSavedBooks([saved("B", 0)]), []);
  });
});
