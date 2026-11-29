// Unread counts: 𝕏 puts an account's unread notifications and messages at the start of the page
// title ("(3) Home / X", "(20+) Notifications / X"). The macOS edition reads them the same way.
import { accountKey, isXColumn, type Column } from './config';

export interface UnreadCount {
  count: number;
  /** 𝕏 shows "20+" once there are more than it counts. */
  plus: boolean;
}

/** The count at the start of a page title, or null when the title has none. */
export function parseUnreadCount(title: string): UnreadCount | null {
  const match = /^\((\d+)(\+?)\)\s/.exec(title);
  if (match === null) return null;
  const count = Number(match[1]);
  return Number.isSafeInteger(count) ? { count, plus: match[2] === '+' } : null;
}

/** What a pill shows: "3", or "20+"; null at 0 (no pill). */
export function unreadText(unread: UnreadCount | undefined): string | null {
  if (unread === undefined || unread.count <= 0) return null;
  return `${unread.count}${unread.plus ? '+' : ''}`;
}

/** The sum over the accounts for the dock or taskbar badge, with "+" if any count is; "" at 0. */
export function badgeText(counts: Iterable<UnreadCount>): string {
  let sum = 0;
  let plus = false;
  for (const unread of counts) {
    if (unread.count <= 0) continue;
    sum += unread.count;
    plus ||= unread.plus;
  }
  return sum === 0 ? '' : `${sum}${plus ? '+' : ''}`;
}

/**
 * The column of each account that carries its pill (the count belongs to the account, so it shows
 * once): its first Notifications column, else its first 𝕏 column. Keyed by account key.
 */
export function unreadPillIndices(columns: readonly Column[]): Map<string, number> {
  const first = new Map<string, number>();
  const notifications = new Map<string, number>();
  columns.forEach((column, index) => {
    if (!isXColumn(column)) return;
    const key = accountKey(column);
    if (!first.has(key)) first.set(key, index);
    if (column.type === 'notifications' && !notifications.has(key)) notifications.set(key, index);
  });
  return new Map([...first].map(([key, index]) => [key, notifications.get(key) ?? index]));
}
