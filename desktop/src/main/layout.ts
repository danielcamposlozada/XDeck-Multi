import { SIDE_HEADER_WIDTH, type Column } from './config';

export interface LayoutInput {
  /** Number of columns in settings.json, shown or not (the automatic width divides by it). */
  columnCount: number;
  /**
   * Each column's width weight (narrow 0.75, normal 1, wide 1.5; see columnWeight). Missing
   * entries count as normal.
   */
  weights?: readonly number[];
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

/**
 * The same column widths as the macOS edition's ContentView. A fixed columnWidth is multiplied by
 * each column's weight; without it, the room left after the side headers is shared in proportion
 * to the weights. The first X column of each account gets the side header's width on top.
 */
export function computeLayout(input: LayoutInput): Layout {
  const { columnCount, areaWidth, zoom, sideHeaderIndices, expandedIndex } = input;
  const sideHeaderCount = Math.max(sideHeaderIndices.size, 1);
  const weightOf = (index: number): number => {
    const weight = input.weights?.[index];
    return weight !== undefined && Number.isFinite(weight) && weight > 0 ? weight : 1;
  };
  let totalWeight = 0;
  for (let index = 0; index < columnCount; index++) totalWeight += weightOf(index);
  // A single column fills the window whatever its width.
  const unitWidth =
    input.columnWidth ??
    (columnCount <= 1
      ? areaWidth - SIDE_HEADER_WIDTH
      : (areaWidth - SIDE_HEADER_WIDTH * sideHeaderCount) / totalWeight);
  const unit = Math.max(0, unitWidth * zoom);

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
      const weight = columnCount <= 1 ? 1 : weightOf(index);
      width = unit * weight + (showsSideHeader ? SIDE_HEADER_WIDTH : 0);
    }
    exactX += Math.max(0, width);
    const end = Math.round(exactX);
    const rounded = Math.max(0, end - x);
    slots.push({ x, width: rounded, visible: rounded > 0 });
    x += rounded;
  }
  return { slots, naturalWidth: x, contentWidth: Math.max(x, Math.round(areaWidth)) };
}
