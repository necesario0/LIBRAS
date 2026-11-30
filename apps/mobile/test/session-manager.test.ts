import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Session } from "@libras/shared";
import { ApiError } from "../src/api/client";
import { SessionManager } from "../src/auth/SessionManager";
import type { SessionStore } from "../src/auth/session-store";
import { createOfflineCache } from "../src/cache/offlineCache";
import { memoryStorage } from "./memory-storage";

const ANA = "11111111-1111-4111-8111-111111111111";
const NOW = Date.parse("2026-11-30T01:00:00.000Z");

const session = (name: string, expiresInMs = 3_600_000): Session => ({
  accessToken: `access-${name}`,
  refreshToken: `refresh-${name}`,
  expiresAt: new Date(NOW + expiresInMs).toISOString(),
});

function memoryStore(initial?: Session): SessionStore & { current: () => Session | undefined } {
  let stored = initial;
  return {
    current: () => stored,
    read: async () => stored,
    write: async (next) => {
      stored = next;
    },
    clear: async () => {
      stored = undefined;
    },
  };
}

const unauthorised = () => new ApiError(401, "not_signed_in", "Please sign in to continue.");

/**
 * Ana signed in on this phone with her My Books in the offline cache. `refresh` is what the API
 * answers when the session is renewed.
 */
async function signedInWithCache(refresh: (token: string) => Promise<{ session: Session }> = async () => ({ session: session("renewed") })) {
  const storage = memoryStorage();
  const cache = createOfflineCache(storage);
  let ended = 0;
  const sessions = new SessionManager({
    store: memoryStore(),
    api: { refreshSession: refresh, signOut: async () => null },
    onEnded: () => {
      ended += 1;
    },
    forgetDeviceData: () => cache.wipe(),
    now: () => NOW,
  });
  await sessions.begin(session("first"));
  cache.open(ANA);
  await cache.saveList(ANA, "holds", { holds: [] });
  await cache.saveList(ANA, "savedBooks", { savedBooks: [] });
  assert.equal(storage.entries.size, 2);
  return { sessions, storage, cache, ended: () => ended };
}

describe("the Member's data on this phone when the session ends", () => {
  it("is wiped on Sign out", async () => {
    const { sessions, storage } = await signedInWithCache();

    await sessions.end();

    assert.equal(storage.entries.size, 0);
  });

  it("is wiped after the account is deleted: the app signs out once the API has deleted it", async () => {
    const { sessions, storage } = await signedInWithCache();
    await sessions.call(async () => ({ deleted: true }));

    await sessions.end();

    assert.equal(storage.entries.size, 0);
  });

  it("is wiped when the API refuses the session and it cannot be renewed (401), as when the account was deleted on another phone", async () => {
    const { sessions, storage, ended } = await signedInWithCache(async () => {
      throw unauthorised();
    });

    await assert.rejects(
      sessions.call(async () => {
        throw unauthorised();
      }),
      (error) => error instanceof ApiError && error.status === 401,
    );

    assert.equal(ended(), 1);
    assert.equal(storage.entries.size, 0);
  });

  it("is kept when the session is simply renewed, and when the library service cannot be reached", async () => {
    const { sessions, storage } = await signedInWithCache();
    let first = true;
    const answer = await sessions.call(async () => {
      if (first) {
        first = false;
        throw unauthorised();
      }
      return "ok";
    });
    assert.equal(answer, "ok");
    await assert.rejects(
      sessions.call(async () => {
        throw new ApiError(0, "network_error", "Cannot reach the library service.");
      }),
    );

    assert.equal(storage.entries.size, 2);
  });

  it("is wiped when a Member signs in, so nothing left by an earlier session survives", async () => {
    const { sessions, storage } = await signedInWithCache();

    await sessions.begin(session("next"));

    assert.equal(storage.entries.size, 0);
  });
});
