import { DAY_MS, HOUR_MS, MINUTE_MS } from "./durations.ts";

/**
 * The library's calendar and clock: Philippine Standard Time (UTC+8, no daylight
 * saving). Every day boundary, date label, clock label, and elapsed-day count
 * across the server, desk page, and mobile app flows through this module.
 */

export const LIBRARY_UTC_OFFSET_HOURS = 8;

const OFFSET_MS = LIBRARY_UTC_OFFSET_HOURS * HOUR_MS;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

/** A library calendar day, "2026-11-26". */
export type LibraryDay = string;

function epochMs(value: Date | string): number {
  return typeof value === "string" ? Date.parse(value) : value.getTime();
}

/** The library calendar day of a moment, as whole days since 1 Jan 1970 in UTC+8. */
export function libraryDayNumber(moment: Date | string): number {
  return Math.floor((epochMs(moment) + OFFSET_MS) / DAY_MS);
}

/** A library day number as an ISO calendar date, "2026-11-26". */
function libraryDayFromNumber(day: number): LibraryDay {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/** The library calendar day a moment falls on: "2026-11-26". */
export function libraryDayOf(moment: Date): LibraryDay {
  return libraryDayFromNumber(libraryDayNumber(moment));
}

/** The moment a library day starts (00:00 in Manila), for "2026-11-26". */
export function libraryDayStart(day: LibraryDay): Date {
  return new Date(Date.parse(`${day}T00:00:00.000Z`) - OFFSET_MS);
}

/** The last millisecond of a library day given by its day number. */
export function libraryDayEnd(dayNumber: number): Date {
  return new Date((dayNumber + 1) * DAY_MS - OFFSET_MS - 1);
}

/** Epoch milliseconds for `hour`:00 in Manila on the given library day number. */
export function libraryDayAtHour(dayNumber: number, hour: number): number {
  return dayNumber * DAY_MS - OFFSET_MS + hour * HOUR_MS;
}

/**
 * Noon UTC of the library calendar day of `iso`. Calendar apps read an all-day
 * event's day in the phone's time zone; noon UTC is that same day from UTC-11
 * to UTC+11.
 */
export function libraryAllDayNoonUtc(iso: string): number {
  return libraryDayNumber(iso) * DAY_MS + 12 * HOUR_MS;
}

/** The library day after `day`. */
export function nextLibraryDay(day: LibraryDay): LibraryDay {
  return new Date(Date.parse(`${day}T00:00:00.000Z`) + DAY_MS).toISOString().slice(0, 10);
}

/** Whole library days from `from` to `to`: 7 from Nov 12 to Nov 19. */
export function libraryDaysBetween(from: string | Date, to: string | Date): number {
  return libraryDayNumber(to) - libraryDayNumber(from);
}

/** The library's calendar year (Manila time) at `moment`. */
export function libraryYear(moment: Date): number {
  return new Date(moment.getTime() + OFFSET_MS).getUTCFullYear();
}

/** Day of the week in Manila time: 0 for Sunday through 6 for Saturday. */
export function libraryWeekdayIndex(moment: Date | string): number {
  return new Date(epochMs(moment) + OFFSET_MS).getUTCDay();
}

/** Minutes after midnight in Manila time, in [0, 1440). */
export function libraryClockMinutes(moment: Date | string): number {
  return Math.floor(((((epochMs(moment) + OFFSET_MS) % DAY_MS) + DAY_MS) % DAY_MS) / MINUTE_MS);
}

/** A time of day given in minutes after midnight, as the library writes it: "8:00 AM", "12:00 PM", "7:30 PM". */
export function clockLabel(minutes: number): string {
  const total = ((Math.trunc(minutes) % 1440) + 1440) % 1440;
  const hours = Math.floor(total / 60);
  const mins = total % 60;
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${hour12}:${String(mins).padStart(2, "0")} ${hours < 12 ? "AM" : "PM"}`;
}

/** "Thu": the library's day of the week (UTC+8) of a moment. */
export function formatLibraryWeekday(moment: Date | string): string {
  return `${WEEKDAY_NAMES[libraryWeekdayIndex(moment)]}`;
}

/** "Nov 19": the library's calendar day of a moment, without the year. */
export function formatLibraryDay(moment: Date | string): string {
  const shifted = new Date(epochMs(moment) + OFFSET_MS);
  return `${MONTHS[shifted.getUTCMonth()]} ${shifted.getUTCDate()}`;
}

/** "Nov 19, 2026": the library's calendar day of a moment, written as the designs write dates. */
export function formatLibraryDate(moment: Date | string): string {
  const shifted = new Date(epochMs(moment) + OFFSET_MS);
  return `${MONTHS[shifted.getUTCMonth()]} ${shifted.getUTCDate()}, ${shifted.getUTCFullYear()}`;
}

/** "4:05 PM": the time of day in the library's time zone on a 12-hour clock. */
export function formatLibraryTime(moment: Date | string): string {
  return clockLabel(libraryClockMinutes(moment));
}

/** "Nov 19, 2026, 4:05 PM": the library's calendar day and time of day of a moment. */
export function formatLibraryDateTime(moment: Date | string): string {
  const shifted = new Date(epochMs(moment) + OFFSET_MS);
  return `${MONTHS[shifted.getUTCMonth()]} ${shifted.getUTCDate()}, ${shifted.getUTCFullYear()}, ${clockLabel(shifted.getUTCHours() * 60 + shifted.getUTCMinutes())}`;
}
