# 0013: A Book page reads its queue as counts, outside row-level security

**Status:** Accepted
**Date:** 2026-11-30

A Book with no Copy on the shelf now tells every Account Type how long the wait may be (ticket #85): "2 waiting - next copy due Dec 3", or "2 waiting - copy overdue". `GET /catalog/books/:id` answers three fields for it: `waitingHoldCount` (Holds waiting in the Book's queue), `earliestDueAt` (the earliest due date still to come among its Copies out on Loan) and `hasOverdueLoan` (whether a Copy out is past its due date).

Those numbers come from every Member's Holds and Loans on the Book, and row-level security lets a Member read only their own. So the API reads them through its own database connection, outside row-level security, in one aggregate query, and answers only the two counts and the one date. No id, name, Account Type, Copy or per-Loan row leaves the query.

## Why

- **Read as the Member, the numbers are wrong.** Under row-level security the Member would count only their own Hold and Loan, so the line would say "No one waiting" while others wait.
- **Counts name no one.** A count of waiting Holds and the earliest due date say nothing about who holds or borrows the Copies. The Hold queue's order by Account Type weight (ADR 0001) is not exposed either: there is no position, only a total.
- **Same pattern as before.** The API already reads data Members have no grant on as itself and answers only what the screen needs, as Home and the Announcement Notifications do (ADR 0012).
- **One query, no new grant.** The aggregate runs in the API next to the Copy counts. Members get no new grant on `holds` or `loans`, so row-level security on those tables stays as strict as it was.

## Considered options

- **A security-definer function in the database that returns the counts.** It would keep the read inside PostgreSQL, but it adds a function and a grant to keep in step with the API's query, for no gain while the API is the only caller. Rejected for now.
- **A row-level security policy letting every Member read every Hold and Loan of a Book.** It would expose who holds and borrows what to any signed-in Member. Rejected.
- **No queue information.** The waiting Member would have no idea of the wait. Rejected: it is what #85 asks for.

## Consequences

- An API test checks that the Book page never tells who holds or borrows the Copies (`apps/api/test/catalog-book.test.ts`).
- The fields are counts at the moment of the answer. A page kept offline or left open goes stale, so the app never shows a due date that has passed: it reads as "copy overdue" (`bookQueueLabel`).
- Any later field built from other Members' Holds or Loans must follow the same rule: aggregate in the API, answer counts or dates only, never rows.
