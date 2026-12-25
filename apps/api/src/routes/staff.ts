import { Router } from "express";
import { signInRequestSchema } from "@libras/shared";
import type { StaffMeResponse } from "@libras/shared";
import type { AppDeps } from "../app.ts";
import type { AttemptLimiter } from "../auth/attempt-limit.ts";
import { librarianOf, requireLibrarian } from "../auth/guards.ts";
import { signInStaff } from "../auth/staff.ts";
import { parseBody } from "../validation.ts";

/** Sign-in for the Librarian pages. A Member never gets a session here. */
export function staffRouter(deps: AppDeps, limiter: AttemptLimiter): Router {
  const router = Router();

  router.post("/staff/sign-in", async (req, res) => {
    const { email, password } = parseBody(signInRequestSchema, req.body, "Enter your email and password.");
    res.json(await signInStaff(deps, limiter, { email, password, clientAddress: req.ip }));
  });

  router.get("/staff/me", ...requireLibrarian(deps), (_req, res) => {
    const body: StaffMeResponse = { staff: librarianOf(res) };
    res.json(body);
  });

  return router;
}
