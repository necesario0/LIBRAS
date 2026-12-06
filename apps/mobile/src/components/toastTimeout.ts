/** How long a message stays, and how long one with an action (such as Undo) stays. */
export const TOAST_MS = 2500;
export const TOAST_WITH_ACTION_MS = 5000;

/**
 * How long a toast stays before it goes, in ms, or undefined for "until it is
 * taken down". A toast with an action stays up while a screen reader is on:
 * TalkBack reads the message first, and moving to the action takes longer than
 * any fixed time. It still goes when its action is used, when another toast
 * replaces it, or when the screen that showed it goes (`useToast`).
 */
export function toastTimeout({ hasAction, screenReader, durationMs }: { hasAction: boolean; screenReader: boolean; durationMs?: number }): number | undefined {
  if (hasAction && screenReader) return undefined;
  return durationMs ?? (hasAction ? TOAST_WITH_ACTION_MS : TOAST_MS);
}
