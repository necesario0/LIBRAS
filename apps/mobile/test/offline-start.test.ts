import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { MemberProfile, Session } from "@libras/shared";
import { ApiError, NETWORK_ERROR_CODE } from "../src/api/client";
import { SessionManager } from "../src/auth/SessionManager";
import { checkSession, restoreSession } from "../src/auth/sessionCheck";
import type { SessionStore } from "../src/auth/session-store";
import { createOfflineCache } from "../src/cache/offlineCache";
import { memoryStorage } from "./memory-storage";

const NOW = Date.parse("2026-11-30T01:00:00.000Z");

const ana: MemberProfile = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "ana.cruz@umak.edu.ph",
  firstName: "Ana",
  lastName: "Cruz",
  username: "ana.cruz",
  accountType: "umak_student",
  details: { studentNumber: "K12256165", college: "CCIS" },
};

const session = (name: string, expiresInMs = 3_600_000): Session => ({
  accessToken: `access-${name}`,
  refreshToken: `refresh-${name}`,
  expiresAt: new Date(NOW + expiresInMs).toISOString(),
});

const offline = () => new ApiError(0, NETWORK_ERROR_CODE, "Cannot reach the library service. Check your connection and try again.");
const unauthorised = () => new ApiError(401, "not_signed_in", "Please sign in to continue.");

function memoryStore(): SessionStore {
  let stored: Session | undefined;
  return {
    read: async () => stored,
    write: async (next) => {
      stored = next;
    },
    clear: async () => {
      stored = undefined;
    },
  };
}

/** What the library service does for the session check: answer `GET /members/me` and renew the session. */
interface Service {
  getMe: (accessToken: string) => Promise<{ member: MemberProfile }>;
  refreshSession: (refreshToken: string) => Promise<{ session: Session }>;
}

const online = (): Service => ({ getMe: async () => ({ member: ana }), refreshSession: async () => ({ session: session("renewed") }) });
const unreachable = (): Service => ({
  getMe: async () => {
    throw offline();
  },
  refreshSession: async () => {
    throw offline();
  },
});

/**
 * One phone: the stored session and AsyncStorage outlive the app, and each `launch` is a cold
 * start (a new SessionManager and offline cache over them), with the library service as `service`.
 */
function phone() {
  const store = memoryStore();
  const storage = memoryStorage();
  let service = online();
  const launch = () => {
    const cache = createOfflineCache(storage, () => new Date(NOW));
    const sessions = new SessionManager({
      store,
      api: { refreshSession: (token) => service.refreshSession(token), signOut: async () => null },
      onEnded: () => undefined,
      forgetDeviceData: () => cache.wipe(),
      now: () => NOW,
    });
    const deps = { sessions, cache, api: { getMe: (token: string) => service.getMe(token) } };
    return { sessions, cache, deps };
  };
  return {
    storage,
    launch,
    serve: (next: Service) => {
      service = next;
    },
    /** Ana signs in on this phone and reads My Books once, online. */
    async signIn() {
      const app = launch();
      await app.sessions.begin(session("first"));
      const started = await checkSession(app.deps);
      assert.equal(started.status, "signedIn");
      await app.cache.saveList(ana.id, "holds", { holds: [] });
      return app;
    },
  };
}

describe("an offline cold start", () => {
  it("signs in from the kept profile when the library service cannot be reached, read-only and marked offline", async () => {
    const device = phone();
    await device.signIn();

    device.serve(unreachable());
    const { deps, cache } = device.launch();

    assert.deepEqual(await restoreSession(deps), { status: "signedIn", member: ana, offline: { updatedAt: new Date(NOW).toISOString() } });
    // The kept My Books lists are there to read.
    assert.deepEqual((await cache.readList(ana.id, "holds"))?.data, { holds: [] });
  });

  it("still cannot start without a kept profile: the startup screen asks to try again", async () => {
    const device = phone();
    const app = device.launch();
    await app.sessions.begin(session("first"));
    device.serve(unreachable());

    const started = await restoreSession(device.launch().deps);

    assert.equal(started.status, "unavailable");
  });

  it("does not start offline when the library service answers with an error: only a network failure is offline", async () => {
    const device = phone();
    await device.signIn();
    device.serve({
      ...online(),
      getMe: async () => {
        throw new ApiError(500, "internal_error", "Something went wrong on our side.");
      },
    });

    assert.deepEqual(await restoreSession(device.launch().deps), { status: "unavailable", message: "Something went wrong on our side." });
  });

  it("does not trust a kept profile that is not one", async () => {
    const device = phone();
    await device.signIn();
    for (const key of device.storage.entries.keys()) {
      if (key.endsWith(".member")) device.storage.entries.set(key, JSON.stringify({ data: { id: ana.id }, cachedAt: new Date(NOW).toISOString() }));
    }
    device.serve(unreachable());

    assert.equal((await restoreSession(device.launch().deps)).status, "unavailable");
  });

  it("starts as usual once the library service answers again, with the fresh profile", async () => {
    const device = phone();
    await device.signIn();
    device.serve(unreachable());
    const app = device.launch();
    assert.equal((await restoreSession(app.deps)).status, "signedIn");

    device.serve(online());

    assert.deepEqual(await checkSession(app.deps), { status: "signedIn", member: ana });
  });

  it("signs out and wipes everything kept when the session is refused (401) once the network is back", async () => {
    const device = phone();
    await device.signIn();
    device.serve(unreachable());
    const app = device.launch();
    await restoreSession(app.deps);

    device.serve({
      getMe: async () => {
        throw unauthorised();
      },
      refreshSession: async () => {
        throw unauthorised();
      },
    });

    assert.deepEqual(await checkSession(app.deps), { status: "signedOut" });
    assert.equal(device.storage.entries.size, 0);
  });

  it("forgets the kept profile on Sign out, so the next start needs the network", async () => {
    const device = phone();
    const app = await device.signIn();

    await app.sessions.end();

    assert.equal(await app.cache.readMember(), undefined);
    assert.equal(device.storage.entries.size, 0);
  });

  it("is signed out at once when no session is stored", async () => {
    assert.deepEqual(await restoreSession(phone().launch().deps), { status: "signedOut" });
  });
});
