import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PAGE_DOT, pageDots } from "../src/home/pageDots";

/** What a two-point `Animated` interpolation with `extrapolate: "clamp"` gives at `value`. */
function at({ inputRange, outputRange }: { inputRange: readonly number[]; outputRange: readonly number[] }, value: number): number {
  const [from = 0, to = 0] = inputRange;
  const [start = 0, end = 0] = outputRange;
  assert.equal(inputRange.length, 2);
  const t = Math.min(Math.max((value - from) / (to - from), 0), 1);
  return start + t * (end - start);
}

/** Where each grey dot and the blue pill sit, in dp from the row's left, on page `page` (fractional while swiping). */
function positions(count: number, page: number) {
  const layout = pageDots(count);
  return {
    pill: at(layout.pill, page),
    dots: layout.dots.map((dot) => dot.left + at(dot, page)),
  };
}

describe("the Announcements page dots", () => {
  it("keep the row the same width whichever page shows, so nothing around them moves", () => {
    assert.equal(pageDots(3).width, 2 * (PAGE_DOT.size + PAGE_DOT.gap) + PAGE_DOT.active);
  });

  it("put the pill on the page shown, with the other dots a gap away on either side", () => {
    for (const page of [0, 1, 2]) {
      const { pill, dots } = positions(3, page);
      assert.equal(pill, page * (PAGE_DOT.size + PAGE_DOT.gap));
      const before = dots[page - 1];
      const after = dots[page + 1];
      if (before !== undefined) assert.equal(pill - (before + PAGE_DOT.size), PAGE_DOT.gap);
      if (after !== undefined) assert.equal(after - (pill + PAGE_DOT.active), PAGE_DOT.gap);
    }
  });

  it("move the pill with the swipe: halfway between two pages, it is halfway between their places", () => {
    const step = PAGE_DOT.size + PAGE_DOT.gap;
    assert.equal(positions(3, 0.5).pill, step / 2);
    // The next dot makes room as the pill comes: halfway, it has moved half of the way back.
    assert.equal(positions(3, 0.5).dots[1], step + (PAGE_DOT.active - PAGE_DOT.size) / 2);
  });

  it("leave the dots already passed where they are", () => {
    assert.deepEqual(positions(4, 2.5).dots.slice(0, 3), [0, PAGE_DOT.size + PAGE_DOT.gap, 2 * (PAGE_DOT.size + PAGE_DOT.gap)]);
  });
});
