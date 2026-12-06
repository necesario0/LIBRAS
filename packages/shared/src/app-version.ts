import { z } from "zod";

/**
 * Where a Member downloads the newest Android app: the APK attached to the latest GitHub
 * Release (.github/workflows/release-apk.yml, ADR 0014). The link never changes between releases.
 */
export const DEFAULT_APP_DOWNLOAD_URL = "https://github.com/necesario0/LIBRAS/releases/latest/download/libras.apk";

/**
 * The body of `GET /app/version`: which versions of the Member app the library supports.
 * A version is MAJOR.MINOR.PATCH, as in a release tag without its "v". `null` means not set:
 * no app is told to update for that reason.
 */
export interface AppVersionResponse {
  /** The newest released app. An app older than this shows a banner it can dismiss. */
  latestVersion: string | null;
  /** The oldest app that may still be used. An app older than this cannot be used until it is updated. */
  minSupportedVersion: string | null;
  /** Where the newest app is downloaded, opened in the phone's browser. Always https. */
  downloadUrl: string;
}

/** MAJOR.MINOR.PATCH, numbers without leading zeros: the shape of a release tag without its "v". */
const VERSION_PATTERN = /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/;

/** The three numbers of a version, or undefined when `text` is not MAJOR.MINOR.PATCH. */
export function parseAppVersion(text: string): readonly [number, number, number] | undefined {
  const match = VERSION_PATTERN.exec(text);
  if (!match) return undefined;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/** Whether `text` is a version this module understands (MAJOR.MINOR.PATCH). */
export function isAppVersion(text: string): boolean {
  return parseAppVersion(text) !== undefined;
}

/**
 * Compares two versions number by number, so 1.10.0 is newer than 1.9.0. Negative when `a` is
 * older, positive when it is newer, 0 when they are the same. Both must be MAJOR.MINOR.PATCH.
 */
export function compareAppVersions(a: string, b: string): number {
  const left = parseAppVersion(a);
  const right = parseAppVersion(b);
  if (left === undefined || right === undefined) throw new Error(`Not a MAJOR.MINOR.PATCH version: "${left === undefined ? a : b}"`);
  const [leftMajor, leftMinor, leftPatch] = left;
  const [rightMajor, rightMinor, rightPatch] = right;
  return leftMajor - rightMajor || leftMinor - rightMinor || leftPatch - rightPatch;
}

/** Whether `url` is an https address: the only kind the app opens to download an update. */
export function isHttpsUrl(url: string): boolean {
  try {
    return new URL(url).protocol === "https:";
  } catch {
    return false;
  }
}

const versionSchema = z.string().refine(isAppVersion);

/**
 * The schema the app reads `GET /app/version` with. An answer it does not understand fails to
 * parse, and the app then shows no notice rather than one it cannot trust.
 */
export const appVersionResponseSchema = z.object({
  latestVersion: versionSchema.nullable(),
  minSupportedVersion: versionSchema.nullable(),
  downloadUrl: z.string().refine(isHttpsUrl),
}) satisfies z.ZodType<AppVersionResponse>;

/**
 * What the app shows about updates:
 * - `required`: the app is older than `minSupportedVersion` and cannot be used until it is updated.
 * - `available`: the app is older than `latestVersion`; the Member may update or dismiss the banner.
 * - `none`: nothing to show.
 */
export type UpdateNotice =
  | { kind: "none" }
  | { kind: "required"; downloadUrl: string }
  | { kind: "available"; latestVersion: string; downloadUrl: string };

/**
 * The notice for an app at `installedVersion`, given the library's answer. It fails open: an
 * installed version that is not MAJOR.MINOR.PATCH gets no notice.
 */
export function updateNotice(installedVersion: string, answer: AppVersionResponse): UpdateNotice {
  if (!isAppVersion(installedVersion)) return { kind: "none" };
  const { latestVersion, minSupportedVersion, downloadUrl } = answer;
  if (minSupportedVersion !== null && compareAppVersions(installedVersion, minSupportedVersion) < 0) {
    return { kind: "required", downloadUrl };
  }
  if (latestVersion !== null && compareAppVersions(installedVersion, latestVersion) < 0) {
    return { kind: "available", latestVersion, downloadUrl };
  }
  return { kind: "none" };
}
