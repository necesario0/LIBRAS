/**
 * What tapping a contact on Library info opens: the mail app for an email
 * address (`mailto:`), the dialer for a phone number (`tel:`), and nothing for
 * a value that is not a contact yet, such as "To confirm".
 */

/**
 * A local part, "@", then a domain of two or more non-empty parts split by single dots.
 * The dots can only fall between parts, so no input makes the match backtrack (CodeQL js/polynomial-redos).
 */
const EMAIL = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;
/** Digits with the usual separators, and an optional leading plus: "(02) 8883-1875", "+63 2 8883 1875". */
const PHONE = /^\+?[\d\s()-]+$/;
/** The fewest digits a dialable number has (a Metro Manila landline without its area code). */
const MIN_PHONE_DIGITS = 7;

/** The `mailto:` or `tel:` link for a contact value, or null when it is neither an email address nor a phone number. */
export function contactLink(value: string): string | null {
  const contact = value.trim();
  if (EMAIL.test(contact)) return `mailto:${contact}`;
  if (PHONE.test(contact)) {
    const digits = contact.replace(/\D/g, "");
    if (digits.length >= MIN_PHONE_DIGITS) return `tel:${contact.startsWith("+") ? "+" : ""}${digits}`;
  }
  return null;
}
