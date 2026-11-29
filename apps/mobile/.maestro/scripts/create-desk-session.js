// Prepares the Desk session flow through the end-to-end API: a verified UMAK
// Student (loan limit 3) and three Books with a Copy on the shelf each. Outputs:
//   email, password                 the UMAK Student
//   firstBookId, firstTitle         the first Book the Librarian lends
//   secondBookId, secondTitle       the second, in the same Desk session
//   thirdBookId, thirdTitle         the third, after Show Digital ID again
//
// Needs the end-to-end API on port 3000 (npm run e2e starts it).
const base = "http://127.0.0.1:3000";
const headers = { "Content-Type": "application/json" };
const letters = "abcdefghijklmnopqrstuvwxyz";
function randomWord(prefix) {
  let word = prefix;
  for (let i = 0; i < 9; i++) word += letters.charAt(Math.floor(Math.random() * 26));
  return word;
}
function capitalize(word) {
  return word.charAt(0).toUpperCase() + word.slice(1);
}
function post(path, body) {
  const response = http.post(base + path, { headers: headers, body: JSON.stringify(body) });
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

function book(prefix, noun) {
  const title = "The " + capitalize(randomWord(prefix)) + " " + noun;
  const created = post("/e2e/books", { title: title, authors: ["Zxqy, Dee"], availableCopies: 1, onLoanCopies: 0 });
  return { id: created.id, title: title };
}
const first = book("zd", "Primer");
const second = book("ze", "Handbook");
const third = book("zf", "Companion");

output.email = student.email;
output.password = student.password;
output.firstBookId = first.id;
output.firstTitle = first.title;
output.secondBookId = second.id;
output.secondTitle = second.title;
output.thirdBookId = third.id;
output.thirdTitle = third.title;
