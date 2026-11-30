// Confirms a Visitor in-library Loan at 10:00 AM Manila on the next weekday after
// today (library hours Mon to Fri 8:00 AM to 7:00 PM), so it is due at 7:00 PM that
// day and is never overdue, whatever day the flow runs. A fixed date would be
// overdue once it had passed, and the app would rightly say so in place of the
// in-library reason. Reads output.email and output.bookId (create-in-library-loan.js).
// Outputs:
//   dueText       the due date as the app prints it, for example "Nov 20, 2026, 7:00 PM"
//   dueTomorrow   whether that day is tomorrow in Manila (a Loan due tomorrow puts a dot on My Books)
const MANILA_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// Today in Manila, as a UTC midnight (Manila has no daylight saving).
const now = new Date(Date.now() + MANILA_MS);
const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
let day = new Date(today + DAY_MS);
while (day.getUTCDay() === 0 || day.getUTCDay() === 6) day = new Date(day.getTime() + DAY_MS);
const pad = (n) => (n < 10 ? "0" : "") + n;
const date = day.getUTCFullYear() + "-" + pad(day.getUTCMonth() + 1) + "-" + pad(day.getUTCDate());

const response = http.post("http://127.0.0.1:3000/e2e/loans", {
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email: output.email, bookId: output.bookId, at: date + "T10:00:00+08:00" }),
});
if (!response.ok) throw new Error("The in-library Loan was not confirmed: " + response.status + " " + response.body);

output.dueText = MONTHS[day.getUTCMonth()] + " " + day.getUTCDate() + ", " + day.getUTCFullYear() + ", 7:00 PM";
output.dueTomorrow = day.getTime() - today === DAY_MS;
