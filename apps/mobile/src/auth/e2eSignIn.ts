import type { SignInRequest } from "@libras/shared";
import { API_URL } from "../config";

/**
 * Whether the end-to-end test sign-in link (`libras://e2e-sign-in`) may sign
 * anyone in. Only a build made for the emulator tests has it: `EXPO_PUBLIC_E2E`
 * is exactly "1" (`npm run build:apk` sets it) and the API is a local `http://`
 * one. A hosted build talks to an `https://` API and `build-apk-hosted.mjs`
 * forces the flag off, so the link is dead there on both counts.
 */
export function e2eSignInEnabled(flag: string | undefined, apiUrl: string): boolean {
  return flag === "1" && apiUrl.startsWith("http://");
}

/**
 * This build's answer. `process.env.EXPO_PUBLIC_E2E` must stay written out in
 * full: the bundler replaces exactly that expression with the value set at
 * build time (undefined when unset), so the app reads no environment at run time.
 */
export const E2E_SIGN_IN_ENABLED = e2eSignInEnabled(process.env.EXPO_PUBLIC_E2E, API_URL);

type LinkParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** The email and password carried by the link, or undefined when either is missing. */
export function e2eSignInCredentials(params: LinkParams): SignInRequest | undefined {
  const email = first(params.email);
  const password = first(params.password);
  if (!email || !password) return undefined;
  return { email, password };
}

/** Whether the link asks to see the onboarding tour after signing in (`tour=1`); by default it is skipped. */
export function e2eSignInShowsTour(params: LinkParams): boolean {
  return first(params.tour) === "1";
}
