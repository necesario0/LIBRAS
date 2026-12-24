import { Router } from "express";
import type { Announcement, HomeResponse, MemberAnnouncement } from "@libras/shared";
import type { AppDeps } from "../app.ts";
import { homeAnnouncements } from "../announcements/index.ts";
import { memberOf, requireMember } from "../auth/guards.ts";
import type { Catalog } from "../catalog/index.ts";

/**
 * Home, for the signed-in Member: what the app shows besides the search bar. One call, so Home loads
 * in one go. It holds the Announcements carousel (running first, then recent past) and the shelves.
 */
export function homeRouter(deps: AppDeps, catalog: Catalog): Router {
  const router = Router();

  router.get("/home", ...requireMember(deps), async (_req, res) => {
    const [announcements, shelves] = await Promise.all([homeAnnouncements(deps, deps.clock.now()), catalog.homeShelves(memberOf(res))]);
    const members = announcements.map(toMemberAnnouncement);
    const body: HomeResponse = { announcements: members, announcement: members.find((one) => one.status === "running") ?? null, shelves };
    // The shelves depend on the signed-in Member and on live availability.
    res.set("Cache-Control", "no-store").json(body);
  });

  return router;
}

/** What a Member may see of an Announcement: the desk's Librarian names and edit time stay behind. */
function toMemberAnnouncement({ id, title, body, link, image, firstDay, lastDay, startsAt, endsAt, status }: Announcement): MemberAnnouncement {
  return { id, title, body, link, image, firstDay, lastDay, startsAt, endsAt, status: status === "running" ? "running" : "past" };
}
