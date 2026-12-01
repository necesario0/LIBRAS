// EXPO_PUBLIC_E2E for the APK builds. "1" builds in the end-to-end test
// sign-in link (libras://e2e-sign-in, app/e2e-sign-in.tsx), which the emulator
// flows use to sign in without the form. The bundler inlines the value, so it
// is decided here, at build time. The build always sets it explicitly ("1" or
// "0"): a set variable also wins over any .env file Expo would load.

/** The app's API address when EXPO_PUBLIC_API_URL is unset (src/config.ts). */
const DEFAULT_API_URL = "http://10.0.2.2:3000";

/**
 * For `npm run build:apk`: on for a local http API unless EXPO_PUBLIC_E2E=0.
 * It follows the app's own gate (e2eSignInEnabled in src/auth/e2eSignIn.ts),
 * so an API URL that is not a lower-case `http://` one keeps it off, and asking
 * for it then stops the build instead of making an APK whose link is dead.
 */
export function localApkE2eFlag(env) {
  const local = (env.EXPO_PUBLIC_API_URL ?? DEFAULT_API_URL).startsWith("http://");
  if (!local) {
    if (env.EXPO_PUBLIC_E2E === "1") {
      throw new Error("EXPO_PUBLIC_E2E=1 is for local end-to-end test builds against an http:// API; this build points elsewhere. Unset it.");
    }
    return "0";
  }
  return env.EXPO_PUBLIC_E2E === "0" ? "0" : "1";
}

/** For `npm run build:apk:hosted`: always off, and a request to turn it on stops the build. */
export function hostedApkE2eFlag(env) {
  const flag = env.EXPO_PUBLIC_E2E;
  if (flag !== undefined && flag !== "" && flag !== "0") {
    throw new Error(`A hosted APK never has the end-to-end sign-in link, but EXPO_PUBLIC_E2E is "${flag}". Unset it.`);
  }
  return "0";
}
