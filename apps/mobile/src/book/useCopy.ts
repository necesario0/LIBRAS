import * as Clipboard from "expo-clipboard";
import { useCallback } from "react";
import { useToast } from "../components/ToastProvider";

/** What the toast says when the phone refused to copy. */
const COPY_FAILED = "That could not be copied. Please try again.";

/**
 * Copies text to the phone's clipboard and confirms it with the shared toast
 * (`toastTestID` names it after the screen). The call number, the ISBN and the
 * citations of the Book page copy through it.
 */
export function useCopy(toastTestID: string): (text: string, copiedMessage: string) => Promise<void> {
  const { showToast } = useToast();
  return useCallback(
    async (text: string, copiedMessage: string) => {
      const copied = await Clipboard.setStringAsync(text).catch(() => false);
      showToast({ message: copied ? copiedMessage : COPY_FAILED, testID: toastTestID });
    },
    [showToast, toastTestID],
  );
}
