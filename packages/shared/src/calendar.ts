import { HOUR_MS } from "./durations.ts";
import type { ReadyHold } from "./holds.ts";
import { RETURN_AT_DESK_NOTICE, SATURDAY_HOURS, WEEKDAY_HOURS } from "./library-hours.ts";
import { formatLibraryDateTime, libraryAllDayNoonUtc } from "./library-time.ts";
import { hasExactDueTime } from "./loans.ts";
import type { Loan } from "./loans.ts";

/**
 * Add to calendar: the event the app hands to the phone's calendar app for a
 * deadline (a Loan's due date, a ready Hold's Pickup Window). The app writes
 * nothing to a calendar itself: the calendar app opens pre-filled and the
 * Member saves the event there, so the app needs no calendar permission.
 */

/** Where every event takes place. */
export const LIBRARY_LOCATION = "University of Makati Library";

/** When an event takes place: a whole day (the calendar app makes it last that one day), or a span of time. */
export type CalendarEventTime = { kind: "all-day"; beginTime: number } | { kind: "timed"; beginTime: number; endTime: number };

/** A calendar event as Android's calendar insert intent takes it: times in milliseconds since the epoch. */
export type CalendarEvent = { title: string; location: string; description: string } & CalendarEventTime;

/** The hour that ends at `iso`. */
function hourEndingAt(iso: string): CalendarEventTime {
  const end = Date.parse(iso);
  return { kind: "timed", beginTime: end - HOUR_MS, endTime: end };
}

/**
 * The event for a current Loan: an all-day event on the due date of a
 * take-home Loan, or the hour that ends at closing time for a same-day
 * in-library Loan, with the accession number of the Copy and the library hours.
 */
export function loanCalendarEvent(loan: Loan): CalendarEvent {
  const when: CalendarEventTime = hasExactDueTime(loan.dueAt)
    ? hourEndingAt(loan.dueAt)
    : { kind: "all-day", beginTime: libraryAllDayNoonUtc(loan.dueAt) };
  return {
    title: `Return "${loan.bookTitle}" to UMak Library`,
    location: LIBRARY_LOCATION,
    description: `Accession number: ${loan.accessionNumber}\n${RETURN_AT_DESK_NOTICE}`,
    ...when,
  };
}

/** The event for a ready Hold: the hour that ends with its Pickup Window. */
export function holdCalendarEvent(hold: ReadyHold): CalendarEvent {
  return {
    title: `Pick up "${hold.bookTitle}" at UMak Library`,
    location: LIBRARY_LOCATION,
    description:
      `Show your Digital ID at the library desk by ${formatLibraryDateTime(hold.pickupEndsAt)} to borrow it. After that your hold expires.\n` +
      `Library hours: Mon to Fri ${WEEKDAY_HOURS.label}, Sat ${SATURDAY_HOURS.label}.`,
    ...hourEndingAt(hold.pickupEndsAt),
  };
}
