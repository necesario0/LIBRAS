import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_CATALOG_SEARCH_FILTERS,
  activeFilterCount,
  anyFilterOn,
  catalogResultCount,
  catalogSearchQuerySchema,
  catalogSearchQueryString,
  catalogSortsFor,
  effectiveCatalogSort,
  publishedFilterLabel,
} from "../src/catalog.ts";
import type { BookSearchResult, CatalogSearchFilters, CatalogSearchRow } from "../src/catalog.ts";

/** What the API reads from the query string the app sends. */
function readBack(queryString: string) {
  const query: Record<string, string | string[]> = {};
  for (const [key, value] of new URLSearchParams(queryString)) {
    const seen = query[key];
    query[key] = seen === undefined ? value : [...(Array.isArray(seen) ? seen : [seen]), value];
  }
  return catalogSearchQuerySchema.parse(query);
}

const filters = (change: Partial<CatalogSearchFilters>): CatalogSearchFilters => ({ ...DEFAULT_CATALOG_SEARCH_FILTERS, ...change });
// 2026-11-19, 10:00 in Manila.
const now = new Date("2026-11-19T02:00:00Z");

describe("the Subject and Published filters in the search query string", () => {
  it("leaves them out at their defaults", () => {
    assert.equal(catalogSearchQueryString({ query: "calculus", filters: DEFAULT_CATALOG_SEARCH_FILTERS, now }), "q=calculus");
    const read = readBack("q=calculus");
    assert.deepEqual([read.subject, read.publishedFrom, read.publishedTo], [[], undefined, undefined]);
  });

  it("sends each Subject, and the API reads them all back", () => {
    const sent = catalogSearchQueryString({ query: "data", filters: filters({ subjects: ["Computer Science", "Arts, Design and Architecture"] }), now });
    assert.deepEqual(readBack(sent).subject, ["Computer Science", "Arts, Design and Architecture"]);
  });

  it("counts the last 5 and 10 years back from the library's year, with no end", () => {
    const last5 = readBack(catalogSearchQueryString({ query: "data", filters: filters({ published: { kind: "last", years: 5 } }), now }));
    assert.deepEqual([last5.publishedFrom, last5.publishedTo], [2021, undefined]);
    const last10 = readBack(catalogSearchQueryString({ query: "data", filters: filters({ published: { kind: "last", years: 10 } }), now }));
    assert.deepEqual([last10.publishedFrom, last10.publishedTo], [2016, undefined]);
  });

  it("uses the library's calendar: in Manila the new year starts 8 hours before UTC's", () => {
    const newYearInManila = new Date("2026-12-31T17:00:00Z");
    const read = readBack(catalogSearchQueryString({ query: "data", filters: filters({ published: { kind: "last", years: 5 } }), now: newYearInManila }));
    assert.equal(read.publishedFrom, 2022);
  });

  it("sends a custom range with both ends", () => {
    const read = readBack(catalogSearchQueryString({ query: "data", filters: filters({ published: { kind: "between", from: 1999, to: 2004 } }), now }));
    assert.deepEqual([read.publishedFrom, read.publishedTo], [1999, 2004]);
  });

  it("drops a repeated Subject", () => {
    assert.deepEqual(readBack("q=a&subject=Law&subject=Law").subject, ["Law"]);
  });
});

describe("activeFilterCount: the number on the Filters chip", () => {
  it("is 0 at the defaults, and does not count Sort, Available now or Published (they have their own chips)", () => {
    assert.equal(activeFilterCount(DEFAULT_CATALOG_SEARCH_FILTERS), 0);
    assert.equal(activeFilterCount(filters({ sort: "title", availableNow: true })), 0);
    assert.equal(activeFilterCount(filters({ published: { kind: "last", years: 10 } })), 0);
    assert.equal(activeFilterCount(filters({ published: { kind: "between", from: 2000, to: 2010 } })), 0);
  });

  it("counts each Subject and all editions", () => {
    assert.equal(activeFilterCount(filters({ subjects: ["Law", "Nursing"] })), 2);
    assert.equal(activeFilterCount(filters({ latestEditionOnly: false })), 1);
    assert.equal(
      activeFilterCount(filters({ subjects: ["Law"], published: { kind: "between", from: 2000, to: 2010 }, latestEditionOnly: false })),
      2,
    );
  });
});

describe("anyFilterOn: whether Clear filters has something to clear", () => {
  it("is false at the defaults and for a sort alone", () => {
    assert.equal(anyFilterOn(DEFAULT_CATALOG_SEARCH_FILTERS), false);
    assert.equal(anyFilterOn(filters({ sort: "borrowed" })), false);
  });

  it("is true for Available now, a Published choice, a Subject or all editions", () => {
    assert.equal(anyFilterOn(filters({ availableNow: true })), true);
    assert.equal(anyFilterOn(filters({ published: { kind: "last", years: 5 } })), true);
    assert.equal(anyFilterOn(filters({ subjects: ["Law"] })), true);
    assert.equal(anyFilterOn(filters({ latestEditionOnly: false })), true);
  });
});

describe("publishedFilterLabel: the words on the Published chip", () => {
  it("names each choice", () => {
    assert.equal(publishedFilterLabel({ kind: "any" }), "Any time");
    assert.equal(publishedFilterLabel({ kind: "last", years: 5 }), "Last 5 years");
    assert.equal(publishedFilterLabel({ kind: "last", years: 10 }), "Last 10 years");
    assert.equal(publishedFilterLabel({ kind: "between", from: 2000, to: 2005 }), "2000 to 2005");
  });
});

describe("browsing by filters alone (no search words)", () => {
  it("accepts no words when a filter narrows the catalog", () => {
    for (const query of ["availableNow=true", "subject=Law", "publishedFrom=2020", "publishedTo=1999", "latestEditionOnly=false", "q=&subject=Law", "q=%20&availableNow=true"]) {
      const read = catalogSearchQuerySchema.safeParse(Object.fromEntries(new URLSearchParams(query)));
      assert.equal(read.success, true, query);
      assert.equal(read.data?.q, "", query);
    }
  });

  it("refuses no words with no filter, saying words are needed", () => {
    for (const query of ["", "q=", "q=%20%20", "sort=title", "availableNow=false", "latestEditionOnly=true"]) {
      const read = catalogSearchQuerySchema.safeParse(Object.fromEntries(new URLSearchParams(query)));
      assert.equal(read.success, false, query);
      assert.equal(read.error?.issues[0]?.message, "Type a title, an author, an ISBN or a call number to search.", query);
    }
  });

  it("orders a browse by Most borrowed, since there is no best match without words", () => {
    assert.equal(readBack("subject=Law").sort, "borrowed");
    assert.equal(readBack("subject=Law&sort=best").sort, "borrowed");
    assert.equal(readBack("subject=Law&sort=title").sort, "title");
    assert.equal(readBack("subject=Law&sort=newest").sort, "newest");
    assert.equal(readBack("q=law").sort, "best");
  });

  it("sends no words for a browse", () => {
    const sent = catalogSearchQueryString({ query: "", filters: filters({ subjects: ["Law"] }), now });
    assert.equal(sent, "subject=Law");
    assert.deepEqual(readBack(sent).subject, ["Law"]);
  });
});

describe("search pages (offset)", () => {
  it("starts at the first row by default", () => {
    assert.equal(readBack("q=law").offset, 0);
  });

  it("sends and reads back where the page starts", () => {
    const sent = catalogSearchQueryString({ query: "law", filters: DEFAULT_CATALOG_SEARCH_FILTERS, limit: 20, offset: 40, now });
    assert.equal(sent, "q=law&limit=20&offset=40");
    assert.equal(readBack(sent).offset, 40);
  });

  it("refuses an offset that is not a whole number from 0", () => {
    for (const offset of ["-1", "1.5", "abc", ""]) {
      const read = catalogSearchQuerySchema.safeParse({ q: "law", offset });
      assert.equal(read.success, false, offset);
      assert.equal(read.error?.issues[0]?.message, "Check what you typed and try again.", offset);
    }
  });
});

describe("the sort a browse offers", () => {
  const law = filters({ subjects: ["Law"] });

  it("shows Most borrowed for Best match while a filter browses with no words", () => {
    assert.equal(effectiveCatalogSort("", law), "borrowed");
    assert.equal(effectiveCatalogSort("  ", filters({ availableNow: true })), "borrowed");
    assert.equal(effectiveCatalogSort("", { ...law, sort: "title" }), "title");
    assert.deepEqual(catalogSortsFor("", law), ["newest", "title", "borrowed"]);
  });

  it("keeps Best match and every sort once there are words, or while nothing is browsed", () => {
    assert.equal(effectiveCatalogSort("law", law), "best");
    assert.equal(effectiveCatalogSort("", DEFAULT_CATALOG_SEARCH_FILTERS), "best");
    assert.deepEqual(catalogSortsFor("law", law), ["best", "newest", "title", "borrowed"]);
    assert.deepEqual(catalogSortsFor("", DEFAULT_CATALOG_SEARCH_FILTERS), ["best", "newest", "title", "borrowed"]);
  });
});

describe("catalogResultCount: the line over the results", () => {
  const book = (id: string): BookSearchResult => ({
    id,
    title: `Book ${id}`,
    authors: [],
    edition: null,
    publicationYear: null,
    isbn: null,
    lcCallNumber: null,
    subject: null,
    availableCopies: 1,
    totalCopies: 1,
  });
  const rows = (count: number, folded = false): CatalogSearchRow[] =>
    Array.from({ length: count }, (_, i) => ({ ...book(`b${i}`), olderEditions: folded && i === 0 ? [book("older")] : [] }));

  it("counts every result when all are shown", () => {
    assert.equal(catalogResultCount({ total: 1, results: rows(1) }), "1 result");
    assert.equal(catalogResultCount({ total: 12, results: rows(12) }), "12 results");
  });

  it("says how many of them are shown so far when more can load", () => {
    assert.equal(catalogResultCount({ total: 64, results: rows(20) }), "Showing 20 of 64 results");
    assert.equal(catalogResultCount({ total: 64, results: rows(40) }), "Showing 40 of 64 results");
  });

  it("says when older editions were folded into the rows shown", () => {
    assert.equal(catalogResultCount({ total: 3, results: rows(3, true) }), "3 results · older editions folded in");
  });
});
