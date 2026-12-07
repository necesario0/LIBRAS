export type TourTargetId = "search-bar" | "book-results" | "tab-my-books" | "tab-digital-id";

export interface SpotlightRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TourStep {
  id: TourTargetId;
  stepNumber: number;
  totalSteps: number;
  title: string;
  body: string;
  highlightShape: "pill" | "card";
  /**
   * Space in dp between the target's edge and the highlight's. The search bar and
   * the shelf are ringed from outside; a tab is ringed from inside, so its pill
   * stays within the floating tab bar instead of spilling over its edge.
   */
  targetPad: number;
}

const TOTAL_STEPS = 4;

/** A tab fills the 68 dp inside of the floating tab bar; 5 dp in keeps the ring's outer edge clear of the bar's. */
const TAB_TARGET_PAD = -5;

/**
 * Returns the 4 spotlight tour stops adapted for the Member's Account Type.
 * Visitor and Alumni Members have a loan limit of 0, so copy reflects on-site
 * reading and Saved books instead of borrowing and Holds.
 */
export function getTourSteps(canBorrow: boolean): readonly TourStep[] {
  return [
    {
      id: "search-bar",
      stepNumber: 1,
      totalSteps: TOTAL_STEPS,
      title: "Find Books fast",
      body: "Search the catalog by title, author, or Subject, and filter by what is available now.",
      highlightShape: "pill",
      targetPad: 6,
    },
    {
      id: "book-results",
      stepNumber: 2,
      totalSteps: TOTAL_STEPS,
      title: canBorrow ? "Borrow or place a Hold" : "Check Copies and save Books",
      body: canBorrow
        ? "Open any Book to see available Copies to borrow at the desk, or place a Hold when all Copies are out."
        : "Open any Book to check Copies for on-site reading, or tap Save to keep it on your private list.",
      highlightShape: "card",
      targetPad: 8,
    },
    {
      id: "tab-my-books",
      stepNumber: 3,
      totalSteps: TOTAL_STEPS,
      title: canBorrow ? "Track Loans, Holds, and Saved" : "Your Saved books",
      body: canBorrow
        ? "Check your active Loans, renew eligible Books, follow your Holds, and revisit Saved books here."
        : "Your Loan Policy has a loan limit of 0, so this tab keeps your Saved books ready for your next visit.",
      highlightShape: "pill",
      targetPad: TAB_TARGET_PAD,
    },
    {
      id: "tab-digital-id",
      stepNumber: 4,
      totalSteps: TOTAL_STEPS,
      title: "Show your Digital ID",
      body: canBorrow
        ? "Present this 1D code at the circulation desk so a Librarian can lend Copies to your account."
        : "Present this 1D code at the circulation desk when a Librarian verifies your Member account.",
      highlightShape: "pill",
      targetPad: TAB_TARGET_PAD,
    },
  ];
}

export interface CoachmarkLayout {
  top: number;
  placement: "above" | "below" | "center";
}

const CARD_GAP = 16;

/**
 * Computes the vertical position of the Paper White coachmark card so it never
 * overlaps the spotlighted target cutout and stays within safe screen insets.
 */
export function computeCoachmarkLayout(
  target: SpotlightRect | null,
  window: { width: number; height: number },
  cardHeight: number,
  insets: { top: number; bottom: number },
): CoachmarkLayout {
  const minTop = insets.top + 12;
  const maxTop = Math.max(minTop, window.height - insets.bottom - cardHeight - 12);

  if (target === null) {
    const centered = Math.round((window.height - cardHeight) / 2);
    return {
      top: Math.min(maxTop, Math.max(minTop, centered)),
      placement: "center",
    };
  }

  const spaceBelow = window.height - insets.bottom - (target.y + target.height) - CARD_GAP;
  const spaceAbove = target.y - insets.top - CARD_GAP;

  if (spaceBelow >= cardHeight || spaceBelow >= spaceAbove) {
    const belowTop = target.y + target.height + CARD_GAP;
    return {
      top: Math.min(maxTop, Math.max(minTop, belowTop)),
      placement: "below",
    };
  }

  const aboveTop = target.y - CARD_GAP - cardHeight;
  return {
    top: Math.min(maxTop, Math.max(minTop, aboveTop)),
    placement: "above",
  };
}
