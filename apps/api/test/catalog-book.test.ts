import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import type { BookDetailResponse, CopyStatus, MemberMeResponse } from "@libras/shared";
import { createTestAccount, createTestMember, createTestMemberOfType, signInDirect, startTestApi } from "../src/testing/index.ts";
import type { TestApi, TestMember } from "../src/testing/index.ts";
import { eventually } from "./eventually.ts";

describe("GET /catalog/books/:id", () => {
  let api: TestApi;
  let student: TestMember;
  const bookIds: string[] = [];

  async function addBook(
    fields: { title: string; authors?: string[]; edition?: string; year?: number; isbn?: string; callNumber?: string; publisher?: string },
    copyStatuses: CopyStatus[],
  ): Promise<string> {
    const { rows } = await api.db.query(
      `insert into public.books (title, authors, edition, publication_year, isbn, lc_call_number, publisher)
       values ($1, $2, $3, $4, $5, $6, $7) returning id`,
      [fields.title, fields.authors ?? [], fields.edition ?? null, fields.year ?? null, fields.isbn ?? null, fields.callNumber ?? null, fields.publisher ?? null],
    );
    const id: string = rows[0].id;
    bookIds.push(id);
    for (const status of copyStatuses) {
      await api.db.query("insert into public.copies (book_id, accession_number, barcode, status) values ($1, $2, $3, $4)", [
        id,
        `T-${randomUUID()}`,
        `T-${randomUUID()}`,
        status,
      ]);
    }
    return id;
  }

  const getBook = (id: string, token: string | null = student.accessToken) =>
    fetch(`${api.baseUrl}/catalog/books/${id}`, { headers: token ? { authorization: `Bearer ${token}` } : {} });

  before(async () => {
    api = await startTestApi();
    student = await createTestMember(api);
  });
  after(async () => {
    await api.db.query("delete from public.holds where book_id = any($1)", [bookIds]);
    await api.db.query("delete from public.loans where copy_id in (select id from public.copies where book_id = any($1))", [bookIds]);
    await api.db.query("delete from public.copies where book_id = any($1)", [bookIds]);
    await api.db.query("delete from public.books where id = any($1)", [bookIds]);
    await api.close();
  });

  it("shows the Book's details", async () => {
    const id = await addBook(
      {
        title: "To Kill a Mockingbird",
        authors: ["Lee, Harper"],
        edition: "50th anniversary edition",
        year: 1960,
        isbn: "9780061120084",
        callNumber: "PS3562.E353 T6 1960",
        publisher: "J. B. Lippincott",
      },
      ["available"],
    );
    const response = await getBook(id);
    assert.equal(response.status, 200);
    const { book } = (await response.json()) as BookDetailResponse;
    assert.deepEqual(book, {
      id,
      title: "To Kill a Mockingbird",
      authors: ["Lee, Harper"],
      edition: "50th anniversary edition",
      publicationYear: 1960,
      isbn: "9780061120084",
      lcCallNumber: "PS3562.E353 T6 1960",
      subject: "Literature",
      availableCopies: 1,
      totalCopies: 1,
      summary: null,
      contents: null,
      publisher: "J. B. Lippincott",
      otherEditions: [],
      waitingHoldCount: 0,
      earliestDueAt: null,
      hasOverdueLoan: false,
    });
  });

  it("says how many Copies exist and how many are available, counting each status", async () => {
    const id = await addBook({ title: "Counting Copies" }, ["available", "available", "on_loan", "set_aside", "on_loan"]);
    const { book } = (await (await getBook(id)).json()) as BookDetailResponse;
    assert.equal(book.totalCopies, 5);
    assert.equal(book.availableCopies, 2);
  });

  it("follows a Copy changing status at once", async () => {
    const id = await addBook({ title: "Going Out" }, ["available"]);
    await api.db.query("update public.copies set status = 'on_loan' where book_id = $1", [id]);
    const { book } = (await (await getBook(id)).json()) as BookDetailResponse;
    assert.equal(book.availableCopies, 0);
    assert.equal(book.totalCopies, 1);
  });

  it("reports a Book with no Copies and no optional details", async () => {
    const id = await addBook({ title: "Bare Record" }, []);
    const { book } = (await (await getBook(id)).json()) as BookDetailResponse;
    assert.deepEqual(book, {
      id,
      title: "Bare Record",
      authors: [],
      edition: null,
      publicationYear: null,
      isbn: null,
      lcCallNumber: null,
      subject: null,
      availableCopies: 0,
      totalCopies: 0,
      summary: null,
      contents: null,
      publisher: null,
      otherEditions: [],
      waitingHoldCount: 0,
      earliestDueAt: null,
      hasOverdueLoan: false,
    });
  });

  describe("other editions of the same work", () => {
    it("lists every other edition of the work across the catalog, newest first, without the Book itself", async () => {
      const work = `Edition Probe ${randomUUID()}`;
      const sixth = await addBook({ title: `${work}, 6th ed.`, authors: ["Stewart, James"], edition: "6th ed.", year: 2008 }, ["available"]);
      const eighth = await addBook({ title: `${work}, 8th ed.`, authors: ["Stewart, James", "Clegg, Daniel"], edition: "8th ed.", year: 2016 }, ["on_loan"]);
      const undated = await addBook({ title: work, authors: ["STEWART, James"] }, []);
      const seventh = await addBook({ title: `${work} (7th edition)`, authors: ["Stewart, James"], edition: "7th ed.", year: 2012 }, ["available", "on_loan"]);
      // Same title, another first author: another work.
      await addBook({ title: work, authors: ["Larson, Ron"], year: 2020 }, ["available"]);

      // The catalog index learns of new Books a moment later.
      const { book } = await eventually(
        async () => (await (await getBook(seventh)).json()) as BookDetailResponse,
        (body) => body.book.otherEditions.length >= 3,
      );
      assert.deepEqual(
        book.otherEditions.map(({ id, edition, publicationYear, availableCopies, totalCopies }) => ({ id, edition, publicationYear, availableCopies, totalCopies })),
        [
          { id: eighth, edition: "8th ed.", publicationYear: 2016, availableCopies: 0, totalCopies: 1 },
          { id: sixth, edition: "6th ed.", publicationYear: 2008, availableCopies: 1, totalCopies: 1 },
          { id: undated, edition: null, publicationYear: null, availableCopies: 0, totalCopies: 0 },
        ],
      );
      assert.deepEqual(book.otherEditions[0]?.authors, ["Stewart, James", "Clegg, Daniel"]);
    });
  });

  describe("the queue of a Book with no Copy on the shelf", () => {
    const day = 24 * 60 * 60 * 1000;
    let librarianId = "";

    before(async () => {
      librarianId = (await createTestAccount(api, { staff: { role: "librarian", fullName: "Queue Keeper" } })).userId;
    });

    /** A Loan of one of the Book's free Copies to a new Member, due `dueInDays` from now (negative: overdue), or already returned. */
    async function lend(bookId: string, dueInDays: number, returned = false): Promise<TestMember> {
      const member = await createTestMember(api);
      const now = api.clock.now().getTime();
      const { rows } = await api.db.query<{ id: string }>(
        "select id from public.copies where book_id = $1 and id not in (select copy_id from public.loans where returned_at is null) limit 1",
        [bookId],
      );
      const due = new Date(now + dueInDays * day);
      const out = new Date(Math.min(now, due.getTime()) - 7 * day);
      await api.db.query(
        "insert into public.loans (copy_id, member_id, confirmed_by, checked_out_at, due_at, returned_at) values ($1, $2, $3, $4, $5, $6)",
        [rows[0]?.id, member.member.id, librarianId, out, due, returned ? new Date(out.getTime() + day) : null],
      );
      return member;
    }

    /** A Hold on the Book by a new Member, waiting or cancelled. */
    async function hold(bookId: string, status: "waiting" | "cancelled" = "waiting"): Promise<TestMember> {
      const member = await createTestMember(api);
      const placed = api.clock.now();
      await api.db.query(
        "insert into public.holds (book_id, member_id, status, placed_at, weight_hours, score, cancelled_at) values ($1, $2, $3, $4, 0, $4, $5)",
        [bookId, member.member.id, status, placed, status === "cancelled" ? placed : null],
      );
      return member;
    }

    const detail = async (id: string) => (await (await getBook(id)).json()) as BookDetailResponse;

    it("counts the waiting Holds and gives the earliest upcoming due date of the Copies out", async () => {
      const id = await addBook({ title: `Queue Probe ${randomUUID()}` }, ["on_loan", "on_loan", "on_loan"]);
      await lend(id, 5);
      await lend(id, 2);
      await lend(id, -30, true); // returned long ago: not out
      await hold(id);
      await hold(id);
      await hold(id, "cancelled");
      const { book } = await detail(id);
      assert.equal(book.waitingHoldCount, 2);
      assert.equal(book.earliestDueAt, new Date(api.clock.now().getTime() + 2 * day).toISOString());
      assert.equal(book.hasOverdueLoan, false);
    });

    it("says a Copy is overdue apart from the earliest upcoming due date", async () => {
      const id = await addBook({ title: `Overdue Probe ${randomUUID()}` }, ["on_loan", "on_loan"]);
      await lend(id, -1);
      await lend(id, 4);
      const { book } = await detail(id);
      assert.equal(book.hasOverdueLoan, true);
      assert.equal(book.earliestDueAt, new Date(api.clock.now().getTime() + 4 * day).toISOString());
    });

    it("gives no due date when no Copy is out, only set aside on the hold shelf", async () => {
      const id = await addBook({ title: `Set Aside Probe ${randomUUID()}` }, ["set_aside"]);
      await hold(id);
      const { book } = await detail(id);
      assert.deepEqual([book.waitingHoldCount, book.earliestDueAt, book.hasOverdueLoan], [1, null, false]);
    });

    it("never tells who holds or borrows the Copies", async () => {
      const id = await addBook({ title: `Private Queue ${randomUUID()}` }, ["on_loan"]);
      const borrowing = await lend(id, 3);
      const holding = await hold(id);
      const text = await (await getBook(id)).text();
      for (const secret of [borrowing.member.id, borrowing.email, holding.member.id, holding.email]) {
        assert.ok(!text.includes(secret), "the answer names no Member");
      }
    });
  });

  it("answers 404 with a safe message for a Book that does not exist", async () => {
    const response = await getBook(randomUUID());
    assert.equal(response.status, 404);
    const body = await response.json();
    assert.equal(body.error.code, "book_not_found");
    assert.equal(typeof body.error.message, "string");
    assert.equal(body.book, undefined);
  });

  it("answers 400, not a database error, for an id that is not a Book id", async () => {
    for (const id of ["not-a-uuid", "123", "%27%20or%201=1--", "00000000-0000-0000-0000-00000000000g"]) {
      const response = await getBook(id);
      assert.equal(response.status, 400, id);
      assert.equal((await response.json()).error.code, "invalid_request", id);
    }
  });

  describe("who may open a Book", () => {
    it("refuses a request that is not signed in", async () => {
      const id = await addBook({ title: "Members Only" }, ["available"]);
      const response = await getBook(id, null);
      assert.equal(response.status, 401);
      assert.equal((await response.json()).error.code, "not_signed_in");
    });

    it("refuses an account that is not a Member", async () => {
      const id = await addBook({ title: "Staff Cannot Browse Here" }, ["available"]);
      const librarian = await createTestAccount(api, { staff: { role: "librarian", fullName: "Lib Rarian" } });
      const response = await getBook(id, (await signInDirect(librarian.email, librarian.password)) ?? null);
      assert.equal(response.status, 403);
      assert.equal((await response.json()).error.code, "not_member");
    });

    for (const accountType of ["visitor", "alumni"] as const) {
      it(`lets a ${accountType} Member view the Book and its availability`, async () => {
        const id = await addBook({ title: `Open To ${accountType}` }, ["available", "on_loan"]);
        const member = await createTestMemberOfType(api, accountType);
        const response = await getBook(id, member.accessToken);
        assert.equal(response.status, 200);
        const { book } = (await response.json()) as BookDetailResponse;
        assert.equal(book.availableCopies, 1);
        assert.equal(book.totalCopies, 2);
      });

      it(`tells the app a ${accountType} Member is a ${accountType}, so it can say they cannot borrow`, async () => {
        const member = await createTestMemberOfType(api, accountType);
        const response = await fetch(`${api.baseUrl}/members/me`, { headers: { authorization: `Bearer ${member.accessToken}` } });
        assert.equal(response.status, 200);
        const { member: profile } = (await response.json()) as MemberMeResponse;
        assert.equal(profile.accountType, accountType);
        assert.equal(profile.id, member.member.id);
      });
    }
  });
});
