import type { StaffProfile, StaffRole, StaffSignInResponse } from "@libras/shared";
import type { AppDeps } from "../app.ts";
import { createAuditLog, recordingSignInFailures } from "../audit/index.ts";
import type { Database } from "../db.ts";
import { AppError } from "../errors.ts";
import type { AttemptLimiter } from "./attempt-limit.ts";
import type { Identity } from "./auth-provider.ts";
import { notStaff } from "./guards.ts";
import { withIdentity } from "./identity.ts";

interface StaffRow {
  role: StaffRole;
  full_name: string;
}

/**
 * The staff profile of the signed-in person, or undefined when they are not
 * staff (a Member, for example). Read as that person, so row-level security
 * lets them see their own staff row and nothing else.
 */
export async function findStaffProfile(db: Database, identity: Identity): Promise<StaffProfile | undefined> {
  const row = await withIdentity(db, identity, async (scope) => {
    const result = await scope.query<StaffRow>("select role, full_name from public.staff where user_id = $1", [
      identity.userId,
    ]);
    return result.rows[0];
  });
  if (!row) return undefined;
  return { id: identity.userId, email: identity.email, fullName: row.full_name, role: row.role };
}

/**
 * Signs a staff member in for the Librarian pages behind the shared
 * `AttemptLimiter`, recording refused attempts in the audit log. A Member
 * never gets a session here.
 */
export async function signInStaff(
  deps: Pick<AppDeps, "auth" | "db" | "clock" | "logger">,
  limiter: AttemptLimiter,
  attempt: { email: string; password: string; clientAddress: string | undefined },
): Promise<StaffSignInResponse> {
  const audit = createAuditLog(deps);
  return limiter.attempt(attempt.clientAddress, () =>
    recordingSignInFailures(
      { audit, logger: deps.logger },
      { portal: "staff", email: attempt.email, clientAddress: attempt.clientAddress },
      async () => {
        const signedIn = await deps.auth.signInWithPassword(attempt.email, attempt.password);
        // One message for an unknown email and a wrong password, so the response
        // never says which of the two was wrong. An unverified account has no staff row either.
        if (typeof signedIn !== "object") throw new AppError(401, "invalid_credentials", "The email or password is incorrect.");

        const staff = await findStaffProfile(deps.db, signedIn.identity);
        if (!staff) {
          // A Member has an account too, but not here: end the session just made.
          await deps.auth.signOut(signedIn.session.accessToken);
          throw notStaff();
        }
        return { session: signedIn.session, staff };
      },
    ),
  );
}
