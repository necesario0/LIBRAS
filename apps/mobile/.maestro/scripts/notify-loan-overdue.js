// Records for the Member the Notification the Loan notice job gives on a Loan's
// first overdue day ("Your Loan is overdue"), for their open Loan of BOOK_ID,
// through the same function as the job. Reads output.email; BOOK_ID comes from
// the flow's env.
//
// Needs the end-to-end API on port 3000 (npm run e2e starts it).
const response = http.post("http://127.0.0.1:3000/e2e/notifications/loan", {
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email: output.email, bookId: BOOK_ID, notice: "overdue" }),
});
if (!response.ok) throw new Error("The overdue Notification was not recorded: " + response.status + " " + response.body);
