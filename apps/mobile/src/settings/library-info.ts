import { SATURDAY_HOURS, WEEKDAY_HOURS } from "@libras/shared";
import { contactLink } from "./contactLinks";

/**
 * What Library info shows: hours, location and contact, as static text until
 * the library supplies the real ones (spec #42, Q24). Every value marked
 * `toConfirm` is an example: the screen says so under the table, and the
 * marked values are what the library has to confirm before release.
 */
export interface LibraryInfoFact {
  label: string;
  value: string;
  /** An example value the library has not confirmed yet. */
  toConfirm: boolean;
  /** What tapping the value opens (`mailto:` or `tel:`); null for a value that opens nothing, such as "To confirm". */
  link: string | null;
}

/** A fact that opens nothing. */
function fact(label: string, value: string, toConfirm: boolean): LibraryInfoFact {
  return { label, value, toConfirm, link: null };
}

/** A contact: tapping it opens the mail app or the dialer, once it is a real email address or phone number. */
function contact(label: string, value: string, toConfirm: boolean): LibraryInfoFact {
  return { label, value, toConfirm, link: contactLink(value) };
}

export interface LibraryInfoSection {
  title: string;
  facts: readonly LibraryInfoFact[];
}

export const LIBRARY_INFO: readonly LibraryInfoSection[] = [
  {
    title: "Opening hours",
    facts: [
      fact("Monday to Friday", WEEKDAY_HOURS.label, true),
      fact("Saturday", SATURDAY_HOURS.label, true),
      fact("Sunday and holidays", "Closed", true),
    ],
  },
  {
    title: "Where",
    facts: [
      fact("University Library", "Building and floor to confirm", true),
      fact("Campus", "J.P. Rizal Ext., West Rembo, Taguig", true),
    ],
  },
  {
    title: "Contact",
    facts: [
      contact("Email", "library@umak.edu.ph", true),
      contact("Phone", "To confirm", true),
    ],
  },
];

/** The line under the tables while any value is still an example. */
export const LIBRARY_INFO_NOTE = "Example values. The library supplies the real hours and contacts before release.";

/** Whether any shown value still waits for the library. */
export const libraryInfoHasExamples = LIBRARY_INFO.some((section) => section.facts.some((fact) => fact.toConfirm));
