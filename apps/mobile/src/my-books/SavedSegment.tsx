import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useImperativeHandle, useState } from "react";
import type { Ref } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { SAVED_BOOK_MESSAGES } from "@libras/shared";
import type { SavedBook } from "@libras/shared";
import { api } from "../api";
import { useAuth } from "../auth/AuthContext";
import { Button } from "../components/Button";
import { SavedTabIcon } from "../components/OutlineIcons";
import { useToast } from "../components/ToastProvider";
import { useFocusedFetch } from "../hooks/useFocusedFetch";
import { useTabBarSpace } from "../navigation/FloatingTabBar";
import { colors, radii } from "../theme/tokens";
import { EmptyState } from "./EmptyState";
import { panelStyles as styles } from "./panelStyles";
import { SavedBookRow } from "./SavedBookRow";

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
 */
export function SavedSegment({ ref }: SavedSegmentProps) {
  const router = useRouter();
  const { request } = useAuth();
  const { state, reload } = useFocusedFetch(request, api.getSavedBooks, "Your saved books could not be loaded. Please try again.");
  useImperativeHandle(ref, () => ({ reload }), [reload]);
  // Books removed on this screen: hidden at once, shown again if the removal fails or is undone.
  const [removed, setRemoved] = useState<readonly string[]>([]);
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

  const remove = async (book: SavedBook) => {
    setRemoved((ids) => [...ids, book.bookId]);
    try {
      await request((token) => api.unsaveBook(token, book.bookId));
      showMessage("Removed from Saved", () => void undo(book));
    } catch {
      unhide(book.bookId);
      showMessage(SAVED_BOOK_MESSAGES.removeFailed);
    }
  };

  const open = (book: SavedBook) => router.push({ pathname: "/book/[id]", params: { id: book.bookId } });
  const shown = state.status === "loaded" ? state.savedBooks.filter((book) => !removed.includes(book.bookId)) : [];

  return (
    <View style={styles.segment} testID="saved-segment">
      {state.status === "loading" ? <ActivityIndicator color={colors.primary} style={styles.spinner} testID="saved-loading" /> : null}

      {state.status === "error" ? (
        <View style={[styles.panel, styles.failed]} testID="saved-error">
          <Text style={[styles.panelTitle, styles.failedTitle]} accessibilityRole="alert">
            Your saved books did not load
          </Text>
          <Text style={styles.panelBody}>{state.message}</Text>
          <Button label="Try again" radius={radii.formButton} onPress={() => void reload()} testID="saved-retry" />
        </View>
      ) : null}

      {state.status === "loaded" && shown.length === 0 ? (
        <EmptyState
          icon={<SavedTabIcon color={colors.textMuted} size={28} />}
          title="No saved books yet"
          line="Tap Save on any book to keep it here for later."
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
    </View>
  );
}
