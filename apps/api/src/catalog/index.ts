import {
  DAY_MS,
  HOME_SHELF_LENGTH,
  MOST_BORROWED_WINDOW_DAYS,
  SUBJECTS,
  arrangeCatalogResults,
  buildCatalogIndexAsync,
  canBorrow,
  homeShelfCopy,
  isInLibraryOnlyAccount,
  memberCollege,
  pickSuggestions,
  subjectFor,
  tokenize,
  topSubject,
  workKey,
} from "@libras/shared";
import type {
  BookDetail,
  BookSearchResult,
  CatalogIndex,
  CatalogSearchCriteria,
  CatalogSearchRow,
  CatalogSuggestion,
  HomeShelf,
  IndexedBook,
  MemberProfile,
  Subject,
} from "@libras/shared";
import type { Clock } from "../clock.ts";
import { withTransaction } from "../db.ts";
import type { Database } from "../db.ts";
import type { Logger } from "../logger.ts";

/** How many best-matching Books suggestions are drawn from: enough for 5 distinct titles and authors. */
const SUGGEST_CANDIDATES = 30;

/** How many shelf candidates have their Copies counted per query while filling the Available now shelf. */
const AVAILABILITY_CHUNK = 100;

/**
 * A Book as the catalog snapshot keeps it: what a result row shows, plus when
 * it was added and its work (`workKey`). Copy counts are never stored here:
 * they change with every Loan and are read live.
 */
interface CatalogBook extends BookSearchResult {
  addedAt: number;
  work: string;
}

/** A built index, the catalog books and Subjects, and the revision they were built from. */
interface Snapshot {
  revision: bigint;
  index: CatalogIndex;
  /** Worked out from the call numbers when the snapshot is built (nothing is stored), in table order. */
  subjects: Subject[];
  /** Every indexed Book, sorted most recently added first, with its Subject and work. */
  books: CatalogBook[];
  /** The Books of each work (`workKey`), for the other editions of a Book. */
  works: Map<string, string[]>;
  /** Newest-added first, editions folded into their newest edition, for the whole catalog (null) or one Subject. */
  foldedNewest: Map<Subject | null, CatalogBook[]>;
}

export interface CatalogSearchOutcome {
  /** Rows after the Subject and Published filters, folding and Available now, before `offset` and `limit`. */
  total: number;
  results: CatalogSearchRow[];
}

/** Loans per work (`workKey`), so the editions of one work add up for Home shelves. */
type WorkLoans = ReadonlyMap<string, number>;

/**
 * Unified catalog module for the API (ADR 0001, ADR 0013): search, suggestions,
 * Subjects, Book detail, and Home shelves all read from one repeatable-read
 * `Snapshot` per `catalog_revision`.
 *
 * Searches, suggestions, Subjects, and Book detail use stale-while-revalidating
 * reads so an in-flight search never waits for a rebuild. Home shelves require
 * the current revision so a freshly added Book shows up immediately. Copy
 * counts (availability) and Loan counts are always read live.
 */
export class Catalog {
  readonly #db: Database;
  readonly #logger: Logger;
  readonly #clock: Clock;
  #current: Snapshot | undefined;
  #rebuilding: Promise<Snapshot> | undefined;

  constructor(db: Database, logger: Logger, clock: Clock) {
    this.#db = db;
    this.#logger = logger;
    this.#clock = clock;
  }

  /** Builds the first snapshot ahead of the first request. A failure is logged and the next call tries again. */
  async warm(): Promise<void> {
    try {
      await this.#snapshot("stale-ok");
    } catch (error) {
      this.#logger.error("Could not build the catalog snapshot at startup", error);
    }
  }

  /** Rebuilds the snapshot from the catalog as it is now and waits for the swap. For callers that must see a change at once, such as end-to-end fixtures. */
  async refresh(): Promise<void> {
    const latest = await this.#latestRevision();
    let built = await this.#startRebuild();
    while (built.revision < latest) built = await this.#startRebuild();
  }

  /**
   * One Book with its Copy counts and texts, read live from the database (not from the snapshot), or
   * undefined when there is no such Book. With it: the other editions of its work (which Books
   * share a work comes from the snapshot, so a Book just added joins a moment later; their Copy
   * counts are live), and its queue as plain counts and dates, read through the API's own
   * connection so that no Member's Hold or Loan is ever named.
   */
  async book(id: string): Promise<BookDetail | undefined> {
    const now = this.#clock.now();
    const [rows, texts, queue, snapshot] = await Promise.all([
      this.#booksWithCopyCounts([id]),
      this.#db.query<{ summary: string | null; contents: string | null; publisher: string | null }>(
        "select summary, contents, publisher from public.books where id = $1",
        [id],
      ),
      this.#db.query<{ waiting_holds: number; earliest_due_at: Date | null; has_overdue_loan: boolean }>(
        `select (select count(*)::int from public.holds where book_id = $1 and status = 'waiting') as waiting_holds,
                min(l.due_at) filter (where l.due_at >= $2) as earliest_due_at,
                coalesce(bool_or(l.due_at < $2), false) as has_overdue_loan
           from public.loans l
           join public.copies c on c.id = l.copy_id
          where c.book_id = $1 and l.returned_at is null`,
        [id, now],
      ),
      this.#snapshot("stale-ok"),
    ]);
    const row = rows[0];
    const text = texts.rows[0];
    const counts = queue.rows[0];
    if (!row || !text || !counts) return undefined;
    const book = toResult(row);
    const work = workKey(book.title, book.authors);
    const editionIds = (snapshot.works.get(work) ?? []).filter((other) => other !== id);
    const editions = editionIds.length === 0 ? [] : (await this.#booksWithCopyCounts(editionIds)).map(toResult);
    return {
      ...book,
      summary: text.summary,
      contents: text.contents,
      publisher: text.publisher,
      otherEditions: newestThenTitle(editions.filter((edition) => workKey(edition.title, edition.authors) === work)),
      waitingHoldCount: counts.waiting_holds,
      earliestDueAt: counts.earliest_due_at?.toISOString() ?? null,
      hasOverdueLoan: counts.has_overdue_loan,
    };
  }

  /** The Subjects that have at least one Book, in table order, as of the current snapshot. */
  async subjects(): Promise<Subject[]> {
    return (await this.#snapshot("stale-ok")).subjects;
  }

  /**
   * The rows for `query`: first only the Books in one of `subject` (when any is given) and published
   * from `publishedFrom` to `publishedTo`; then editions of one work folded when `latestEditionOnly`
   * (so a year filter can leave an older edition as the row); then only rows whose shown edition has
   * a Copy on the shelf when `availableNow`, in the order `sort` asks for. The page is the `limit` rows
   * from `offset`, cut after folding so a work never splits across pages; `total` counts every row.
   *
   * An empty `query` is a browse: every indexed Book the filters keep, ties in any sort broken by
   * the newest edition, then title A to Z (the schema has already turned Best match into Most borrowed).
   */
  async search(query: string, { limit, offset, subject, publishedFrom, publishedTo, ...filters }: CatalogSearchCriteria): Promise<CatalogSearchOutcome> {
    const snapshot = await this.#snapshot("stale-ok");
    const subjects = new Set(subject);
    const browsing = query === "";
    const ids = browsing
      ? snapshot.books.flatMap((book) => (subjects.size === 0 || (book.subject !== null && subjects.has(book.subject)) ? [book.id] : []))
      : snapshot.index.search(query).hits.map((hit) => hit.bookId);
    if (ids.length === 0) return { total: 0, results: [] };

    const [rows, loansInWindow] = await Promise.all([
      this.#booksWithCopyCounts(ids),
      filters.sort === "borrowed" ? this.#bookLoansInWindow(ids) : undefined,
    ]);
    const byId = new Map(rows.map((row) => [row.id, toResult(row)]));
    const chosen = (book: BookSearchResult) =>
      (subjects.size === 0 || (book.subject !== null && subjects.has(book.subject))) &&
      (publishedFrom === undefined || (book.publicationYear !== null && book.publicationYear >= publishedFrom)) &&
      (publishedTo === undefined || (book.publicationYear !== null && book.publicationYear <= publishedTo));
    // Best-match order, or for a browse the order ties fall back on. A Book deleted since the snapshot was built is simply left out.
    const matched = ids.flatMap((id) => byId.get(id) ?? []).filter(chosen);
    const ranked = browsing ? newestThenTitle(matched) : matched;
    const arranged = arrangeCatalogResults(ranked, { ...filters, loansInWindow });
    return {
      total: arranged.length,
      results: arranged.slice(offset, offset + limit).map(({ book, olderEditions }) => ({ ...book, olderEditions })),
    };
  }

  /**
   * Up to `limit` suggestions for a query still being typed: Book titles (each with its Book id)
   * and author names, from the same typo-tolerant index as `search`. Only the Books' titles and
   * authors are read, so no accession number, barcode or ISBN can reach a suggestion.
   */
  async suggest(query: string, limit: number): Promise<CatalogSuggestion[]> {
    const { index } = await this.#snapshot("stale-ok");
    const { hits } = index.suggest(query, { limit: SUGGEST_CANDIDATES });
    if (hits.length === 0) return [];
    const { rows } = await this.#db.query<{ id: string; title: string; authors: string[] }>(
      "select id, title, authors from public.books where id = any($1::uuid[])",
      [hits.map((hit) => hit.bookId)],
    );
    const byId = new Map(rows.map((row) => [row.id, row]));
    // Keep the ranking. A Book deleted since the snapshot was built is simply left out.
    const matched = hits.flatMap((hit) => byId.get(hit.bookId) ?? []);
    return pickSuggestions(query, matched, limit);
  }

  /**
   * The shelves of Home for a Member, in the order Home shows them. A shelf with no Books is
   * left out. Every shelf holds at most `HOME_SHELF_LENGTH` Books and folds the editions of one
   * work into its newest edition (the same fold as search, `arrangeCatalogResults`).
   *
   * - New arrivals: the Books added to the catalog most recently, newest first.
   * - Popular: the Books most borrowed in the last `MOST_BORROWED_WINDOW_DAYS` days by Members of
   *   the Member's college; the whole library for a Member with no college. Editions of a work
   *   add up.
   * - Available now: Books whose shown edition has a Copy on the shelf, in the Subject the Member
   *   has borrowed most, most borrowed first (by every Member). A Member who cannot borrow, or who
   *   has no Loans yet (or none of a Book with a Subject), gets the whole library instead.
   */
  async homeShelves(member: MemberProfile): Promise<HomeShelf[]> {
    const college = memberCollege(member);
    const mayBorrow = canBorrow(member.accountType);
    const inLibraryOnly = isInLibraryOnlyAccount(member.accountType);
    const since = new Date(this.#clock.now().getTime() - MOST_BORROWED_WINDOW_DAYS * DAY_MS);

    const [snapshot, collegeLoans, libraryLoans, borrowedSubjects] = await Promise.all([
      this.#snapshot("current"),
      this.#workLoansInWindow(since, college),
      // A Member with no college has the whole library for both shelves: one read.
      college === null ? undefined : this.#workLoansInWindow(since, null),
      mayBorrow ? this.#borrowedSubjects(member.id) : Promise.resolve([]),
    ]);
    const subject = topSubject(borrowedSubjects);

    const newArrivals = foldedNewest(snapshot, null).slice(0, HOME_SHELF_LENGTH);
    const popular = foldMostBorrowed(snapshot.books, collegeLoans).slice(0, HOME_SHELF_LENGTH);
    const availableNow = await this.#availableNowShelf(snapshot, subject, libraryLoans ?? collegeLoans);
    const counted = await this.#withCopyCounts([...newArrivals, ...popular]);

    const shelves: HomeShelf[] = [];
    const add = (shelf: Omit<HomeShelf, "books">, books: BookSearchResult[]) => {
      if (books.length > 0) shelves.push({ ...shelf, books });
    };
    add({ kind: "new_arrivals", ...homeShelfCopy({ kind: "new_arrivals" }) }, newArrivals.map((book) => counted(book)));
    add({ kind: "popular", ...homeShelfCopy({ kind: "popular", college }) }, popular.map((book) => counted(book)));
    add({ kind: "available_now", ...homeShelfCopy({ kind: "available_now", subject, canBorrow: mayBorrow, inLibraryOnly }) }, availableNow);
    return shelves;
  }

  /**
   * Available now: the Member's Subject (or the whole library), most borrowed works first, then the
   * rest newest first, folded, keeping the Books with a Copy on the shelf. Copies are counted live,
   * a chunk of candidates at a time, until the shelf is full.
   */
  async #availableNowShelf(snapshot: Snapshot, subject: Subject | null, loans: WorkLoans): Promise<BookSearchResult[]> {
    const pool = subject === null ? snapshot.books : snapshot.books.filter((book) => book.subject === subject);
    const borrowed = foldMostBorrowed(pool, loans);
    const borrowedWorks = new Set(borrowed.map((book) => book.work));
    const rest = foldedNewest(snapshot, subject).filter((book) => !borrowedWorks.has(book.work));
    const candidates = [...borrowed, ...rest];

    const shelf: BookSearchResult[] = [];
    for (let start = 0; start < candidates.length && shelf.length < HOME_SHELF_LENGTH; start += AVAILABILITY_CHUNK) {
      const chunk = candidates.slice(start, start + AVAILABILITY_CHUNK);
      const counted = await this.#withCopyCounts(chunk);
      for (const book of chunk) {
        const row = counted(book);
        if (row.availableCopies > 0) shelf.push(row);
        if (shelf.length === HOME_SHELF_LENGTH) break;
      }
    }
    return shelf;
  }

  /** Live Copy counts (total and available) for the given Book ids. */
  async #copyCounts(ids: readonly string[]): Promise<Map<string, { total: number; available: number }>> {
    const counts = new Map<string, { total: number; available: number }>();
    if (ids.length === 0) return counts;
    const { rows } = await this.#db.query<{ book_id: string; total: number; available: number }>(
      `select book_id, count(*)::int as total, (count(*) filter (where status = 'available'))::int as available
         from public.copies
        where book_id = any($1::uuid[])
        group by book_id`,
      [ids],
    );
    for (const row of rows) counts.set(row.book_id, { total: row.total, available: row.available });
    return counts;
  }

  /** Reads the Copy counts of `books` now, and returns a function giving each Book as a result row with them. */
  async #withCopyCounts(books: readonly CatalogBook[]): Promise<(book: CatalogBook) => BookSearchResult> {
    const ids = [...new Set(books.map((book) => book.id))];
    const counts = await this.#copyCounts(ids);
    return ({ addedAt: _addedAt, work: _work, ...book }) => {
      const count = counts.get(book.id);
      return { ...book, totalCopies: count?.total ?? 0, availableCopies: count?.available ?? 0 };
    };
  }

  /** How many Loans of each of these Books were confirmed in the Most borrowed window up to now. Books with none are left out. */
  async #bookLoansInWindow(ids: readonly string[]): Promise<Map<string, number>> {
    if (ids.length === 0) return new Map();
    const since = new Date(this.#clock.now().getTime() - MOST_BORROWED_WINDOW_DAYS * DAY_MS);
    const { rows } = await this.#db.query<{ book_id: string; loans: number }>(
      `select c.book_id, count(*)::int as loans
         from public.loans l
         join public.copies c on c.id = l.copy_id
        where l.checked_out_at > $2 and c.book_id = any($1::uuid[])
        group by c.book_id`,
      [ids, since],
    );
    return new Map(rows.map((row) => [row.book_id, row.loans]));
  }

  /**
   * Loans confirmed since `since`, counted per work (`workKey`) by Members of `college`, or by
   * every Member when `college` is null. The college is read from `members.details`.
   */
  async #workLoansInWindow(since: Date, college: string | null): Promise<Map<string, number>> {
    const { rows } = await this.#db.query<{ title: string; authors: string[]; loans: number }>(
      `select b.title, b.authors, count(*)::int as loans
         from public.loans l
         join public.copies c on c.id = l.copy_id
         join public.books b on b.id = c.book_id
         join public.members m on m.user_id = l.member_id
        where l.checked_out_at > $1 and ($2::text is null or m.details ->> 'college' = $2)
        group by b.id`,
      [since, college],
    );
    const loans = new Map<string, number>();
    for (const row of rows) {
      const key = workKey(row.title, row.authors);
      loans.set(key, (loans.get(key) ?? 0) + row.loans);
    }
    return loans;
  }

  /** The Subject of the Book of each Loan the Member ever had (null when the Book has none). */
  async #borrowedSubjects(memberId: string): Promise<Array<Subject | null>> {
    const { rows } = await this.#db.query<{ lc_call_number: string | null }>(
      `select b.lc_call_number
         from public.loans l
         join public.copies c on c.id = l.copy_id
         join public.books b on b.id = c.book_id
        where l.member_id = $1`,
      [memberId],
    );
    return rows.map((row) => subjectFor(row.lc_call_number));
  }

  /** These Books (in no particular order) with how many Copies each has and how many are available, read live. */
  async #booksWithCopyCounts(ids: readonly string[]): Promise<BookRow[]> {
    if (ids.length === 0) return [];
    const { rows } = await this.#db.query<BookRow>(
      `select b.id, b.title, b.authors, b.edition, b.publication_year, b.isbn, b.lc_call_number,
              count(c.id)::int as total_copies,
              (count(c.id) filter (where c.status = 'available'))::int as available_copies
         from public.books b
         left join public.copies c on c.book_id = b.id
        where b.id = any($1::uuid[])
        group by b.id`,
      [ids],
    );
    return rows;
  }

  async #latestRevision(): Promise<bigint> {
    const { rows } = await this.#db.query<{ revision: string }>("select revision from public.catalog_revision");
    return BigInt(rows[0]?.revision ?? 0);
  }

  /**
   * The snapshot to read from. `stale-ok` callers wait only for the very first
   * snapshot; afterwards they keep using the current snapshot while one rebuild
   * runs in the background. `current` callers always check the latest revision
   * and wait until a snapshot at or past it is ready.
   */
  async #snapshot(mode: "stale-ok" | "current"): Promise<Snapshot> {
    if (mode === "stale-ok" && !this.#current) return this.#startRebuild();
    const latest = await this.#latestRevision();
    const current = this.#current;
    if (current && current.revision >= latest) return current;
    if (mode === "stale-ok" && current) {
      this.#triggerBackgroundRebuild();
      return current;
    }
    let built = await this.#startRebuild();
    while (built.revision < latest) built = await this.#startRebuild();
    return built;
  }

  #triggerBackgroundRebuild(): void {
    if (this.#rebuilding) return;
    this.#startRebuild().catch((error: unknown) => this.#logger.error("Could not rebuild the catalog snapshot", error));
  }

  #startRebuild(): Promise<Snapshot> {
    this.#rebuilding ??= this.#rebuild().finally(() => {
      this.#rebuilding = undefined;
    });
    return this.#rebuilding;
  }

  async #rebuild(): Promise<Snapshot> {
    // One repeatable-read snapshot, so the revision and the Books it describes agree.
    const snapshot = await withTransaction(this.#db, async (client) => {
      await client.query("set transaction isolation level repeatable read read only");
      const revision = await client.query<{ revision: string }>("select revision from public.catalog_revision");
      const books = await client.query<SnapshotRow>(
        `select b.id, b.title, b.authors, b.edition, b.publication_year, b.isbn, b.lc_call_number, b.created_at,
                coalesce(array_agg(c.accession_number) filter (where c.id is not null), '{}') as accession_numbers
           from public.books b
           left join public.copies c on c.book_id = b.id
          group by b.id
          order by b.title, b.id`,
      );
      return { revision: BigInt(revision.rows[0]?.revision ?? 0), books: books.rows };
    });
    const indexed: IndexedBook[] = snapshot.books.map((row) => ({
      id: row.id,
      title: row.title,
      authors: row.authors,
      isbn: row.isbn,
      callNumber: row.lc_call_number,
      accessionNumbers: row.accession_numbers,
    }));
    const books: CatalogBook[] = snapshot.books.map((row) => ({
      id: row.id,
      title: row.title,
      authors: row.authors,
      edition: row.edition,
      publicationYear: row.publication_year,
      isbn: row.isbn,
      lcCallNumber: row.lc_call_number,
      subject: subjectFor(row.lc_call_number),
      availableCopies: 0,
      totalCopies: 0,
      addedAt: row.created_at.getTime(),
      work: workKey(row.title, row.authors),
    }));
    books.sort(newerFirst);
    const present = new Set(books.map((book) => book.subject));
    const works = new Map<string, string[]>();
    for (const book of books) {
      const ids = works.get(book.work);
      if (ids) ids.push(book.id);
      else works.set(book.work, [book.id]);
    }
    const built: Snapshot = {
      revision: snapshot.revision,
      index: await buildCatalogIndexAsync(indexed),
      subjects: SUBJECTS.filter((subject) => present.has(subject)),
      books,
      works,
      foldedNewest: new Map(),
    };
    this.#current = built; // the atomic swap: one assignment
    this.#logger.info(`Catalog snapshot built: ${indexed.length} Books, ${built.index.tokenCount} words (revision ${built.revision})`);
    return built;
  }
}

interface SnapshotRow {
  id: string;
  title: string;
  authors: string[];
  edition: string | null;
  publication_year: number | null;
  isbn: string | null;
  lc_call_number: string | null;
  created_at: Date;
  accession_numbers: string[];
}

interface BookRow {
  id: string;
  title: string;
  authors: string[];
  edition: string | null;
  publication_year: number | null;
  isbn: string | null;
  lc_call_number: string | null;
  total_copies: number;
  available_copies: number;
}

/** Added later first; the same order the shelves always used for equal ranks. */
const newerFirst = (a: CatalogBook, b: CatalogBook) => b.addedAt - a.addedAt || a.id.localeCompare(b.id);

/** Folds Books already in rank order by edition, as search does; no availability filter. */
const fold = (ranked: readonly CatalogBook[]): CatalogBook[] =>
  arrangeCatalogResults(ranked, { sort: "best", availableNow: false, latestEditionOnly: true }).map((row) => row.book);

/** The catalog (or one Subject of it) newest first, folded; computed once per snapshot and Subject. */
function foldedNewest(snapshot: Snapshot, subject: Subject | null): CatalogBook[] {
  const known = snapshot.foldedNewest.get(subject);
  if (known !== undefined) return known;
  const folded = fold(subject === null ? snapshot.books : snapshot.books.filter((book) => book.subject === subject));
  snapshot.foldedNewest.set(subject, folded);
  return folded;
}

/**
 * The works borrowed in the window, most borrowed first (equal counts: the Book added last first),
 * folded. Only Books of borrowed works are sorted, which are few next to the catalog.
 */
function foldMostBorrowed(books: readonly CatalogBook[], loans: WorkLoans): CatalogBook[] {
  if (loans.size === 0) return [];
  const loansOf = (book: CatalogBook) => loans.get(book.work) ?? 0;
  const borrowed = books.filter((book) => loansOf(book) > 0);
  borrowed.sort((a, b) => loansOf(b) - loansOf(a) || newerFirst(a, b));
  return fold(borrowed);
}

/** Newest edition first (a Book with no year last), then title A to Z as the Title sort compares them, then id: the fixed order a browse breaks ties in. */
function newestThenTitle(books: readonly BookSearchResult[]): BookSearchResult[] {
  const sortTitle = new Map(books.map((book) => [book.id, tokenize(book.title).join(" ")]));
  const titleOf = (book: BookSearchResult) => sortTitle.get(book.id) ?? "";
  return [...books].sort(
    (a, b) =>
      (b.publicationYear ?? -Infinity) - (a.publicationYear ?? -Infinity) ||
      (titleOf(a) < titleOf(b) ? -1 : titleOf(a) > titleOf(b) ? 1 : 0) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
}

function toResult(row: BookRow): BookSearchResult {
  return {
    id: row.id,
    title: row.title,
    authors: row.authors,
    edition: row.edition,
    publicationYear: row.publication_year,
    isbn: row.isbn,
    lcCallNumber: row.lc_call_number,
    subject: subjectFor(row.lc_call_number),
    availableCopies: row.available_copies,
    totalCopies: row.total_copies,
  };
}
