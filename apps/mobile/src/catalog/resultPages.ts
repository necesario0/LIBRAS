import type { CatalogSearchResponse } from "@libras/shared";

/**
 * The search results shown so far, and the offset of the next page the server has (`null` when it
 * has no more). The offset moves on by the rows the server paged, not by the rows shown: a row
 * already shown is not shown twice, so counting shown rows would fall behind and ask for the same
 * page again.
 */
export interface ResultPages {
  response: CatalogSearchResponse;
  next: number | null;
}

/** Where the page after one read at `offset` starts, or null when the server has nothing after it. */
function nextOffset(offset: number, page: CatalogSearchResponse): number | null {
  const end = offset + page.results.length;
  return page.results.length > 0 && end < page.total ? end : null;
}

/** The first page of a search. */
export function firstResultPage(response: CatalogSearchResponse): ResultPages {
  return { response, next: nextOffset(0, response) };
}

/**
 * The results with the page read at `pages.next` appended (unchanged when there was no next page).
 * The catalog may have changed between pages: a row already shown is left out, and the total is
 * the latest page's.
 */
export function appendResultPage(pages: ResultPages, page: CatalogSearchResponse): ResultPages {
  if (pages.next === null) return pages;
  const seen = new Set(pages.response.results.map((row) => row.id));
  return {
    response: { ...page, results: [...pages.response.results, ...page.results.filter((row) => !seen.has(row.id))] },
    next: nextOffset(pages.next, page),
  };
}
