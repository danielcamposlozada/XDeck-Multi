// The themes and accent colors (Themes sheet). The page side is shared/scripts/applyTheme.js; the
// colors here must stay the same as its own (test/themes.test.ts checks them).

export type ThemeId = XDeckIpc.ThemeId;

export interface Theme {
  id: ThemeId;
  name: string;
  /** The 𝕏 mode the theme goes with; null for 𝕏 Default, which follows the Appearance setting. */
  isDark: boolean | null;
  /** 𝕏 Default has none: it's 𝕏's own look, light or dark. */
  bg: string | null;
  fg: string | null;
  brand: string;
}

export const DEFAULT_THEME_ID: ThemeId = 'x';
/** 𝕏's blue: the accent of 𝕏 Default and of the app when nothing else sets one. */
export const X_BLUE = '#1d9bf0';

export const THEMES: readonly Theme[] = [
  { id: 'x', name: '𝕏 Default', isDark: null, bg: null, fg: null, brand: X_BLUE },
  { id: 'nord', name: 'Nord', isDark: true, bg: '#2e3440', fg: '#eceff4', brand: '#88c0d0' },
  { id: 'dracula', name: 'Dracula', isDark: true, bg: '#282a36', fg: '#f8f8f2', brand: '#bd93f9' },
  { id: 'solarizedDark', name: 'Solarized Dark', isDark: true, bg: '#002b36', fg: '#eee8d5', brand: '#268bd2' },
  { id: 'solarizedLight', name: 'Solarized Light', isDark: false, bg: '#fdf6e3', fg: '#073642', brand: '#1f76b3' },
  { id: 'sepia', name: 'Sepia', isDark: false, bg: '#f4ecd8', fg: '#3b2f22', brand: '#a0522d' },
  { id: 'highContrast', name: 'High Contrast', isDark: true, bg: '#000000', fg: '#ffffff', brand: '#ffd400' },
];

/** The accent swatches after "Theme Default" (null). */
export const ACCENTS: readonly { name: string; color: string }[] = [
  { name: 'Blue', color: '#1d9bf0' },
  { name: 'Yellow', color: '#ffd400' },
  { name: 'Pink', color: '#f91880' },
  { name: 'Purple', color: '#7856ff' },
  { name: 'Orange', color: '#ff7a00' },
  { name: 'Green', color: '#00ba7c' },
];

/** 𝕏 Default's preview colors, in whichever mode 𝕏 is in. */
const X_PREVIEW = {
  dark: { bg: '#000000', fg: '#e7e9ea' },
  light: { bg: '#ffffff', fg: '#0f1419' },
} as const;

export function isThemeId(value: unknown): value is ThemeId {
  return THEMES.some((theme) => theme.id === value);
}

export function themeById(id: ThemeId): Theme {
  return THEMES.find((theme) => theme.id === id) ?? (THEMES[0] as Theme);
}

/** An accent as the app keeps it: '#rrggbb' in lowercase, or null for the theme's own. */
export function normalizeAccent(value: unknown): string | null {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : null;
}

/** The app's own accent: the chosen one, else the theme's brand color, else 𝕏's blue. */
export function effectiveAccent(themeId: ThemeId, accent: string | null): string {
  return accent ?? themeById(themeId).brand;
}

/** Text on an accent color (applyTheme.js's textOn): dark on light accents (yellow), white on the others. */
export function textOnAccent(hex: string): string {
  const channel = (start: number): number => Number.parseInt(hex.slice(start, start + 2), 16) / 255;
  const lighten = (value: number): number => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  const luminance = 0.2126 * lighten(channel(1)) + 0.7152 * lighten(channel(3)) + 0.0722 * lighten(channel(5));
  return luminance > 0.4 ? '#0f1419' : '#ffffff';
}

/** The theme's cards for the Themes sheet; 𝕏 Default's preview follows 𝕏's mode. */
export function themeCards(isDarkMode: boolean): XDeckIpc.ThemeCard[] {
  const x = isDarkMode ? X_PREVIEW.dark : X_PREVIEW.light;
  return THEMES.map((theme) => ({
    id: theme.id,
    name: theme.name,
    bg: theme.bg ?? x.bg,
    fg: theme.fg ?? x.fg,
    brand: theme.brand,
  }));
}

/**
 * Runs after applyTheme.js, at the start of every 𝕏 page and in the open ones when the theme or
 * the accent changes. The values are checked, so nothing else ends up in the script.
 */
export function themeCallScript(themeId: ThemeId, accent: string | null): string {
  const id = themeById(themeId).id;
  const color = normalizeAccent(accent);
  return `window.__xdeckSetTheme && window.__xdeckSetTheme('${id}', ${color === null ? 'null' : `'${color}'`});`;
}
