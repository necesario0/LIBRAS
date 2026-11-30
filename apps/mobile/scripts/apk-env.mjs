// EXPO_PUBLIC_E2E for the APK builds. "1" builds in the end-to-end test
// sign-in link (libras://e2e-sign-in, app/e2e-sign-in.tsx), which the emulator
// flows use to sign in without the form. The bundler inlines the value, so it
// is decided here, at build time. The build always sets it explicitly ("1" or
// "0"): a set variable also wins over any .env file Expo would load.

/** For `npm run build:apk`: on for a local http API unless EXPO_PUBLIC_E2E=0, never for an https one. */
export function localApkE2eFlag(env) {
  const https = (env.EXPO_PUBLIC_API_URL ?? "").startsWith("https://");
  if (https) {
    if (env.EXPO_PUBLIC_E2E === "1") {
      throw new Error("EXPO_PUBLIC_E2E=1 is for local end-to-end test builds; this build points at an https API. Unset it.");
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
