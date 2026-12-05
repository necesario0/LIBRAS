/**
 * The geometry of the Announcements page dots, with no React Native import so
 * the unit tests can read it. Grey dots sit in a row a gap apart, and the page
 * shown is a wider blue pill. While the Member swipes, the pill slides with the
 * slides and the next dot steps aside to make room for it, so the dots follow
 * the finger instead of jumping when the slide settles. Only transforms move:
 * the row keeps one width whichever page shows.
 */

/** In dp: a grey dot, the blue pill of the page shown, and the gap between them. */
export const PAGE_DOT = { size: 6, active: 16, gap: 6 } as const;

/** An interpolation of the page shown (0 for the first, fractional while swiping) to a translateX in dp, clamped at both ends. */
export interface PageRange {
  inputRange: number[];
  outputRange: number[];
}

export interface PageDots {
  /** The row's width. */
  width: number;
  /** Where the pill is, from the row's left. */
  pill: PageRange;
  /** Each grey dot: its place from the row's left with the first page shown at rest, and how it moves from there. */
  dots: (PageRange & { left: number })[];
}

export function pageDots(count: number): PageDots {
  const step = PAGE_DOT.size + PAGE_DOT.gap;
  // A dot after the pill sits this much further right, to leave the pill its width.
  const aside = PAGE_DOT.active - PAGE_DOT.size;
  const last = Math.max(count - 1, 0);
  return {
    width: last * step + PAGE_DOT.active,
    pill: { inputRange: [0, Math.max(last, 1)], outputRange: [0, Math.max(last, 1) * step] },
    // Dot `index` is after the pill until the page reaches it: it moves back over the swipe from page index - 1 to index.
    dots: Array.from({ length: count }, (_, index) => ({ left: index * step, inputRange: [index - 1, index], outputRange: [aside, 0] })),
  };
}
