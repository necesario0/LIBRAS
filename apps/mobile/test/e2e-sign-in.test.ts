import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { e2eSignInCredentials, e2eSignInShowsTour, e2eSignInEnabled } from "../src/auth/e2eSignIn";
import { createTourController, type TourStorage } from "../src/onboarding/tourController";

describe("the end-to-end test sign-in link (libras://e2e-sign-in)", () => {
  it("is on in an end-to-end test build against a local http API", () => {
    assert.equal(e2eSignInEnabled("1", "http://10.0.2.2:3000"), true);
    assert.equal(e2eSignInEnabled("1", "http://127.0.0.1:3000"), true);
  });

  it("is off whenever EXPO_PUBLIC_E2E is not exactly 1", () => {
    for (const flag of [undefined, "", "0", "true", "yes", " 1", "1 ", "01"]) {
      assert.equal(e2eSignInEnabled(flag, "http://10.0.2.2:3000"), false, `EXPO_PUBLIC_E2E=${String(flag)}`);
    }
  });

  it("is off against an https API, such as the hosted one, even with the flag on", () => {
    assert.equal(e2eSignInEnabled("1", "https://libras-api.onrender.com"), false);
    assert.equal(e2eSignInEnabled("1", "HTTP://10.0.2.2:3000"), false);
    assert.equal(e2eSignInEnabled("1", ""), false);
  });

  it("reads the email and password from the link", () => {
    assert.deepEqual(e2eSignInCredentials({ email: "e2e-a1@umak.edu.ph", password: "e2e-password-a1" }), {
      email: "e2e-a1@umak.edu.ph",
      password: "e2e-password-a1",
    });
  });

  it("takes the first value when a parameter is repeated", () => {
    assert.deepEqual(e2eSignInCredentials({ email: ["a@umak.edu.ph", "b@umak.edu.ph"], password: ["one", "two"] }), {
      email: "a@umak.edu.ph",
      password: "one",
    });
  });

  it("has nothing to sign in with when either is missing or empty", () => {
    assert.equal(e2eSignInCredentials({}), undefined);
    assert.equal(e2eSignInCredentials({ email: "a@umak.edu.ph" }), undefined);
    assert.equal(e2eSignInCredentials({ password: "secret" }), undefined);
    assert.equal(e2eSignInCredentials({ email: "", password: "secret" }), undefined);
    assert.equal(e2eSignInCredentials({ email: "a@umak.edu.ph", password: [] }), undefined);
  });

  it("skips the onboarding tour unless the link asks for it with tour=1", () => {
    assert.equal(e2eSignInShowsTour({ email: "a@umak.edu.ph", password: "secret" }), false);
    assert.equal(e2eSignInShowsTour({ tour: "0" }), false);
    assert.equal(e2eSignInShowsTour({ tour: "1" }), true);
    assert.equal(e2eSignInShowsTour({ tour: ["1", "0"] }), true);
  });

  it("hands the tour skip to the next sign-in only, once", async () => {
    const entries = new Map<string, string>();
    const storage: TourStorage = {
      getItem: async (k) => entries.get(k) ?? null,
      setItem: async (k, v) => {
        entries.set(k, v);
      },
      removeItem: async (k) => {
        entries.delete(k);
      },
    };
    const tour = createTourController(storage);
    tour.skipNextSignIn();
    await tour.startForMember("e2e-1", true);
    assert.equal(tour.get().active, false);
    await tour.startForMember("e2e-2", true);
    assert.equal(tour.get().active, true);
  });
});
