import { PASSWORD_CHANGE_MESSAGES, formatLibraryDateTime } from "@libras/shared";
import type { MemberProfile, MemberSignInResponse } from "@libras/shared";
import type { AppDeps } from "../app.ts";
import { createAuditLog, recordingSignInFailures } from "../audit/index.ts";
import type { AttemptLimiter } from "../auth/attempt-limit.ts";
import { notSignedIn } from "../auth/guards.ts";
import { AppError } from "../errors.ts";
import { forgetPushDevicesOf } from "../notifications/index.ts";
import { findMemberProfile } from "./profile.ts";
import { CODE_LIFETIME_MS } from "./verification-code.ts";

type SecurityAuditDeps = Pick<AppDeps, "db" | "clock" | "logger">;
type ChangeDeps = Pick<AppDeps, "db" | "auth" | "clock" | "email" | "logger">;
type SignInDeps = Pick<AppDeps, "auth" | "db" | "clock" | "logger">;

/** The security events of a Member's own account: Forgot password, Change password, Sign out of all devices, and a wrong password for Delete my account. */
export type SecurityEventType =
  | "password_reset"
  | "password_changed"
  | "password_change_failed"
  | "signed_out_all_devices"
  | "account_deletion_failed";

/** A signed-in Member asking to change their password. */
export interface PasswordChangeRequest {
  member: MemberProfile;
  /** The access token of the session making the change: the one that stays signed in. */
  accessToken: string;
  currentPassword: string;
  newPassword: string;
  clientAddress: string | undefined;
}

/** Email, password, and client address for a sign-in attempt. */
export interface SignInCredentials {
  email: string;
  password: string;
  clientAddress: string | undefined;
}

/** The client address as the audit log keeps it: at most 64 characters, or null when it is not known. */
export function auditClientAddress(clientAddress: string | undefined): string | null {
  return clientAddress?.slice(0, 64) ?? null;
}

/**
 * Writes a security event of a Member's own account to the audit log: the
 * Member is actor and subject, the client address is kept, a password never is.
 * Retries once on failure and logs the entry if the retry also fails so the
 * caller's completed security action is never undone or hidden.
 */
export async function recordSecurityEvent(
  deps: SecurityAuditDeps,
  event: { type: SecurityEventType; memberId: string; clientAddress: string | undefined },
): Promise<void> {
  const entry = {
    type: event.type,
    actorId: event.memberId,
    subject: event.memberId,
    data: { clientAddress: auditClientAddress(event.clientAddress) },
  };
  const occurredAt = deps.clock.now().toISOString();
  const audit = createAuditLog(deps);
  try {
    await audit.record(entry);
    return;
  } catch {
    // Tried once more below.
  }
  try {
    await audit.record(entry);
  } catch (error) {
    deps.logger.error(
      `Could not record ${event.type} in the audit log, after one retry. The entry to add: ${JSON.stringify({ ...entry, occurredAt })}`,
      error,
    );
  }
}

/** The Forgot password email: the code that lets the Member set a new password. */
export function passwordResetCodeEmail(code: string): { subject: string; text: string } {
  const minutes = CODE_LIFETIME_MS / 60_000;
  return {
    subject: "Your LIBRAS password reset code",
    text:
      `Your LIBRAS password reset code is ${code}\n\n` +
      `Enter it in the app to set a new password. It works for ${minutes} minutes.\n\n` +
      "If you did not ask to reset your password, you can ignore this email. Your password stays the same.",
  };
}

/**
 * "Your password was changed": sent after every reset and every change, so a
 * Member notices a change they did not make.
 */
export function passwordChangedEmail(how: "reset" | "changed", at: Date): { subject: string; text: string } {
  const when = `${formatLibraryDateTime(at)} (Philippine time)`;
  const what =
    how === "reset"
      ? `The password of your LIBRAS account was reset with an emailed code on ${when}. Every device that was signed in to your account has been signed out.`
      : `The password of your LIBRAS account was changed in the app on ${when}. Every other device that was signed in to your account has been signed out.`;
  return {
    subject: "Your LIBRAS password was changed",
    text:
      `${what}\n\n` +
      "If you made this change, you do not need to do anything.\n\n" +
      'If you did not, reset your password at once with "Forgot password?" on the sign-in screen of the LIBRAS app, and tell the library.',
  };
}

/**
 * "Your account was deleted": sent to the address the account had, once it is
 * gone, so a Member notices a deletion they did not make.
 */
export function accountDeletedEmail(at: Date): { subject: string; text: string } {
  const when = `${formatLibraryDateTime(at)} (Philippine time)`;
  return {
    subject: "Your LIBRAS account was deleted",
    text:
      `Your LIBRAS account was deleted in the app on ${when}. ` +
      "Your profile, Saved books and sign-in are gone, your Holds were cancelled, and every device was signed out.\n\n" +
      "The library keeps your past Loans and Fines in its records, without your name or email.\n\n" +
      "You can sign up again with this email at any time. If you did not delete your account, tell the library.",
  };
}

/**
 * Checks whether `password` is the signed-in Member's current password by
 * signing in with Supabase Auth and immediately ending the temporary session.
 */
async function isCurrentPassword(deps: Pick<AppDeps, "auth">, member: MemberProfile, password: string): Promise<boolean> {
  const signedIn = await deps.auth.signInWithPassword(member.email, password);
  if (signedIn === undefined) return false;
  if (signedIn === "unverified") throw new Error("A signed-in Member's email is not verified");
  await deps.auth.signOut(signedIn.session.accessToken);
  return true;
}

/**
 * Confirms a signed-in Member's password behind the shared `AttemptLimiter`.
 * Only the password check itself sits inside the limiter, so a later failure
 * (a lost session or uncleared account) never counts as a guessed password.
 */
export async function verifyMemberPassword(
  deps: Pick<AppDeps, "auth" | "db" | "clock" | "logger">,
  limiter: AttemptLimiter,
  options: {
    member: MemberProfile;
    password: string;
    clientAddress: string | undefined;
    failureEvent: "password_change_failed" | "account_deletion_failed";
    error: () => AppError;
  },
): Promise<void> {
  await limiter.attempt(options.clientAddress, async () => {
    if (await isCurrentPassword(deps, options.member, options.password)) return;
    await recordSecurityEvent(deps, {
      type: options.failureEvent,
      memberId: options.member.id,
      clientAddress: options.clientAddress,
    });
    throw options.error();
  });
}

function emailNotVerified(): AppError {
  return new AppError(
    403,
    "email_not_verified",
    "Your email is not verified yet. Enter the code we emailed you, or ask for a new one, to finish signing up.",
  );
}

/**
 * Signs a Member in with email and password behind the shared `AttemptLimiter`,
 * recording refused attempts in the audit log.
 */
export async function signInMember(
  deps: SignInDeps,
  limiter: AttemptLimiter,
  attempt: SignInCredentials,
): Promise<MemberSignInResponse> {
  const audit = createAuditLog(deps);
  return limiter.attempt(attempt.clientAddress, () =>
    recordingSignInFailures(
      { audit, logger: deps.logger },
      { portal: "member", email: attempt.email, clientAddress: attempt.clientAddress },
      async () => {
        const signedIn = await deps.auth.signInWithPassword(attempt.email, attempt.password);
        if (signedIn === "unverified") throw emailNotVerified();
        // Same message for an unknown email and a wrong password: the response never says which was wrong.
        if (signedIn === undefined) throw new AppError(401, "invalid_credentials", "The email or password is incorrect.");

        const member = await findMemberProfile(deps.db, signedIn.identity);
        if (!member) {
          await deps.auth.signOut(signedIn.session.accessToken);
          throw new AppError(
            403,
            "not_member",
            "This account cannot be used in the app. The app is for library Members. Library staff sign in on the desk page.",
          );
        }
        return { session: signedIn.session, member };
      },
    ),
  );
}

/**
 * Ends every session of the Member, forgets all phones registered for push
 * notifications, and records the security event in the audit log.
 */
export async function signOutAllDevices(
  deps: Pick<AppDeps, "auth" | "db" | "clock" | "logger">,
  request: { memberId: string; accessToken: string; clientAddress: string | undefined },
): Promise<void> {
  await deps.auth.signOutEverywhere(request.accessToken);
  await forgetPushDevicesOf(deps.db, request.memberId);
  await recordSecurityEvent(deps, { type: "signed_out_all_devices", memberId: request.memberId, clientAddress: request.clientAddress });
}

/**
 * Verifies the current password behind `limiter`, then changes the password
 * outside the limiter (so a session that ended meanwhile is not counted as a
 * guess). Audits the change and emails the Member; failures of either are only
 * logged once Supabase Auth has accepted the new password.
 */
export async function changeMemberPassword(
  deps: ChangeDeps,
  limiter: AttemptLimiter,
  request: PasswordChangeRequest,
): Promise<void> {
  await verifyMemberPassword(deps, limiter, {
    member: request.member,
    password: request.currentPassword,
    clientAddress: request.clientAddress,
    failureEvent: "password_change_failed",
    // 403 rather than 401 so the app does not mistake a wrong password for a lost session.
    error: () => new AppError(403, "current_password_incorrect", PASSWORD_CHANGE_MESSAGES.currentPasswordIncorrect),
  });

  if (request.newPassword === request.currentPassword) {
    throw new AppError(400, "invalid_password", PASSWORD_CHANGE_MESSAGES.samePassword);
  }
  if (!(await deps.auth.changePassword(request.accessToken, request.newPassword))) throw notSignedIn();

  await recordSecurityEvent(deps, { type: "password_changed", memberId: request.member.id, clientAddress: request.clientAddress });
  try {
    await deps.email.send({ to: request.member.email, ...passwordChangedEmail("changed", deps.clock.now()) });
  } catch (error) {
    deps.logger.error("The password changed email could not be sent", error);
  }
}
