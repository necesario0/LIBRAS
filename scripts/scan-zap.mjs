#!/usr/bin/env node
// Dynamic API scanning: OWASP ZAP's API scan (passive and active rules) against the running API,
// signed in as a Member. CI runs this same script.
//
//   npm run db:start      once: the local Supabase
//   npm run scan:zap      fails on any alert that .zap/rules.tsv does not IGNORE
//
// It starts the end-to-end API server (apps/api/src/testing/e2e-server.ts: the real app, with
// emails captured and fixture routes), adds a Book and a Visitor Member through its fixture routes,
// signs the Member in, and runs ZAP in Docker over the routes listed in .zap/openapi.yaml, with the
// Member's session token on every request. The reports (HTML, JSON, Markdown) and the API's log
// land in zap-report/. The scan writes to the database it runs against: use the local one only.
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, createWriteStream, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { performance } from "node:perf_hooks";

/** Pinned: a new ZAP release can bring new rules, so it changes in its own commit. */
const IMAGE = "ghcr.io/zaproxy/zaproxy:20261103-stable";
const PORT = 3102;
const API_URL = `http://127.0.0.1:${PORT}`;
/** Docker on Linux shares the host's network; Docker Desktop reaches the host by this name instead. */
const hostNetwork = process.platform === "linux";
const TARGET_URL = hostNetwork ? API_URL : `http://host.docker.internal:${PORT}`;
/** The placeholder Book id in .zap/openapi.yaml, replaced with a real Book's id. */
const PLACEHOLDER_BOOK_ID = "11111111-1111-4111-8111-111111111111";

const root = join(import.meta.dirname, "..");
const workDir = join(root, "zap-report");

function fail(message) {
  console.error(`scan-zap: ${message}`);
  process.exitCode = 2;
}

async function untilHealthy(timeoutMs = 60_000) {
  const deadline = performance.now() + timeoutMs;
  for (;;) {
    try {
      // The API under scan on the loopback address: no TLS there.
      // nosemgrep: typescript.react.security.react-insecure-request.react-insecure-request
      const response = await fetch(`${API_URL}/health`);
      if (response.ok) return;
    } catch {
      // Not listening yet.
    }
    if (performance.now() > deadline) throw new Error(`the API did not answer ${API_URL}/health in ${timeoutMs / 1000} seconds`);
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}

async function postJson(path, body) {
  const response = await fetch(`${API_URL}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`POST ${path} answered ${response.status}: ${await response.text()}`);
  return response.json();
}

/** A Book to look at, save and hold, and a signed-in Member to do it. */
async function arrangeData() {
  const book = await postJson("/e2e/books", { title: "ZAP Scan Field Guide", authors: ["Cobby Baldonado"], availableCopies: 2, onLoanCopies: 0 });
  const member = await postJson("/e2e/members", { accountType: "visitor" });
  const signedIn = await postJson("/members/sign-in", { email: member.email, password: member.password });
  return { bookId: book.id, accessToken: signedIn.session.accessToken };
}

function prepareWorkDir(bookId) {
  mkdirSync(workDir, { recursive: true });
  // ZAP runs as its own user in the container and writes its reports here.
  chmodSync(workDir, 0o777);
  const spec = readFileSync(join(root, ".zap", "openapi.yaml"), "utf8")
    .replace(`url: ${API_URL}`, `url: ${TARGET_URL}`)
    .replaceAll(PLACEHOLDER_BOOK_ID, bookId);
  writeFileSync(join(workDir, "openapi.yaml"), spec);
  copyFileSync(join(root, ".zap", "rules.tsv"), join(workDir, "rules.tsv"));
}

function runZap(accessToken) {
  const args = [
    "run",
    "--rm",
    ...(hostNetwork ? ["--network", "host"] : []),
    "-v",
    `${workDir}:/zap/wrk/:rw`,
    // ZAP adds this header to every request it sends (the packaged scans read it from the environment).
    "-e",
    "ZAP_AUTH_HEADER_VALUE",
    IMAGE,
    "zap-api-scan.py",
    "-t",
    "openapi.yaml",
    "-f",
    "openapi",
    "-c",
    "rules.tsv",
    "-r",
    "report.html",
    "-J",
    "report.json",
    "-w",
    "report.md",
    "-s",
  ];
  const result = spawnSync("docker", args, {
    stdio: "inherit",
    env: { ...process.env, ZAP_AUTH_HEADER_VALUE: `Bearer ${accessToken}` },
  });
  return result.status ?? 3;
}

mkdirSync(workDir, { recursive: true });
const apiLog = createWriteStream(join(workDir, "api.log"));
const api = spawn(process.execPath, [join(root, "apps", "api", "src", "testing", "e2e-server.ts")], {
  env: { ...process.env, PORT: String(PORT) },
  stdio: ["ignore", "pipe", "pipe"],
});
api.stdout.pipe(apiLog);
api.stderr.pipe(apiLog);

try {
  await untilHealthy();
  const { bookId, accessToken } = await arrangeData();
  prepareWorkDir(bookId);
  // ZAP's exit code: 0 no alerts, 1 an alert set to FAIL, 2 an alert set to WARN (any alert that
  // rules.tsv does not IGNORE), 3 ZAP itself failed. Anything but 0 fails the scan.
  const status = runZap(accessToken);
  if (status !== 0) fail(`ZAP exited with ${status}: see the alerts above and zap-report/report.html`);
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
} finally {
  api.kill();
}
