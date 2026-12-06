# 0015: Releases come from a release PR

**Status:** Accepted
**Date:** 2026-12-06

ADR 0014 publishes the APK when someone pushes a version tag. Choosing the next version number and pushing the tag from a terminal was the one manual step left. From now on the Release PR workflow (`.github/workflows/release-please.yml`, with release-please) keeps a pull request open on `main` that bumps the app version and adds a `CHANGELOG.md` entry, both from the Conventional Commit messages since the last release. The owner releases by merging that PR. The workflow then tags the merge commit, creates the GitHub Release as a draft with the changelog, and calls `release-apk.yml`, which attaches `libras.apk` and publishes the release as latest.

## Why

- **The owner still decides when Members get a build.** An APK can depend on an API change that is not deployed on Render yet (deploys are manual), so a release on every merge could ship a broken app. A release PR waits until it is merged.
- **No version to pick and no tag to type.** `feat` commits move the minor version and `fix` commits the patch version, as the commit messages already say. The release PR shows the version and the changelog before anything is published.
- **The release notes say what changed.** Each release gets its changelog from the commits, under the APK details that `release-apk.yml` writes (version, commit, API host, signing key, SHA-256).

## Considered options

- **Tag on every merge to `main`.** Fully automatic, but every merged PR reaches Members within the half hour, with no way to hold back one that needs a Render deploy first. Rejected.
- **Keep tagging by hand (ADR 0014 alone).** Works, but needs a terminal and a version decision each time. Still possible: a pushed `v*` tag still builds and publishes.

## Consequences

- The version lives in `.release-please-manifest.json` and `version.txt` (seeded with 1.1.0, the last release). `config/release.ts` still turns the tag into versionName and versionCode.
- Commits that touch only `apps/api`, `apps/web`, `supabase` or `benchmarks` do not move the app's version (`release-please-config.json`), because the APK does not change.
- The release stays a draft until the APK is attached, so `releases/latest/download/libras.apk` never points at a release without one.
- A tag or a PR created with the workflow's own token starts no other workflows (a GitHub rule). So the Release PR workflow calls `release-apk.yml` itself, and the release PR shows no CI checks: the owner merges it with the admin bypass. With an optional `RELEASE_PLEASE_TOKEN` secret (a fine-grained token with Contents and Pull requests write), CI runs on the release PR and the tag starts `release-apk.yml` on its own, and the Release PR workflow then does not call it.
