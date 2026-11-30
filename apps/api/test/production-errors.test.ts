import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { after, before, describe, it } from "node:test";
import { createTestMember, startTestApi, studentSignUpBody } from "../src/testing/index.ts";

/** A local port nothing listens on right now. */
async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

/** Waits until a request to `url` gets any answer: the server needs a few seconds to start. */
async function untilListening(url: string, timeoutMs = 30_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      await fetch(url);
      return;
    } catch (error) {
      if (Date.now() > deadline) throw error;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
}

/** What must never reach a client: driver and database messages, addresses, file names and stack frames. */
const LEAKS = [/ECONNREFUSED/i, /127\.0\.0\.1:9\b/, /postgres/i, /\bpg\b/, /\.ts\b/, /node_modules/, /\bat .+:\d+:\d+/, /Error:/, /stack/i];

function assertNoLeak(text: string, what: string): void {
  for (const leak of LEAKS) assert.doesNotMatch(text, leak, `${what} leaked ${leak}`);
}

// The real entry point (src/server.ts) with NODE_ENV=production, as Render runs it, but with a
// database that cannot be reached, so every route that reads or writes data fails inside the API.
describe("the production API when its database fails", () => {
  let server: ChildProcess;
  let baseUrl: string;
  let memberToken: string;

  before(async () => {
    // A real Member's session, made against the working database, so the guard gets past Supabase Auth.
    const api = await startTestApi();
    try {
      memberToken = (await createTestMember(api)).accessToken;
    } finally {
      await api.close();
    }

    const port = await freePort();
    baseUrl = `http://127.0.0.1:${port}`;
    server = spawn(process.execPath, [fileURLToPath(new URL("../src/server.ts", import.meta.url))], {
      env: {
        ...process.env,
        NODE_ENV: "production",
        PORT: String(port),
        // Port 9 (discard) has no PostgreSQL behind it.
        DATABASE_URL: "postgresql://postgres:postgres@127.0.0.1:9/postgres",
        // Production refuses to start without an email service. Nothing is sent in this test.
        BREVO_API_KEY: "not-a-real-key",
        EMAIL_FROM_ADDRESS: "libras@example.com",
      },
      stdio: "ignore",
    });
    await untilListening(`${baseUrl}/health`);
  });
  after(() => {
    server.kill();
  });

  const requests: { what: string; send: () => Promise<Response> }[] = [
    {
      what: "a signed-in Member's profile",
      send: () => fetch(`${baseUrl}/members/me`, { headers: { authorization: `Bearer ${memberToken}` } }),
    },
    {
      what: "a catalog search",
      send: () => fetch(`${baseUrl}/catalog/search?q=history`, { headers: { authorization: `Bearer ${memberToken}` } }),
    },
    {
      what: "a sign-up",
      send: () =>
        fetch(`${baseUrl}/members/sign-up`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(studentSignUpBody()),
        }),
    },
  ];

  for (const { what, send } of requests) {
    it(`answers ${what} with the generic error and no database detail or stack trace`, async () => {
      const response = await send();
      const text = await response.text();

      assert.equal(response.status, 500, text);
      assert.deepEqual(JSON.parse(text), {
        error: { code: "internal_error", message: "Something went wrong on our side. Please try again." },
      });
      assertNoLeak(text, what);
    });
  }

  it("answers a body that is not JSON with its own code and no parser detail", async () => {
    const response = await fetch(`${baseUrl}/members/sign-in`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: '{"email": ',
    });
    const text = await response.text();

    assert.equal(response.status, 400);
    assert.deepEqual(JSON.parse(text), { error: { code: "invalid_json", message: "The request body is not valid JSON." } });
    assertNoLeak(text, "a bad body");
  });
});
