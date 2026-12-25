import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isReadyHold } from "@libras/shared";
import type { Hold, Loan, ReadyHold } from "@libras/shared";
import { holdCalendarEvent, loanCalendarEvent } from "../src/calendar/calendarEvents";
import type { CalendarEvent, CalendarEventTime } from "../src/calendar/calendarEvents";

const HOUR_MS = 3_600_000;

/** When the event takes place, without its texts. */
function timeOf({ title: _title, location: _location, description: _description, ...time }: CalendarEvent): CalendarEventTime {
  return time;
}

function loan(dueAt: string): Loan {
  return {
    id: crypto.randomUUID(),
    bookId: crypto.randomUUID(),
    bookTitle: "Operating System Concepts",
    bookAuthors: ["Silberschatz, Abraham"],
    lcCallNumber: null,
    accessionNumber: "TX0001",
    checkedOutAt: "2026-11-12T02:00:00.000Z",
    dueAt,
    returnedAt: null,
    overdue: false,
    renewalCount: 0,
    renewal: null,
    fine: null,
  };
}

function readyHold(pickupEndsAt: string): ReadyHold {
  return {
    id: crypto.randomUUID(),
    bookId: crypto.randomUUID(),
    bookTitle: "Introduction to Algorithms",
    bookAuthors: ["Cormen, Thomas H."],
    lcCallNumber: null,
    status: "ready",
    placedAt: "2026-11-15T02:00:00.000Z",
    pickupEndsAt,
    queuePosition: null,
  };
}

describe("the calendar event of a take-home Loan", () => {
  // Due on 19 Nov in Manila: the API writes the last millisecond of that library day.
  const event = loanCalendarEvent(loan("2026-11-19T23:59:59.999+08:00"));

  it("is an all-day event on the due date, starting at noon UTC: the due date on any phone clock from UTC-11 to UTC+11", () => {
    assert.deepEqual(timeOf(event), { kind: "all-day", beginTime: Date.parse("2026-11-19T12:00:00.000Z") });
  });

  it("says which Book goes back, and where", () => {
    assert.equal(event.title, 'Return "Operating System Concepts" to UMak Library');
    assert.equal(event.location, "University of Makati Library");
  });

  it("gives the accession number of the Copy and the library hours", () => {
    assert.equal(
      event.description,
      "Accession number: TX0001\nReturn books at the library desk during library hours: Mon to Fri 8:00 AM to 7:00 PM, Sat 8:00 AM to 12:00 PM.",
    );
  });

  it("falls on the library's due date even when the due day ends after midnight UTC", () => {
    // Due on 1 Dec in Manila (15:59 UTC on 1 Dec).
    assert.equal(new Date(loanCalendarEvent(loan("2026-12-01T23:59:59.999+08:00")).beginTime).toISOString(), "2026-12-01T12:00:00.000Z");
  });
});

describe("the calendar event of a same-day in-library Loan", () => {
  // Due at closing, 7:00 PM in Manila.
  const dueAt = "2026-11-18T11:00:00.000Z";
  const event = loanCalendarEvent(loan(dueAt));

  it("is the hour that ends at closing time", () => {
    assert.deepEqual(timeOf(event), { kind: "timed", beginTime: Date.parse(dueAt) - HOUR_MS, endTime: Date.parse(dueAt) });
  });

  it("says which Book goes back, with the Copy and the library hours", () => {
    assert.equal(event.title, 'Return "Operating System Concepts" to UMak Library');
    assert.match(event.description, /^Accession number: TX0001\n/);
  });
});

describe("the calendar event of a ready Hold", () => {
  const pickupEndsAt = "2026-11-19T09:00:00.000Z";
  const event = holdCalendarEvent(readyHold(pickupEndsAt));

  it("is the hour that ends with the Pickup Window", () => {
    assert.deepEqual(timeOf(event), { kind: "timed", beginTime: Date.parse(pickupEndsAt) - HOUR_MS, endTime: Date.parse(pickupEndsAt) });
  });

  it("says which Book to pick up, and where", () => {
    assert.equal(event.title, 'Pick up "Introduction to Algorithms" at UMak Library');
    assert.equal(event.location, "University of Makati Library");
    assert.equal(
      event.description,
      "Show your Digital ID at the library desk by Nov 19, 2026, 5:00 PM to borrow it. After that your hold expires.\nLibrary hours: Mon to Fri 8:00 AM to 7:00 PM, Sat 8:00 AM to 12:00 PM.",
    );
  });

  it("is only for a Hold ready for pickup, with its Pickup Window", () => {
    const hold: Hold = readyHold(pickupEndsAt);
    assert.equal(isReadyHold(hold), true);
    assert.equal(isReadyHold({ ...hold, status: "waiting", pickupEndsAt: null }), false);
    assert.equal(isReadyHold({ ...hold, pickupEndsAt: null }), false);
  });
});
