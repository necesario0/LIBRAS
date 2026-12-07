import { useFocusEffect } from "expo-router";
import { useCallback, useImperativeHandle, useState } from "react";
import type { Ref } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { SAVED_BOOK_MESSAGES, availableSavedBooks } from "@libras/shared";
import type { SavedBook } from "@libras/shared";
import { api } from "../api";
import { useAuth } from "../auth/AuthContext";
import { useOfflineList } from "../cache/useOfflineList";
import { Button } from "../components/Button";
import { Chip } from "../components/Chip";
import { OfflineStrip } from "../components/OfflineStrip";
import { CheckIcon, SavedTabIcon } from "../components/OutlineIcons";
import { useToast } from "../components/ToastProvider";
import { useFocusedFetch } from "../hooks/useFocusedFetch";
import { useTabBarSpace } from "../navigation/FloatingTabBar";
import { useOpenBook } from "../navigation/useOpenBook";
import { colors, radii, spacing } from "../theme/tokens";
import { EmptyState } from "./EmptyState";
import { panelStyles as styles } from "./panelStyles";
import { SavedBookRow } from "./SavedBookRow";
import { Reveal } from "../components/Reveal";

/** What My Books holds on to, to read the Saved books again when the Member pulls the screen down. */
export interface SavedSegmentHandle {
  reload: () => Promise<void>;
}

interface SavedSegmentProps {
  ref?: Ref<SavedSegmentHandle>;
}

/**
 * The Saved segment of My Books (approved Tier 3 preview): the Member's Saved
 * books, newest first, each with its availability pill. The bookmark removes a
 * Book at once and offers Undo in a toast at the foot of My Books, which saves
 * it again. A Member who cannot borrow sees only this, under the Saved tab.
 *
 * Above the list, the Available now chip keeps only the Saved books with a
 * Copy on the shelf. When none has one, the segment says so and Show all turns
 * the filter off.
 */
export function SavedSegment({ ref }: SavedSegmentProps) {
  const { request } = useAuth();
  const { state, reload } = useFocusedFetch({
    request,
    fetch: api.getSavedBooks,
    failure: "Your saved books could not be loaded. Please try again.",
    offline: useOfflineList("savedBooks"),
  });
  useImperativeHandle(ref, () => ({ reload }), [reload]);
  // Books removed on this screen: hidden at once, shown again if the removal fails or is undone.
  const [removed, setRemoved] = useState<readonly string[]>([]);
  const [availableOnly, setAvailableOnly] = useState(false);
  const { showToast, hideToast } = useToast();
  const tabBarSpace = useTabBarSpace();
  const showMessage = useCallback(
    (message: string, undo?: () => void) =>
      showToast({
        message,
        action: undo === undefined ? undefined : { label: "Undo", onPress: undo, testID: "saved-undo" },
        bottom: tabBarSpace,
        testID: "saved-toast",
      }),
    [showToast, tabBarSpace],
  );

  // Leaving My Books (another tab, or a Book opened over it) takes the message down; so does leaving the segment (unmounting).
  useFocusEffect(useCallback(() => hideToast, [hideToast]));

  const unhide = (bookId: string) => setRemoved((ids) => ids.filter((id) => id !== bookId));

  const undo = useCallback(
    async (book: SavedBook) => {
      try {
        await request((token) => api.saveBook(token, book.bookId));
        await reload();
        unhide(book.bookId);
      } catch {
        showMessage(SAVED_BOOK_MESSAGES.saveFailed);
      }
    },
    [request, reload, showMessage],
  );

  // Shown from the phone's offline cache: a removal changes nothing on screen until the library service has taken it.
  const offline = state.status === "loaded" && state.offline !== undefined;
  const remove = async (book: SavedBook) => {
    if (!offline) setRemoved((ids) => [...ids, book.bookId]);
    try {
      await request((token) => api.unsaveBook(token, book.bookId));
      setRemoved((ids) => (ids.includes(book.bookId) ? ids : [...ids, book.bookId]));
      showMessage("Removed from Saved", () => void undo(book));
      // Read the list again, so the copy kept for offline use no longer has the Book.
      void reload();
    } catch {
      unhide(book.bookId);
      showMessage(SAVED_BOOK_MESSAGES.removeFailed);
    }
  };

  const openBook = useOpenBook();
  const open = (book: SavedBook) => openBook(book.bookId);
  const kept = state.status === "loaded" ? state.savedBooks.filter((book) => !removed.includes(book.bookId)) : [];
  const shown = availableOnly ? availableSavedBooks(kept) : kept;

  // Already loaded when the segment is chosen: the list is there at once; it fades in only after its spinner.
  const [loadedOnArrival] = useState(state.status !== "loading");
  return (
    <View style={styles.segment} testID="saved-segment">
      <OfflineStrip state={state} testID="saved-offline" />
      {state.status === "loading" ? <ActivityIndicator color={colors.primary} style={styles.spinner} testID="saved-loading" /> : null}
      {state.status === "loading" ? null : (
        // Fades in where the spinner was, or as the segment is chosen (Motion: reveal).
        <Reveal style={styles.segment} instant={loadedOnArrival}>
          {state.status === "error" ? (
            <View style={[styles.panel, styles.failed]} testID="saved-error">
              <Text style={[styles.panelTitle, styles.failedTitle]} accessibilityRole="alert">
                Your saved books did not load
              </Text>
              <Text style={styles.panelBody}>{state.message}</Text>
              <Button label="Try again" radius={radii.formButton} onPress={() => void reload()} testID="saved-retry" />
            </View>
          ) : null}

          {kept.length > 0 ? (
            <View style={filter.row}>
              <Chip
                on={availableOnly}
                label="Available now"
                onPress={() => setAvailableOnly(!availableOnly)}
                icon={availableOnly ? <CheckIcon color={colors.black} size={14} /> : undefined}
                testID="saved-available-now"
              />
            </View>
          ) : null}

          {kept.length > 0 && shown.length === 0 ? (
            <EmptyState
              icon={<SavedTabIcon color={colors.textMuted} size={28} />}
              title="None available right now"
              line="None of your saved books has a copy on the shelf right now."
              footer={
                <View style={filter.reset}>
                  <Button label="Show all" radius={radii.pill} onPress={() => setAvailableOnly(false)} testID="saved-show-all" />
                </View>
              }
              testID="saved-none-available"
            />
          ) : null}

          {state.status === "loaded" && kept.length === 0 ? (
            <EmptyState
              icon={<SavedTabIcon color={colors.textMuted} size={28} />}
              title="No saved books yet"
              line="Tap Save on any book to keep it here for later."
              hint="Tip: Saving a Book keeps it on your private list without placing a Hold or setting a Copy aside."
              testID="saved-empty"
            />
          ) : null}

          {shown.length > 0 ? (
            <View testID="saved-list">
              {shown.map((book) => (
                <SavedBookRow key={book.bookId} book={book} onOpen={open} onRemove={(b) => void remove(b)} />
              ))}
            </View>
          ) : null}
        </Reveal>
      )}
    </View>
  );
}

const filter = StyleSheet.create({
  // The chip's tap reaches above and below it (CHIP_TOUCH_INSET); the row keeps the segment's spacing.
  row: { flexDirection: "row" },
  reset: { paddingHorizontal: spacing.xl },
});
