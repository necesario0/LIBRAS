// The Member saves the third Book from another device: signs in through the API
// and saves it there, so the phone only shows it once it reads the Saved books
// again. Reads output.email, output.password and output.thirdBookId
// (create-saved-books.js).
//
// Needs the end-to-end API on port 3000 (npm run e2e starts it).
const base = "http://127.0.0.1:3000";
const signedIn = http.post(base + "/members/sign-in", {
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email: output.email, password: output.password }),
});
if (!signedIn.ok) throw new Error("The other device could not sign in: " + signedIn.status + " " + signedIn.body);
const accessToken = json(signedIn.body).session.accessToken;
const saved = http.request(base + "/members/me/saved-books/" + encodeURIComponent(output.thirdBookId), {
  method: "PUT",
  // Maestro's HTTP client refuses a PUT without a body; the API ignores it.
  headers: { Authorization: "Bearer " + accessToken, "Content-Type": "application/json" },
  body: "{}",
});
if (!saved.ok) throw new Error("The Book was not saved: " + saved.status + " " + saved.body);
