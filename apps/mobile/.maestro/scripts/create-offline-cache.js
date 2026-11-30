// Prepares the offline read cache flow through the end-to-end API: a verified UMAK
// Student with one Loan, one Hold and two Saved books, each Book with a call number.
// Outputs:
//   email, password                       the UMAK Student
//   loanTitle                             the Book the Student has out
//   heldTitle                             the Book the Student holds
//   pageTitle, pageCallNumber             a Saved book whose page the flow opens before going offline
//   summaryTitle, summaryCallNumber       a Saved book never opened: offline, its summary card shows
//
// Needs the end-to-end API on port 3000 (npm run e2e starts it).
const base = "http://127.0.0.1:3000";
const letters = "abcdefghijklmnopqrstuvwxyz";
function randomWord(prefix) {
  let word = prefix;
  for (let i = 0; i < 9; i++) word += letters.charAt(Math.floor(Math.random() * 26));
  return word;
}
function capitalize(word) {
  return word.charAt(0).toUpperCase() + word.slice(1);
}
function post(path, body, accessToken) {
  const sent = { "Content-Type": "application/json" };
  if (accessToken) sent.Authorization = "Bearer " + accessToken;
  const response = http.post(base + path, { headers: sent, body: JSON.stringify(body) });
  if (!response.ok) throw new Error(path + " failed: " + response.status + " " + response.body);
  return json(response.body);
}

const unique = Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
const student = { email: "e2e-" + unique + "@umak.edu.ph", password: "e2e-password-" + unique };
post("/members/sign-up", {
  accountType: "umak_student",
  email: student.email,
  password: student.password,
  firstName: "Cobby",
  lastName: "Baldonado",
  username: "e2e_" + unique,
  details: { studentNumber: "K" + String(Date.now()).slice(-8), college: "CCIS" },
  acceptedTerms: true,
});
const mail = http.get(base + "/e2e/emails?to=" + encodeURIComponent(student.email));
const messages = json(mail.body).messages;
const match = /\b(\d{6})\b/.exec(messages[messages.length - 1].text);
if (!match) throw new Error("The email to " + student.email + " has no 6-digit code");
post("/members/sign-up/verify", { email: student.email, code: match[1] });

const loanTitle = "The " + capitalize(randomWord("zo")) + " Atlas";
const heldTitle = "The " + capitalize(randomWord("zp")) + " Almanac";
const pageTitle = "The " + capitalize(randomWord("zq")) + " Handbook";
const summaryTitle = "The " + capitalize(randomWord("zr")) + " Primer";
const pageCallNumber = "QA76.73 .Z9 2024";
const summaryCallNumber = "PS3552 .Z9 2019";
const loanBook = post("/e2e/books", { title: loanTitle, authors: ["Zxqy, Olga"], availableCopies: 1, onLoanCopies: 0, lcCallNumber: "G1021 .Z9 2020" });
const heldBook = post("/e2e/books", { title: heldTitle, authors: ["Zxqy, Pia"], availableCopies: 0, onLoanCopies: 1, lcCallNumber: "AY64 .Z9 2023" });
const pageBook = post("/e2e/books", { title: pageTitle, authors: ["Zxqy, Quinn"], availableCopies: 1, onLoanCopies: 0, lcCallNumber: pageCallNumber });
const summaryBook = post("/e2e/books", { title: summaryTitle, authors: ["Zxqy, Rosa"], availableCopies: 1, onLoanCopies: 0, lcCallNumber: summaryCallNumber });

post("/e2e/loans", { email: student.email, bookId: loanBook.id });
const accessToken = post("/members/sign-in", { email: student.email, password: student.password }).session.accessToken;
post("/holds", { bookId: heldBook.id }, accessToken);
// Saved newest first: the summary Book is saved last, so it is at the top of Saved.
const toSave = [pageBook.id, summaryBook.id];
for (let i = 0; i < toSave.length; i++) {
  // Maestro's HTTP client refuses a PUT without a body; the API ignores it.
  const saved = http.request(base + "/members/me/saved-books/" + encodeURIComponent(toSave[i]), {
    method: "PUT",
    headers: { Authorization: "Bearer " + accessToken, "Content-Type": "application/json" },
    body: "{}",
  });
  if (!saved.ok) throw new Error("The Book was not saved: " + saved.status + " " + saved.body);
}

output.email = student.email;
output.password = student.password;
output.loanTitle = loanTitle;
output.heldTitle = heldTitle;
output.pageTitle = pageTitle;
output.pageCallNumber = pageCallNumber;
output.summaryTitle = summaryTitle;
output.summaryCallNumber = summaryCallNumber;
