import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_COLORS,
  COLUMN_WIDTH_WEIGHTS,
  ConfigError,
  REFRESH_INTERVALS,
  accountColors,
  accountKey,
  accountKeys,
  columnIcon,
  columnTitle,
  columnUrl,
  MAX_COLUMN_WIDTH,
  MIN_COLUMN_WIDTH,
  clampColumnWidth,
  columnPoints,
  columnWeight,
  defaultColumnTitle,
  isXColumn,
  normalizeCustomUrl,
  parseConfig,
  partitionFor,
  profileUrlFor,
  refreshDescription,
  sanitizeColumns,
  searchColumn,
  searchQuery,
  sideHeaderColumnIndices,
  withColumnRefresh,
  withColumnWidth,
  withColumns,
  type AppConfig,
} from '../src/main/config';

const multiAccount: AppConfig = {
  columns: [
    { type: 'following' },
    { type: 'notifications' },
    { type: 'following', account: 'Trabajo' },
    { type: 'custom', url: 'https://example.com' },
    { type: 'profile', account: ' trabajo ' },
  ],
};

describe('parseConfig', () => {
  it('reads the default settings', () => {
    const config = parseConfig('{"columnWidth": 380, "columns": [{"type": "forYou"}, {"type": "profile"}]}');
    expect(config).toEqual({ columnWidth: 380, columns: [{ type: 'forYou' }, { type: 'profile' }] });
  });

  it('keeps the account and the url, and ignores unknown keys like $schema', () => {
    const config = parseConfig(
      '{"$schema": "./schema.json", "columns": [{"type": "custom", "url": "https://x.com/i/lists/1", "account": "work"}]}',
    );
    expect(config.columns).toEqual([{ type: 'custom', url: 'https://x.com/i/lists/1', account: 'work' }]);
    expect(config.columnWidth).toBeUndefined();
  });

  it.each([
    ['not json', 'not valid JSON'],
    ['[]', 'JSON object'],
    ['{}', '"columns"'],
    ['{"columns": [{"type": "home"}]}', 'Column 1'],
    ['{"columnWidth": 380.5, "columns": []}', 'columnWidth'],
    ['{"columns": [{"type": "following", "account": 3}]}', 'account'],
    ['{"columns": [{"type": "following", "title": 3}]}', 'title'],
  ])('rejects %s', (text, message) => {
    expect(() => parseConfig(text)).toThrow(ConfigError);
    expect(() => parseConfig(text)).toThrow(message);
  });
});

describe('accounts', () => {
  it('trims and lowercases account names; empty means the default session', () => {
    expect(accountKey({ type: 'following' })).toBe('');
    expect(accountKey({ type: 'following', account: '   ' })).toBe('');
    expect(accountKey({ type: 'following', account: ' Trabajo ' })).toBe('trabajo');
  });

  it('lists the sessions of the X columns in order of first appearance', () => {
    expect(accountKeys(multiAccount)).toEqual(['', 'trabajo']);
  });

  it('falls back to the default session without X columns', () => {
    expect(accountKeys({ columns: [{ type: 'custom', url: 'https://example.com', account: 'a' }] })).toEqual(['']);
  });

  it('keeps the side header on the first X column of each account', () => {
    expect([...sideHeaderColumnIndices(multiAccount)]).toEqual([0, 2]);
  });

  it('colors each account by first appearance, cycling, only with two or more accounts', () => {
    expect(accountColors([{ type: 'following' }, { type: 'profile' }]).size).toBe(0);
    expect(accountColors([{ type: 'following', account: 'Work' }, { type: 'notifications', account: ' work ' }]).size).toBe(0);
    expect(accountColors([])).toEqual(new Map());
    expect(accountColors(multiAccount.columns)).toEqual(
      new Map([
        ['', '#F91880'],
        ['trabajo', '#7856FF'],
      ]),
    );
    // The default account takes the color of the place it first appears, not always the first one.
    const columns = ['a', 'b', '', 'c', 'd', 'e', 'f', 'b'].map((account) => ({ type: 'following' as const, account }));
    const colors = accountColors(columns);
    expect([...colors.keys()]).toEqual(['a', 'b', '', 'c', 'd', 'e', 'f']);
    expect([...colors.values()]).toEqual([...ACCOUNT_COLORS, '#F91880']);
    expect(ACCOUNT_COLORS).not.toContain('#1D9BF0');
  });

  it('gives each account its own persistent partition', () => {
    expect(partitionFor('')).toBe('persist:default');
    expect(partitionFor('trabajo')).toBe('persist:account-trabajo');
    expect(partitionFor('mi cuenta/2')).toBe('persist:account-mi%20cuenta%2F2');
  });
});

describe('columns', () => {
  it('treats x.com and twitter.com custom columns as X columns', () => {
    expect(isXColumn({ type: 'custom', url: 'https://x.com/search?q=a' })).toBe(true);
    expect(isXColumn({ type: 'custom', url: 'https://twitter.com/i/lists/1' })).toBe(true);
    expect(isXColumn({ type: 'custom', url: 'https://example.com' })).toBe(false);
    expect(isXColumn({ type: 'custom' })).toBe(false);
  });

  it('opens the right page for each column type', () => {
    expect(columnUrl({ type: 'forYou' }, undefined)).toBe('https://x.com/home');
    expect(columnUrl({ type: 'following' }, undefined)).toBe('https://x.com/home');
    expect(columnUrl({ type: 'notifications' }, undefined)).toBe('https://x.com/notifications');
    expect(columnUrl({ type: 'profile' }, 'https://x.com/jack')).toBe('https://x.com/jack');
    expect(columnUrl({ type: 'profile' }, undefined)).toBeNull();
    expect(columnUrl({ type: 'custom', url: 'https://x.com/i/lists/1' }, undefined)).toBe('https://x.com/i/lists/1');
    expect(columnUrl({ type: 'custom', url: 'file:///etc/passwd' }, undefined)).toBeNull();
    expect(columnUrl({ type: 'custom', url: 'nope' }, undefined)).toBeNull();
  });

  it('builds profile URLs only from user names', () => {
    expect(profileUrlFor('jack')).toBe('https://x.com/jack');
    expect(profileUrlFor('../evil')).toBeNull();
    expect(profileUrlFor('')).toBeNull();
  });
});

describe('column names and searches', () => {
  it('names columns like the macOS title bars', () => {
    expect(columnTitle({ type: 'forYou' })).toBe('For You');
    expect(columnTitle({ type: 'search' })).toBe('Search');
    expect(columnTitle({ type: 'custom', url: 'https://x.com/search?q=from%3ANASA&f=live' })).toBe('from:NASA');
    expect(columnTitle({ type: 'custom', url: 'https://x.com/i/lists/1' })).toBe('/i/lists/1');
    expect(columnTitle({ type: 'custom', url: 'https://example.com/' })).toBe('example.com');
    expect(columnIcon({ type: 'custom', url: 'https://x.com/search?q=cats' })).toBe('searchQuery');
    expect(columnTitle({ type: 'following', title: 'Work feed' })).toBe('Work feed');
    expect(columnTitle({ type: 'following', title: '   ' })).toBe('Following');
    expect(defaultColumnTitle({ type: 'custom', url: 'https://x.com/search?q=cats', title: 'Cats' })).toBe('cats');
    expect(columnIcon({ type: 'custom', url: 'https://example.com' })).toBe('custom');
  });

  it('builds search columns that show the latest posts', () => {
    const column = searchColumn(' from:NASA ', 'work');
    expect(column).toEqual({
      type: 'custom',
      url: 'https://x.com/search?q=from%3ANASA&f=live',
      account: 'work',
    });
    expect(searchQuery(column)).toBe('from:NASA');
    expect(searchColumn('cats', '  ').account).toBeUndefined();
  });

  it('normalizes typed URLs', () => {
    expect(normalizeCustomUrl('x.com/i/lists/1')).toBe('https://x.com/i/lists/1');
    expect(normalizeCustomUrl('  ')).toBeNull();
  });
});

describe('saving columns', () => {
  it('replaces only the columns and keeps the other keys', () => {
    const text = withColumns('{"$schema":"./schema.json","columnWidth":380,"columns":[]}', [
      { type: 'following' },
      { type: 'custom', url: 'https://x.com/home', account: 'work' },
    ]);
    expect(JSON.parse(text)).toEqual({
      $schema: './schema.json',
      columnWidth: 380,
      columns: [{ type: 'following' }, { type: 'custom', url: 'https://x.com/home', account: 'work' }],
    });
    expect(parseConfig(text).columns).toHaveLength(2);
    expect(JSON.parse(withColumns('not json', [{ type: 'forYou' }]))).toEqual({ columns: [{ type: 'forYou' }] });
  });

  it('keeps a title and drops a blank one', () => {
    const config = parseConfig(
      '{"columns": [{"type": "following", "title": "Work feed"}, {"type": "forYou", "title": "  "}, {"type": "profile", "title": null}]}',
    );
    expect(config.columns).toEqual([{ type: 'following', title: 'Work feed' }, { type: 'forYou' }, { type: 'profile' }]);
    const text = withColumns('{"columns":[]}', [
      { type: 'following', title: 'Work feed', account: 'work' },
      { type: 'forYou', title: ' ' },
    ]);
    expect(JSON.parse(text)).toEqual({
      columns: [{ type: 'following', account: 'work', title: 'Work feed' }, { type: 'forYou' }],
    });
    expect(parseConfig(text).columns[0]?.title).toBe('Work feed');
  });

  it('keeps narrow and wide, and drops normal and unknown widths', () => {
    const config = parseConfig(
      '{"columns": [{"type": "following", "width": "narrow"}, {"type": "forYou", "width": "wide"}, {"type": "profile", "width": "normal"}, {"type": "notifications", "width": "huge"}, {"type": "custom", "url": "https://x.com/i/lists/1", "width": true}]}',
    );
    expect(config.columns.map((column) => column.width)).toEqual(['narrow', 'wide', undefined, undefined, undefined]);
    expect(config.columns.map(columnWeight)).toEqual([0.75, 1.5, 1, 1, 1]);
    expect(config.columns.map(columnPoints)).toEqual([undefined, undefined, undefined, undefined, undefined]);
    expect(COLUMN_WIDTH_WEIGHTS).toEqual({ narrow: 0.75, normal: 1, wide: 1.5 });

    // Saving keeps the 1.8.0 widths a column still has.
    const text = withColumns('{"columns":[]}', [
      { type: 'following', account: 'work', title: 'Work', width: 'wide' },
      { type: 'forYou' },
      withColumnWidth({ type: 'profile', width: 'narrow' }, null),
    ]);
    expect(JSON.parse(text)).toEqual({
      columns: [{ type: 'following', account: 'work', title: 'Work', width: 'wide' }, { type: 'forYou' }, { type: 'profile' }],
    });
    expect(parseConfig(text).columns[0]?.width).toBe('wide');
  });

  it('reads a width in points, kept between 240 and 900', () => {
    expect([MIN_COLUMN_WIDTH, MAX_COLUMN_WIDTH]).toEqual([240, 900]);
    const config = parseConfig(
      '{"columns": [{"type": "following", "width": 420}, {"type": "forYou", "width": 100}, {"type": "profile", "width": 5000}, {"type": "notifications", "width": 333.5}, {"type": "search", "width": -3}]}',
    );
    expect(config.columns.map((column) => column.width)).toEqual([420, 240, 900, 333.5, 240]);
    expect(config.columns.map(columnPoints)).toEqual([420, 240, 900, 333.5, 240]);
    // A width in points has no weight: it isn't a share of the window.
    expect(config.columns.map(columnWeight)).toEqual([1, 1, 1, 1, 1]);
    expect(clampColumnWidth(239)).toBe(240);
    expect(clampColumnWidth(901)).toBe(900);
  });

  it('saves a dragged width as a whole number of points, and null as no width', () => {
    expect(withColumnWidth({ type: 'forYou', title: 'Mine' }, 419.6)).toEqual({ type: 'forYou', title: 'Mine', width: 420 });
    expect(withColumnWidth({ type: 'forYou', width: 'wide' }, 1200)).toEqual({ type: 'forYou', width: 900 });
    expect(withColumnWidth({ type: 'forYou', width: 'wide' }, 10)).toEqual({ type: 'forYou', width: 240 });
    expect(withColumnWidth({ type: 'forYou', width: 500 }, null)).toEqual({ type: 'forYou' });
    const text = withColumns('{"$schema":"./schema.json","columns":[]}', [
      withColumnWidth({ type: 'following' }, 452),
      { type: 'forYou', width: 'narrow' },
      withColumnWidth({ type: 'profile', width: 300 }, null),
    ]);
    expect(JSON.parse(text)).toEqual({
      $schema: './schema.json',
      columns: [{ type: 'following', width: 452 }, { type: 'forYou', width: 'narrow' }, { type: 'profile' }],
    });
    expect(parseConfig(text).columns.map((column) => column.width)).toEqual([452, 'narrow', undefined]);
  });

  it('accepts only well-formed columns from the host page', () => {
    expect(sanitizeColumns([{ type: 'following', account: ' ' }])).toEqual([{ type: 'following' }]);
    expect(sanitizeColumns([{ type: 'following', title: 'Mine' }, { type: 'forYou', title: '\t' }, { type: 'profile', title: 4 }])).toEqual([
      { type: 'following', title: 'Mine' },
      { type: 'forYou' },
      { type: 'profile' },
    ]);
    expect(sanitizeColumns([{ type: 'following', width: 'wide' }, { type: 'forYou', width: 'normal' }, { type: 'profile', width: 'x' }])).toEqual([
      { type: 'following', width: 'wide' },
      { type: 'forYou' },
      { type: 'profile' },
    ]);
    expect(sanitizeColumns([{ type: 'following', width: 500 }, { type: 'forYou', width: 2000 }])).toEqual([
      { type: 'following', width: 500 },
      { type: 'forYou', width: 900 },
    ]);
    expect(sanitizeColumns([{ type: 'bogus' }])).toBeNull();
    expect(sanitizeColumns('nope')).toBeNull();
  });
});

describe('auto refresh', () => {
  it('reads 1, 5 or 15 minutes and ignores anything else', () => {
    expect(REFRESH_INTERVALS).toEqual([1, 5, 15]);
    const config = parseConfig(
      '{"columns": [{"type": "following", "refresh": 5}, {"type": "forYou", "refresh": 1}, {"type": "notifications", "refresh": 15}, {"type": "profile", "refresh": 10}, {"type": "search", "refresh": "5"}, {"type": "forYou", "refresh": null}]}',
    );
    expect(config.columns.map((column) => column.refresh)).toEqual([5, 1, 15, undefined, undefined, undefined]);
  });

  it('saves the interval, and drops it when off', () => {
    expect(withColumnRefresh({ type: 'forYou', title: 'Mine' }, 5)).toEqual({ type: 'forYou', title: 'Mine', refresh: 5 });
    expect(withColumnRefresh({ type: 'forYou', refresh: 5 }, null)).toEqual({ type: 'forYou' });
    expect(withColumnRefresh({ type: 'forYou', refresh: 5 }, 7)).toEqual({ type: 'forYou' });
    const text = withColumns('{"$schema":"./schema.json","columns":[]}', [
      withColumnRefresh({ type: 'following', width: 420 }, 15),
      withColumnRefresh({ type: 'forYou', refresh: 1 }, null),
    ]);
    expect(JSON.parse(text)).toEqual({
      $schema: './schema.json',
      columns: [{ type: 'following', width: 420, refresh: 15 }, { type: 'forYou' }],
    });
    expect(parseConfig(text).columns.map((column) => column.refresh)).toEqual([15, undefined]);
    expect(sanitizeColumns([{ type: 'following', refresh: 1 }, { type: 'forYou', refresh: 2 }])).toEqual([
      { type: 'following', refresh: 1 },
      { type: 'forYou' },
    ]);
  });

  it('describes the interval for the title bar', () => {
    expect(refreshDescription(1)).toBe('Refreshes every minute.');
    expect(refreshDescription(5)).toBe('Refreshes every 5 minutes.');
    expect(refreshDescription(15)).toBe('Refreshes every 15 minutes.');
  });
});
