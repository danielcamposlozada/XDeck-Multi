// settings.json: the same format as the macOS edition (see shared/schema.json).

export const SIDE_HEADER_WIDTH = 68;
export const DEFAULT_WINDOW_WIDTH = 1280;
export const DEFAULT_WINDOW_HEIGHT = 900;

export const COLUMN_TYPES = [
  'forYou',
  'following',
  'notifications',
  'profile',
  'search',
  'custom',
] as const;
export type ColumnType = (typeof COLUMN_TYPES)[number];

export interface Column {
  type: ColumnType;
  url?: string;
  /**
   * Optional name of the X account this column belongs to. Columns with the same name share one
   * login session; columns without a name use the default session.
   */
  account?: string;
  /** Name shown on the title bar instead of the default one (Rename…). Never blank. */
  title?: string;
  /**
   * The column's own width (without the side header) in points at 100% zoom, set by dragging the
   * edge between columns, or a width from 1.8.0: narrow or wide next to the others. Absent means
   * the default width.
   */
  width?: ColumnWidthSetting;
  /** Auto Refresh: reload the column every 1, 5 or 15 minutes while it isn't being used. Absent is off. */
  refresh?: RefreshInterval;
}

/** The Auto Refresh intervals, in minutes. The macOS edition uses the same. */
export const REFRESH_INTERVALS = [1, 5, 15] as const;
export type RefreshInterval = (typeof REFRESH_INTERVALS)[number];

/** 1, 5 or 15; anything else means off (no key), like an unknown key. */
function parseRefresh(value: unknown): RefreshInterval | undefined {
  return (REFRESH_INTERVALS as readonly unknown[]).includes(value) ? (value as RefreshInterval) : undefined;
}

/** The column with an Auto Refresh interval; null drops the key (off). */
export function withColumnRefresh(column: Column, minutes: number | null): Column {
  const next: Column = { ...column };
  delete next.refresh;
  const refresh = parseRefresh(minutes);
  if (refresh !== undefined) next.refresh = refresh;
  return next;
}

/** The title bar's tooltip adds this while Auto Refresh is on. */
export function refreshDescription(minutes: RefreshInterval): string {
  return minutes === 1 ? 'Refreshes every minute.' : `Refreshes every ${minutes} minutes.`;
}

/** The narrowest and widest a column can be dragged, in points at 100% zoom. The macOS edition uses the same. */
export const MIN_COLUMN_WIDTH = 240;
export const MAX_COLUMN_WIDTH = 900;
/** How much Narrower, Wider and ←/→ on a divider change a column's width. */
export const COLUMN_WIDTH_STEP = 40;

export const COLUMN_WIDTHS = ['narrow', 'normal', 'wide'] as const;
export type ColumnWidth = (typeof COLUMN_WIDTHS)[number];
/** settings.json only stores the 1.8.0 widths that aren't normal. */
export type WideOrNarrow = Exclude<ColumnWidth, 'normal'>;
/** What `width` holds: points at 100% zoom, or one of the 1.8.0 widths (still read). */
export type ColumnWidthSetting = number | WideOrNarrow;

/** How much room the 1.8.0 widths take, next to a normal column. The macOS edition uses the same. */
export const COLUMN_WIDTH_WEIGHTS: Readonly<Record<ColumnWidth, number>> = { narrow: 0.75, normal: 1, wide: 1.5 };

/** A width in points kept between MIN_COLUMN_WIDTH and MAX_COLUMN_WIDTH. */
export function clampColumnWidth(points: number): number {
  return Math.min(MAX_COLUMN_WIDTH, Math.max(MIN_COLUMN_WIDTH, points));
}

/** The width in points the column was given, if it has one (not a 1.8.0 width). */
export function columnPoints(column: Pick<Column, 'width'>): number | undefined {
  return typeof column.width === 'number' ? column.width : undefined;
}

/** A column's share of the default width: its 1.8.0 weight, or 1 (a width in points has no weight). */
export function columnWeight(column: Pick<Column, 'width'>): number {
  return typeof column.width === 'string' ? COLUMN_WIDTH_WEIGHTS[column.width] : 1;
}

/**
 * A number is kept between the limits; "narrow" and "wide" are kept; "normal" and anything
 * unknown mean the default width (no key).
 */
function parseColumnWidth(value: unknown): ColumnWidthSetting | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? clampColumnWidth(value) : undefined;
  return value === 'narrow' || value === 'wide' ? value : undefined;
}

/** The column with a width in points (rounded and kept between the limits); null drops the key (default width). */
export function withColumnWidth(column: Column, points: number | null): Column {
  const next: Column = { ...column };
  delete next.width;
  if (points !== null && Number.isFinite(points)) next.width = Math.round(clampColumnWidth(points));
  return next;
}

export interface AppConfig {
  columnWidth?: number;
  columns: Column[];
}

export class ConfigError extends Error {
  override name = 'ConfigError';
}

const X_HOSTS = ['x.com', 'twitter.com'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isColumnType(value: unknown): value is ColumnType {
  return typeof value === 'string' && (COLUMN_TYPES as readonly string[]).includes(value);
}

/**
 * Parses settings.json. Like the macOS edition, unknown keys are ignored and a custom column
 * without a valid URL is kept but not shown.
 */
export function parseConfig(text: string): AppConfig {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new ConfigError(`settings.json is not valid JSON: ${(error as Error).message}`);
  }
  if (!isRecord(data)) {
    throw new ConfigError('settings.json must contain a JSON object.');
  }

  const config: AppConfig = { columns: [] };
  if (data.columnWidth !== undefined && data.columnWidth !== null) {
    const width = data.columnWidth;
    if (typeof width !== 'number' || !Number.isInteger(width) || width <= 0) {
      throw new ConfigError('"columnWidth" must be a positive whole number.');
    }
    config.columnWidth = width;
  }

  if (!Array.isArray(data.columns)) {
    throw new ConfigError('"columns" must be a list of columns.');
  }
  data.columns.forEach((item: unknown, index) => {
    const where = `Column ${index + 1}`;
    if (!isRecord(item)) {
      throw new ConfigError(`${where} must be an object.`);
    }
    if (!isColumnType(item.type)) {
      throw new ConfigError(`${where}: "type" must be one of ${COLUMN_TYPES.join(', ')}.`);
    }
    const column: Column = { type: item.type };
    if (item.url !== undefined && item.url !== null) {
      if (typeof item.url !== 'string') {
        throw new ConfigError(`${where}: "url" must be text.`);
      }
      column.url = item.url;
    }
    if (item.account !== undefined && item.account !== null) {
      if (typeof item.account !== 'string') {
        throw new ConfigError(`${where}: "account" must be text.`);
      }
      column.account = item.account;
    }
    if (item.title !== undefined && item.title !== null) {
      if (typeof item.title !== 'string') {
        throw new ConfigError(`${where}: "title" must be text.`);
      }
      // A blank title means the default name.
      if (item.title.trim() !== '') column.title = item.title;
    }
    // An unknown width is ignored, like an unknown key, so a newer settings.json still opens.
    const width = parseColumnWidth(item.width);
    if (width !== undefined) column.width = width;
    const refresh = parseRefresh(item.refresh);
    if (refresh !== undefined) column.refresh = refresh;
    config.columns.push(column);
  });
  return config;
}

/** Key of the login session a column uses ("" is the default session). Case-insensitive. */
export function accountKey(column: Column): string {
  return (column.account ?? '').trim().toLowerCase();
}

function parseUrl(text: string | undefined): URL | null {
  if (text === undefined) return null;
  try {
    return new URL(text);
  } catch {
    return null;
  }
}

export function isXColumn(column: Column): boolean {
  if (column.type !== 'custom') return true;
  const url = parseUrl(column.url);
  return url !== null && X_HOSTS.includes(url.hostname);
}

/**
 * The login sessions the X columns need, in order of first appearance.
 * Without any X column it's just the default session, as before accounts existed.
 */
export function accountKeys(config: AppConfig): string[] {
  const keys: string[] = [];
  for (const column of config.columns) {
    const key = accountKey(column);
    if (isXColumn(column) && !keys.includes(key)) keys.push(key);
  }
  return keys.length === 0 ? [''] : keys;
}

/**
 * Indices of the columns that keep X's side navigation: the first X column of each account, so
 * every account has its own navigation, Post button and avatar.
 */
export function sideHeaderColumnIndices(config: AppConfig): Set<number> {
  const seen = new Set<string>();
  const indices = new Set<number>();
  config.columns.forEach((column, index) => {
    if (!isXColumn(column)) return;
    const key = accountKey(column);
    if (!seen.has(key)) {
      seen.add(key);
      indices.add(index);
    }
  });
  return indices;
}

/**
 * The account colors, in order. No #1D9BF0: that blue marks the active column. The macOS edition
 * uses the same list.
 */
export const ACCOUNT_COLORS = ['#F91880', '#7856FF', '#00BA7C', '#FFAD1F', '#FF7A00', '#00B8D4'] as const;

/**
 * The color of each account key, by first appearance in the columns (the default account counts
 * as one), cycling through ACCOUNT_COLORS. Empty when the columns use a single account: no dots.
 */
export function accountColors(columns: readonly Column[]): Map<string, string> {
  const keys: string[] = [];
  for (const column of columns) {
    const key = accountKey(column);
    if (!keys.includes(key)) keys.push(key);
  }
  if (keys.length < 2) return new Map();
  return new Map(keys.map((key, index) => [key, ACCOUNT_COLORS[index % ACCOUNT_COLORS.length] ?? '']));
}

/** The Electron session partition of an account. */
export function partitionFor(key: string): string {
  return key === '' ? 'persist:default' : `persist:account-${encodeURIComponent(key)}`;
}

/**
 * The page a column opens, or null when it can't be shown yet (a profile column of an account
 * that isn't signed in, or a custom column without a valid web address).
 */
export function columnUrl(column: Column, profileUrl: string | undefined): string | null {
  switch (column.type) {
    case 'forYou':
    case 'following':
      return 'https://x.com/home';
    case 'notifications':
      return 'https://x.com/notifications';
    case 'profile':
      return profileUrl ?? null;
    // X's Explore page, which has the search box at the top.
    case 'search':
      return 'https://x.com/explore';
    case 'custom': {
      const url = parseUrl(column.url);
      return url !== null && (url.protocol === 'https:' || url.protocol === 'http:') ? url.href : null;
    }
  }
}

export function profileUrlFor(userName: string): string | null {
  return /^[A-Za-z0-9_]{1,50}$/.test(userName) ? `https://x.com/${userName}` : null;
}

/** The query of a column that shows X search results, if it has one. */
export function searchQuery(column: Column): string | null {
  if (column.type !== 'custom') return null;
  const url = parseUrl(column.url);
  if (url === null || !X_HOSTS.includes(url.hostname) || url.pathname !== '/search') return null;
  const query = url.searchParams.get('q');
  return query !== null && query.trim() !== '' ? query : null;
}

const TYPE_NAMES: Readonly<Record<ColumnType, string>> = {
  forYou: 'For You',
  following: 'Following',
  notifications: 'Notifications',
  profile: 'Profile',
  search: 'Search',
  custom: 'Custom URL',
};

export function typeName(type: ColumnType): string {
  return TYPE_NAMES[type];
}

/**
 * A short name for the column: the title it was renamed to, else its search query, a custom URL's
 * path, or the type's name.
 */
export function columnTitle(column: Column): string {
  const title = column.title?.trim() ?? '';
  return title === '' ? defaultColumnTitle(column) : title;
}

/** The name a column has when it wasn't renamed. */
export function defaultColumnTitle(column: Column): string {
  const query = searchQuery(column);
  if (query !== null) return query;
  if (column.type !== 'custom') return typeName(column.type);
  const url = parseUrl(column.url);
  if (url === null) return column.url ?? typeName('custom');
  return url.pathname === '' || url.pathname === '/' ? url.hostname : url.pathname;
}

export type ColumnIcon = ColumnType | 'searchQuery';

/** Which icon a column shows: a magnifying glass for searches, otherwise its type's icon. */
export function columnIcon(column: Column): ColumnIcon {
  return searchQuery(column) !== null ? 'searchQuery' : column.type;
}

/** A column with X's latest results for a search. */
export function searchColumn(query: string, account?: string): Column {
  const url = new URL('https://x.com/search');
  url.searchParams.set('q', query.trim());
  url.searchParams.set('f', 'live');
  const column: Column = { type: 'custom', url: url.href };
  if (account !== undefined && account.trim() !== '') column.account = account.trim();
  return column;
}

/** The custom URL as typed, with https:// added when the scheme is missing; null if invalid. */
export function normalizeCustomUrl(text: string): string | null {
  let value = text.trim();
  if (value === '') return null;
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`;
  const url = parseUrl(value);
  return url !== null && url.hostname !== '' ? url.href : null;
}

/** Validates columns sent by the host page (the Columns window) before they are saved. */
export function sanitizeColumns(value: unknown): Column[] | null {
  if (!Array.isArray(value)) return null;
  const columns: Column[] = [];
  for (const item of value) {
    if (!isRecord(item) || !isColumnType(item.type)) return null;
    const column: Column = { type: item.type };
    if (typeof item.url === 'string') column.url = item.url;
    if (typeof item.account === 'string' && item.account.trim() !== '') column.account = item.account;
    if (typeof item.title === 'string' && item.title.trim() !== '') column.title = item.title;
    const width = parseColumnWidth(item.width);
    if (width !== undefined) column.width = width;
    const refresh = parseRefresh(item.refresh);
    if (refresh !== undefined) column.refresh = refresh;
    columns.push(column);
  }
  return columns;
}

/**
 * settings.json with its columns replaced and every other key kept, like AppConfig.saveColumns in
 * the macOS edition.
 */
export function withColumns(settingsText: string | null, columns: readonly Column[]): string {
  let root: Record<string, unknown> = {};
  if (settingsText !== null) {
    try {
      const data: unknown = JSON.parse(settingsText);
      if (isRecord(data)) root = data;
    } catch {
      // Unreadable: write a fresh file with the columns.
    }
  }
  root.columns = columns.map((column) => {
    const item: Record<string, string | number> = { type: column.type };
    if (column.url !== undefined) item.url = column.url;
    if (column.account !== undefined) item.account = column.account;
    if (column.title !== undefined && column.title.trim() !== '') item.title = column.title;
    const width = parseColumnWidth(column.width);
    if (width !== undefined) item.width = width;
    const refresh = parseRefresh(column.refresh);
    if (refresh !== undefined) item.refresh = refresh;
    return item;
  });
  return `${JSON.stringify(root, null, 2)}\n`;
}
