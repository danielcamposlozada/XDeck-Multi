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
/** The app's lime (its logo): 𝕏 Default's accent, in the app and in 𝕏's pages. */
export const LIME = '#d9f46a';
/** 𝕏's own blue, one of the accents. */
export const X_BLUE = '#1d9bf0';
/** The lime as text on a light page: 5.94:1 on white (the lime itself is 1.23:1). */
const LIME_TEXT = '#5a6b00';

export const THEMES: readonly Theme[] = [
  { id: 'x', name: '𝕏 Default', isDark: null, bg: null, fg: null, brand: LIME },
  { id: 'nord', name: 'Nord', isDark: true, bg: '#2e3440', fg: '#eceff4', brand: '#88c0d0' },
  { id: 'dracula', name: 'Dracula', isDark: true, bg: '#282a36', fg: '#f8f8f2', brand: '#bd93f9' },
  { id: 'solarizedDark', name: 'Solarized Dark', isDark: true, bg: '#002b36', fg: '#eee8d5', brand: '#268bd2' },
  { id: 'solarizedLight', name: 'Solarized Light', isDark: false, bg: '#fdf6e3', fg: '#073642', brand: '#1f76b3' },
  { id: 'sepia', name: 'Sepia', isDark: false, bg: '#f4ecd8', fg: '#3b2f22', brand: '#a0522d' },
  { id: 'highContrast', name: 'High Contrast', isDark: true, bg: '#000000', fg: '#ffffff', brand: '#ffd400' },
  { id: 'catppuccinMocha', name: 'Catppuccin Mocha', isDark: true, bg: '#1e1e2e', fg: '#cdd6f4', brand: '#cba6f7' },
  { id: 'catppuccinLatte', name: 'Catppuccin Latte', isDark: false, bg: '#eff1f5', fg: '#4c4f69', brand: '#8839ef' },
  { id: 'tokyoNight', name: 'Tokyo Night', isDark: true, bg: '#1a1b26', fg: '#c0caf5', brand: '#7aa2f7' },
  { id: 'gruvboxDark', name: 'Gruvbox Dark', isDark: true, bg: '#282828', fg: '#ebdbb2', brand: '#fe8019' },
  { id: 'gruvboxLight', name: 'Gruvbox Light', isDark: false, bg: '#fbf1c7', fg: '#3c3836', brand: '#af3a03' },
  { id: 'rosePine', name: 'Rosé Pine', isDark: true, bg: '#191724', fg: '#e0def4', brand: '#ebbcba' },
  { id: 'oneDark', name: 'One Dark', isDark: true, bg: '#282c34', fg: '#dcdfe4', brand: '#61afef' },
  { id: 'everforest', name: 'Everforest', isDark: true, bg: '#2d353b', fg: '#d3c6aa', brand: '#a7c080' },
];

/** The accent swatches after "Theme Default" (null). */
export const ACCENTS: readonly { name: string; color: string }[] = [
  { name: 'Lime', color: LIME },
  { name: '𝕏 Blue', color: X_BLUE },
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

/** The app's own accent: the chosen one, else the theme's brand color (lime for 𝕏 Default). */
export function effectiveAccent(themeId: ThemeId, accent: string | null): string {
  return accent ?? themeById(themeId).brand;
}

/** The accent 𝕏's pages get: the chosen one, lime for 𝕏 Default, or null for another theme's own brand. */
export function pageAccent(themeId: ThemeId, accent: string | null): string | null {
  const color = normalizeAccent(accent);
  if (color !== null) return color;
  return themeById(themeId).id === 'x' ? LIME : null;
}

/** A page's own colors: the theme's, or 𝕏's for its mode (the same as the theme previews). */
export function pageColors(themeId: ThemeId, isDarkMode: boolean): { bg: string; fg: string } {
  const theme = themeById(themeId);
  const x = isDarkMode ? X_PREVIEW.dark : X_PREVIEW.light;
  return { bg: theme.bg ?? x.bg, fg: theme.fg ?? x.fg };
}

function channels(hex: string): [number, number, number] {
  const channel = (start: number): number => Number.parseInt(hex.slice(start, start + 2), 16);
  return [channel(1), channel(3), channel(5)];
}

function luminance(hex: string): number {
  const lighten = (value: number): number => {
    const v = value / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const [r, g, b] = channels(hex);
  return 0.2126 * lighten(r) + 0.7152 * lighten(g) + 0.0722 * lighten(b);
}

/** WCAG contrast ratio of two '#rrggbb' colors (1 to 21). */
export function contrastRatio(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

/** `hex` mixed with `target` by `amount` (0…1), as '#rrggbb'. */
export function mixColors(hex: string, target: string, amount: number): string {
  const from = channels(hex);
  const to = channels(target);
  return `#${from
    .map((value, index) => Math.round(value + ((to[index] ?? 0) - value) * amount).toString(16).padStart(2, '0'))
    .join('')}`;
}

/**
 * The accent made readable as text on `bg`: the fixed dark lime for lime, else the accent mixed in
 * 5 % steps toward black (toward white on dark backgrounds) until it reaches 4.5:1.
 */
export function readableText(accent: string, bg: string): string {
  const color = accent.toLowerCase();
  const background = bg.toLowerCase();
  if (color === LIME && contrastRatio(LIME_TEXT, background) >= 4.5) return LIME_TEXT;
  const target = contrastRatio('#000000', background) >= contrastRatio('#ffffff', background) ? '#000000' : '#ffffff';
  for (let step = 1; step <= 20; step += 1) {
    const candidate = mixColors(color, target, step * 0.05);
    if (contrastRatio(candidate, background) >= 4.5) return candidate;
  }
  return target;
}

/**
 * Links, lines and accent-colored text: null when the accent itself reads on `bg` (3:1), else
 * readableText. Fills keep the accent, with textOnAccent on them.
 */
export function accentTextOn(accent: string, bg: string): string | null {
  return contrastRatio(accent, bg) >= 3 ? null : readableText(accent, bg);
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
 * Runs after applyTheme.js, at the start of every 𝕏 page and in the open ones when the theme, the
 * accent or 𝕏's mode changes (accentText depends on the page's background). The values are
 * checked, so nothing else ends up in the script.
 */
export function themeCallScript(themeId: ThemeId, accent: string | null, isDarkMode: boolean): string {
  const id = themeById(themeId).id;
  const color = pageAccent(id, accent);
  const text = color === null ? null : normalizeAccent(accentTextOn(color, pageColors(id, isDarkMode).bg));
  const literal = (value: string | null): string => (value === null ? 'null' : `'${value}'`);
  return `window.__xdeckSetTheme && window.__xdeckSetTheme('${id}', ${literal(color)}, ${literal(text)});`;
}
