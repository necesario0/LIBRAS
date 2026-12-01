// Removes every Announcement through the end-to-end API, so a flow that counts unread Notifications does not see
// one left running by an earlier flow (a running Announcement is in every Member's inbox).
// Needs the end-to-end API on port 3000 (npm run e2e starts it).
const response = http.post("http://127.0.0.1:3000/e2e/announcements/clear", {
  headers: { "Content-Type": "application/json" },
  body: "{}",
});
if (!response.ok) throw new Error("/e2e/announcements/clear failed: " + response.status + " " + response.body);
