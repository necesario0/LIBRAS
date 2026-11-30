import type { MemberProfile } from "@libras/shared";
import { ApiError, isNetworkError } from "../api/client";
import type { ApiClient } from "../api/client";
import type { OfflineCache } from "../cache/offlineCache";
import type { OfflineMark } from "../components/OfflineStrip";
import type { SessionManager } from "./SessionManager";

/**
 * Where the stored session leaves the app:
 * - `signedOut`: no session, or the server refused it;
 * - `signedIn`: the Member's profile. With `offline`, the library service could not be reached and
 *   this is the profile kept on the phone, from `offline.updatedAt`: the app opens read-only, on what it kept;
 * - `unavailable`: the server could not be checked and there is no kept profile (or it answered with an error);
 * - `superseded`: the session the check started on ended or was replaced (sign-out, account deletion,
 *   a refused session, another sign-in) before the answer came. Nothing was kept, and the answer is not
 *   the app's state any more: whatever ended the session already set it.
 */
export type SessionCheck =
  | { status: "signedOut" }
  | { status: "signedIn"; member: MemberProfile; offline?: OfflineMark }
  | { status: "unavailable"; message: string }
  | { status: "superseded" };

export interface SessionCheckDeps {
  sessions: Pick<SessionManager, "restore" | "call" | "generation">;
  api: Pick<ApiClient, "getMe">;
  cache: Pick<OfflineCache, "open" | "saveMember" | "readMember">;
}

/**
 * Checks the session with `GET /members/me` and keeps the profile on the phone. When the library
 * service cannot be reached (a network failure, not an error it answered with) and a profile is
 * kept, the Member is signed in from it, marked `offline`. A refused session (401) has already
 * been cleared, with everything kept, by the SessionManager. An answer that comes after the
 * session ended or was replaced keeps nothing on the phone (it was just wiped) and is `superseded`.
 */
export async function checkSession({ sessions, api, cache }: SessionCheckDeps): Promise<SessionCheck> {
  const generation = sessions.generation();
  const superseded = () => sessions.generation() !== generation;
  try {
    const { member } = await sessions.call((accessToken) => api.getMe(accessToken));
    if (superseded()) return { status: "superseded" };
    cache.open(member.id);
    void cache.saveMember(member);
    return { status: "signedIn", member };
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return { status: "signedOut" };
    const kept = isNetworkError(error) ? await cache.readMember() : undefined;
    if (superseded()) return { status: "superseded" };
    if (kept !== undefined) {
      cache.open(kept.data.id);
      return { status: "signedIn", member: kept.data, offline: { updatedAt: kept.cachedAt } };
    }
    return { status: "unavailable", message: error instanceof Error ? error.message : "Something went wrong. Please try again." };
  }
}

/** The check at launch: signed out at once when no session is stored, else `checkSession`. */
export async function restoreSession(deps: SessionCheckDeps): Promise<SessionCheck> {
  return (await deps.sessions.restore()) ? checkSession(deps) : { status: "signedOut" };
}


/**
 * The check a Member signed in offline gets now and then: the state to move to, or undefined to
 * stay as they are. Back online, the fresh profile; a refused session, signed out. Still offline, an
 * error the service answered with, or a check `superseded` by a sign-out or sign-in, changes nothing.
 */
export async function recheckOffline(deps: SessionCheckDeps): Promise<Extract<SessionCheck, { status: "signedOut" | "signedIn" }> | undefined> {
  const checked = await checkSession(deps);
  if (checked.status === "signedOut") return checked;
  if (checked.status === "signedIn" && checked.offline === undefined) return checked;
  return undefined;
}
