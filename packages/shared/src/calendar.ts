import type { Hold } from "./holds.ts";
import { LIBRARY_UTC_OFFSET_HOURS, RETURN_AT_DESK_NOTICE, SATURDAY_HOURS, WEEKDAY_HOURS } from "./library-hours.ts";
import { formatLibraryDateTime, hasExactDueTime } from "./loans.ts";
import type { Loan } from "./loans.ts";

/**
 * Add to calendar: the event the app hands to the phone's calendar app for a
 * deadline (a Loan's due date, a ready Hold's Pickup Window). The app writes
 * nothing to a calendar itself: the calendar app opens pre-filled and the
 * Member saves the event there, so the app needs no calendar permission.
 */

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const OFFSET_MS = LIBRARY_UTC_OFFSET_HOURS * HOUR_MS;

/** Where every event takes place. */
export const LIBRARY_LOCATION = "University of Makati Library";

/**
 * A calendar event as Android's calendar insert intent takes it: times in
 * milliseconds since the epoch. An all-day event has no end time: the calendar
 * app makes it last its one day.
 */
export interface CalendarEvent {
  title: string;
  location: string;
  description: string;
  allDay: boolean;
  beginTime: number;
  endTime: number | null;
}

/**
 * Noon UTC of the library's calendar day of `iso`. A calendar app reads an
 * all-day event's day from its start in the phone's time zone; noon UTC is that
 * same day on any phone clock from UTC-11 to UTC+11 (8:00 PM in Manila).
 */
function allDayStart(iso: string): number {
  const libraryDay = Math.floor((Date.parse(iso) + OFFSET_MS) / DAY_MS);
  return libraryDay * DAY_MS + 12 * HOUR_MS;
}

/** The hour that ends at `iso`. */
function hourEndingAt(iso: string): Pick<CalendarEvent, "allDay" | "beginTime" | "endTime"> {
  const end = Date.parse(iso);
  return { allDay: false, beginTime: end - HOUR_MS, endTime: end };
}

/**
 * The event for a current Loan: an all-day event on the due date of a
 * take-home Loan, or the hour that ends at closing time for a same-day
 * in-library Loan, with the accession number of the Copy and the library hours.
 */
export function loanCalendarEvent(loan: Loan): CalendarEvent {
  const when = hasExactDueTime(loan.dueAt) ? hourEndingAt(loan.dueAt) : { allDay: true, beginTime: allDayStart(loan.dueAt), endTime: null };
  return {
    title: `Return "${loan.bookTitle}" to UMak Library`,
    location: LIBRARY_LOCATION,
    description: `Accession number: ${loan.accessionNumber}\n${RETURN_AT_DESK_NOTICE}`,
    ...when,
  };
}

/** The event for a ready Hold: the hour that ends with its Pickup Window. Throws for a Hold that has no Pickup Window. */
export function holdCalendarEvent(hold: Hold): CalendarEvent {
  if (hold.pickupEndsAt === null) throw new Error("Only a ready Hold has a Pickup Window to add to a calendar");
  return {
    title: `Pick up "${hold.bookTitle}" at UMak Library`,
    location: LIBRARY_LOCATION,
    description:
      `Show your Digital ID at the library desk by ${formatLibraryDateTime(hold.pickupEndsAt)} to borrow it. After that your hold expires.\n` +
      `Library hours: Mon to Fri ${WEEKDAY_HOURS.label}, Sat ${SATURDAY_HOURS.label}.`,
    ...hourEndingAt(hold.pickupEndsAt),
  };
}
