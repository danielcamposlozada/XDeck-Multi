// The app's own preferences (the macOS edition keeps them in @AppStorage).
import { DEFAULT_THEME_ID, isThemeId, normalizeAccent, type ThemeId } from './themes';
import type { SkinCustom } from './skins';
import { DEFAULT_POST_FONT_ID, DEFAULT_TYPOGRAPHY_ID, isLegacyPostFontId, isLegacyTypographyId } from './typography';

/** Light, Dark, or Match System (follows the system's appearance). */
export type Appearance = 'light' | 'dark' | 'system';

export interface Prefs {
  pageZoom: number;
  /** Whether the columns are in dark mode now (𝕏's theme). */
  isDarkMode: boolean;
  /**
   * What chooses dark mode. New installs match the system; preferences from before 1.11.0 keep the
   * mode they had (Light or Dark).
   */
  appearance: Appearance;
  hideAds: boolean;
  /** The unread counts on the title bars and the taskbar (on by default). */
  showUnreadCounts: boolean;
  /** The skin (skins.json); "none" is 𝕏 Default. */
  skin: string;
  /**
   * Each skin's customization (variant, theme, accent, typography, post font, extras). null until
   * the migration has run (skins.ts migrateSkinPrefs), which moves the four legacy fields below
   * into the 𝕏 Default skin; from then on it is never null.
   */
  skinCustom: SkinCustom | null;
  /** Legacy (1.13.0): read once by the migration, then kept as they were so a downgrade still works. */
  theme: ThemeId;
  accentColor: string | null;
  typography: string;
  postFont: string;
  /** Where the window was when the app last quit; absent on the first launch. */
  window?: WindowState;
  /** The active column's place in the row, to make it active again at the next launch. */
  activeColumnIndex?: number;
}

/** The window's normal (not maximized or full-screen) bounds, and whether it was maximized or full screen. */
export interface WindowState {
  x: number;
  y: number;
  width: number;
  height: number;
  isMaximized: boolean;
  isFullScreen: boolean;
}

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** How much of a saved window has to be on a screen for it to open there again. */
export const MIN_VISIBLE_WINDOW_SIZE = 100;

export const DEFAULT_PREFS: Readonly<Prefs> = {
  pageZoom: 1,
  isDarkMode: false,
  appearance: 'system',
  hideAds: false,
  showUnreadCounts: true,
  theme: DEFAULT_THEME_ID,
  accentColor: null,
  typography: DEFAULT_TYPOGRAPHY_ID,
  postFont: DEFAULT_POST_FONT_ID,
  skin: 'none',
  skinCustom: null,
};

export const ZOOM_STEP = 0.1;
export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 2.5;

export function clampZoom(zoom: number): number {
  return Math.round(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom)) * 10) / 10;
}

export function parsePrefs(text: string | null): Prefs {
  const prefs: Prefs = { ...DEFAULT_PREFS };
  if (text === null) return prefs;
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return prefs;
  }
  if (typeof data !== 'object' || data === null) return prefs;
  const record = data as Record<string, unknown>;
  if (typeof record.pageZoom === 'number' && Number.isFinite(record.pageZoom)) {
    prefs.pageZoom = clampZoom(record.pageZoom);
  }
  if (typeof record.isDarkMode === 'boolean') prefs.isDarkMode = record.isDarkMode;
  const { appearance } = record;
  prefs.appearance =
    appearance === 'light' || appearance === 'dark' || appearance === 'system'
      ? appearance
      : prefs.isDarkMode
        ? 'dark'
        : 'light';
  if (typeof record.hideAds === 'boolean') prefs.hideAds = record.hideAds;
  if (typeof record.showUnreadCounts === 'boolean') prefs.showUnreadCounts = record.showUnreadCounts;
  if (isThemeId(record.theme)) prefs.theme = record.theme;
  prefs.accentColor = normalizeAccent(record.accentColor);
  if (isLegacyTypographyId(record.typography)) prefs.typography = record.typography;
  if (isLegacyPostFontId(record.postFont)) prefs.postFont = record.postFont;
  // Checked against skins.json once it's loaded (migrateSkinPrefs).
  if (typeof record.skin === 'string') prefs.skin = record.skin;
  const { skinCustom } = record;
  if (typeof skinCustom === 'object' && skinCustom !== null && !Array.isArray(skinCustom)) {
    prefs.skinCustom = skinCustom as SkinCustom;
  }
  const window = parseWindowState(record.window);
  if (window !== null) prefs.window = window;
  const index = record.activeColumnIndex;
  if (typeof index === 'number' && Number.isInteger(index) && index >= 0) prefs.activeColumnIndex = index;
  return prefs;
}

function parseWindowState(value: unknown): WindowState | null {
  if (typeof value !== 'object' || value === null) return null;
  const { x, y, width, height, isMaximized, isFullScreen } = value as Record<string, unknown>;
  const numbers = [x, y, width, height];
  if (!numbers.every((item): item is number => typeof item === 'number' && Number.isFinite(item))) return null;
  const [left = 0, top = 0, w = 0, h = 0] = numbers;
  if (w <= 0 || h <= 0) return null;
  return {
    x: Math.round(left),
    y: Math.round(top),
    width: Math.round(w),
    height: Math.round(h),
    isMaximized: isMaximized === true,
    isFullScreen: isFullScreen === true,
  };
}

/**
 * Whether a saved window would show at least 100×100 of itself on one of the screens there are now
 * (their work areas). Otherwise it opens at the default size, centered, as on the first launch.
 */
export function isWindowVisible(bounds: Bounds, workAreas: readonly Bounds[]): boolean {
  return workAreas.some((area) => {
    const width = Math.min(bounds.x + bounds.width, area.x + area.width) - Math.max(bounds.x, area.x);
    const height = Math.min(bounds.y + bounds.height, area.y + area.height) - Math.max(bounds.y, area.y);
    return width >= MIN_VISIBLE_WINDOW_SIZE && height >= MIN_VISIBLE_WINDOW_SIZE;
  });
}

/** The saved active column's index, within the columns there are now; null without columns. */
export function restoredColumnIndex(saved: number | undefined, columnCount: number): number | null {
  if (columnCount <= 0) return null;
  return Math.min(Math.max(saved ?? 0, 0), columnCount - 1);
}

export function defaultBackground(isDarkMode: boolean): string {
  return isDarkMode ? '#17202A' : '#FFFFFF';
}

/** X reports its theme as a hex color; anything else is ignored. */
export function normalizeThemeColor(color: string): string | null {
  return /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(color.trim()) ? color.trim().toUpperCase() : null;
}

/** Like the macOS edition: any theme other than white is dark mode. */
export function isDarkThemeColor(color: string): boolean {
  return color !== '#FFFFFF' && color !== '#FFF';
}
