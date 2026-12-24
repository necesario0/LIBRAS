import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addRecentSearch, removeRecentSearch } from "../src/search/recentSearchList";
import { createSearchHistory, type SearchStorage } from "../src/search/searchHistory";

const KEY = "libras.recent-searches";

/** The phone's secure storage, in memory. A read can be held back until the test lets it finish. */
function phone(stored?: { memberId: string; searches: string[] }) {
  const entries = new Map<string, string>();
  if (stored) entries.set(KEY, JSON.stringify(stored));
  let gate: Promise<void> | undefined;
  let open: (() => void) | undefined;
  const storage: SearchStorage = {
    getItem: async (key) => {
      await gate;
      return entries.get(key) ?? null;
    },
    setItem: async (key, value) => {
      entries.set(key, value);
    },
    deleteItem: async (key) => {
      entries.delete(key);
    },
  };
  return {
    storage,
    entries,
    /** Holds back reads until `release()`. */
    hold() {
      gate = new Promise((resolve) => (open = resolve));
    },
    release: () => open?.(),
    stored: () => {
      const raw = entries.get(KEY);
      return raw === undefined ? undefined : (JSON.parse(raw) as { memberId: string; searches: string[] });
    },
  };
}

describe("the Member's recent searches kept on the phone, shared by Home and Settings", () => {
  it("reads the Member's searches from the phone", async () => {
    const searches = createSearchHistory(phone({ memberId: "m1", searches: ["history", "algebra"] }).storage);
    assert.deepEqual(await searches.read("m1"), ["history", "algebra"]);
  });

  it("reads none, and wipes them, when they belong to another Member", async () => {
    const device = phone({ memberId: "m1", searches: ["history"] });
    const searches = createSearchHistory(device.storage);
    assert.deepEqual(await searches.read("m2"), []);
    assert.equal(device.stored(), undefined);
  });

  it("reads none from an unreadable value", async () => {
    const device = phone();
    device.entries.set(KEY, "{not json");
    assert.deepEqual(await createSearchHistory(device.storage).read("m1"), []);
  });

  it("keeps a change on the phone, so the next read has it", async () => {
    const device = phone({ memberId: "m1", searches: ["history"] });
    const searches = createSearchHistory(device.storage);
    await searches.read("m1");
    assert.deepEqual(await searches.change("m1", (history) => addRecentSearch(history, "algebra")), ["algebra", "history"]);
    assert.deepEqual(await searches.read("m1"), ["algebra", "history"]);
    assert.deepEqual(device.stored(), { memberId: "m1", searches: ["algebra", "history"] });
  });

  it("adds a search made before the history was read on top of it (a Book page's author link searches at once)", async () => {
    const device = phone({ memberId: "m1", searches: ["history"] });
    device.hold();
    const searches = createSearchHistory(device.storage);
    const shown = searches.read("m1");
    const added = searches.change("m1", (history) => addRecentSearch(history, "Reyes, Ana"));
    device.release();
    assert.deepEqual(await shown, ["history"]);
    assert.deepEqual(await added, ["Reyes, Ana", "history"]);
    assert.deepEqual(device.stored()?.searches, ["Reyes, Ana", "history"]);
  });

  it("applies changes in the order they were made", async () => {
    const device = phone({ memberId: "m1", searches: [] });
    const searches = createSearchHistory(device.storage);
    void searches.change("m1", (history) => addRecentSearch(history, "one"));
    void searches.change("m1", (history) => addRecentSearch(history, "two"));
    assert.deepEqual(await searches.change("m1", (history) => removeRecentSearch(history, "one")), ["two"]);
    assert.deepEqual(device.stored()?.searches, ["two"]);
  });

  it("shows none on Home after Settings cleared them, though Home had read them before", async () => {
    const device = phone({ memberId: "m1", searches: ["history"] });
    const searches = createSearchHistory(device.storage);
    assert.deepEqual(await searches.read("m1"), ["history"]);
    await searches.clear();
    assert.deepEqual(await searches.read("m1"), []);
    assert.equal(device.stored(), undefined);
  });

  it("lets a clear win over a change that was still on its way", async () => {
    const device = phone({ memberId: "m1", searches: ["history"] });
    device.hold();
    const searches = createSearchHistory(device.storage);
    void searches.change("m1", (history) => addRecentSearch(history, "algebra"));
    const cleared = searches.clear();
    device.release();
    await cleared;
    assert.equal(device.stored(), undefined);
    assert.deepEqual(await searches.read("m1"), []);
  });

  it("keeps the 10 newest searches on the phone: an eleventh drops the oldest", async () => {
    const device = phone();
    const searches = createSearchHistory(device.storage);
    for (let n = 1; n <= 11; n++) await searches.change("m1", (history) => addRecentSearch(history, `zzqn${n}`));
    const expected = Array.from({ length: 10 }, (_, i) => `zzqn${11 - i}`);
    assert.deepEqual(await searches.read("m1"), expected);
    assert.deepEqual(device.stored()?.searches, expected);
  });

  it("lists a search once whatever its letter case: the same search again moves to the top", async () => {
    const searches = createSearchHistory(phone().storage);
    await searches.change("m1", (history) => addRecentSearch(history, "Reyes, Ana"));
    await searches.change("m1", (history) => addRecentSearch(history, "algebra"));
    assert.deepEqual(await searches.change("m1", (history) => addRecentSearch(history, "ALGEBRA")), ["ALGEBRA", "Reyes, Ana"]);
    assert.deepEqual(await searches.change("m1", (history) => addRecentSearch(history, "reyes, ana")), ["reyes, ana", "ALGEBRA"]);
  });

  it("reads at most 10 searches, even from a longer list kept on the phone", async () => {
    const twelve = Array.from({ length: 12 }, (_, i) => `s${i}`);
    const searches = createSearchHistory(phone({ memberId: "m1", searches: twelve }).storage);
    assert.deepEqual(await searches.read("m1"), twelve.slice(0, 10));
  });

  it("keeps working after the phone's storage fails", async () => {
    const device = phone({ memberId: "m1", searches: ["history"] });
    const searches = createSearchHistory({
      ...device.storage,
      setItem: async () => {
        throw new Error("storage unavailable");
      },
    });
    assert.deepEqual(await searches.change("m1", (history) => addRecentSearch(history, "algebra")), ["algebra", "history"]);
    assert.deepEqual(await searches.read("m1"), ["algebra", "history"]);
  });
});
