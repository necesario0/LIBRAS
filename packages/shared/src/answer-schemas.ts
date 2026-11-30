import { z } from "zod";
import type { BookDetailResponse, BookSearchResult } from "./catalog.ts";
import { FINE_OUTCOMES } from "./fines.ts";
import type { LoanFine } from "./fines.ts";
import { HOLD_STATUSES } from "./holds.ts";
import type { Hold, MyHoldsResponse } from "./holds.ts";
import { RENEWAL_REFUSALS } from "./loans.ts";
import type { Loan, LoanRenewal, MyLoansResponse } from "./loans.ts";
import type { MemberMeResponse } from "./members.ts";
import type { MySavedBooksResponse, SavedBook } from "./saved-books.ts";
import { ALUMNI_GRADUATION_YEARS, UMAK_COLLEGES, VISITOR_ID_TYPES } from "./sign-up.ts";
import { subjectSchema } from "./subjects.ts";

/**
 * Schemas of the API answers the app keeps on the phone for offline reading: the Member's profile
 * (`GET /members/me`), a Book page (`GET /catalog/books/:id`) and the Member's Loans, Holds and Saved books. The app parses each
 * answer with them where it arrives from the library service, and again where it reads one back
 * from the phone, so nothing inside the app ever holds an answer it has not checked.
 *
 * They are also the one place that copes with a hosted API older than the app (the API is
 * deployed by hand, after the app is built): a field such an API does not send yet is filled
 * with what "none" means for it, so the screens can trust the types. Fields the app does not
 * know are left out.
 *
 * Each schema `satisfies` its type, so the two cannot drift apart.
 */

/** A schema of one of these answers, for code that takes any of them. */
export type AnswerSchema<T> = z.ZodType<T>;

/** The Book's call number on a Loan, Hold or Saved book: an API from before #87 sends none. */
const shelfCallNumber = z.string().nullable().default(null);

const bookSearchResultSchema = z.object({
  id: z.string(),
  title: z.string(),
  authors: z.array(z.string()),
  edition: z.string().nullable(),
  publicationYear: z.number().nullable(),
  isbn: z.string().nullable(),
  lcCallNumber: z.string().nullable(),
  subject: subjectSchema.nullable(),
  availableCopies: z.number(),
  totalCopies: z.number(),
}) satisfies z.ZodType<BookSearchResult>;

export const bookDetailResponseSchema = z.object({
  book: bookSearchResultSchema.extend({
    summary: z.string().nullable(),
    contents: z.string().nullable(),
    // An API from before #85 sends none of the five below: no publisher, no other editions, an empty queue.
    publisher: z.string().nullable().default(null),
    otherEditions: z.array(bookSearchResultSchema).default([]),
    waitingHoldCount: z.number().default(0),
    earliestDueAt: z.string().nullable().default(null),
    hasOverdueLoan: z.boolean().default(false),
  }),
  saved: z.boolean(),
}) satisfies AnswerSchema<BookDetailResponse>;

const loanRenewalSchema = z.discriminatedUnion("renewable", [
  z.object({ renewable: z.literal(true), dueAt: z.string(), last: z.boolean() }),
  z.object({ renewable: z.literal(false), reason: z.enum(RENEWAL_REFUSALS) }),
]) satisfies z.ZodType<LoanRenewal>;

const loanFineSchema = z.object({
  amountCentavos: z.number(),
  daysLate: z.number(),
  dailyRateCentavos: z.number(),
  capCentavos: z.number(),
  final: z.boolean(),
  settlement: z.object({ outcome: z.enum(FINE_OUTCOMES), settledAt: z.string() }).nullable(),
}) satisfies z.ZodType<LoanFine>;

const loanSchema = z.object({
  id: z.string(),
  bookId: z.string(),
  bookTitle: z.string(),
  bookAuthors: z.array(z.string()),
  lcCallNumber: shelfCallNumber,
  accessionNumber: z.string(),
  checkedOutAt: z.string(),
  dueAt: z.string(),
  returnedAt: z.string().nullable(),
  overdue: z.boolean(),
  renewalCount: z.number(),
  renewal: loanRenewalSchema.nullable(),
  fine: loanFineSchema.nullable(),
}) satisfies z.ZodType<Loan>;

export const myLoansResponseSchema = z.object({
  loans: z.array(loanSchema),
  loanLimit: z.number(),
  loanPeriodDays: z.number().nullable(),
  inLibraryOnly: z.boolean(),
}) satisfies AnswerSchema<MyLoansResponse>;

const holdSchema = z.object({
  id: z.string(),
  bookId: z.string(),
  bookTitle: z.string(),
  bookAuthors: z.array(z.string()),
  lcCallNumber: shelfCallNumber,
  status: z.enum(HOLD_STATUSES),
  placedAt: z.string(),
  pickupEndsAt: z.string().nullable(),
  // An API from before the place in line was added sends none.
  queuePosition: z.number().nullable().default(null),
}) satisfies z.ZodType<Hold>;

export const myHoldsResponseSchema = z.object({ holds: z.array(holdSchema) }) satisfies AnswerSchema<MyHoldsResponse>;

const savedBookSchema = z.object({
  bookId: z.string(),
  title: z.string(),
  authors: z.array(z.string()),
  lcCallNumber: shelfCallNumber,
  availableCopies: z.number(),
  totalCopies: z.number(),
  savedAt: z.string(),
}) satisfies z.ZodType<SavedBook>;

export const mySavedBooksResponseSchema = z.object({ savedBooks: z.array(savedBookSchema) }) satisfies AnswerSchema<MySavedBooksResponse>;

/**
 * The Member's profile, checked where the app reads it back from the phone (not on `GET /members/me`
 * itself: the API does not check `details` against the Account Type, and a profile that does not
 * parse must not keep a Member out). Only its shape is checked, not the sign-up rules for each field.
 */
const memberBase = {
  id: z.string(),
  email: z.string(),
  firstName: z.string(),
  middleName: z.string().optional(),
  lastName: z.string(),
  username: z.string(),
  contactNumber: z.string().optional(),
};
const college = z.enum(UMAK_COLLEGES);

export const memberMeResponseSchema = z.object({
  member: z.discriminatedUnion("accountType", [
    z.object({ ...memberBase, accountType: z.literal("umak_student"), details: z.object({ studentNumber: z.string(), college }) }),
    z.object({ ...memberBase, accountType: z.literal("faculty"), details: z.object({ facultyNumber: z.string(), college }) }),
    z.object({ ...memberBase, accountType: z.literal("ntp_employee"), details: z.object({ employeeNumber: z.string(), college }) }),
    z.object({
      ...memberBase,
      accountType: z.literal("visitor"),
      details: z.object({ validIdNumber: z.string(), idType: z.enum(VISITOR_ID_TYPES).optional(), institution: z.string() }),
    }),
    z.object({
      ...memberBase,
      accountType: z.literal("alumni"),
      details: z.object({ yearGraduated: z.enum(ALUMNI_GRADUATION_YEARS), alumniIdNumber: z.string() }),
    }),
  ]),
}) satisfies AnswerSchema<MemberMeResponse>;
