// Adds the Books the browse flow needs, through the end-to-end API (POST
// /e2e/books): 23 Books, "<Word> Volume 01" to "<Word> Volume 23", all
// published in one year no real catalog has (between 1000 and 1499), so a
// Published filter of that year alone browses exactly them: one page of 20 and
// three more behind Load more. None has a Loan, so Most borrowed orders them
// by title.
// Outputs: word, year, first (Volume 01), last (Volume 23).
//
// Needs the end-to-end API on port 3000 (npm run e2e starts it).
const base = "http://127.0.0.1:3000";
const letters = "abcdefghijklmnopqrstuvwxyz";
let word = "zb";
for (let i = 0; i < 9; i++) word += letters.charAt(Math.floor(Math.random() * 26));
const Word = word.charAt(0).toUpperCase() + word.slice(1);
const year = 1000 + Math.floor(Math.random() * 500);
function volume(n) {
  return Word + " Volume " + (n < 10 ? "0" + n : String(n));
}

for (let n = 1; n <= 23; n++) {
  const response = http.post(base + "/e2e/books", {
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: volume(n), authors: ["Uno, Ana"], publicationYear: year, availableCopies: 1, onLoanCopies: 0 }),
  });
  if (!response.ok) throw new Error("Adding the Book failed: " + response.status + " " + response.body);
}

output.word = word;
output.year = String(year);
output.first = volume(1);
output.last = volume(23);
