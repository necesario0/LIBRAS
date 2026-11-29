import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { contactLink } from "../src/index.ts";

describe("the link a Library info contact opens", () => {
  it("opens the mail app for an email address", () => {
    assert.equal(contactLink("library@umak.edu.ph"), "mailto:library@umak.edu.ph");
    assert.equal(contactLink("  Library.Desk@umak.edu.ph "), "mailto:Library.Desk@umak.edu.ph");
  });

  it("opens the dialer for a phone number, keeping only its digits and a leading plus", () => {
    assert.equal(contactLink("(02) 8883-1875"), "tel:0288831875");
    assert.equal(contactLink("+63 2 8883 1875"), "tel:+63288831875");
    assert.equal(contactLink("0917-123-4567"), "tel:09171234567");
  });

  it("opens nothing for a value that is not yet a contact", () => {
    assert.equal(contactLink("To confirm"), null);
    assert.equal(contactLink(""), null);
    assert.equal(contactLink("library@"), null);
    assert.equal(contactLink("not an @ email.ph"), null);
    assert.equal(contactLink("Local 123"), null);
    assert.equal(contactLink("12345"), null);
  });
});
