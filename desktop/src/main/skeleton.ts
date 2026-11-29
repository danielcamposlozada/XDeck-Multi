// Skeleton loading: while a column's page loads, shared/scripts/skeleton.js covers it with the
// outline of its content in the page's colors and takes itself away once 𝕏 draws its first item.
import { isXColumn, searchQuery, type Column } from './config';

export const SKELETON_KINDS = ['timeline', 'notifications', 'search', 'explore', 'profile', 'page'] as const;
export type SkeletonKind = (typeof SKELETON_KINDS)[number];

/** 𝕏 pages with a one-segment path that aren't profiles, and the outline they get. */
const X_PAGES: Readonly<Record<string, SkeletonKind>> = {
  home: 'timeline',
  notifications: 'notifications',
  explore: 'explore',
  search: 'explore',
  messages: 'page',
  settings: 'page',
  i: 'timeline',
  compose: 'page',
  login: 'page',
  logout: 'page',
  signup: 'page',
};

/** The outline a column's page gets, from what the column shows. */
export function skeletonKind(column: Column): SkeletonKind {
  switch (column.type) {
    case 'forYou':
    case 'following':
      return 'timeline';
    case 'notifications':
      return 'notifications';
    case 'search':
      return 'explore';
    case 'profile':
      return 'profile';
    case 'custom':
      break;
  }
  if (!isXColumn(column)) return 'page';
  if (searchQuery(column) !== null) return 'search';
  let path: string;
  try {
    path = new URL(column.url ?? '').pathname;
  } catch {
    return 'timeline';
  }
  const segments = path.split('/').filter((segment) => segment !== '');
  if (segments.length !== 1) return 'timeline';
  const [segment = ''] = segments;
  return X_PAGES[segment.toLowerCase()] ?? 'profile';
}

/** Seconds the shimmer waits in the column at `index`, so it ripples across the columns (1 s at most). */
export function skeletonDelay(index: number): number {
  return Number.isFinite(index) && index > 0 ? Math.min(Math.round(index * 12) / 100, 1) : 0;
}

/**
 * Runs right after skeleton.js, at the start of every column page. The values are checked, so
 * nothing else ends up in the script; null when one of them isn't valid.
 */
export function skeletonCallScript(kind: string, bg: string, fg: string, delay: number): string | null {
  const color = /^#[0-9a-f]{6}$/i;
  if (!(SKELETON_KINDS as readonly string[]).includes(kind) || !color.test(bg) || !color.test(fg)) return null;
  if (typeof delay !== 'number' || !Number.isFinite(delay) || delay < 0) return null;
  const seconds = Math.min(delay, 1);
  return `window.__xdeckSkeleton && window.__xdeckSkeleton('${kind}', '${bg.toLowerCase()}', '${fg.toLowerCase()}', ${String(seconds)});`;
}
