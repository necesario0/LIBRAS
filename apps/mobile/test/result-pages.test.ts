import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CatalogSearchResponse, CatalogSearchRow } from "@libras/shared";
import { appendResultPage, firstResultPage } from "../src/catalog/resultPages";

function row(id: string): CatalogSearchRow {
  return {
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
    olderEditions: [],
  };
}

const page = (ids: string[], total: number): CatalogSearchResponse => ({ query: "law", total, results: ids.map(row) });
const ids = (response: CatalogSearchResponse) => response.results.map((result) => result.id);

describe("pages of catalog search results", () => {
  it("starts the next page after the first, while the server has more", () => {
    assert.equal(firstResultPage(page(["a", "b"], 5)).next, 2);
  });

  it("has no next page when the first holds every row", () => {
    assert.equal(firstResultPage(page(["a", "b"], 2)).next, null);
  });

  it("appends the next page and moves on by the rows the server paged", () => {
    const pages = appendResultPage(firstResultPage(page(["a", "b"], 5)), page(["c", "d"], 5));
    assert.deepEqual(ids(pages.response), ["a", "b", "c", "d"]);
    assert.equal(pages.next, 4);
  });

  it("never shows a row twice, yet keeps moving past it: the catalog changed between pages", () => {
    // A new Book pushed "b" onto the second page: the server's page 2 starts with it again.
    const second = appendResultPage(firstResultPage(page(["a", "b"], 6)), page(["b", "c"], 6));
    assert.deepEqual(ids(second.response), ["a", "b", "c"]);
    assert.equal(second.next, 4);
    const third = appendResultPage(second, page(["d", "e"], 6));
    assert.deepEqual(ids(third.response), ["a", "b", "c", "d", "e"]);
    assert.equal(third.next, null);
  });

  it("has no next page once the server sends an empty page, whatever the total says", () => {
    assert.equal(appendResultPage(firstResultPage(page(["a", "b"], 5)), page([], 5)).next, null);
  });

  it("takes the total of the latest page", () => {
    const pages = appendResultPage(firstResultPage(page(["a", "b"], 5)), page(["c", "d"], 4));
    assert.equal(pages.response.total, 4);
    assert.equal(pages.next, null);
  });
});
