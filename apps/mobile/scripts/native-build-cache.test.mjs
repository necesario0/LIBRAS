import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { parseNativeCacheKeep, pruneNativeBuildCache } from "./native-build-cache.mjs";

const tempDirs = [];

function makeTempDir() {
  const dir = mkdtempSync(join(tmpdir(), "libras-native-cache-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop(), { recursive: true, force: true });
  }
});

describe("parseNativeCacheKeep", () => {
  it("returns 1 by default for undefined, empty, or invalid values", () => {
    for (const value of [undefined, "", "  ", "-1", "1.5", "abc"]) {
      assert.equal(parseNativeCacheKeep(value), 1, `value=${String(value)}`);
    }
  });

  it("parses valid non-negative integers", () => {
    assert.equal(parseNativeCacheKeep("0"), 0);
    assert.equal(parseNativeCacheKeep("1"), 1);
    assert.equal(parseNativeCacheKeep("2"), 2);
    assert.equal(parseNativeCacheKeep(" 3 "), 3);
  });
});

describe("pruneNativeBuildCache", () => {
  it("no-ops cleanly when cacheDir does not exist or is empty", () => {
    const missing = join(tmpdir(), "libras-missing-cache-dir-xyz");
    assert.deepEqual(pruneNativeBuildCache(missing), { removed: [], kept: [], errors: [] });

    const empty = makeTempDir();
    assert.deepEqual(pruneNativeBuildCache(empty), { removed: [], kept: [], errors: [] });
  });

  it("keeps only the newest hash folders per module/variant and leaves tools untouched", () => {
    const root = makeTempDir();
    const oldHash = join(root, "app", "RelWithDebInfo", "hash-old");
    const midHash = join(root, "app", "RelWithDebInfo", "hash-mid");
    const newHash = join(root, "app", "RelWithDebInfo", "hash-new");
    const toolsDir = join(root, "app", "tools", "prefab");

    for (const dir of [oldHash, midHash, newHash, toolsDir]) {
      mkdirSync(dir, { recursive: true });
    }

    utimesSync(oldHash, new Date(1000), new Date(1000));
    utimesSync(midHash, new Date(2000), new Date(2000));
    utimesSync(newHash, new Date(3000), new Date(3000));

    const res = pruneNativeBuildCache(root, { keep: 1 });
    assert.deepEqual(res.kept, [newHash]);
    assert.equal(res.removed.length, 2);
    assert.equal(res.errors.length, 0);
    assert.equal(existsSync(newHash), true);
    assert.equal(existsSync(midHash), false);
    assert.equal(existsSync(oldHash), false);
    assert.equal(existsSync(toolsDir), true);
  });

  it("uses nested child mtime up to 2 levels deep when deciding newest hash", () => {
    const root = makeTempDir();
    const hashA = join(root, "reactnativer", "Debug", "hash-a");
    const hashB = join(root, "reactnativer", "Debug", "hash-b");
    const nestedFile = join(hashA, "arm64-v8a", "build.ninja");

    mkdirSync(join(hashA, "arm64-v8a"), { recursive: true });
    mkdirSync(hashB, { recursive: true });
    writeFileSync(nestedFile, "rule cc\n");

    utimesSync(hashA, new Date(1000), new Date(1000));
    utimesSync(hashB, new Date(2000), new Date(2000));
    utimesSync(nestedFile, new Date(5000), new Date(5000));

    const res = pruneNativeBuildCache(root, { keep: 1 });
    assert.deepEqual(res.kept, [hashA]);
    assert.deepEqual(res.removed, [hashB]);
    assert.equal(existsSync(hashA), true);
    assert.equal(existsSync(hashB), false);
  });

  it("removes all hash folders when keep is 0 while preserving tools", () => {
    const root = makeTempDir();
    const hash1 = join(root, "app", "Debug", "hash-1");
    const toolsDir = join(root, "app", "tools");
    mkdirSync(hash1, { recursive: true });
    mkdirSync(toolsDir, { recursive: true });

    const res = pruneNativeBuildCache(root, { keep: 0 });
    assert.deepEqual(res.kept, []);
    assert.deepEqual(res.removed, [hash1]);
    assert.equal(existsSync(hash1), false);
    assert.equal(existsSync(toolsDir), true);
  });
});
