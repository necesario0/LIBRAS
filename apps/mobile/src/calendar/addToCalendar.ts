import { useFocusEffect } from "expo-router";
import { startActivityAsync } from "expo-intent-launcher";
import { useCallback } from "react";
import { Platform } from "react-native";
import type { CalendarEvent } from "@libras/shared";
import { useToast } from "../components/ToastProvider";

/** Android's calendar insert intent (`Intent.ACTION_INSERT` on `CalendarContract.Events.CONTENT_URI`). */
const INSERT_ACTION = "android.intent.action.INSERT";
const EVENTS_URI = "content://com.android.calendar/events";

/** The launcher refuses a second activity while the first has not returned: the calendar is already open, so nothing is wrong. */
const ALREADY_STARTED = "E_ACTIVITY_ALREADY_STARTED";

/** What the Member reads when the phone has no calendar app that takes the event. */
export const NO_CALENDAR_MESSAGE = "No calendar app could open this. Add the date to your calendar yourself.";

/**
 * Opens the phone's calendar app on a new event, pre-filled with `event`, for
 * the Member to save there. The app writes nothing to a calendar, so it needs
 * no calendar permission. Calls `onNoCalendar` when no app takes the intent
 * (or the phone is not Android).
 */
export function addToCalendar(event: CalendarEvent, onNoCalendar: () => void): void {
  if (Platform.OS !== "android") {
    onNoCalendar();
    return;
  }
  // CalendarContract's extras. The launcher sends whole numbers above 2^31 as longs, as the calendar reads its times.
  const extra: Record<string, string | number | boolean> = {
    title: event.title,
    eventLocation: event.location,
    description: event.description,
    allDay: event.allDay,
    beginTime: event.beginTime,
  };
  if (event.endTime !== null) extra.endTime = event.endTime;
  // It settles when the calendar app returns; only a refusal to start matters here.
  startActivityAsync(INSERT_ACTION, { data: EVENTS_URI, extra }).catch((error: unknown) => {
    const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
    if (code !== ALREADY_STARTED) onNoCalendar();
  });
}

/**
 * Add to calendar for a screen: opens the calendar app on the event, or says in
 * a toast (`calendar-toast`) that no calendar app could. A tab screen passes
 * `bottom = useTabBarSpace()` so the toast clears the tab bar. The toast goes
 * when the screen loses focus.
 */
export function useAddToCalendar(bottom?: number): (event: CalendarEvent) => void {
  const { showToast, hideToast } = useToast();
  useFocusEffect(useCallback(() => hideToast, [hideToast]));
  return useCallback(
    (event: CalendarEvent) => addToCalendar(event, () => showToast({ message: NO_CALENDAR_MESSAGE, testID: "calendar-toast", bottom })),
    [showToast, bottom],
  );
}
