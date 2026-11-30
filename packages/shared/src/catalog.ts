import { z } from "zod";
import { HOUR_MS } from "./durations.ts";
import { CATALOG_SORTS } from "./search/editions.ts";
import type { CatalogSort } from "./search/editions.ts";
import type { CatalogSuggestion } from "./search/suggestions.ts";
import { LIBRARY_UTC_OFFSET_HOURS, formatLibraryDay } from "./loans.ts";
import { SUBJECTS } from "./subjects.ts";
import type { Subject } from "./subjects.ts";

export const CATALOG_SEARCH_MAX_QUERY_LENGTH = 100;
export const CATALOG_SEARCH_DEFAULT_LIMIT = 20;
export const CATALOG_SEARCH_MAX_LIMIT = 50;

/** The words the API and the app both show for a search that cannot run. */
export const CATALOG_SEARCH_MESSAGES = {
  queryRequired: "Type a title, an author, an ISBN or a call number to search.",
  queryTooLong: `Search for at most ${CATALOG_SEARCH_MAX_QUERY_LENGTH} characters at a time.`,
  invalid: "Check what you typed and try again.",
} as const;

/**
 * Most borrowed counts the Loans confirmed in this many days up to now (a
 * rolling window), so a Book that was popular years ago does not stay on top.
 * The Home shelves use the same window.
 */
export const MOST_BORROWED_WINDOW_DAYS = 180;

/** What the Sort menu calls each order. */
export const CATALOG_SORT_LABELS: Record<CatalogSort, string> = {
  best: "Best match",
  newest: "Newest edition",
  title: "Title A to Z",
  borrowed: "Most borrowed",
};

/** How a browse (filters with no search words) is ordered unless the Member picks another sort: Best match needs words. */
export const BROWSE_SORT: CatalogSort = "borrowed";

/** Whether a search for `query` with these filters is a browse: no words, and a filter that narrows the catalog. */
export function isBrowse(query: string, filters: CatalogSearchFilters): boolean {
  return query.trim() === "" && anyFilterOn(filters);
}

/** The sort a search runs with: Best match turns into Most borrowed for a browse, as the API does. */
export function effectiveCatalogSort(query: string, filters: CatalogSearchFilters): CatalogSort {
  return isBrowse(query, filters) && filters.sort === "best" ? BROWSE_SORT : filters.sort;
}

/** The orders the Sort menu offers: all four, but no Best match for a browse. */
export function catalogSortsFor(query: string, filters: CatalogSearchFilters): CatalogSort[] {
  return isBrowse(query, filters) ? CATALOG_SORTS.filter((sort) => sort !== "best") : [...CATALOG_SORTS];
}

/**
 * The Published filter as the Member picks it: any time, the last 5 or 10 years
 * (counted back from the library's current year), or a custom range of years
 * with both ends included.
 */
export type PublishedFilter = { kind: "any" } | { kind: "last"; years: 5 | 10 } | { kind: "between"; from: number; to: number };

/** How a Member narrows and orders search results. The query string carries them; anything left out takes its default. */
export interface CatalogSearchFilters {
  sort: CatalogSort;
  /** Only rows whose shown edition has a Copy on the shelf now. */
  availableNow: boolean;
  /** Older editions of a work fold into the row of its newest edition. */
  latestEditionOnly: boolean;
  /** Only Books in one of these Subjects. Empty: any Book, also one with no Subject. */
  subjects: readonly Subject[];
  /** Only Books published in these years. Anything but `any` leaves out Books with no year. */
  published: PublishedFilter;
}

export const DEFAULT_CATALOG_SEARCH_FILTERS: Readonly<CatalogSearchFilters> = {
  sort: "best",
  availableNow: false,
  latestEditionOnly: true,
  subjects: [],
  published: { kind: "any" },
};

/** The earliest and latest year a Published filter can name: four-digit years. */
export const PUBLISHED_YEAR_MIN = 1000;
export const PUBLISHED_YEAR_MAX = 9999;

/** The library's calendar year (Manila time) at `now`. */
export function libraryYear(now: Date): number {
  return new Date(now.getTime() + LIBRARY_UTC_OFFSET_HOURS * HOUR_MS).getUTCFullYear();
}

/**
 * The years a Published filter keeps, both ends included; null for an open end.
 * "Last 5 years" in 2026 starts at 2021, as the approved preview counts it.
 */
export function publishedYears(published: PublishedFilter, currentYear: number): { from: number | null; to: number | null } {
  switch (published.kind) {
    case "any":
      return { from: null, to: null };
    case "last":
      return { from: currentYear - published.years, to: null };
    case "between":
      return { from: published.from, to: published.to };
  }
}

/**
 * How many filters of the Filters sheet are on (each Subject counts once, and "All editions" when
 * Latest edition only is off): the number on the Filters chip. Sort, Available now and Published
 * have their own chips, so they are not counted.
 */
export function activeFilterCount(filters: CatalogSearchFilters): number {
  return filters.subjects.length + (filters.latestEditionOnly ? 0 : 1);
}

/** Whether any filter narrows the search: Available now, Published, or a filter of the Filters sheet. The sort does not narrow. */
export function anyFilterOn(filters: CatalogSearchFilters): boolean {
  return filters.availableNow || filters.published.kind !== "any" || activeFilterCount(filters) > 0;
}

/** How the Published chip and its sheet name a choice: "Any time", "Last 5 years" or "2016 to 2026". */
export function publishedFilterLabel(published: PublishedFilter): string {
  switch (published.kind) {
    case "any":
      return "Any time";
    case "last":
      return `Last ${published.years} years`;
    case "between":
      return `${published.from} to ${published.to}`;
  }
}

/** A yes-or-no switch in the query string: exactly "true" or "false", or left out for its default. */
const queryFlag = (fallback: boolean) =>
  z
    .enum(["true", "false"], { error: CATALOG_SEARCH_MESSAGES.invalid })
    .optional()
    .transform((value) => (value === undefined ? fallback : value === "true"));

/** A year in the query string: a whole four-digit number, or left out. */
const queryYear = z.coerce
  .number({ error: CATALOG_SEARCH_MESSAGES.invalid })
  .int(CATALOG_SEARCH_MESSAGES.invalid)
  .min(PUBLISHED_YEAR_MIN, CATALOG_SEARCH_MESSAGES.invalid)
  .max(PUBLISHED_YEAR_MAX, CATALOG_SEARCH_MESSAGES.invalid)
  .optional();

const querySubject = z.enum(SUBJECTS, { error: CATALOG_SEARCH_MESSAGES.invalid });

/** Where a page of rows starts in the query string: a whole number from 0, or left out for the first row. */
const queryOffset = z
  .string({ error: CATALOG_SEARCH_MESSAGES.invalid })
  .regex(/^\d+$/, CATALOG_SEARCH_MESSAGES.invalid)
  .optional()
  .transform((value) => (value === undefined ? 0 : Number(value)));

/** The filters a read query string carries, as the app holds them: a year range reads back as a custom Published range. */
function queryFilters(query: {
  sort: CatalogSort;
  availableNow: boolean;
  latestEditionOnly: boolean;
  subject: Subject[];
  publishedFrom?: number | undefined;
  publishedTo?: number | undefined;
}): CatalogSearchFilters {
  const { publishedFrom: from, publishedTo: to } = query;
  return {
    sort: query.sort,
    availableNow: query.availableNow,
    latestEditionOnly: query.latestEditionOnly,
    subjects: query.subject,
    published: from === undefined && to === undefined ? { kind: "any" } : { kind: "between", from: from ?? PUBLISHED_YEAR_MIN, to: to ?? PUBLISHED_YEAR_MAX },
  };
}

/**
 * The query string of `GET /catalog/search`. `subject` may repeat (a Book in any
 * of them matches); `publishedFrom` and `publishedTo` are years, both included.
 *
 * `q` may be left out or blank when a filter narrows the catalog (Available now, a Subject,
 * a year, or all editions): that is a browse. A browse has no best match, so it is ordered by
 * Most borrowed unless another sort is asked for. `offset` is where the page of `limit` rows starts.
 */
export const catalogSearchQuerySchema = z
  .object({
    q: z
      .string({ error: CATALOG_SEARCH_MESSAGES.queryRequired })
      .trim()
      .max(CATALOG_SEARCH_MAX_QUERY_LENGTH, CATALOG_SEARCH_MESSAGES.queryTooLong)
      .default(""),
    limit: z.coerce
      .number({ error: CATALOG_SEARCH_MESSAGES.invalid })
      .int(CATALOG_SEARCH_MESSAGES.invalid)
      .min(1, CATALOG_SEARCH_MESSAGES.invalid)
      .max(CATALOG_SEARCH_MAX_LIMIT, CATALOG_SEARCH_MESSAGES.invalid)
      .default(CATALOG_SEARCH_DEFAULT_LIMIT),
    offset: queryOffset,
    sort: z.enum(CATALOG_SORTS, { error: CATALOG_SEARCH_MESSAGES.invalid }).default(DEFAULT_CATALOG_SEARCH_FILTERS.sort),
    availableNow: queryFlag(DEFAULT_CATALOG_SEARCH_FILTERS.availableNow),
    latestEditionOnly: queryFlag(DEFAULT_CATALOG_SEARCH_FILTERS.latestEditionOnly),
    subject: z
      .union([querySubject, z.array(querySubject)])
      .optional()
      .transform((value): Subject[] => (value === undefined ? [] : [...new Set(Array.isArray(value) ? value : [value])])),
    publishedFrom: queryYear,
    publishedTo: queryYear,
  })
  .refine((query) => query.publishedFrom === undefined || query.publishedTo === undefined || query.publishedFrom <= query.publishedTo, {
    error: CATALOG_SEARCH_MESSAGES.invalid,
  })
  // No words is a browse, which needs a filter that narrows the catalog, and has no best match: as the app decides (`isBrowse`).
  .refine((query) => query.q !== "" || anyFilterOn(queryFilters(query)), { error: CATALOG_SEARCH_MESSAGES.queryRequired })
  .transform((query) => ({ ...query, sort: effectiveCatalogSort(query.q, queryFilters(query)) }));

/** A search as the API runs it once the query string is read: everything but the query text. */
export type CatalogSearchCriteria = Omit<z.output<typeof catalogSearchQuerySchema>, "q">;

/** One page of a catalog search as the app asks for it: an empty `query` is a browse, `offset` is where the page of `limit` rows starts. */
export interface CatalogSearchPage {
  query: string;
  filters: CatalogSearchFilters;
  limit?: number;
  offset?: number;
}

/**
 * The query string of a search page, as `GET /catalog/search` reads it. Filters at their default are
 * left out, and so are an empty `query` (a browse) and offset 0. `now` places "last 5 years" on the library calendar.
 */
export function catalogSearchQueryString({ query, filters, limit, offset = 0, now }: CatalogSearchPage & { now: Date }): string {
  const params = new URLSearchParams(query === "" ? {} : { q: query });
  if (limit !== undefined) params.set("limit", String(limit));
  if (offset > 0) params.set("offset", String(offset));
  if (filters.sort !== DEFAULT_CATALOG_SEARCH_FILTERS.sort) params.set("sort", filters.sort);
  if (filters.availableNow !== DEFAULT_CATALOG_SEARCH_FILTERS.availableNow) params.set("availableNow", String(filters.availableNow));
  if (filters.latestEditionOnly !== DEFAULT_CATALOG_SEARCH_FILTERS.latestEditionOnly) {
    params.set("latestEditionOnly", String(filters.latestEditionOnly));
  }
  for (const subject of filters.subjects) params.append("subject", subject);
  const years = publishedYears(filters.published, libraryYear(now));
  if (years.from !== null) params.set("publishedFrom", String(years.from));
  if (years.to !== null) params.set("publishedTo", String(years.to));
  return params.toString();
}

export type CatalogSearchQuery = z.input<typeof catalogSearchQuerySchema>;

/**
 * Where a Copy is: on the shelf (`available`), out with a Member (`on_loan`), or
 * on the hold shelf for the Member of a ready Hold (`set_aside`). Only an
 * available Copy counts towards a Book's availability.
 */
export const COPY_STATUSES = ["available", "on_loan", "set_aside"] as const;
export type CopyStatus = (typeof COPY_STATUSES)[number];

/** One Book in a search result. Availability is read live; it is not part of the search index. */
export interface BookSearchResult {
  id: string;
  title: string;
  /** One entry per author, "Surname, Given". */
  authors: string[];
  edition: string | null;
  publicationYear: number | null;
  isbn: string | null;
  lcCallNumber: string | null;
  /** Worked out from the LC call number (`subjectFor`); null when the Book has none or its class is not in the table. */
  subject: Subject | null;
  /** Copies that can be borrowed now. */
  availableCopies: number;
  totalCopies: number;
}

/** One row of search results: the Book it shows and, when editions are folded, the older editions of the same work. */
export interface CatalogSearchRow extends BookSearchResult {
  /** Newest first. Empty when no other edition of the work matched, or when Latest edition only is off. */
  olderEditions: BookSearchResult[];
}

/**
 * The body of `GET /catalog/search`. No match is a normal answer with an empty
 * `results`, not an error: a failure is an `ApiErrorBody` with a 4xx or 5xx status.
 */
export interface CatalogSearchResponse {
  /** The query as the API understood it (trimmed). */
  query: string;
  /** How many rows matched, after editions were folded and Available now applied. `results` holds at most `limit` of them, in the order asked for. */
  total: number;
  results: CatalogSearchRow[];
}

/**
 * The line over the results: "12 results", "1 result", or "Showing 20 of 64 results" while more
 * can be loaded, and whether older editions were folded into the rows shown.
 */
export function catalogResultCount(response: { total: number; results: ReadonlyArray<{ olderEditions: readonly unknown[] }> }): string {
  const { total, results } = response;
  const count = total === 1 ? "1 result" : total > results.length ? `Showing ${results.length} of ${total} results` : `${total} results`;
  return results.some((row) => row.olderEditions.length > 0) ? `${count} · older editions folded in` : count;
}

/** The body of `GET /catalog/subjects`: the Subjects with at least one Book in the catalog, in table order (`SUBJECTS`). */
export interface CatalogSubjectsResponse {
  subjects: Subject[];
}

/** The words the API and the app both show when a Book cannot be opened. */
export const BOOK_MESSAGES = {
  invalidId: "This link to a Book is not valid. Search for the Book again.",
  notFound: "We could not find this Book. It may have been removed from the catalog.",
} as const;

/** A Book id as it appears in `GET /catalog/books/:id`. */
export const bookIdSchema = z.uuid(BOOK_MESSAGES.invalidId);

/**
 * One Book with its details and Copy counts: the fields a search result carries, plus the Book's
 * own texts, its other editions, and its queue as counts and dates that name no Member.
 */
export interface BookDetail extends BookSearchResult {
  /** What the Book is about, plain text as the library wrote it (line breaks kept). Null when the catalog has none. Search does not use it. */
  summary: string | null;
  /** The Book's table of contents, plain text as the library wrote it. Null when the catalog has none. Search does not use it. */
  contents: string | null;
  /** The publisher as the library's accession list names it, for a citation. Null when the catalog has none. */
  publisher: string | null;
  /** The other Books of the same work (`workKey`) anywhere in the catalog, newest edition first (no year last). Empty when there are none. */
  otherEditions: BookSearchResult[];
  /** How many Holds wait in the Book's queue. A count only: never who placed them. */
  waitingHoldCount: number;
  /** The earliest due date still to come among the Book's Copies out on Loan (ISO 8601), or null when none is out or each one out is overdue. */
  earliestDueAt: string | null;
  /** Whether a Copy of the Book is out on a Loan past its due date. */
  hasOverdueLoan: boolean;
}

/**
 * The chapters of a Book's table of contents, one per entry: the catalog writes
 * them in one run separated by `--` (MARC style). Each is trimmed and empty ones
 * (a trailing or doubled separator) are dropped. Contents with no separator come
 * back as one entry, line breaks kept; blank contents give none.
 */
export function contentsChapters(contents: string): string[] {
  return contents
    .split("--")
    .map((chapter) => chapter.trim())
    .filter((chapter) => chapter !== "");
}

/**
 * The availability tag of the Book page (approved Tier 3 preview): how many
 * Copies are on the shelf out of all of them, "None available" when every Copy
 * is out or set aside, and "No copies" for a Book the library has none of.
 */
export function bookAvailabilityLabel(book: Pick<BookDetail, "availableCopies" | "totalCopies">): string {
  if (book.totalCopies === 0) return "No copies";
  if (book.availableCopies === 0) return "None available";
  return `${book.availableCopies} of ${book.totalCopies} available`;
}

/**
 * The queue line of the Book page for a Book with no Copy on the shelf, shown to every Account
 * Type: how many Holds wait, then when a Copy should come back. "2 waiting - next copy due Dec 3";
 * "2 waiting - copy overdue" when a Copy out is past due; the count alone when no Copy is out
 * (each is set aside on the hold shelf). Null while a Copy is on the shelf, and for a Book the
 * library has no Copy of.
 *
 * Never a date in the past: the answer may be older than `now` (a page kept offline, or left
 * open), so a due date `now` has passed reads as an overdue Copy too.
 */
export function bookQueueLabel(
  book: Pick<BookDetail, "availableCopies" | "totalCopies" | "waitingHoldCount" | "earliestDueAt" | "hasOverdueLoan">,
  now: Date,
): string | null {
  if (book.availableCopies > 0 || book.totalCopies === 0) return null;
  const waiting = book.waitingHoldCount === 0 ? "No one waiting" : `${book.waitingHoldCount} waiting`;
  const { earliestDueAt } = book;
  if (book.hasOverdueLoan || (earliestDueAt !== null && Date.parse(earliestDueAt) <= now.getTime())) return `${waiting} - copy overdue`;
  return earliestDueAt === null ? waiting : `${waiting} - next copy due ${formatLibraryDay(earliestDueAt)}`;
}

/** The body of `GET /catalog/books/:id`. Availability is read live from the Copies. */
export interface BookDetailResponse {
  book: BookDetail;
  /** Whether the signed-in Member has saved this Book (a Saved book). */
  saved: boolean;
}

/** Suggestions start at this many characters. */
export const CATALOG_SUGGEST_MIN_LENGTH = 2;
/** The most suggestions one answer holds. */
export const CATALOG_SUGGEST_LIMIT = 5;

export const CATALOG_SUGGEST_MESSAGES = {
  tooShort: `Type at least ${CATALOG_SUGGEST_MIN_LENGTH} characters to get suggestions.`,
  invalid: CATALOG_SEARCH_MESSAGES.invalid,
} as const;

/** The query string of `GET /catalog/suggestions`. */
export const catalogSuggestQuerySchema = z.object({
  q: z
    .string({ error: CATALOG_SUGGEST_MESSAGES.tooShort })
    .trim()
    .min(CATALOG_SUGGEST_MIN_LENGTH, CATALOG_SUGGEST_MESSAGES.tooShort)
    .max(CATALOG_SEARCH_MAX_QUERY_LENGTH, CATALOG_SEARCH_MESSAGES.queryTooLong),
});

/**
 * The body of `GET /catalog/suggestions`: up to `CATALOG_SUGGEST_LIMIT` titles
 * (each with the Book it opens) and author names, best first. A title opens its
 * Book; an author runs a search for that author. Only titles and author names:
 * never an accession number, barcode or ISBN.
 */
export interface CatalogSuggestionsResponse {
  /** The query as the API understood it (trimmed). */
  query: string;
  suggestions: CatalogSuggestion[];
}
