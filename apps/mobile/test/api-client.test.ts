import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ApiError, createApiClient } from "../src/api/client";

/** A client whose library service answers every call with `body` (status 200). */
function answering(body: unknown) {
  const fetch = async () => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
  return createApiClient({ baseUrl: "http://api.test", fetch });
}

/** A Book page as an API from before #85 sends it: no publisher, other editions or queue. */
const olderBookPage = {
  book: {
    id: "book-1",
    title: "Data Structures",
    authors: ["Cruz, Ana"],
    edition: null,
    publicationYear: 2020,
    isbn: null,
    lcCallNumber: "QA76.9 .D35 2020",
    subject: null,
    availableCopies: 0,
    totalCopies: 1,
    summary: null,
    contents: null,
  },
  saved: false,
};

describe("the API client's answers the app keeps for offline reading", () => {
  it("fills what an older hosted API does not send yet, so the screens can trust the types", async () => {
    const { book } = await answering(olderBookPage).getBook("token", "book-1");
    assert.equal(book.publisher, null);
    assert.deepEqual(book.otherEditions, []);
    assert.equal(book.waitingHoldCount, 0);
    assert.equal(book.earliestDueAt, null);
    assert.equal(book.hasOverdueLoan, false);
  });

  it("fills a Saved book's missing call number", async () => {
    const savedBook = { bookId: "book-1", title: "Data Structures", authors: [], availableCopies: 1, totalCopies: 1, savedAt: "2026-11-22T02:00:00.000Z" };
    const { savedBooks } = await answering({ savedBooks: [savedBook] }).getSavedBooks("token");
    assert.equal(savedBooks[0]?.lcCallNumber, null);
  });

  it("turns an answer that is not one into the unexpected reply error", async () => {
    await assert.rejects(answering({ loans: "none" }).getLoans("token"), (error: unknown) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.code, "unexpected_response");
      assert.equal(error.message, "The library service sent an unexpected reply. Please try again.");
      return true;
    });
    await assert.rejects(answering({ holds: [{ id: 1 }] }).getHolds("token"), { code: "unexpected_response" });
  });
});
