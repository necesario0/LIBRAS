#!/usr/bin/env node
// Static code scanning: Semgrep's OWASP Top Ten, TypeScript and Node.js rules over every file git
// tracks or would track (so never node_modules, builds or local secrets). CI runs this same script.
//
//   npm run scan:semgrep                 fails when Semgrep finds anything
//   npm run scan:semgrep -- --json       extra arguments go to `semgrep scan`
//
// It needs Docker. The files go into the container as a tar stream instead of a bind mount: that
// works the same from a git worktree (whose .git is a file pointing outside the folder) and is much
// faster than a Windows bind mount. Silence a false positive with a `nosemgrep: <rule id>` comment
// and a reason on the line above it (see docs/deployment.md, "Security scanning in CI").
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

/** Pinned: a new Semgrep version can bring new rules, so it changes in its own commit. */
const IMAGE = "semgrep/semgrep:1.185.0";
const RULESETS = ["p/owasp-top-ten", "p/typescript", "p/nodejs"];

const listed = spawnSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], { encoding: "utf8" });
if (listed.status !== 0) {
  console.error(`scan-semgrep: git ls-files failed\n${listed.stderr}`);
  process.exit(2);
}
// A file deleted in the working tree is still in the index: skip it.
const files = listed.stdout.split("\0").filter((file) => file !== "" && existsSync(file));

const semgrep = ["semgrep", "scan", ...RULESETS.flatMap((ruleset) => ["--config", ruleset]), "--error", "--metrics=off", "--no-git-ignore"];
const tar = spawn("tar", ["-cf", "-", "--null", "-T", "-"], { stdio: ["pipe", "pipe", "inherit"] });
const docker = spawn(
  "docker",
  // The image expects the code in /src (it refuses to run when /src is empty).
  ["run", "--rm", "-i", IMAGE, "sh", "-c", 'cd /src && tar -xf - && exec "$@"', "sh", ...semgrep, ...process.argv.slice(2)],
  { stdio: ["pipe", "inherit", "inherit"] },
);
// When the container stops early (a bad argument, say), its exit code is the result, not a broken pipe.
docker.stdin.on("error", () => {});
tar.stdout.pipe(docker.stdin);
tar.stdin.end(files.join("\0") + "\0");

tar.on("close", (code) => {
  if (code !== 0) {
    console.error(`scan-semgrep: tar failed with exit code ${code}`);
    docker.kill();
  }
});
docker.on("close", (code) => process.exit(code ?? 2));
