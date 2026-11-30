import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ApiError, NETWORK_ERROR_CODE } from "../src/api/client";
import { createLatestFetch } from "../src/hooks/latestFetch";

/** A promise the test settles when it wants. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const offline = () => new ApiError(0, NETWORK_ERROR_CODE, "Cannot reach the library service.");

/** Steps for `run`: the answer comes from `answer`, kept answers are recorded, and `stored` is what the phone kept before. */
function steps<T>(answer: Promise<T>, kept: T[], stored?: string) {
  return {
    load: () => answer,
    keep: async (value: T) => {
      kept.push(value);
    },
    readKept: async () => stored,
  };
}

describe("a fetch where only the latest one started counts", () => {
  it("shows and keeps the answer", async () => {
    const kept: string[] = [];
    const outcome = await createLatestFetch().run(steps(Promise.resolve("loans v1"), kept));
    assert.deepEqual(outcome, { kind: "answer", answer: "loans v1" });
    assert.deepEqual(kept, ["loans v1"]);
  });

  it("never keeps an older answer that arrives after a newer one: the phone keeps the newest", async () => {
    const fetches = createLatestFetch();
    const kept: string[] = [];
    const older = deferred<string>();
    const newer = deferred<string>();
    const first = fetches.run(steps(older.promise, kept));
    const second = fetches.run(steps(newer.promise, kept));
    newer.resolve("loans v2");
    assert.deepEqual(await second, { kind: "answer", answer: "loans v2" });
    older.resolve("loans v1");
    assert.deepEqual(await first, { kind: "stale" });
    assert.deepEqual(kept, ["loans v2"]);
  });

  it("drops an older answer that arrives while a newer fetch is still running", async () => {
    const fetches = createLatestFetch();
    const kept: string[] = [];
    const older = deferred<string>();
    const newer = deferred<string>();
    const first = fetches.run(steps(older.promise, kept));
    const second = fetches.run(steps(newer.promise, kept));
    older.resolve("loans v1");
    assert.deepEqual(await first, { kind: "stale" });
    newer.resolve("loans v2");
    await second;
    assert.deepEqual(kept, ["loans v2"]);
  });

  it("drops what is in flight on cancel", async () => {
    const fetches = createLatestFetch();
    const kept: string[] = [];
    const answer = deferred<string>();
    const running = fetches.run(steps(answer.promise, kept));
    fetches.cancel();
    answer.resolve("loans v1");
    assert.deepEqual(await running, { kind: "stale" });
    assert.deepEqual(kept, []);
  });

  it("shows the kept copy when the library service cannot be reached", async () => {
    const outcome = await createLatestFetch().run(steps(Promise.reject(offline()), [], "kept loans"));
    assert.deepEqual(outcome, { kind: "kept", kept: "kept loans" });
  });

  it("fails when the library service cannot be reached and nothing is kept", async () => {
    const error = offline();
    const outcome = await createLatestFetch().run(steps(Promise.reject(error), []));
    assert.deepEqual(outcome, { kind: "failed", error });
  });

  it("fails without the kept copy when the library service answers with an error", async () => {
    const error = new ApiError(500, "internal_error", "Something went wrong.");
    const outcome = await createLatestFetch().run(steps(Promise.reject(error), [], "kept loans"));
    assert.deepEqual(outcome, { kind: "failed", error });
  });

  it("drops an older failure once a newer fetch started", async () => {
    const fetches = createLatestFetch();
    const older = deferred<string>();
    const first = fetches.run(steps(older.promise, [], "kept loans"));
    const second = fetches.run(steps(Promise.resolve("loans v2"), []));
    await second;
    older.reject(offline());
    assert.deepEqual(await first, { kind: "stale" });
  });
});
