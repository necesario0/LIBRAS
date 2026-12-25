import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  LIBRARY_UTC_OFFSET_HOURS,
  clockLabel,
  formatLibraryDate,
  formatLibraryDateTime,
  formatLibraryDay,
  formatLibraryTime,
  formatLibraryWeekday,
  libraryAllDayNoonUtc,
  libraryClockMinutes,
  libraryDayAtHour,
  libraryDayEnd,
  libraryDayNumber,
  libraryDayOf,
  libraryDayStart,
  libraryDaysBetween,
  libraryWeekdayIndex,
  libraryYear,
  nextLibraryDay,
} from "../src/library-time.ts";

describe("library-time (Manila UTC+8)", () => {
  it("keeps the UTC+8 offset constant and maps day numbers across midnight boundaries", () => {
    assert.equal(LIBRARY_UTC_OFFSET_HOURS, 8);
    const beforeMidnight = new Date("2026-11-19T15:59:59.999Z");
    const atMidnight = new Date("2026-11-19T16:00:00.000Z");

    assert.equal(libraryDayOf(beforeMidnight), "2026-11-19");
    assert.equal(libraryDayOf(atMidnight), "2026-11-20");
    assert.equal(libraryDayNumber(atMidnight) - libraryDayNumber(beforeMidnight), 1);
    assert.equal(nextLibraryDay("2026-11-19"), "2026-11-20");
    assert.equal(nextLibraryDay("2026-12-31"), "2027-01-01");
  });

  it("computes start, end, hour, and all-day noon timestamps accurately", () => {
    const start = libraryDayStart("2026-11-20");
    assert.equal(start.toISOString(), "2026-11-19T16:00:00.000Z");
    const num = libraryDayNumber(start);
    assert.equal(libraryDayAtHour(num, 0), start.getTime());
    assert.equal(libraryDayEnd(num).toISOString(), "2026-11-20T15:59:59.999Z");
    assert.equal(new Date(libraryDayAtHour(num, 8)).toISOString(), "2026-11-20T00:00:00.000Z");
    assert.equal(new Date(libraryAllDayNoonUtc("2026-11-20T02:00:00.000Z")).toISOString(), "2026-11-20T12:00:00.000Z");
  });

  it("handles year rollover, elapsed days, weekdays, and clock minutes including pre-1970 moments", () => {
    assert.equal(libraryYear(new Date("2026-12-31T15:59:59.999Z")), 2026);
    assert.equal(libraryYear(new Date("2026-12-31T16:00:00.000Z")), 2027);
    assert.equal(libraryDaysBetween("2026-11-12T02:00:00.000Z", "2026-11-19T15:59:59.999Z"), 7);
    assert.equal(libraryWeekdayIndex("2026-11-20T02:00:00.000Z"), 5);
    assert.equal(formatLibraryWeekday("2026-11-20T02:00:00.000Z"), "Fri");
    assert.equal(formatLibraryWeekday(new Date("2026-11-20T02:00:00.000Z")), "Fri");
    assert.equal(libraryClockMinutes("2026-11-20T08:05:00.000Z"), 16 * 60 + 5);
    assert.equal(libraryClockMinutes("1969-12-31T15:30:00.000Z"), 1410);
  });

  it("formats clock labels, days, dates, times, and date-times from strings and Dates", () => {
    assert.equal(clockLabel(0), "12:00 AM");
    assert.equal(clockLabel(12 * 60), "12:00 PM");
    assert.equal(clockLabel(19 * 60 + 30), "7:30 PM");
    assert.equal(clockLabel(-30), "11:30 PM");
    assert.equal(clockLabel(60.5), "1:00 AM");
    assert.equal(formatLibraryDay("2026-11-19T15:59:59.999Z"), "Nov 19");
    assert.equal(formatLibraryDay(new Date("2026-11-19T15:59:59.999Z")), "Nov 19");
    assert.equal(formatLibraryDate("2026-11-19T16:00:00.000Z"), "Nov 20, 2026");
    assert.equal(formatLibraryDate(new Date("2026-11-19T16:00:00.000Z")), "Nov 20, 2026");
    assert.equal(formatLibraryTime("2026-11-13T08:05:00.000Z"), "4:05 PM");
    assert.equal(formatLibraryTime(new Date("2026-11-13T08:05:00.000Z")), "4:05 PM");
    assert.equal(formatLibraryDateTime("2026-11-13T16:30:00.000Z"), "Nov 14, 2026, 12:30 AM");
    assert.equal(formatLibraryDateTime(new Date("2026-11-13T16:30:00.000Z")), "Nov 14, 2026, 12:30 AM");
  });
});
