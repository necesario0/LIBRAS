import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  LIBRARY_HOURS_SUMMARY,
  RETURN_AT_DESK_NOTICE,
  SATURDAY_HOURS,
  WEEKDAY_HOURS,
  clockLabel,
  inLibraryLoanDueAt,
  isWithinLibraryHours,
  libraryHoursOn,
  libraryStatusAt,
} from "../src/index.ts";

describe("library operating hours", () => {
  it("opens 8:00 AM to 7:00 PM on weekdays (Manila UTC+8)", () => {
    // 2026-11-20 is a Friday in Manila.
    const morning = new Date("2026-11-20T08:00:00+08:00");
    const midday = new Date("2026-11-20T14:30:00+08:00");
    const justBeforeClose = new Date("2026-11-20T18:59:59+08:00");
    const atClose = new Date("2026-11-20T19:00:00+08:00");
    const beforeOpen = new Date("2026-11-20T07:59:59+08:00");

    assert.equal(isWithinLibraryHours(morning), true);
    assert.equal(isWithinLibraryHours(midday), true);
    assert.equal(isWithinLibraryHours(justBeforeClose), true);
    assert.equal(isWithinLibraryHours(atClose), false);
    assert.equal(isWithinLibraryHours(beforeOpen), false);

    assert.equal(inLibraryLoanDueAt(midday)?.toISOString(), "2026-11-20T11:00:00.000Z");
    assert.equal(inLibraryLoanDueAt(atClose), null);
    assert.equal(inLibraryLoanDueAt(beforeOpen), null);
  });

  it("opens 8:00 AM to 12:00 PM on Saturdays", () => {
    // 2026-11-21 is a Saturday in Manila.
    const morning = new Date("2026-11-21T09:15:00+08:00");
    const atNoon = new Date("2026-11-21T12:00:00+08:00");

    assert.equal(isWithinLibraryHours(morning), true);
    assert.equal(isWithinLibraryHours(atNoon), false);
    assert.equal(inLibraryLoanDueAt(morning)?.toISOString(), "2026-11-21T04:00:00.000Z");
    assert.equal(inLibraryLoanDueAt(atNoon), null);
  });

  it("is closed all day on Sundays, following the Manila calendar", () => {
    // 2026-11-22 is a Sunday in Manila; 09:00 Manila is 01:00 UTC Sunday.
    const sunday = new Date("2026-11-22T09:00:00+08:00");
    assert.equal(libraryHoursOn(sunday), null);
    assert.equal(isWithinLibraryHours(sunday), false);
    assert.equal(inLibraryLoanDueAt(sunday), null);
  });
});

describe("the texts written from the library hours", () => {
  it("writes a time of day the way the library does", () => {
    assert.equal(clockLabel(0), "12:00 AM");
    assert.equal(clockLabel(8 * 60), "8:00 AM");
    assert.equal(clockLabel(12 * 60), "12:00 PM");
    assert.equal(clockLabel(19 * 60 + 30), "7:30 PM");
    assert.equal(clockLabel(23 * 60 + 5), "11:05 PM");
  });

  it("labels each schedule from its opening and closing minutes", () => {
    assert.equal(WEEKDAY_HOURS.label, "8:00 AM to 7:00 PM");
    assert.equal(SATURDAY_HOURS.label, "8:00 AM to 12:00 PM");
  });

  it("gives the one-line summary and the Successfully Borrowed notice from the same schedules", () => {
    assert.equal(LIBRARY_HOURS_SUMMARY, "Mon-Fri 8:00 AM - 7:00 PM, Sat 8:00 AM - 12:00 PM");
    assert.equal(
      RETURN_AT_DESK_NOTICE,
      "Return books at the library desk during library hours: Mon to Fri 8:00 AM to 7:00 PM, Sat 8:00 AM to 12:00 PM.",
    );
    assert.ok(RETURN_AT_DESK_NOTICE.includes(WEEKDAY_HOURS.label));
    assert.ok(RETURN_AT_DESK_NOTICE.includes(SATURDAY_HOURS.label));
  });
});

describe("the live open or closed status on Library info (Manila UTC+8)", () => {
  const statusAt = (manila: string) => libraryStatusAt(new Date(`${manila}+08:00`));
  const open = (closes: string) => ({ open: true, label: `Open now - closes at ${closes}` });
  const closed = (opens: string) => ({ open: false, label: `Closed - opens ${opens}` });

  // 2026-11-16 is a Monday in Manila; the 20th a Friday, the 21st a Saturday and the 22nd a Sunday.
  it("is open on a weekday from 8:00 AM until just before 7:00 PM", () => {
    assert.deepEqual(statusAt("2026-11-18T08:00:00"), open("7:00 PM"));
    assert.deepEqual(statusAt("2026-11-18T14:30:00"), open("7:00 PM"));
    assert.deepEqual(statusAt("2026-11-18T18:59:59"), open("7:00 PM"));
  });

  it("opens later the same day when it is a weekday morning before 8:00 AM", () => {
    assert.deepEqual(statusAt("2026-11-18T00:00:00"), closed("at 8:00 AM"));
    assert.deepEqual(statusAt("2026-11-18T07:59:59"), closed("at 8:00 AM"));
  });

  it("opens the next morning after a weekday evening closes", () => {
    assert.deepEqual(statusAt("2026-11-16T19:00:00"), closed("Tue 8:00 AM"));
    assert.deepEqual(statusAt("2026-11-19T23:59:59"), closed("Fri 8:00 AM"));
  });

  it("opens Saturday at 8:00 AM after Friday evening", () => {
    assert.deepEqual(statusAt("2026-11-20T19:00:00"), closed("Sat 8:00 AM"));
    assert.deepEqual(statusAt("2026-11-20T22:15:00"), closed("Sat 8:00 AM"));
  });

  it("is open Saturday morning until noon", () => {
    assert.deepEqual(statusAt("2026-11-21T07:30:00"), closed("at 8:00 AM"));
    assert.deepEqual(statusAt("2026-11-21T08:00:00"), open("12:00 PM"));
    assert.deepEqual(statusAt("2026-11-21T11:59:59"), open("12:00 PM"));
  });

  it("opens Monday at 8:00 AM from Saturday noon through Sunday", () => {
    assert.deepEqual(statusAt("2026-11-21T12:00:00"), closed("Mon 8:00 AM"));
    assert.deepEqual(statusAt("2026-11-21T18:00:00"), closed("Mon 8:00 AM"));
    assert.deepEqual(statusAt("2026-11-22T00:00:00"), closed("Mon 8:00 AM"));
    assert.deepEqual(statusAt("2026-11-22T10:00:00"), closed("Mon 8:00 AM"));
    assert.deepEqual(statusAt("2026-11-22T23:59:59"), closed("Mon 8:00 AM"));
  });

  it("follows the Manila calendar, not the phone's or UTC's", () => {
    // 2026-11-22T16:30Z is Sunday in UTC but already 00:30 Monday in Manila.
    assert.deepEqual(libraryStatusAt(new Date("2026-11-22T16:30:00Z")), closed("at 8:00 AM"));
    // 2026-11-20T23:00Z is Friday in UTC but 07:00 Saturday in Manila.
    assert.deepEqual(libraryStatusAt(new Date("2026-11-20T23:00:00Z")), closed("at 8:00 AM"));
  });
});
