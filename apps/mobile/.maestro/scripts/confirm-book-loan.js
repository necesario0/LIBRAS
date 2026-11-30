// The Librarian confirms a Loan of a Copy of BOOK_ID at the desk: the end-to-end
// API reads the code on the Member's phone and runs the real confirmation, as
// confirm-loan.js does for output.borrowBookId. Reads output.email; BOOK_ID
// comes from the flow's env.
//
// Needs the end-to-end API on port 3000 (npm run e2e starts it).
const response = http.post("http://127.0.0.1:3000/e2e/loans", {
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email: output.email, bookId: BOOK_ID }),
});
if (!response.ok) throw new Error("The Loan was not confirmed: " + response.status + " " + response.body);
