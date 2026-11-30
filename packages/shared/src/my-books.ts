import type { Hold } from "./holds.ts";
import { LIBRARY_UTC_OFFSET_HOURS } from "./library-hours.ts";
import { formatLibraryTime, hasExactDueTime, isCurrentLoan, isLoanOverdue, libraryDaysBetween } from "./loans.ts";
import type { Loan } from "./loans.ts";
import { counted } from "./plural.ts";
import { tokenize } from "./search/catalog-index.ts";

/**
 * My Books: the app's tab for the Member's Loans and Holds (and Saved books). These rules decide what it opens on and when its tab shows a dot.
 * They read only the Loans and Holds the API already sent.
 */

/** The segments of My Books that hold circulation: the Member's Loans and their Holds. */
export type CirculationSegment = "loans" | "holds";

/** Every segment of My Books: Loans and Holds, then the Member's Saved books (no circulation, so never needs the Member). */
export type MyBooksSegment = CirculationSegment | "saved";

/** Which segments of My Books need the Member now: each one earns a dot, and the tab shows one when either does. Saved books never do. */
export type MyBooksAttention = Readonly<Record<CirculationSegment, boolean>>;

/**
 * What needs the Member: a Hold ready for pickup (the Holds), and a current
 * Loan that is overdue (the API's word, by its clock) or due tomorrow by the
 * library's calendar (the Loans). Nothing else does.
 */
export function myBooksAttention({ loans, holds, now }: { loans: readonly Loan[]; holds: readonly Hold[]; now: Date }): MyBooksAttention {
  const today = now.toISOString();
  return {
    loans: loans.some(
      (loan) =>
        isCurrentLoan(loan) &&
        (loan.overdue || libraryDaysBetween(today, loan.dueAt) === 1 || (hasExactDueTime(loan.dueAt) && libraryDaysBetween(today, loan.dueAt) === 0)),
    ),
    holds: holds.some((hold) => hold.status === "ready"),
  };
}

/** My Books opens on Holds when a Hold is ready for pickup (unless in-library-only), and on Loans otherwise. */
export function myBooksStartSegment(holds: readonly Hold[], options?: { inLibraryOnly?: boolean }): CirculationSegment {
  if (options?.inLibraryOnly) return "loans";
  return holds.some((hold) => hold.status === "ready") ? "holds" : "loans";
}

/** One line of the circulation strip on Home: what needs the Member soon, and the segment of My Books it leads to. */
export interface CirculationStrip {
  segment: CirculationSegment;
  text: string;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

/** "Thu 5:00 PM", or "5:00 PM today" when `iso` falls on the library day of `now`. */
function deadlineWords(iso: string, now: Date): string {
  if (libraryDaysBetween(now.toISOString(), iso) === 0) return `${formatLibraryTime(iso)} today`;
  const weekday = WEEKDAYS[new Date(Date.parse(iso) + LIBRARY_UTC_OFFSET_HOURS * 3_600_000).getUTCDay()];
  return `${weekday} ${formatLibraryTime(iso)}`;
}

/**
 * The circulation strip on Home, read from the Loans and Holds the API already
 * sent: first the Holds ready for pickup, with the earliest end of a Pickup
 * Window ("1 hold ready for pickup - by Thu 5:00 PM"); then the current Loans
 * due today or tomorrow by the library's calendar ("1 book due tomorrow",
 * "1 book due today by 7:00 PM" for a same-day in-library Loan). Overdue Loans
 * are left out: the Good standing notice already names them.
 */
export function circulationStrips({ loans, holds, now }: { loans: readonly Loan[]; holds: readonly Hold[]; now: Date }): CirculationStrip[] {
  const strips: CirculationStrip[] = [];

  const pickupEnds = holds
    .filter((hold) => hold.status === "ready" && hold.pickupEndsAt !== null)
    .map((hold) => hold.pickupEndsAt as string)
    .sort((a, b) => Date.parse(a) - Date.parse(b));
  const firstEnd = pickupEnds[0];
  if (firstEnd !== undefined) {
    strips.push({ segment: "holds", text: `${counted(pickupEnds.length, "hold")} ready for pickup - by ${deadlineWords(firstEnd, now)}` });
  }

  const today = now.toISOString();
  const dueSoon = loans.filter((loan) => isCurrentLoan(loan) && !loan.overdue && !isLoanOverdue(new Date(loan.dueAt), now));
  const dueToday = dueSoon.filter((loan) => libraryDaysBetween(today, loan.dueAt) === 0);
  const dueTomorrow = dueSoon.filter((loan) => libraryDaysBetween(today, loan.dueAt) === 1);
  if (dueToday.length > 0) {
    const closing = dueToday
      .filter((loan) => hasExactDueTime(loan.dueAt))
      .map((loan) => loan.dueAt)
      .sort((a, b) => Date.parse(a) - Date.parse(b))[0];
    const by = closing === undefined ? "" : ` by ${formatLibraryTime(closing)}`;
    const more = dueTomorrow.length > 0 ? `, ${dueTomorrow.length} tomorrow` : "";
    strips.push({ segment: "loans", text: `${counted(dueToday.length, "book")} due today${by}${more}` });
  } else if (dueTomorrow.length > 0) {
    strips.push({ segment: "loans", text: `${counted(dueTomorrow.length, "book")} due tomorrow` });
  }

  return strips;
}

/** The Returned history offers a search once it holds more than this many Loans. */
export const RETURNED_SEARCH_THRESHOLD = 5;

/** The Returned history opens collapsed while the Member has Loans out (they come first), and expanded when nothing is out. */
export function returnedHistoryOpensExpanded(currentLoanCount: number): boolean {
  return currentLoanCount === 0;
}

/**
 * The search of the Returned history, on the phone: the returned Loans whose
 * Book or authors have a word starting with each word typed, in any order,
 * ignoring case and accents. An empty search keeps them all.
 */
export function searchReturnedLoans(loans: readonly Loan[], query: string): Loan[] {
  const wanted = tokenize(query);
  if (wanted.length === 0) return [...loans];
  return loans.filter((loan) => {
    const words = tokenize([loan.bookTitle, ...loan.bookAuthors].join(" "));
    return wanted.every((part) => words.some((word) => word.startsWith(part)));
  });
}
