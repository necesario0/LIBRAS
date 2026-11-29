import { DESK_SESSION_MINUTES } from "./digital-id.ts";
import { formatLibraryDay, formatLibraryTime, hasExactDueTime, isCurrentLoan } from "./loans.ts";
import type { Loan } from "./loans.ts";

/**
 * Successfully Borrowed across a Desk session: a Member may borrow several
 * Copies in one visit to the desk, and the screen that opened for the first
 * Loan stacks each later one onto itself. The app sees Loans, not Desk
 * sessions, so it reads the Desk session from the Loans' checkout times: a
 * Desk session ends `DESK_SESSION_MINUTES` after it was last used, so Loans
 * confirmed within that much of each other belong to the same one.
 */

const SESSION_MS = DESK_SESSION_MINUTES * 60_000;

/** One Loan of the Desk session, and how many Copies the Member had out once it was confirmed. */
export interface DeskSessionLoan {
  loan: Loan;
  borrowedCount: number;
}

/**
 * The current Loans of the Desk session of `anchorLoanId` (the Loan the screen
 * opened with), newest first: the Loans chained to it by checkout times at
 * most `DESK_SESSION_MINUTES` apart, before or after it. Empty when the anchor
 * is not among `loans`.
 */
export function deskSessionLoans(loans: readonly Loan[], anchorLoanId: string): DeskSessionLoan[] {
  const anchor = loans.find((loan) => loan.id === anchorLoanId);
  if (anchor === undefined) return [];
  const current = loans.filter(isCurrentLoan);
  const timeline = [...new Set([...current, anchor])].sort((a, b) => Date.parse(a.checkedOutAt) - Date.parse(b.checkedOutAt));

  const at = timeline.indexOf(anchor);
  let first = at;
  while (first > 0 && gap(timeline[first - 1], timeline[first]) <= SESSION_MS) first -= 1;
  let last = at;
  while (last < timeline.length - 1 && gap(timeline[last], timeline[last + 1]) <= SESSION_MS) last += 1;

  return timeline
    .slice(first, last + 1)
    .filter(isCurrentLoan)
    .map((loan) => ({
      loan,
      borrowedCount: current.filter((other) => Date.parse(other.checkedOutAt) <= Date.parse(loan.checkedOutAt)).length,
    }))
    .reverse();
}

function gap(earlier: Loan | undefined, later: Loan | undefined): number {
  if (earlier === undefined || later === undefined) return Number.POSITIVE_INFINITY;
  return Date.parse(later.checkedOutAt) - Date.parse(earlier.checkedOutAt);
}

/** The heading of Successfully Borrowed, in two parts: the second is highlighted. "Successfully Borrowed" for one Book, "2 Books Borrowed" from the second. */
export function borrowedHeading(count: number): { lead: string; highlight: string } {
  return { lead: count >= 2 ? `${count} Books` : "Successfully", highlight: "Borrowed" };
}

/** The return reminder under the Loans, in three parts: the middle one stands out. Null without a Loan. */
export function borrowedReminder(loans: readonly Loan[]): { lead: string; emphasis: string; tail: string } | null {
  const first = [...loans].sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt))[0];
  if (first === undefined) return null;
  const them = loans.length > 1 ? "them" : "it";
  return hasExactDueTime(first.dueAt)
    ? { lead: `Please return ${them} before `, emphasis: formatLibraryTime(first.dueAt), tail: " today to avoid a fine." }
    : { lead: `Please return ${them} by `, emphasis: formatLibraryDay(first.dueAt), tail: " to avoid a fine." };
}
