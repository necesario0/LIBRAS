# 0014: The APK is published on GitHub Releases from a version tag

**Status:** Accepted, extended by ADR 0015 (the tag now comes from merging a release PR)
**Date:** 2026-12-05

Members install the app as an Android APK (ADR 0002). Until now the owner built it on a laptop with `npm run build:apk:hosted` (about 25 minutes) and shared the file by hand. From now on a GitHub Actions workflow, `.github/workflows/release-apk.yml`, builds it when a version tag is pushed (`git tag v1.2.0 && git push origin v1.2.0`) and attaches it as `libras.apk` to that tag's GitHub Release, marked latest. The link `https://github.com/necesario0/LIBRAS/releases/latest/download/libras.apk` always serves the newest one, so a QR code printed once stays valid.

## Why

- **One link that does not move.** GitHub redirects `releases/latest/download/<name>` to the newest release's asset of that name. A Google Drive file gets a new link each time it is replaced, and old QR codes would lead to an old APK.
- **Built from a commit, not a laptop.** The release notes name the commit, the API host and the signing key, and a SHA-256 file sits next to the APK. Anyone can see which code a Member is running.
- **Free and public.** The repository is public, so the Actions minutes cost nothing and anyone can download without an account.
- **The test APK cannot leak.** The workflow runs only `build:apk:hosted`, never `build:apk`: it fails when `EXPO_PUBLIC_E2E` is not `0` or the API address is not `https://`, so a published APK never has the `libras://e2e-sign-in` link or cleartext HTTP.

## Considered options

- **Google Drive.** No stable link, no record of which commit a file came from, and a manual upload each time. Rejected by the owner on 2026-12-05.
- **EAS Build.** Expo's cloud builds need an Expo account and have a monthly quota on the free plan; the local `expo prebuild` and Gradle build already works (ADR 0002). Rejected.
- **Google Play.** Needs a paid developer account and store review, which the capstone does not need. Left for later.

## Consequences

- The version comes from the tag: `v1.2.0` gives versionName `1.2.0` and versionCode 1002000 (`config/release.ts`), so each release installs over the one before. Tags other than `vMAJOR.MINOR.PATCH` fail the run.
- Without the four keystore secrets the APK is signed with the Expo template's debug key, and its release notes say so. The first release signed with the owner's key cannot install over a debug-signed one: Members uninstall the old app once.
- The keystore and its passwords exist only in repository secrets and in the runner's temporary folder; the generated `build.gradle` reads the passwords from the environment, so they reach no file.
- Each release takes about 20 minutes on the runner (18 minutes in the first test run, 16.5 of them in Gradle). Run workflow builds the same APK as a workflow artifact without publishing, for a test before tagging.
- The workflow does not run on pull requests and is not a required check of `main`.
