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
 * - `unavailable`: the server could not be checked and there is no kept profile (or it answered with an error).
 */
export type SessionCheck =
  | { status: "signedOut" }
  | { status: "signedIn"; member: MemberProfile; offline?: OfflineMark }
  | { status: "unavailable"; message: string };

export interface SessionCheckDeps {
  sessions: Pick<SessionManager, "restore" | "call">;
  api: Pick<ApiClient, "getMe">;
  cache: Pick<OfflineCache, "open" | "saveMember" | "readMember">;
}

/**
 * Checks the session with `GET /members/me` and keeps the profile on the phone. When the library
 * service cannot be reached (a network failure, not an error it answered with) and a profile is
 * kept, the Member is signed in from it, marked `offline`. A refused session (401) has already
 * been cleared, with everything kept, by the SessionManager.
 */
export async function checkSession({ sessions, api, cache }: SessionCheckDeps): Promise<SessionCheck> {
  try {
    const { member } = await sessions.call((accessToken) => api.getMe(accessToken));
    cache.open(member.id);
    void cache.saveMember(member);
    return { status: "signedIn", member };
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return { status: "signedOut" };
    const kept = isNetworkError(error) ? await cache.readMember() : undefined;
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
