import { describe, expect, it } from 'vitest';
import { computeLayout, hasSlot, needsSignIn, type LayoutInput } from '../src/main/layout';

const base: LayoutInput = {
  columnCount: 4,
  columnWidth: 380,
  areaWidth: 1280,
  zoom: 1,
  sideHeaderIndices: new Set([0]),
  expandedIndex: null,
  isPresent: [true, true, true, true],
};

describe('computeLayout', () => {
  it('adds the side header to the first column with a fixed width', () => {
    const layout = computeLayout(base);
    expect(layout.slots.map((slot) => slot.width)).toEqual([448, 380, 380, 380]);
    expect(layout.slots.map((slot) => slot.x)).toEqual([0, 448, 828, 1208]);
    expect(layout.naturalWidth).toBe(1588);
    expect(layout.contentWidth).toBe(1588);
  });

  it('adds one side header per account', () => {
    const layout = computeLayout({ ...base, sideHeaderIndices: new Set([0, 2]) });
    expect(layout.slots.map((slot) => slot.width)).toEqual([448, 380, 448, 380]);
  });

  it('splits the window between the columns without columnWidth', () => {
    const layout = computeLayout({ ...base, columnWidth: undefined, sideHeaderIndices: new Set([0, 2]) });
    // (1280 - 2 × 68) / 4 = 286
    expect(layout.slots.map((slot) => slot.width)).toEqual([354, 286, 354, 286]);
    expect(layout.naturalWidth).toBe(1280);
  });

  it('uses the whole width for a single column', () => {
    const layout = computeLayout({ ...base, columnCount: 1, columnWidth: undefined, isPresent: [true] });
    expect(layout.slots[0]?.width).toBe(1280);
  });

  it('applies the zoom to the column width', () => {
    const layout = computeLayout({ ...base, zoom: 1.2 });
    expect(layout.slots.map((slot) => slot.width)).toEqual([524, 456, 456, 456]);
  });

  it('hides columns with nothing to show', () => {
    const layout = computeLayout({ ...base, isPresent: [true, true, true, false] });
    expect(layout.slots[3]).toEqual({ x: 1208, width: 0, visible: false });
    expect(layout.contentWidth).toBe(1280);
  });

  it('keeps the slot of a signed-out profile column, which shows its Sign In card', () => {
    expect(needsSignIn({ type: 'profile' }, false)).toBe(true);
    expect(needsSignIn({ type: 'profile' }, true)).toBe(false);
    expect(needsSignIn({ type: 'following' }, false)).toBe(false);
    expect(hasSlot({ type: 'profile' }, false, false)).toBe(true);
    expect(hasSlot({ type: 'custom' }, false, false)).toBe(false);
    expect(hasSlot({ type: 'following' }, true, false)).toBe(true);
    const isPresent = [true, true, true, hasSlot({ type: 'profile' }, false, false)];
    const layout = computeLayout({ ...base, isPresent });
    expect(layout.slots[3]).toEqual({ x: 1208, width: 380, visible: true });
    // Without columnWidth, it takes its share of the window like the others.
    const shared = computeLayout({ ...base, columnWidth: undefined, columnCount: 2, isPresent: [true, true] });
    expect(shared.slots.map((slot) => slot.width)).toEqual([674, 606]);
  });

  it("multiplies a fixed width by each column's weight", () => {
    // narrow, normal, wide, normal; the first column also has the side header.
    const layout = computeLayout({ ...base, weights: [0.75, 1, 1.5, 1] });
    expect(layout.slots.map((slot) => slot.width)).toEqual([353, 380, 570, 380]);
    expect(layout.slots.map((slot) => slot.x)).toEqual([0, 353, 733, 1303]);
    expect(layout.naturalWidth).toBe(1683);
    // The zoom applies on top, as before.
    const zoomed = computeLayout({ ...base, zoom: 1.2, weights: [1, 1.5, 1, 0.75] });
    expect(zoomed.slots.map((slot) => slot.width)).toEqual([524, 684, 456, 342]);
  });

  it('shares the window in proportion to the weights without columnWidth', () => {
    // (1280 − 2 × 68) / (1.5 + 1 + 0.75 + 1) = 1144 / 4.25 ≈ 269.18 per normal column.
    const layout = computeLayout({
      ...base,
      columnWidth: undefined,
      sideHeaderIndices: new Set([0, 2]),
      weights: [1.5, 1, 0.75, 1],
    });
    expect(layout.slots.map((slot) => slot.width)).toEqual([472, 269, 270, 269]);
    expect(layout.slots.map((slot) => slot.x)).toEqual([0, 472, 741, 1011]);
    // Rounded as a running total: no gap at the end.
    expect(layout.naturalWidth).toBe(1280);
    // All normal is the same as before weights existed.
    const even = computeLayout({ ...base, columnWidth: undefined, weights: [1, 1, 1, 1] });
    expect(even.slots.map((slot) => slot.width)).toEqual(
      computeLayout({ ...base, columnWidth: undefined }).slots.map((slot) => slot.width),
    );
    // Two wide columns of three take 1.5 / 4 of the room each.
    const wide = computeLayout({
      ...base,
      columnCount: 3,
      columnWidth: undefined,
      sideHeaderIndices: new Set([0]),
      isPresent: [true, true, true],
      weights: [1, 1.5, 1.5],
    });
    // (1280 − 68) / 4 = 303
    expect(wide.slots.map((slot) => slot.width)).toEqual([371, 455, 454]);
  });

  it('keeps a single column full width whatever its weight', () => {
    const layout = computeLayout({
      ...base,
      columnCount: 1,
      columnWidth: undefined,
      isPresent: [true],
      weights: [0.75],
    });
    expect(layout.slots[0]?.width).toBe(1280);
  });

  it("counts a hidden column's weight, as it counted its share before", () => {
    const layout = computeLayout({
      ...base,
      columnWidth: undefined,
      isPresent: [true, true, true, false],
      weights: [1, 1, 1, 1.5],
    });
    // (1280 − 68) / 4.5 ≈ 269.33
    expect(layout.slots.map((slot) => slot.width)).toEqual([337, 270, 269, 0]);
  });

  it('expands a photo full width with unequal widths too', () => {
    const layout = computeLayout({ ...base, expandedIndex: 1, weights: [1.5, 0.75, 1, 1] });
    expect(layout.slots[1]).toEqual({ x: 0, width: 1280, visible: true });
    expect(layout.slots.filter((slot) => slot.visible)).toHaveLength(1);
  });

  it('shows an expanded photo full width and hides the rest', () => {
    const layout = computeLayout({ ...base, expandedIndex: 2 });
    expect(layout.slots.map((slot) => slot.visible)).toEqual([false, false, true, false]);
    expect(layout.slots[2]).toEqual({ x: 0, width: 1280, visible: true });
  });
});
