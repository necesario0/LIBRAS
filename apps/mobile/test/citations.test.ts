import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { apaCitation, mlaCitation } from "../src/book/citations";
import type { CitedBook } from "../src/book/citations";

const calculus: CitedBook = {
  title: "Calculus",
  authors: ["Stewart, James"],
  edition: "8th ed.",
  publisher: "Cengage Learning",
  publicationYear: 2016,
};

const book = (change: Partial<CitedBook>): CitedBook => ({ ...calculus, ...change });

describe("APA 7th citations", () => {
  it("cites one author by surname and initials, then year, title, edition and publisher", () => {
    assert.equal(apaCitation(calculus), "Stewart, J. (2016). Calculus (8th ed.). Cengage Learning.");
  });

  it("joins two authors with an ampersand", () => {
    assert.equal(
      apaCitation(book({ authors: ["Stewart, James", "Clegg, Daniel K."] })),
      "Stewart, J., & Clegg, D. K. (2016). Calculus (8th ed.). Cengage Learning.",
    );
  });

  it("lists three or more authors, the last after an ampersand", () => {
    assert.equal(
      apaCitation(book({ title: "Introduction to Algorithms", authors: ["Cormen, Thomas H.", "Leiserson, Charles E.", "Rivest, Ronald L.", "Stein, Clifford"], edition: "3rd ed.", publisher: "MIT Press", publicationYear: 2009 })),
      "Cormen, T. H., Leiserson, C. E., Rivest, R. L., & Stein, C. (2009). Introduction to Algorithms (3rd ed.). MIT Press.",
    );
  });

  it("lists the first 19 of more than 20 authors, an ellipsis, then the last", () => {
    const authors = Array.from({ length: 22 }, (_, i) => `Author${i + 1}, Ann`);
    const cited = apaCitation(book({ authors, edition: null }));
    assert.ok(cited.startsWith("Author1, A., Author2, A., "));
    assert.ok(cited.includes("Author19, A., . . . Author22, A. (2016)."), cited);
    assert.ok(!cited.includes("Author20,"));
  });

  it("starts with the title when the Book has no author", () => {
    assert.equal(apaCitation(book({ authors: [] })), "Calculus (8th ed.). (2016). Cengage Learning.");
  });

  it("leaves out what the catalog does not have: no year is (n.d.), no edition, no publisher", () => {
    assert.equal(apaCitation(book({ publicationYear: null })), "Stewart, J. (n.d.). Calculus (8th ed.). Cengage Learning.");
    assert.equal(apaCitation(book({ edition: null })), "Stewart, J. (2016). Calculus. Cengage Learning.");
    assert.equal(apaCitation(book({ publisher: null })), "Stewart, J. (2016). Calculus (8th ed.).");
    assert.equal(apaCitation({ title: "Bare Record", authors: [], edition: null, publisher: null, publicationYear: null }), "Bare Record. (n.d.).");
  });

  it("writes the edition the APA way, whatever words the catalog used", () => {
    assert.equal(apaCitation(book({ edition: "Third Edition" })), "Stewart, J. (2016). Calculus (Third ed.). Cengage Learning.");
    assert.equal(apaCitation(book({ edition: "50th anniversary edition" })), "Stewart, J. (2016). Calculus (50th anniversary ed.). Cengage Learning.");
    assert.equal(apaCitation(book({ edition: "2nd" })), "Stewart, J. (2016). Calculus (2nd ed.). Cengage Learning.");
  });

  it("turns hyphenated and several given names into initials, keeps a suffix, and keeps a name with no comma whole", () => {
    assert.equal(apaCitation(book({ authors: ["Sartre, Jean-Paul"] })), "Sartre, J.-P. (2016). Calculus (8th ed.). Cengage Learning.");
    assert.equal(apaCitation(book({ authors: ["King, Martin Luther, Jr."] })), "King, M. L., Jr. (2016). Calculus (8th ed.). Cengage Learning.");
    assert.equal(apaCitation(book({ authors: ["World Health Organization"] })), "World Health Organization. (2016). Calculus (8th ed.). Cengage Learning.");
  });

  it("does not double a period the catalog already wrote", () => {
    assert.equal(apaCitation(book({ title: "Calculus.", publisher: "Cengage Learning." })), "Stewart, J. (2016). Calculus (8th ed.). Cengage Learning.");
    assert.equal(apaCitation(book({ title: "Who Moved My Cheese?", edition: null })), "Stewart, J. (2016). Who Moved My Cheese? Cengage Learning.");
  });
});

describe("a Book from an API that sends no publisher (before #85)", () => {
  // The field is missing at run time, whatever the type says.
  const older = { ...calculus, publisher: undefined } as unknown as CitedBook;

  it("is cited without one, in both styles", () => {
    assert.equal(apaCitation(older), "Stewart, J. (2016). Calculus (8th ed.).");
    assert.equal(mlaCitation(older), "Stewart, James. Calculus. 8th ed., 2016.");
  });
});

describe("MLA 9th citations", () => {
  it("cites one author surname first, then title, edition, publisher and year", () => {
    assert.equal(mlaCitation(calculus), "Stewart, James. Calculus. 8th ed., Cengage Learning, 2016.");
  });

  it("names the second of two authors given name first, after and", () => {
    assert.equal(
      mlaCitation(book({ authors: ["Stewart, James", "Clegg, Daniel K."] })),
      "Stewart, James, and Daniel K. Clegg. Calculus. 8th ed., Cengage Learning, 2016.",
    );
  });

  it("names only the first of three or more authors, then et al.", () => {
    assert.equal(
      mlaCitation(book({ authors: ["Cormen, Thomas H.", "Leiserson, Charles E.", "Rivest, Ronald L."] })),
      "Cormen, Thomas H., et al. Calculus. 8th ed., Cengage Learning, 2016.",
    );
  });

  it("starts with the title when the Book has no author", () => {
    assert.equal(mlaCitation(book({ authors: [] })), "Calculus. 8th ed., Cengage Learning, 2016.");
  });

  it("leaves out what the catalog does not have", () => {
    assert.equal(mlaCitation(book({ publicationYear: null })), "Stewart, James. Calculus. 8th ed., Cengage Learning.");
    assert.equal(mlaCitation(book({ edition: null })), "Stewart, James. Calculus. Cengage Learning, 2016.");
    assert.equal(mlaCitation(book({ publisher: null })), "Stewart, James. Calculus. 8th ed., 2016.");
    assert.equal(mlaCitation(book({ publisher: null, publicationYear: null })), "Stewart, James. Calculus. 8th ed.");
    assert.equal(mlaCitation({ title: "Bare Record", authors: [], edition: null, publisher: null, publicationYear: null }), "Bare Record.");
  });

  it("does not double a period after an initial, a title or a publisher", () => {
    assert.equal(mlaCitation(book({ authors: ["Cormen, Thomas H."], title: "Algorithms.", edition: null, publisher: "MIT Press." })), "Cormen, Thomas H. Algorithms. MIT Press, 2016.");
    assert.equal(mlaCitation(book({ title: "Who Moved My Cheese?", edition: null })), "Stewart, James. Who Moved My Cheese? Cengage Learning, 2016.");
  });

  it("keeps a suffix and a name with no comma", () => {
    assert.equal(mlaCitation(book({ authors: ["King, Martin Luther, Jr.", "Abernathy, Ralph"], edition: null })), "King, Martin Luther, Jr., and Ralph Abernathy. Calculus. Cengage Learning, 2016.");
    assert.equal(mlaCitation(book({ authors: ["World Health Organization"], edition: null })), "World Health Organization. Calculus. Cengage Learning, 2016.");
  });
});

describe("citations of crafted metadata", () => {
  // CodeQL js/polynomial-redos: long runs of spaces, tabs or commas must not slow citations down.
  const quick = (cite: () => string) => {
    const started = performance.now();
    const text = cite();
    assert.ok(performance.now() - started < 500, "cited in under 500 ms");
    return text;
  };
  const run = (mark: string) => mark.repeat(50_000);

  it("cites a title, edition or author with a long run of tabs, spaces or commas inside it quickly", () => {
    assert.ok(quick(() => apaCitation(book({ title: `A${run("\t")}x` }))).endsWith("Cengage Learning."));
    assert.ok(quick(() => mlaCitation(book({ edition: `8th${run(" ")}x` }))).includes("x ed."));
    assert.ok(quick(() => mlaCitation(book({ authors: [`Stewart${run(",")}x`] }))).startsWith("Stewart"));
  });

  it("still drops trailing marks and a trailing edition word", () => {
    assert.equal(mlaCitation(book({ title: "Calculus.,\t ", edition: "8th  edition ", authors: ["Stewart, James,,"] })), "Stewart, James. Calculus. 8th ed., Cengage Learning, 2016.");
  });
});
