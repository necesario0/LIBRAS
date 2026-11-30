/**
 * Library operating hours in Philippine Standard Time (UTC+8, no daylight saving).
 * Used for same-day in-library Loans (Visitors and Alumni) and kept in sync
 * with Settings > Library info.
 */

import { DAY_MS, HOUR_MS, MINUTE_MS } from "./durations.ts";

export const LIBRARY_UTC_OFFSET_HOURS = 8;

const OFFSET_MS = LIBRARY_UTC_OFFSET_HOURS * HOUR_MS;

export interface DailySchedule {
  readonly openMinutes: number;
  readonly closeMinutes: number;
  readonly label: string;
}

/** A time of day given in minutes after midnight, as the library writes it: "8:00 AM", "12:00 PM", "7:30 PM". */
export function clockLabel(minutes: number): string {
  const hours = Math.floor(minutes / 60) % 24;
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${hour12}:${String(minutes % 60).padStart(2, "0")} ${hours < 12 ? "AM" : "PM"}`;
}

function schedule(openMinutes: number, closeMinutes: number): DailySchedule {
  return { openMinutes, closeMinutes, label: `${clockLabel(openMinutes)} to ${clockLabel(closeMinutes)}` };
}

/**
 * Weekday (Mon-Fri) and Saturday schedules, in minutes after midnight (UTC+8). Sunday is closed (null).
 * Every text about the hours (Settings, Help, the in-library Loan messages, the Successfully Borrowed
 * notice) is written from these two, so changing them here changes them everywhere.
 */
export const WEEKDAY_HOURS: DailySchedule = schedule(8 * 60, 19 * 60);

export const SATURDAY_HOURS: DailySchedule = schedule(8 * 60, 12 * 60);

/** The hours on one line, for messages and the Loan Policy help: "Mon-Fri 8:00 AM - 7:00 PM, Sat 8:00 AM - 12:00 PM". */
export const LIBRARY_HOURS_SUMMARY =
  `Mon-Fri ${clockLabel(WEEKDAY_HOURS.openMinutes)} - ${clockLabel(WEEKDAY_HOURS.closeMinutes)}, ` +
  `Sat ${clockLabel(SATURDAY_HOURS.openMinutes)} - ${clockLabel(SATURDAY_HOURS.closeMinutes)}`;

/** The line under the return reminder on Successfully Borrowed: where and when Books go back. */
export const RETURN_AT_DESK_NOTICE = `Return books at the library desk during library hours: Mon to Fri ${WEEKDAY_HOURS.label}, Sat ${SATURDAY_HOURS.label}.`;

export interface LibraryHoursWindow {
  openAt: Date;
  closeAt: Date;
}

/**
 * Opening and closing timestamps (UTC Date instances) on the library's calendar
 * day containing `moment`, or `null` when the library is closed all day (Sunday).
 */
export function libraryHoursOn(moment: Date): LibraryHoursWindow | null {
  const shifted = new Date(moment.getTime() + OFFSET_MS);
  const dayOfWeek = shifted.getUTCDay();
  const schedule = dayOfWeek === 0 ? null : dayOfWeek === 6 ? SATURDAY_HOURS : WEEKDAY_HOURS;
  if (schedule === null) return null;

  const libraryDay = Math.floor((moment.getTime() + OFFSET_MS) / DAY_MS);
  const midnightMs = libraryDay * DAY_MS - OFFSET_MS;
  return {
    openAt: new Date(midnightMs + schedule.openMinutes * MINUTE_MS),
    closeAt: new Date(midnightMs + schedule.closeMinutes * MINUTE_MS),
  };
}

/** Whether `moment` falls within library operating hours (`openAt <= moment < closeAt`). */
export function isWithinLibraryHours(moment: Date): boolean {
  const hours = libraryHoursOn(moment);
  if (hours === null) return false;
  const time = moment.getTime();
  return time >= hours.openAt.getTime() && time < hours.closeAt.getTime();
}

/**
 * Closing time for a same-day in-library Loan checked out at `checkedOutAt`,
 * or `null` when the library is closed at `checkedOutAt`.
 */
export function inLibraryLoanDueAt(checkedOutAt: Date): Date | null {
  if (!isWithinLibraryHours(checkedOutAt)) return null;
  return libraryHoursOn(checkedOutAt)?.closeAt ?? null;
}

/** Whether the library is open at a moment, and the line Library info shows for it. */
export interface LibraryStatus {
  open: boolean;
  /** "Open now - closes at 7:00 PM", "Closed - opens at 8:00 AM" (later today) or "Closed - opens Mon 8:00 AM". */
  label: string;
}

const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

/** "Thu": the library's day of the week (UTC+8) of an ISO 8601 time. */
export function formatLibraryWeekday(iso: string): string {
  return `${WEEKDAY_NAMES[new Date(Date.parse(iso) + OFFSET_MS).getUTCDay()]}`;
}

/** Minutes after midnight in the library's time zone. */
function libraryClockMinutes(moment: Date): number {
  return Math.floor(((moment.getTime() + OFFSET_MS) % DAY_MS) / MINUTE_MS);
}

/**
 * Whether the library is open at `moment`, by its own calendar (UTC+8): when
 * open, when it closes today; when closed, when it next opens (later today
 * before the doors open, otherwise the day and time it opens next, skipping
 * Sunday).
 */
export function libraryStatusAt(moment: Date): LibraryStatus {
  const today = libraryHoursOn(moment);
  if (today !== null) {
    const time = moment.getTime();
    if (time >= today.openAt.getTime() && time < today.closeAt.getTime()) {
      return { open: true, label: `Open now - closes at ${clockLabel(libraryClockMinutes(today.closeAt))}` };
    }
    if (time < today.openAt.getTime()) {
      return { open: false, label: `Closed - opens at ${clockLabel(libraryClockMinutes(today.openAt))}` };
    }
  }
  for (let days = 1; days <= 7; days += 1) {
    const next = libraryHoursOn(new Date(moment.getTime() + days * DAY_MS));
    if (next !== null) {
      return { open: false, label: `Closed - opens ${formatLibraryWeekday(next.openAt.toISOString())} ${clockLabel(libraryClockMinutes(next.openAt))}` };
    }
  }
  // Unreachable while the library opens at least one day a week.
  return { open: false, label: "Closed" };
}
