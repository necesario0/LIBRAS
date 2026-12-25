import { existsSync, readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * Parses LIBRAS_NATIVE_CACHE_KEEP into a non-negative integer.
 * Falls back to `fallback` when unset, empty, or invalid.
 */
export function parseNativeCacheKeep(rawValue, fallback = 1) {
  if (rawValue === undefined || rawValue === "") return fallback;
  const trimmed = String(rawValue).trim();
  if (!/^\d+$/.test(trimmed)) return fallback;
  return Number(trimmed);
}

function latestMtimeMs(dirPath, maxDepth = 2) {
  let latest;
  try {
    latest = statSync(dirPath).mtimeMs;
  } catch {
    return 0;
  }
  if (maxDepth <= 0) return latest;

  let entries;
  try {
    entries = readdirSync(dirPath, { withFileTypes: true });
  } catch {
    return latest;
  }

  for (const entry of entries) {
    const childPath = join(dirPath, entry.name);
    try {
      const mtime = entry.isDirectory()
        ? latestMtimeMs(childPath, maxDepth - 1)
        : statSync(childPath).mtimeMs;
      if (mtime > latest) latest = mtime;
    } catch {
      // Ignore transient/unreadable entries.
    }
  }
  return latest;
}

function listSubdirs(dirPath) {
  try {
    return readdirSync(dirPath, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
  } catch {
    return [];
  }
}

/**
 * Prunes stale CMake/Gradle hash directories under `cacheDir`
 * (`<cacheDir>/<module>/<variant>/<hash>`), keeping the `keep` most recently
 * touched hash folders per `<module>/<variant>` and leaving `<module>/tools/`
 * untouched.
 */
export function pruneNativeBuildCache(cacheDir, { keep = 1 } = {}) {
  const result = { removed: [], kept: [], errors: [] };
  if (!cacheDir || !existsSync(cacheDir)) return result;

  const keepCount = Number.isInteger(keep) && keep >= 0 ? keep : 1;

  for (const moduleName of listSubdirs(cacheDir)) {
    const moduleDir = join(cacheDir, moduleName);
    for (const variantName of listSubdirs(moduleDir)) {
      if (variantName === "tools") continue;

      const variantDir = join(moduleDir, variantName);
      const hashDirs = listSubdirs(variantDir)
        .map((hashName) => {
          const hashPath = join(variantDir, hashName);
          return {
            name: hashName,
            path: hashPath,
            mtimeMs: latestMtimeMs(hashPath, 2),
          };
        })
        .sort((a, b) => b.mtimeMs - a.mtimeMs || b.name.localeCompare(a.name));

      for (let i = 0; i < hashDirs.length; i++) {
        const target = hashDirs[i];
        if (i < keepCount) {
          result.kept.push(target.path);
          continue;
        }
        try {
          rmSync(target.path, { recursive: true, force: true });
          result.removed.push(target.path);
        } catch (error) {
          result.errors.push({ path: target.path, error });
        }
      }
    }
  }

  return result;
}
