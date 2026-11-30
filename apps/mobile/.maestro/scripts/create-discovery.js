// Prepares the Book page discovery flow through the end-to-end API, for the
// Member of create-members.js (reads output.email). All Books share a word no
// other Book has:
//   "<Word> Thermodynamics" by "<Surname>, Ana", two editions: the 3rd (2015,
//     ISBN, call number QA76.9 so its Subject is Computer Science, publisher
//     Rex Book Store, 2 Copies on the shelf) and the 2nd (2009, 1 Copy);
//   "<Word> Kinetics": its only Copy is out with the Member, so the Book page
//     shows the queue line and the already-borrowed notice in place of a Hold;
//   "<Word> Optics": 2 Copies, one out with the Member, so the notice shows
//     above "Borrow at the desk".
// Outputs: word, title, surname, author, isbn, callNumber, apa, mla (as
// patterns: their dots and brackets escaped), kineticsTitle, opticsTitle.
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
function post(path, body) {
  const response = http.post(base + path, { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error(path + " failed: " + response.status + " " + response.body);
  return json(response.body);
}
function addBook(book) {
  return post("/e2e/books", Object.assign({ availableCopies: 1, onLoanCopies: 0 }, book)).id;
}
/** The text as a Maestro pattern that matches exactly it. */
function pattern(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const word = randomWord("zd");
const Word = capitalize(word);
const surname = capitalize(randomWord("zs"));
const author = surname + ", Ana";
const title = Word + " Thermodynamics";
const isbn = "978" + String(1000000000 + Math.floor(Math.random() * 9000000000));
const callNumber = "QA76.9.T45 B37 2015";
const publisher = "Rex Book Store";

addBook({ title: title, authors: [author], edition: "3rd ed.", publicationYear: 2015, isbn: isbn, lcCallNumber: callNumber, publisher: publisher, availableCopies: 2 });
addBook({ title: title, authors: [author], edition: "2nd ed.", publicationYear: 2009, lcCallNumber: "QA76.9.T45 B37 2009", publisher: publisher });

const kineticsTitle = Word + " Kinetics";
const kineticsId = addBook({ title: kineticsTitle, authors: ["Dos, Ben"], publicationYear: 2020 });
post("/e2e/loans", { email: output.email, bookId: kineticsId });

const opticsTitle = Word + " Optics";
const opticsId = addBook({ title: opticsTitle, authors: ["Tres, Cy"], publicationYear: 2021, availableCopies: 2 });
post("/e2e/loans", { email: output.email, bookId: opticsId });

output.word = word;
output.title = title;
output.surname = surname;
output.author = author;
output.isbn = isbn;
output.callNumber = callNumber;
output.apa = pattern(surname + ", A. (2015). " + title + " (3rd ed.). " + publisher + ".");
output.mla = pattern(author + ". " + title + ". 3rd ed., " + publisher + ", 2015.");
output.kineticsTitle = kineticsTitle;
output.opticsTitle = opticsTitle;
