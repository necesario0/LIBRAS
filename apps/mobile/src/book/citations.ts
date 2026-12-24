// Citations of a Book in APA 7th and MLA 9th style, built on the phone from the
// catalog's fields (no network). Plain text, since they go to the clipboard: the
// italics the styles put on a title cannot travel there. Fields the catalog does
// not have are left out cleanly. Titles are kept as the library wrote them.

import type { BookDetail } from "@libras/shared";

/** What a citation reads from a Book. Authors are written "Surname, Given" (a name with no comma, such as an organisation, stays whole). */
export type CitedBook = Pick<BookDetail, "title" | "authors" | "edition" | "publisher" | "publicationYear">;

/** The citation styles the Book page offers. */
export const CITATION_STYLES = ["apa", "mla"] as const;
export type CitationStyle = (typeof CITATION_STYLES)[number];

export const CITATION_STYLE_LABELS: Record<CitationStyle, string> = {
  apa: "APA 7th",
  mla: "MLA 9th",
};

/** APA lists every author up to this many; beyond it, the first 19, an ellipsis and the last. */
const APA_MAX_LISTED = 20;

/**
 * The text without any of `marks` at its end. A loop from the end rather than a
 * `[...]+$` regular expression, which backtracks over every run of those marks
 * inside the text (CodeQL js/polynomial-redos).
 */
function withoutTrailing(text: string, marks: (character: string) => boolean): string {
  let end = text.length;
  while (end > 0 && marks(text.charAt(end - 1))) end -= 1;
  return text.slice(0, end);
}

const isPeriodCommaOrSpace = (character: string) => character === "." || character === "," || character.trim() === "";

/** The text without a trailing period, comma or space. */
const bare = (text: string) => withoutTrailing(text.trim(), isPeriodCommaOrSpace);

/** The text ending in exactly one closing mark: its own `?` or `!`, or a period. */
const sentence = (text: string) => {
  const trimmed = bare(text);
  return /[?!]$/.test(trimmed) ? trimmed : `${trimmed}.`;
};

/** The publisher without a trailing period, or null when the catalog has none. */
function publisherOf(book: CitedBook): string | null {
  const publisher = bare(book.publisher ?? "");
  return publisher === "" ? null : publisher;
}

/** "Surname, Given, Suffix" into its parts; a name with no comma has only a surname. */
function nameParts(author: string): { surname: string; given: string | null; suffix: string | null } {
  const [surname = "", given, ...rest] = author.split(",").map((part) => part.trim());
  return { surname: bare(surname) === "" ? author.trim() : surname, given: given ? given : null, suffix: rest.length > 0 ? rest.join(", ") : null };
}

/** "Martin Luther" -> "M. L.", "Jean-Paul" -> "J.-P.". */
function initials(given: string): string {
  return given
    .split(/\s+/)
    .filter((word) => word !== "")
    .map((word) =>
      word
        .split("-")
        .map((part) => `${part.replace(/[^\p{L}]/gu, "").charAt(0).toUpperCase()}.`)
        .join("-"),
    )
    .join(" ");
}

/** The edition as both styles write it: "8th ed.", "Third ed.", "50th anniversary ed.". */
function editionText(edition: string): string {
  const words = bare(edition).replace(/\b(?:edition|edn|ed)$/i, "").trimEnd();
  return `${words} ed.`;
}

function apaAuthor(author: string): string {
  const { surname, given, suffix } = nameParts(author);
  if (given === null) return bare(surname);
  return [surname, initials(given), suffix].filter((part) => part !== null && part !== "").join(", ");
}

function apaAuthors(authors: readonly string[]): string {
  const names = authors.map(apaAuthor);
  if (names.length === 1) return names[0] ?? "";
  if (names.length > APA_MAX_LISTED) return `${names.slice(0, APA_MAX_LISTED - 1).join(", ")}, . . . ${names[names.length - 1] ?? ""}`;
  return `${names.slice(0, -1).join(", ")}, & ${names[names.length - 1] ?? ""}`;
}

/**
 * APA 7th: "Stewart, J., & Clegg, D. (2016). Calculus (8th ed.). Cengage Learning."
 * No author: the title comes first. No year: "(n.d.)".
 */
export function apaCitation(book: CitedBook): string {
  const titled = book.edition === null ? sentence(book.title) : `${bare(book.title)} (${editionText(book.edition)}).`;
  const date = `(${book.publicationYear ?? "n.d."}).`;
  const publisher = publisherOf(book);
  const parts = book.authors.length === 0 ? [titled, date] : [sentence(apaAuthors(book.authors)), date, titled];
  if (publisher !== null) parts.push(sentence(publisher));
  return parts.join(" ");
}

/** "Clegg, Daniel K." -> "Daniel K. Clegg" (MLA names every author after the first given name first). */
function givenFirst(author: string): string {
  const { surname, given, suffix } = nameParts(author);
  return [given, surname, suffix].filter((part) => part !== null && part !== "").join(" ");
}

function mlaAuthors(authors: readonly string[]): string {
  // Mid-sentence the first name keeps its own last period ("Jr.", "H."): only a stray comma goes.
  const first = withoutTrailing((authors[0] ?? "").trim(), (character) => character === ",");
  if (authors.length === 1) return first;
  if (authors.length === 2) return `${first}, and ${givenFirst(authors[1] ?? "")}`;
  return `${first}, et al`;
}

/**
 * MLA 9th: "Stewart, James, and Daniel Clegg. Calculus. 8th ed., Cengage Learning, 2016."
 * No author: the title comes first. Edition, publisher and year are left out when missing.
 */
export function mlaCitation(book: CitedBook): string {
  const publication = [
    book.edition === null ? null : editionText(book.edition),
    publisherOf(book),
    book.publicationYear === null ? null : String(book.publicationYear),
  ].filter((part): part is string => part !== null);
  const parts = [sentence(book.title)];
  if (book.authors.length > 0) parts.unshift(sentence(mlaAuthors(book.authors)));
  if (publication.length > 0) parts.push(sentence(publication.join(", ")));
  return parts.join(" ");
}

/** The citation of a Book in one of the offered styles. */
export function citation(book: CitedBook, style: CitationStyle): string {
  return style === "apa" ? apaCitation(book) : mlaCitation(book);
}
