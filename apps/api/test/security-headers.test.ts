import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { createTestAccount, createTestMember, startTestApi } from "../src/testing/index.ts";
import type { TestApi, TestMember } from "../src/testing/index.ts";

/** The headers every API response carries, whatever the route and whatever the outcome. */
function assertSecurityHeaders(response: Response): void {
  const csp = response.headers.get("content-security-policy") ?? "";
  assert.match(csp, /default-src 'none'/, "a JSON API has nothing a browser should load or run");
  assert.match(csp, /frame-ancestors 'none'/, "no page may frame an API response");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("x-frame-options"), "DENY");
  assert.equal(response.headers.get("referrer-policy"), "no-referrer");
  assert.match(response.headers.get("strict-transport-security") ?? "", /^max-age=31536000; includeSubDomains$/);
  assert.equal(response.headers.get("cross-origin-resource-policy"), "same-origin");
  assert.equal(response.headers.get("cross-origin-opener-policy"), "same-origin");
  assert.equal(response.headers.get("x-powered-by"), null);
}

describe("security headers", () => {
  let api: TestApi;
  before(async () => {
    api = await startTestApi({
      extraRoutes: (router) => {
        router.get("/test/boom", () => {
          throw new Error("unhandled");
        });
      },
    });
  });
  after(() => api.close());

  it("puts them on a public response", async () => {
    const response = await fetch(`${api.baseUrl}/health`);

    assert.equal(response.status, 200);
    assertSecurityHeaders(response);
  });

  it("puts them on a refusal, an unknown address and an internal error", async () => {
    for (const [path, status] of [["/members/me", 401], ["/no-such-address", 404], ["/test/boom", 500]] as const) {
      const response = await fetch(`${api.baseUrl}${path}`);

      assert.equal(response.status, status, path);
      assertSecurityHeaders(response);
    }
  });
});

describe("Cache-Control", () => {
  let api: TestApi;
  let member: TestMember;
  let librarian: { email: string; password: string };

  function post(path: string, body: unknown): Promise<Response> {
    return fetch(`${api.baseUrl}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  before(async () => {
    api = await startTestApi();
    member = await createTestMember(api);
    librarian = await createTestAccount(api, { staff: { role: "librarian", fullName: "Lita Reyes" } });
  });
  after(() => api.close());

  it("tells every cache not to keep a session token from a sign-in", async () => {
    const memberSignIn = await post("/members/sign-in", { email: member.email, password: member.password });
    const staffSignIn = await post("/staff/sign-in", librarian);

    assert.equal(memberSignIn.status, 200);
    assert.equal(staffSignIn.status, 200);
    assert.equal(memberSignIn.headers.get("cache-control"), "no-store");
    assert.equal(staffSignIn.headers.get("cache-control"), "no-store");
  });

  it("tells every cache not to keep a Member's or a Librarian's data", async () => {
    const staffSignIn = await post("/staff/sign-in", librarian);
    const { session } = (await staffSignIn.json()) as { session: { accessToken: string } };

    const memberProfile = await fetch(`${api.baseUrl}/members/me`, { headers: { authorization: `Bearer ${member.accessToken}` } });
    const memberLoans = await fetch(`${api.baseUrl}/members/me/loans`, { headers: { authorization: `Bearer ${member.accessToken}` } });
    const staffProfile = await fetch(`${api.baseUrl}/staff/me`, { headers: { authorization: `Bearer ${session.accessToken}` } });

    for (const response of [memberProfile, memberLoans, staffProfile]) {
      assert.equal(response.status, 200, response.url);
      assert.equal(response.headers.get("cache-control"), "no-store", response.url);
    }
  });

  it("tells every cache not to keep a refusal or a public answer either", async () => {
    const refusal = await fetch(`${api.baseUrl}/members/me`);
    const health = await fetch(`${api.baseUrl}/health`);

    assert.equal(refusal.status, 401);
    assert.equal(refusal.headers.get("cache-control"), "no-store");
    assert.equal(health.headers.get("cache-control"), "no-store");
  });
});
