import { Router } from "express";
import type { AppVersionResponse } from "@libras/shared";

/**
 * `GET /app/version`: which versions of the Member app the library supports and where the
 * newest is downloaded. Public: the app asks before anyone signs in, and the answer is the
 * same for everyone.
 */
export function appVersionRouter(answer: AppVersionResponse): Router {
  const router = Router();
  router.get("/app/version", (_req, res) => {
    const body: AppVersionResponse = { ...answer };
    res.json(body);
  });
  return router;
}
