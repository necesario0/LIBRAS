// Prepares the Returned history flow through the end-to-end API: a verified UMAK
// Student who borrowed and returned six Books (the real Loans and returns, as
// the desk page records them) and still has a seventh out. Outputs:
//   email, password                 the UMAK Student
//   currentTitle                    the Book still out
//   findWord, findTitle             a returned Book, and a word of its title that no other has
//   findAuthor                      the surname of its author, which no other has
//   otherTitle                      another returned Book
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

// Six Books borrowed and returned, one after the other, then a seventh borrowed.
const returned = [];
for (let i = 0; i < 6; i++) {
  const word = randomWord("zh");
  const author = capitalize(randomWord("zq"));
  const title = "The " + capitalize(word) + " Ledger";
  const book = post("/e2e/books", { title: title, authors: [author + ", Ana"], availableCopies: 1, onLoanCopies: 0 });
  post("/e2e/loans", { email: student.email, bookId: book.id });
  post("/e2e/returns", { email: student.email, bookId: book.id });
  returned.push({ word: word, author: author, title: title });
}
const currentTitle = "The " + capitalize(randomWord("zc")) + " Digest";
const current = post("/e2e/books", { title: currentTitle, authors: ["Zxqy, Cy"], availableCopies: 1, onLoanCopies: 0 });
post("/e2e/loans", { email: student.email, bookId: current.id });

output.email = student.email;
output.password = student.password;
output.currentTitle = currentTitle;
output.findWord = returned[2].word;
output.findTitle = returned[2].title;
output.findAuthor = returned[2].author;
output.otherTitle = returned[4].title;
