// Prints the app version for a release tag, for the release workflow's $GITHUB_OUTPUT:
// `node scripts/release-version.mjs v1.2.0` prints `name=1.2.0` and `code=1002000`.
// The rule is versionFromTag in config/release.ts.
import { versionFromTag } from "../config/release.ts";

try {
  const version = versionFromTag(process.argv[2] ?? "");
  console.log(`name=${version.name}\ncode=${version.code}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(2);
}
