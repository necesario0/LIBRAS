import { z } from "zod";

/**
 * The states of a Hold (ADR 0001, spec #2):
 * - `waiting`: in the Book's queue, no Copy set aside yet;
 * - `ready`: a Copy is set aside for the Member and the Pickup Window is running;
 * - `fulfilled`: the Member borrowed the Copy;
 * - `expired`: the Pickup Window passed;
 * - `cancelled`: the Member left the queue.
 */
export const HOLD_STATUSES = ["waiting", "ready", "fulfilled", "expired", "cancelled"] as const;
export type HoldStatus = (typeof HOLD_STATUSES)[number];

/** A Hold still holds a place: it is waiting or ready. A Member has at most one active Hold per Book. */
export function isActiveHold(status: HoldStatus): boolean {
  return status === "waiting" || status === "ready";
}

/** The words a Member reads for each status. */
export const HOLD_STATUS_LABELS: Record<HoldStatus, string> = {
  waiting: "Waiting",
  ready: "Ready for pickup",
  fulfilled: "Borrowed",
  expired: "Expired",
  cancelled: "Cancelled",
};

/** 1st, 2nd, 3rd, 4th, ..., 11th, 12th, 13th, ..., 21st. */
function ordinal(n: number): string {
  const lastTwo = n % 100;
  if (lastTwo >= 11 && lastTwo <= 13) return `${n}th`;
  const suffix = { 1: "st", 2: "nd", 3: "rd" }[n % 10] ?? "th";
  return `${n}${suffix}`;
}

/** A waiting Hold's `queuePosition` in words: "You are next in line", "You are 2nd in line". */
export function holdPlaceInLine(position: number): string {
  return position === 1 ? "You are next in line" : `You are ${ordinal(position)} in line`;
}

/** The words the API and the app both show when a Hold cannot be placed or cancelled. */
export const HOLD_MESSAGES = {
  invalidRequest: "Open the book again and try placing the hold from there.",
  invalidId: "This hold could not be found. Open your holds and try again.",
  cannotBorrow: "Your account type cannot borrow, so it cannot place holds. You can still see which copies are available and visit the library.",
  inLibraryNoHolds: "In-library accounts cannot place holds. You can borrow available copies at the library desk during library hours.",
  copyAvailable: "A copy of this book is available now. Show your Digital ID to the librarian at the desk to borrow it instead of placing a hold.",
  alreadyHeld: "You already have a hold on this book. You can see it in your holds.",
  bookOnLoan: "You have a copy of this book on loan, so you cannot place a hold on it. You can see it in My Books.",
  holdNotFound: "This hold could not be found. Open your holds and try again.",
  notCancellable: "This hold can no longer be cancelled.",
  changed: "This hold changed while it was being cancelled, so nothing was cancelled. Open your holds and try again.",
} as const;

/** One of the Member's Holds. */
export interface Hold {
  id: string;
  bookId: string;
  bookTitle: string;
  /** One entry per author, "Surname, Given". */
  bookAuthors: string[];
  /** The Book's Library of Congress call number, where it stands on the shelf. Null when the catalog has none. */
  lcCallNumber: string | null;
  status: HoldStatus;
  /** When the Hold was placed, ISO 8601, by the API's clock. */
  placedAt: string;
  /**
   * The end of the Pickup Window, ISO 8601: until then a Copy is set aside for the
   * Member. Null while the Hold is waiting, and for a Hold that was never chosen.
   */
  pickupEndsAt: string | null;
  /**
   * The waiting Hold's place in the Book's queue, 1 for the next to be served, in
   * the dispatcher's order (arrival time minus the Account Type's weight, so a
   * Faculty Hold placed later can still come first). It can grow when a Member
   * with more weight joins. Null for a Hold that is not waiting.
   */
  queuePosition: number | null;
}

/** A Hold whose Copy is set aside for the Member, with the end of its Pickup Window. */
export type ReadyHold = Hold & { status: "ready"; pickupEndsAt: string };

/** Whether the Hold is ready for pickup: a Copy is set aside and its Pickup Window is known. */
export function isReadyHold(hold: Hold): hold is ReadyHold {
  return hold.status === "ready" && hold.pickupEndsAt !== null;
}

/** The body of `POST /holds`. */
export const placeHoldRequestSchema = z.object({ bookId: z.uuid() }).strict();
export type PlaceHoldRequest = z.infer<typeof placeHoldRequestSchema>;

/** A Hold id as it appears in `POST /holds/:id/cancel`. */
export const holdIdSchema = z.uuid(HOLD_MESSAGES.invalidId);

/** The body of `POST /holds`: the Hold, now waiting. */
export interface PlaceHoldResponse {
  hold: Hold;
}

/** The body of `GET /members/me/holds`: every Hold of the Member, active ones first and each group newest first. */
export interface MyHoldsResponse {
  holds: Hold[];
}

/** The body of `POST /holds/:id/cancel`: the Hold, now cancelled. */
export interface CancelHoldResponse {
  hold: Hold;
}
