---
name: ship-to-apk
description: "The LIBRAS workflow from a code change to a published APK: worktree, code and tests, local checks, a real run, PR with auto-merge, release PR, APK build, Render deploy. Use when implementing a feature or fix, opening a PR, cutting a release, or building an APK."
---

Ship a change through every step below, in order. A step is done only when its **done when** line is true. Read `CLAUDE.md`, `CODING_STANDARDS.md` and `GLOSSARY.md` before step 2.

## 1. Worktree

Work in a worktree of your own on a branch from the latest `origin/main`. Never edit the main checkout. If the brief gave you a worktree, check its base: `git fetch origin` and `git log --oneline -1 origin/main`, and fast-forward (`git merge --ff-only origin/main`) when the branch has no commits of its own yet. Run `npm ci`.

Other worktrees run at the same time and share one local Supabase and one Android emulator. Never run `npm run db:reset` or `supabase stop`, and check `adb devices` before booting or killing an emulator.

**Done when:** `git log origin/main..HEAD` is empty or only yours, and `npm ci` finished.

## 2. Read before writing

Find the code that already does something similar and copy its shape: the route and its test in `apps/api`, the schema in `packages/shared`, the hook and component in `apps/mobile/src`. Reuse tokens from `apps/mobile/src/theme/tokens.ts`, never raw colors or sizes.

**Done when:** you can name the existing files your change follows.

## 3. Code with tests

- Put logic both the API and the app need in `packages/shared` as pure functions.
- API settings: read and validate them in `apps/api/src/config.ts` (`loadConfig` refuses a bad value at start), pass them through `AppOptions`, and give tests a way to inject anything external (fetch, clock). Tests never reach the internet.
- App logic: keep it in a module with no React Native import, so `node --test` can run it; the React hook and component stay thin.
- Anything optional fails open: a missing network or a bad answer leaves the app usable.
- Tests sit next to their kind: `packages/shared/test`, `apps/api/test` (real HTTP against `startTestApi`, real local PostgreSQL), `apps/mobile/test` (pure modules).
- Run one test file while working, for example `node scripts/with-local-supabase.ts node --test test/app-version.test.ts` in `apps/api`, or `node --import ./test/register.mjs --test test/update-check.test.ts` in `apps/mobile`.

**Done when:** every new branch of behavior has a test, and those tests pass.

## 4. Docs that move with the code

Update each place the change touches:

- a new environment variable: `apps/api/src/config.ts`, `.env.example`, `render.yaml` (comment), `docs/deployment.md` (table), the API README;
- a new public route: `.zap/openapi.yaml`;
- a new domain term: `GLOSSARY.md` (with `_Avoid_` words);
- app behavior: the matching section of `apps/mobile/README.md`.

Edit all prose by the rules in `.claude/skills/unslop/SKILL.md`. Never use the em dash; use a plain "-".

**Done when:** a reader of the docs alone could configure and use the change.

## 5. Local checks

Run from the repo root: `npm run typecheck`, `npm run lint` (includes the glossary check) and `npm test`. Fix every failure, warning and flaky test, even outside your change.

**Done when:** all three pass with no warnings.

## 6. A real run

Tests are not enough. Run the change the way a person would:

- API: start it with the settings you added (`node scripts/with-local-supabase.ts node src/server.ts` in `apps/api`, with the variables set in front) and `curl` the route. Keep the output for the PR.
- App UI: follow [ANDROID-CHECK.md](ANDROID-CHECK.md). Look at every screenshot as a strict reviewer. A cut-off word, a card that blends into the page or a misaligned control is a bug to fix now.

Stop every server, Metro and emulator you started.

**Done when:** you have seen the change work and hold the output or screenshots that prove it.

## 7. Commit, push, PR

- Commit message: Conventional Commits. The type decides the release: `feat` moves the app's minor version and `fix` its patch, but only for files outside `apps/api`, `apps/web`, `supabase` and `benchmarks`. Use `feat(api)` or `fix(api)` for API-only work. Never add a co-author line for an AI or agent.
- Never commit `.env`, `.env.hosted`, keystores or `google-services.json`.
- `git push -u origin HEAD`, then `gh pr create --base main` with a body from `.claude/skills/pr/SKILL.md` (Summary, Evidence, Merge Danger). Put the step 6 output in Evidence.

**Done when:** the PR exists and its body has real evidence.

## 8. Auto-merge

Run `gh pr merge <number> --auto --merge`. `main` needs a PR and 7 green checks; the PR merges itself when they pass. If the PR is already green when you turn it on and it does not merge, turn auto-merge off and on again (`--disable-auto`, then `--auto --merge`). If a check fails, read its log (`gh run view <id> --log-failed`), fix the cause, push, and wait again. Never merge with `--admin`.

A change that needs a hosted database migration must not merge before the migration runs on the hosted database: say so in the PR and leave auto-merge off until the owner confirms.

**Done when:** `gh pr view <number> --json state` says `MERGED`.

## 9. Release PR and APK

After a `feat` or `fix` lands outside the excluded paths, release-please opens or updates a PR titled "chore(main): release X.Y.Z". Merging it publishes an APK to every Member, so ask the owner before turning on auto-merge for it.

Once it merges, `.github/workflows/release-apk.yml` builds the hosted APK (about 20 minutes) and attaches `libras.apk` to the GitHub Release, which then becomes latest. Follow it with `gh run list --limit 5` and `gh run watch <id>`. Check the result with `gh release view vX.Y.Z --json assets,isDraft`: `libras.apk` is attached and `isDraft` is false.

**Done when:** https://github.com/necesario0/LIBRAS/releases/latest/download/libras.apk serves the new version.

## 10. Render

Merging never deploys the API. When the change touches `apps/api`, tell the owner to deploy `libras-api` in the Render dashboard, and how to check it: a route the change added, such as `https://libras-api-g8sj.onrender.com/app/version`. Do not change Render settings yourself.

**Done when:** you have told the owner exactly what to deploy and what to check.
