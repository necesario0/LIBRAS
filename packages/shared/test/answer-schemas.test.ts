import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { bookDetailResponseSchema, memberMeResponseSchema, myHoldsResponseSchema, myLoansResponseSchema, mySavedBooksResponseSchema } from "../src/index.ts";
import type { BookDetailResponse, Hold, Loan, MemberProfile, MyLoansResponse, SavedBook } from "../src/index.ts";

const loan: Loan = {
  id: "loan-1",
  bookId: "book-1",
  bookTitle: "Data Structures",
  bookAuthors: ["Cruz, Ana"],
  lcCallNumber: "QA76.9 .D35 2020",
  accessionNumber: "A-1",
  checkedOutAt: "2026-11-20T02:00:00.000Z",
  dueAt: "2026-11-27T15:59:59.999Z",
  returnedAt: null,
  overdue: true,
  renewalCount: 1,
  renewal: { renewable: false, reason: "loan_overdue" },
  fine: { amountCentavos: 500, daysLate: 1, dailyRateCentavos: 500, capCentavos: 10_000, final: false, settlement: null },
};

const hold: Hold = {
  id: "hold-1",
  bookId: "book-2",
  bookTitle: "Calculus",
  bookAuthors: ["Reyes, Ben"],
  lcCallNumber: "QA303 .R4",
  status: "waiting",
  placedAt: "2026-11-21T02:00:00.000Z",
  pickupEndsAt: null,
  queuePosition: 2,
};

const savedBook: SavedBook = {
  bookId: "book-3",
  title: "Organic Chemistry",
  authors: [],
  lcCallNumber: null,
  availableCopies: 0,
  totalCopies: 2,
  savedAt: "2026-11-22T02:00:00.000Z",
};

const page: BookDetailResponse = {
  book: {
    id: "book-1",
    title: "Data Structures",
    authors: ["Cruz, Ana"],
    edition: "2nd ed.",
    publicationYear: 2020,
    isbn: "9780000000001",
    lcCallNumber: "QA76.9 .D35 2020",
    subject: "Computer Science",
    availableCopies: 0,
    totalCopies: 2,
    summary: null,
    contents: null,
    publisher: "Rex Book Store",
    otherEditions: [
      {
        id: "book-0",
        title: "Data Structures",
        authors: ["Cruz, Ana"],
        edition: null,
        publicationYear: 2015,
        isbn: null,
        lcCallNumber: null,
        subject: null,
        availableCopies: 1,
        totalCopies: 1,
      },
    ],
    waitingHoldCount: 3,
    earliestDueAt: "2026-12-03T11:00:00.000Z",
    hasOverdueLoan: false,
  },
  saved: true,
};

const loans: MyLoansResponse = { loans: [loan], loanLimit: 3, loanPeriodDays: 7, inLibraryOnly: false };

/** `value` without the named fields: what an API from before they were added sends. */
function without<T extends object>(value: T, ...fields: (keyof T & string)[]): Record<string, unknown> {
  return Object.fromEntries(Object.entries(value).filter(([field]) => !fields.some((left) => left === field)));
}

describe("the API answers the app keeps for offline reading", () => {
  it("takes a current answer as it is", () => {
    assert.deepEqual(bookDetailResponseSchema.parse(page), page);
    assert.deepEqual(myLoansResponseSchema.parse(loans), loans);
    assert.deepEqual(myHoldsResponseSchema.parse({ holds: [hold] }), { holds: [hold] });
    assert.deepEqual(mySavedBooksResponseSchema.parse({ savedBooks: [savedBook] }), { savedBooks: [savedBook] });
  });

  it("leaves out fields the app does not know", () => {
    assert.deepEqual(mySavedBooksResponseSchema.parse({ savedBooks: [{ ...savedBook, shelf: "2F" }] }), { savedBooks: [savedBook] });
  });

  it("fills what an API from before #85 does not send on a Book page: no publisher, no other editions, an empty queue", () => {
    const older = { ...page, book: without(page.book, "publisher", "otherEditions", "waitingHoldCount", "earliestDueAt", "hasOverdueLoan") };
    assert.deepEqual(bookDetailResponseSchema.parse(older).book, {
      ...page.book,
      publisher: null,
      otherEditions: [],
      waitingHoldCount: 0,
      earliestDueAt: null,
      hasOverdueLoan: false,
    });
  });

  it("fills a missing call number (an API from before #87) and a missing place in line", () => {
    assert.equal(myLoansResponseSchema.parse({ ...loans, loans: [without(loan, "lcCallNumber")] }).loans[0]?.lcCallNumber, null);
    const olderHold = myHoldsResponseSchema.parse({ holds: [without(hold, "lcCallNumber", "queuePosition")] }).holds[0];
    assert.equal(olderHold?.lcCallNumber, null);
    assert.equal(olderHold?.queuePosition, null);
    assert.equal(mySavedBooksResponseSchema.parse({ savedBooks: [without(savedBook, "lcCallNumber")] }).savedBooks[0]?.lcCallNumber, null);
  });

  it("refuses an answer that is not one", () => {
    assert.equal(bookDetailResponseSchema.safeParse({ book: { ...page.book, title: 7 }, saved: true }).success, false);
    assert.equal(myLoansResponseSchema.safeParse({ loans: [{ ...loan, renewal: { renewable: false, reason: "tired" } }], loanLimit: 3 }).success, false);
    assert.equal(myHoldsResponseSchema.safeParse({ holds: [{ ...hold, status: "lost" }] }).success, false);
    assert.equal(mySavedBooksResponseSchema.safeParse("[]").success, false);
  });
});

describe("the Member's profile the app keeps for an offline start", () => {
  const visitor: MemberProfile = {
    id: "33333333-3333-4333-8333-333333333333",
    email: "lea@example.com",
    firstName: "Lea",
    lastName: "Santos",
    username: "lea.santos",
    contactNumber: "0917 123 4567",
    accountType: "visitor",
    details: { validIdNumber: "N01-23-456789", institution: "Makati Science High School" },
  };

  it("takes each Account Type's profile as it is", () => {
    assert.deepEqual(memberMeResponseSchema.parse({ member: visitor }), { member: visitor });
  });

  it("refuses a profile whose details do not match its Account Type", () => {
    assert.equal(memberMeResponseSchema.safeParse({ member: { ...visitor, accountType: "faculty" } }).success, false);
  });
});
