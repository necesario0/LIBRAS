import type { PushDestination } from "@libras/shared";
import type { useRouter } from "expo-router";

/**
 * Opens the screen a tapped Notification or Push notification points to:
 * Announcements push onto the stack; My Books dismisses back when opened from
 * a pushed screen (such as Notifications) and navigates when opened from a push.
 */
export function openNotificationDestination(
  router: Pick<ReturnType<typeof useRouter>, "push" | "navigate" | "dismissTo">,
  destination: PushDestination,
  options?: { fromPushed?: boolean },
): void {
  if (destination.screen === "announcement") {
    router.push({
      pathname: "/announcement",
      params: destination.announcementId === undefined ? {} : { id: destination.announcementId },
    });
    return;
  }
  if (options?.fromPushed) {
    router.dismissTo({ pathname: "/my-books", params: { segment: destination.segment } });
    return;
  }
  router.navigate({ pathname: "/my-books", params: { segment: destination.segment } });
}
