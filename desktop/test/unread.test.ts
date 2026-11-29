import { describe, expect, it } from 'vitest';
import { badgeText, parseUnreadCount, unreadPillIndices, unreadText } from '../src/main/unread';

describe('unread counts', () => {
  it('reads the count at the start of the page title', () => {
    expect(parseUnreadCount('(3) Home / X')).toEqual({ count: 3, plus: false });
    expect(parseUnreadCount('(20+) Notifications / X')).toEqual({ count: 20, plus: true });
    expect(parseUnreadCount('(0) Home / X')).toEqual({ count: 0, plus: false });
    expect(parseUnreadCount('Home / X')).toBeNull();
    expect(parseUnreadCount('(3)Home / X')).toBeNull();
    expect(parseUnreadCount('Post (3) / X')).toBeNull();
    expect(parseUnreadCount('(x) Home / X')).toBeNull();
    expect(parseUnreadCount('(+) Home / X')).toBeNull();
    expect(parseUnreadCount('')).toBeNull();
  });

  it('shows "3" or "20+", and nothing at 0', () => {
    expect(unreadText({ count: 3, plus: false })).toBe('3');
    expect(unreadText({ count: 20, plus: true })).toBe('20+');
    expect(unreadText({ count: 0, plus: false })).toBeNull();
    expect(unreadText(undefined)).toBeNull();
  });

  it('adds the accounts up for the badge', () => {
    expect(badgeText([])).toBe('');
    expect(badgeText([{ count: 0, plus: false }])).toBe('');
    expect(badgeText([{ count: 3, plus: false }, { count: 2, plus: false }])).toBe('5');
    expect(badgeText([{ count: 3, plus: false }, { count: 20, plus: true }])).toBe('23+');
  });

  it("puts each account's pill on its Notifications column, else on its first column", () => {
    const pills = unreadPillIndices([
      { type: 'custom', url: 'https://example.com' },
      { type: 'forYou' },
      { type: 'following', account: 'Work' },
      { type: 'notifications' },
      { type: 'profile', account: 'work ' },
      { type: 'notifications' },
      { type: 'search', account: 'other' },
    ]);
    expect([...pills]).toEqual([
      ['', 3],
      ['work', 2],
      ['other', 6],
    ]);
  });
});
