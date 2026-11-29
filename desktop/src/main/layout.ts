import { MIN_COLUMN_WIDTH, SIDE_HEADER_WIDTH, type Column } from './config';

export interface LayoutInput {
  /** Number of columns in settings.json, shown or not (the automatic width divides by it). */
  columnCount: number;
  /**
   * Each column's width weight (narrow 0.75, normal 1, wide 1.5; see columnWeight). Missing
   * entries count as normal.
   */
  weights?: readonly number[];
  /**
   * Each column's own width in points at 100% zoom, without the side header (see columnPoints);
   * undefined for a column with the default width. Such a column ignores its weight.
   */
  points?: readonly (number | undefined)[];
  /** columnWidth from settings.json, if set. */
  columnWidth: number | undefined;
  /** Width of the columns area. */
  areaWidth: number;
  zoom: number;
  sideHeaderIndices: ReadonlySet<number>;
  /** Column showing a photo or video full width, if any. */
  expandedIndex: number | null;
  /**
   * Whether each column has something to show in its slot: a page, or the Sign In card of a
   * profile column whose account isn't signed in. Columns without either (a custom column with
   * no valid URL) take no room.
   */
  isPresent: readonly boolean[];
}

export interface ColumnSlot {
  x: number;
  width: number;
  visible: boolean;
}

export interface Layout {
  slots: ColumnSlot[];
  /** Sum of the column widths: what "Fit Window" resizes the window to. */
  naturalWidth: number;
  /** Width of the scrollable content (never narrower than the area). */
  contentWidth: number;
  /**
   * The default width in points at 100% zoom: what a column without `width` gets (times its
   * 1.8.0 weight), without the side header.
   */
  baseWidth: number;
  /** Each column's own width in points at 100% zoom, without the side header (hidden or not). */
  columnPoints: number[];
}

/** The gap between columns where the host page shows through and the divider can be dragged. */
export const COLUMN_GUTTER = 6;

/** Columns are resized by the dividers only when two or more are on screen. */
export function hasDividers(layout: Pick<Layout, 'slots'>): boolean {
  return layout.slots.filter((slot) => slot.visible).length >= 2;
}

/**
 * A profile column has no page until its account's profile URL is known (the account was skipped
 * at login). It keeps its slot and title bar and shows a Sign In card instead.
 */
export function needsSignIn(column: Pick<Column, 'type'>, isSignedIn: boolean): boolean {
  return column.type === 'profile' && !isSignedIn;
}

/** Whether a column takes room in the row: it has a page, or its Sign In card. */
export function hasSlot(column: Pick<Column, 'type'>, hasPage: boolean, isSignedIn: boolean): boolean {
  return hasPage || needsSignIn(column, isSignedIn);
}

function validPoints(value: number | undefined): number | undefined {
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : undefined;
}

function validWeight(value: number | undefined): number {
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : 1;
}

/**
 * The default width in points at 100% zoom. A fixed columnWidth is the default width. Without it,
 * the room left after the side headers and the columns with a width of their own is shared by the
 * others in proportion to their weights; with columns of their own width it's never narrower than
 * MIN_COLUMN_WIDTH (or than the 1.8.0 share, if that is narrower), so a wide column can't squeeze
 * the others away.
 */
export function baseColumnWidth(input: LayoutInput): number {
  const { columnCount, areaWidth, sideHeaderIndices } = input;
  if (input.columnWidth !== undefined) return input.columnWidth;
  const room = areaWidth - SIDE_HEADER_WIDTH * Math.max(sideHeaderIndices.size, 1);
  // A single column fills the window whatever its width.
  if (columnCount <= 1) return Math.max(0, room);
  let sharedWeight = 0;
  let allWeight = 0;
  let fixed = 0;
  for (let index = 0; index < columnCount; index++) {
    const weight = validWeight(input.weights?.[index]);
    const points = validPoints(input.points?.[index]);
    allWeight += points === undefined ? weight : 1;
    if (points === undefined) sharedWeight += weight;
    else fixed += points;
  }
  const allShared = room / allWeight;
  if (fixed === 0) return Math.max(0, allShared);
  // Every column has its own width: nothing is shared.
  if (sharedWeight === 0) return Math.max(0, Math.min(MIN_COLUMN_WIDTH, allShared));
  return Math.max(0, (room - fixed) / sharedWeight, Math.min(MIN_COLUMN_WIDTH, allShared));
}

/** The width a column gets back with Reset Width (its `width` removed), in points at 100% zoom. */
export function defaultColumnWidth(input: LayoutInput, index: number): number {
  const points = [...(input.points ?? [])];
  const weights = [...(input.weights ?? [])];
  points[index] = undefined;
  weights[index] = 1;
  return baseColumnWidth({ ...input, points, weights });
}

/**
 * The same column widths as the macOS edition's ContentView. A column with a width of its own
 * gets it; the others get the default width (baseColumnWidth) times their 1.8.0 weight. The first
 * X column of each account gets the side header's width on top. The zoom multiplies the columns'
 * widths, not the side header's.
 */
export function computeLayout(input: LayoutInput): Layout {
  const { columnCount, areaWidth, zoom, sideHeaderIndices, expandedIndex } = input;
  const baseWidth = baseColumnWidth(input);
  const columnPoints: number[] = [];
  for (let index = 0; index < columnCount; index++) {
    // A single column fills the window whatever its width.
    const points = columnCount <= 1 ? undefined : validPoints(input.points?.[index]);
    const weight = columnCount <= 1 ? 1 : validWeight(input.weights?.[index]);
    columnPoints.push(points ?? baseWidth * weight);
  }

  const slots: ColumnSlot[] = [];
  // Rounded as a running total, so unequal widths add up to the same whole width without gaps.
  let exactX = 0;
  let x = 0;
  for (let index = 0; index < columnCount; index++) {
    const showsSideHeader = sideHeaderIndices.has(index);
    const isHidden =
      input.isPresent[index] !== true || (expandedIndex !== null && expandedIndex !== index);
    let width: number;
    if (isHidden) {
      width = 0;
    } else if (expandedIndex === index) {
      width = areaWidth;
    } else {
      width = Math.max(0, (columnPoints[index] ?? 0) * zoom) + (showsSideHeader ? SIDE_HEADER_WIDTH : 0);
    }
    exactX += Math.max(0, width);
    const end = Math.round(exactX);
    const rounded = Math.max(0, end - x);
    slots.push({ x, width: rounded, visible: rounded > 0 });
    x += rounded;
  }
  return {
    slots,
    naturalWidth: x,
    contentWidth: Math.max(x, Math.round(areaWidth)),
    baseWidth,
    columnPoints,
  };
}
