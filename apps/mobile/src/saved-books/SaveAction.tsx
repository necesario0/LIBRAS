import type { AccountType } from "@libras/shared";
import { useCirculation, useCirculationStore } from "../circulation/CirculationContext";
import { SaveButton } from "./SaveButton";

interface SaveActionProps {
  bookId: string;
  accountType: AccountType;
  /** Whether the Member had saved the Book when the page opened. */
  initiallySaved: boolean;
  /** A short message for the foot of the page: what changed, or why it did not. */
  onMessage: (message: string) => void;
  /** Called once the API has taken a change, so the page can read the Book again (and keep it for offline use). */
  onSaved?: () => void;
  /** The page is shown from the phone's offline cache: the button waits for the API before it changes. */
  offline?: boolean;
}

/** What the page says after a change: all Account Types now have My Books. */
export function savedMessage(saved: boolean, _accountType: AccountType): string {
  return saved ? "Saved to My Books" : "Removed from Saved";
}

/** The Save button of the Book page and what it does: toggles the Book in the Member's Saved books. */
export function SaveAction({ bookId, accountType, initiallySaved, onMessage, onSaved, offline = false }: SaveActionProps) {
  const { isSaved } = useCirculation(["savedBooks"]);
  const store = useCirculationStore();
  const saved = isSaved(bookId, initiallySaved);

  const press = async () => {
    const result = await store.setSaved(bookId, !saved, { offline });
    if (result.status === "busy") return;
    if (result.status === "failed") {
      onMessage(result.message);
      return;
    }
    onMessage(savedMessage(result.status === "saved", accountType));
    onSaved?.();
  };

  return <SaveButton saved={saved} onPress={() => void press()} />;
}
