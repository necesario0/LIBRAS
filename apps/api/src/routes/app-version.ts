import { Router } from "express";
import type { AppVersionResponse } from "@libras/shared";
import type { LatestReleaseLookup } from "../app-version/latest-release.ts";
import type { AppVersionConfig } from "../config.ts";

/**
 * `GET /app/version`: which versions of the Member app the library supports and where the
 * newest is downloaded. Public: the app asks before anyone signs in, and the answer is the
 * same for everyone.
 */
export function appVersionRouter(config: AppVersionConfig, latestRelease: LatestReleaseLookup): Router {
  const router = Router();
  router.get("/app/version", async (_req, res) => {
    let latestVersion = config.latestVersion;
    if (latestVersion === null && config.latestVersionFromGithub) {
      latestVersion = await latestRelease.resolve();
    }
    const body: AppVersionResponse = {
      latestVersion,
      minSupportedVersion: config.minSupportedVersion,
      downloadUrl: config.downloadUrl,
    };
    res.json(body);
  });
  return router;
}
