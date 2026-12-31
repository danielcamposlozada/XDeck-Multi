// Skins: a palette, a page treatment, a typography piece, a post font and the app's own chrome, in
// variants. shared/skins.json is the single source (the macOS edition reads the same file); this
// loads and checks it, resolves the look of the current skin (resolveLook), migrates the old
// Theme/Accent/Typography/Post Font preferences into the 𝕏 Default skin, and builds the calls the
// pages get (applyTheme.js, applySkin.js) and the CSS variables the host page paints with.
// Contract: .claude/investigacion/skins-contract.md.
import { readFileSync } from 'node:fs';
import {
  LIME,
  THEMES,
  accentTextOn,
  contrastRatio,
  mixColors,
  normalizeAccent,
  pageColors,
  textOnAccent,
  themeById,
  isThemeId,
} from './themes';

// MARK: skins.json

/** A value of a chrome token (skins.json §1): a length, a color, a word, a list or a group. */
export type ChromeValue = string | number | boolean | null | ChromeValue[] | ChromeGroup;
export interface ChromeGroup {
  [key: string]: ChromeValue;
}

export interface PaletteChrome {
  text: string;
  rule: string;
  sheet: string;
  accent2: string;
  onAccent2: string;
  error: string;
}

export interface Palette {
  name: string;
  isDark: boolean;
  bg: string;
  bg2: string;
  bg3: string;
  fg: string;
  fg2: string;
  fg3: string;
  brand: string;
  brandHover: string;
  brandPressed: string;
  onBrand: string;
  border: string;
  chrome: PaletteChrome;
  colors?: Record<string, string>;
}

export interface Face {
  file: string;
  axes?: { wght: number; SOFT?: number; WONK?: number };
  followsSize?: boolean;
  bold?: string;
  tabular?: boolean;
}

export type TypographyRole = 'display' | 'text' | 'numeric' | 'control';
export const TYPOGRAPHY_ROLES: readonly TypographyRole[] = ['display', 'text', 'numeric', 'control'];

export interface TypographyPiece {
  id: string;
  name: string;
  /** Offered in Customize; the unlisted ones are only a variant's own. */
  listed: boolean;
  sample: string;
  display: Face | null;
  text: Face | null;
  numeric: Face | null;
  control: Face | null;
}

export interface PostFont {
  id: string;
  name: string;
  /** A CSS font-family list; null is 𝕏's own font. */
  stack: string | null;
  /** The woff2 in shared/fonts the app brings for it; null for fonts the system has. */
  file: string | null;
  /** A second file for semibold and heavier, for static families. */
  boldFile?: string;
  /** Percent the lighter face is drawn at. */
  sizeAdjust?: number;
}

export interface Variant {
  id: string;
  name: string;
  isDark: boolean | null;
  /** A key of `palettes`, or "x" for 𝕏's own look. */
  palette: string;
  /** A key of applySkin.js's treatments, or null for none. */
  page: string | null;
  typography?: string;
  chrome?: ChromeGroup;
  glass?: ChromeGroup;
}

export interface Skin {
  id: string;
  name: string;
  description: string;
  appearance: 'follows' | 'locked';
  typography: string;
  postFont: string;
  extras: { id: string; default: boolean }[];
  chrome: ChromeGroup;
  /** The first one is the start one. */
  variants: Variant[];
}

export interface Extra {
  name: string;
  hint: string;
  scope: 'page' | 'chrome' | 'both';
  pageFlag: string | null;
}

export interface SkinData {
  version: number;
  defaultSkin: string;
  page: { treatments: string[]; flags: string[] };
  skins: Skin[];
  extras: Record<string, Extra>;
  palettes: Record<string, Palette>;
  typography: TypographyPiece[];
  postFonts: PostFont[];
  fonts: Record<string, { family: string; weight: string }>;
  textures: ChromeGroup;
  chromeDefaults: ChromeGroup;
}

const ID = /^[A-Za-z][A-Za-z0-9]*$/;
const HEX = /^#[0-9a-f]{6}$/i;

function fail(message: string): never {
  throw new Error(`skins.json: ${message}`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Checks the shape skins.json must have and that every id it names exists: palettes, typography
 * pieces, post fonts, extras, page treatments and font files. Throws on the first problem.
 */
export function validateSkinData(raw: unknown): SkinData {
  if (!isRecord(raw)) fail('not an object');
  const data = raw as unknown as SkinData;
  if (!isRecord(data.page) || !Array.isArray(data.page.treatments) || !Array.isArray(data.page.flags)) {
    fail('page.treatments and page.flags are required');
  }
  for (const name of [...data.page.treatments, ...data.page.flags]) {
    if (typeof name !== 'string' || !ID.test(name)) fail(`bad page id ${JSON.stringify(name)}`);
  }
  if (!Array.isArray(data.skins) || data.skins.length === 0) fail('no skins');
  if (!isRecord(data.palettes) || !isRecord(data.extras) || !isRecord(data.fonts)) fail('missing tables');
  if (!Array.isArray(data.typography) || !Array.isArray(data.postFonts)) fail('missing typography or postFonts');
  if (!isRecord(data.chromeDefaults) || !isRecord(data.textures)) fail('missing chromeDefaults or textures');
  const colorKeys = ['bg', 'bg2', 'bg3', 'fg', 'fg2', 'fg3', 'brand', 'brandHover', 'brandPressed', 'onBrand', 'border'] as const;
  const chromeKeys = ['text', 'rule', 'sheet', 'accent2', 'onAccent2', 'error'] as const;
  for (const [id, palette] of Object.entries(data.palettes)) {
    if (!ID.test(id) || isThemeId(id)) fail(`palette id ${id}`);
    if (typeof palette.isDark !== 'boolean') fail(`palette ${id}: isDark`);
    for (const key of colorKeys) if (!HEX.test(palette[key])) fail(`palette ${id}: ${key}`);
    if (!isRecord(palette.chrome)) fail(`palette ${id}: chrome`);
    for (const key of chromeKeys) if (!HEX.test(palette.chrome[key])) fail(`palette ${id}: chrome.${key}`);
    for (const [name, color] of Object.entries(palette.colors ?? {})) {
      if (!ID.test(name) || !HEX.test(color)) fail(`palette ${id}: colors.${name}`);
    }
  }
  const files = new Set(Object.keys(data.fonts));
  const pieces = new Set<string>();
  for (const piece of data.typography) {
    if (!ID.test(piece.id) || pieces.has(piece.id)) fail(`typography id ${piece.id}`);
    pieces.add(piece.id);
    for (const role of TYPOGRAPHY_ROLES) {
      const face = piece[role];
      if (face === null) continue;
      if (!isRecord(face) || !files.has(face.file)) fail(`typography ${piece.id}.${role}: unknown file`);
      if (face.bold !== undefined && !files.has(face.bold)) fail(`typography ${piece.id}.${role}: unknown bold file`);
    }
  }
  const postFonts = new Set<string>();
  for (const font of data.postFonts) {
    if (!ID.test(font.id) || postFonts.has(font.id)) fail(`post font id ${font.id}`);
    postFonts.add(font.id);
    if (font.file !== null && !files.has(font.file)) fail(`post font ${font.id}: unknown file`);
    if (font.boldFile !== undefined && !files.has(font.boldFile)) fail(`post font ${font.id}: unknown bold file`);
  }
  for (const [id, extra] of Object.entries(data.extras)) {
    if (!ID.test(id)) fail(`extra id ${id}`);
    if (extra.pageFlag !== null && !data.page.flags.includes(extra.pageFlag)) fail(`extra ${id}: page flag`);
  }
  const skins = new Set<string>();
  for (const skin of data.skins) {
    if (!ID.test(skin.id) || skins.has(skin.id)) fail(`skin id ${skin.id}`);
    skins.add(skin.id);
    if (!['follows', 'locked'].includes(skin.appearance)) fail(`skin ${skin.id}: appearance`);
    if (!pieces.has(skin.typography)) fail(`skin ${skin.id}: typography`);
    if (!postFonts.has(skin.postFont)) fail(`skin ${skin.id}: post font`);
    for (const extra of skin.extras) if (!(extra.id in data.extras)) fail(`skin ${skin.id}: extra ${extra.id}`);
    if (!Array.isArray(skin.variants) || skin.variants.length === 0) fail(`skin ${skin.id}: no variants`);
    const variants = new Set<string>();
    for (const variant of skin.variants) {
      if (!ID.test(variant.id) || variants.has(variant.id)) fail(`skin ${skin.id}: variant id ${variant.id}`);
      variants.add(variant.id);
      if (variant.palette !== 'x' && !(variant.palette in data.palettes)) fail(`variant ${variant.id}: palette`);
      if (variant.page !== null && !data.page.treatments.includes(variant.page)) fail(`variant ${variant.id}: page`);
      if (variant.typography !== undefined && !pieces.has(variant.typography)) fail(`variant ${variant.id}: typography`);
    }
  }
  if (!skins.has(data.defaultSkin) || !skins.has('none')) fail('defaultSkin');
  return data;
}

export function loadSkinData(path: string): SkinData {
  return validateSkinData(JSON.parse(readFileSync(path, 'utf8')));
}

/** What the app falls back to when skins.json can't be read: 𝕏 Default only. */
export const FALLBACK_SKIN_DATA: SkinData = {
  version: 1,
  defaultSkin: 'none',
  page: { treatments: [], flags: [] },
  skins: [
    {
      id: 'none',
      name: '𝕏 Default',
      description: "𝕏's own look with the app's lime accent.",
      appearance: 'follows',
      typography: 'system',
      postFont: 'x',
      extras: [],
      chrome: {},
      variants: [{ id: 'default', name: '𝕏 Default', isDark: null, palette: 'x', page: null }],
    },
  ],
  extras: {},
  palettes: {},
  typography: [
    { id: 'system', name: 'System', listed: true, sample: '', display: null, text: null, numeric: null, control: null },
  ],
  postFonts: [{ id: 'x', name: '𝕏 Default', stack: null, file: null }],
  fonts: {},
  textures: {},
  chromeDefaults: {},
};

// MARK: Preferences

/** A skin's customization; a missing field is the skin's default. */
export interface SkinCustomization {
  variant?: string;
  theme?: string;
  accent?: string;
  typography?: string;
  postFont?: string;
  extras?: Record<string, boolean>;
}

export type SkinCustom = Record<string, SkinCustomization>;

export function skinById(data: SkinData, id: string): Skin {
  return data.skins.find((skin) => skin.id === id) ?? data.skins.find((skin) => skin.id === 'none') ?? (data.skins[0] as Skin);
}

export function isSkinId(data: SkinData, value: unknown): value is string {
  return typeof value === 'string' && data.skins.some((skin) => skin.id === value);
}

/** A classic theme (𝕏 Default included) or a skin palette. */
export function isLookThemeId(data: SkinData, value: unknown): value is string {
  return isThemeId(value) || (typeof value === 'string' && ID.test(value) && Object.hasOwn(data.palettes, value));
}

export function isListedTypography(data: SkinData, value: unknown): value is string {
  return data.typography.some((piece) => piece.listed && piece.id === value);
}

export function isPostFontId(data: SkinData, value: unknown): value is string {
  return data.postFonts.some((font) => font.id === value);
}

export function typographyById(data: SkinData, id: string): TypographyPiece {
  return data.typography.find((piece) => piece.id === id) ?? (data.typography[0] as TypographyPiece);
}

export function postFontById(data: SkinData, id: string): PostFont {
  return data.postFonts.find((font) => font.id === id) ?? (data.postFonts[0] as PostFont);
}

/** One skin's customization with only what's valid: unknown ids are dropped, accents normalized. */
export function normalizeCustomization(data: SkinData, skin: Skin, raw: unknown): SkinCustomization {
  const result: SkinCustomization = {};
  if (!isRecord(raw)) return result;
  if (skin.appearance === 'locked' && skin.variants.some((variant) => variant.id === raw.variant)) {
    result.variant = raw.variant as string;
  }
  if (isLookThemeId(data, raw.theme)) result.theme = raw.theme;
  const accent = normalizeAccent(raw.accent);
  if (accent !== null) result.accent = accent;
  if (isListedTypography(data, raw.typography)) result.typography = raw.typography;
  if (isPostFontId(data, raw.postFont)) result.postFont = raw.postFont;
  if (isRecord(raw.extras)) {
    const extras: Record<string, boolean> = {};
    for (const { id } of skin.extras) {
      const value = raw.extras[id];
      if (typeof value === 'boolean') extras[id] = value;
    }
    if (Object.keys(extras).length > 0) result.extras = extras;
  }
  return result;
}

/** Every skin's customization, checked; entries of unknown skins are dropped. */
export function normalizeSkinCustom(data: SkinData, raw: unknown): SkinCustom {
  const result: SkinCustom = {};
  if (!isRecord(raw)) return result;
  for (const skin of data.skins) {
    if (Object.hasOwn(raw, skin.id)) result[skin.id] = normalizeCustomization(data, skin, raw[skin.id]);
  }
  return result;
}

/** The preferences before skins (1.13.0), which the migration reads once. */
export interface LegacyLookPrefs {
  theme: string;
  accentColor: string | null;
  typography: string;
  postFont: string;
}

/**
 * The skin preferences to use: the saved ones, checked, or on the first launch with skins (no
 * skinCustom yet) the old Theme, Accent, Typography and Post Font moved into the 𝕏 Default skin.
 * The `none` entry is written even when empty: it marks the migration as done.
 */
export function migrateSkinPrefs(
  data: SkinData,
  saved: { skin: unknown; skinCustom: unknown },
  legacy: LegacyLookPrefs,
): { skin: string; skinCustom: SkinCustom } {
  if (isRecord(saved.skinCustom)) {
    return {
      skin: isSkinId(data, saved.skin) ? saved.skin : data.defaultSkin,
      skinCustom: normalizeSkinCustom(data, saved.skinCustom),
    };
  }
  const none: SkinCustomization = {};
  if (legacy.theme !== 'x' && isLookThemeId(data, legacy.theme)) none.theme = legacy.theme;
  const accent = normalizeAccent(legacy.accentColor);
  if (accent !== null) none.accent = accent;
  if (legacy.typography !== 'system' && isListedTypography(data, legacy.typography)) none.typography = legacy.typography;
  if (legacy.postFont !== 'x' && isPostFontId(data, legacy.postFont)) none.postFont = legacy.postFont;
  return { skin: 'none', skinCustom: { none } };
}

/** A copy of `record` without `keys`. */
export function withoutKeys<T extends object>(record: T, keys: readonly string[]): T {
  return Object.fromEntries(Object.entries(record).filter(([key]) => !keys.includes(key))) as T;
}

export type CustomizationField = 'variant' | 'theme' | 'accent' | 'typography' | 'postFont';

/**
 * skinCustom with one field of the skin's customization set; a value equal to the skin's default
 * (or null) removes the field. Other skins' entries are left alone.
 */
export function withCustomization(
  data: SkinData,
  custom: SkinCustom,
  skinId: string,
  isDarkMode: boolean,
  field: CustomizationField,
  value: string | null,
): SkinCustom {
  const skin = skinById(data, skinId);
  const entry = withoutKeys(custom[skin.id] ?? {}, [field]);
  const defaults = resolveLook(data, skin.id, { ...custom, [skin.id]: entry }, isDarkMode);
  const isDefault =
    value === null ||
    (field === 'variant' && value === skin.variants[0]?.id) ||
    (field === 'theme' && value === defaults.themeId) ||
    (field === 'typography' && value === defaults.typographyId) ||
    (field === 'postFont' && value === defaults.postFontId);
  if (!isDefault) entry[field] = value;
  return { ...custom, [skin.id]: normalizeCustomization(data, skin, entry) };
}

/** skinCustom with one extra of the skin on or off; its default removes the override. */
export function withExtra(data: SkinData, custom: SkinCustom, skinId: string, extraId: string, isOn: boolean): SkinCustom {
  const skin = skinById(data, skinId);
  const extra = skin.extras.find((item) => item.id === extraId);
  if (extra === undefined) return custom;
  const entry: SkinCustomization = { ...(custom[skin.id] ?? {}) };
  const extras = withoutKeys(entry.extras ?? {}, [extraId]);
  if (isOn !== extra.default) extras[extraId] = isOn;
  const result = withoutKeys(entry, ['extras']);
  if (Object.keys(extras).length > 0) result.extras = extras;
  return { ...custom, [skin.id]: result };
}

export function isCustomized(custom: SkinCustom, skinId: string): boolean {
  const entry = custom[skinId];
  return entry !== undefined && Object.keys(entry).length > 0;
}

// MARK: Resolver

/** The colors of a look, by the names chrome tokens use (contract §1.1). */
export interface LookColors {
  bg: string;
  bg2: string;
  bg3: string;
  fg: string;
  fg2: string;
  fg3: string;
  border: string;
  brand: string;
  onBrand: string;
  brandText: string;
  text: string;
  rule: string;
  sheet: string;
  accent2: string;
  onAccent2: string;
  error: string;
}

export interface Look {
  skin: Skin;
  variant: Variant;
  custom: SkinCustomization;
  /** Any of the classic themes, a skin palette, or "x". */
  themeId: string;
  /** The user's accent; null is the skin's (or theme's) own. */
  accent: string | null;
  typographyId: string;
  postFontId: string;
  extras: Record<string, boolean>;
  /** 𝕏's mode for this look. */
  isDark: boolean;
  /** The theme's own background, which applyTheme.js pins as 𝕏's theme color; null for 𝕏's own look. */
  themeBg: string | null;
  /** The theme or variant that sets 𝕏's mode (the Appearance switch is off), or null. */
  modeLock: { isDark: boolean; label: string } | null;
  chrome: ChromeGroup;
  glass: ChromeGroup | null;
  colors: LookColors;
  /** The variant's own named colors (signal, candy1…), even under another theme. */
  variantColors: Record<string, string>;
  page: { treatment: string | null; flags: string[] };
}

/** The app's chrome colors in 1.13.0, by 𝕏's mode (host.css). */
const CLASSIC_CHROME = {
  light: { text: '#536471', border: '#eff3f4', sheet: '#ffffff', error: '#d0312d' },
  dark: { text: '#8b98a5', border: '#38444d', sheet: '#1e2732', error: '#ff6b6b' },
} as const;

/** Objects merge key by key; arrays, null and plain values replace. */
export function deepMerge(...layers: (ChromeGroup | undefined)[]): ChromeGroup {
  const result: ChromeGroup = {};
  for (const layer of layers) {
    if (layer === undefined) continue;
    for (const [key, value] of Object.entries(layer)) {
      const current = result[key];
      result[key] = isChromeGroup(value) && isChromeGroup(current) ? deepMerge(current, value) : value;
    }
  }
  return result;
}

function isChromeGroup(value: ChromeValue | undefined): value is ChromeGroup {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function resolveLook(data: SkinData, skinId: string, skinCustom: SkinCustom, isDarkMode: boolean): Look {
  const skin = skinById(data, skinId);
  const custom = normalizeCustomization(data, skin, skinCustom[skin.id]);
  const first = skin.variants[0] as Variant;
  const variant =
    skin.appearance === 'follows'
      ? (skin.variants.find((item) => item.isDark === isDarkMode) ?? first)
      : (skin.variants.find((item) => item.id === custom.variant) ?? first);
  const themeId = custom.theme ?? variant.palette;
  const accent = custom.accent ?? null;
  const typographyId = custom.typography ?? variant.typography ?? skin.typography;
  const postFontId = custom.postFont ?? skin.postFont;
  const extras: Record<string, boolean> = {};
  for (const extra of skin.extras) extras[extra.id] = custom.extras?.[extra.id] ?? extra.default;

  const palette = Object.hasOwn(data.palettes, themeId) ? (data.palettes[themeId] as Palette) : null;
  const classic = palette === null ? themeById(isThemeId(themeId) ? themeId : 'x') : null;
  const themeIsDark = palette?.isDark ?? classic?.isDark ?? null;
  const isDark = themeIsDark ?? isDarkMode;
  const themeName = palette?.name ?? classic?.name ?? '';
  const modeLock =
    themeIsDark === null || (skin.appearance === 'follows' && custom.theme === undefined && skin.id !== 'none')
      ? null
      : {
          isDark: themeIsDark,
          label: custom.theme !== undefined || skin.id === 'none' ? `${themeName} theme` : `${variant.name} variant`,
        };

  let colors: LookColors;
  if (palette !== null) {
    const brand = accent ?? palette.brand;
    const brandText = accentTextOn(brand, palette.bg) ?? brand;
    colors = {
      bg: palette.bg,
      bg2: palette.bg2,
      bg3: palette.bg3,
      fg: palette.fg,
      fg2: palette.fg2,
      fg3: palette.fg3,
      border: palette.border,
      brand,
      onBrand: accent === null ? palette.onBrand : textOnAccent(accent),
      brandText,
      text: palette.chrome.text,
      rule: palette.chrome.rule,
      sheet: palette.chrome.sheet,
      accent2: accent === null ? palette.chrome.accent2 : brandText,
      onAccent2: accent === null ? palette.chrome.onAccent2 : palette.bg,
      error: palette.chrome.error,
    };
  } else {
    const { bg, fg } = pageColors(classic?.id ?? 'x', isDarkMode);
    const chrome = isDark ? CLASSIC_CHROME.dark : CLASSIC_CHROME.light;
    const brand = accent ?? classic?.brand ?? LIME;
    const brandText = accentTextOn(brand, bg) ?? brand;
    colors = {
      bg,
      bg2: mixColors(bg, fg, 0.06),
      bg3: mixColors(bg, fg, 0.12),
      fg,
      fg2: chrome.text,
      fg3: chrome.text,
      border: chrome.border,
      brand,
      onBrand: textOnAccent(brand),
      brandText,
      text: chrome.text,
      rule: skin.id === 'none' ? chrome.border : mixColors(bg, chrome.text, 0.45),
      sheet: chrome.sheet,
      accent2: brandText,
      onAccent2: bg,
      error: chrome.error,
    };
  }

  const flags: string[] = [];
  if (variant.page !== null && isDark) flags.push('night');
  for (const extra of skin.extras) {
    const flag = data.extras[extra.id]?.pageFlag ?? null;
    if (extras[extra.id] === true && flag !== null && !flags.includes(flag)) flags.push(flag);
  }
  const variantPalette = Object.hasOwn(data.palettes, variant.palette) ? data.palettes[variant.palette] : undefined;
  return {
    skin,
    variant,
    custom,
    themeId: palette !== null ? themeId : (classic?.id ?? 'x'),
    accent,
    typographyId: data.typography.some((piece) => piece.id === typographyId) ? typographyId : 'system',
    postFontId,
    extras,
    isDark,
    themeBg: palette?.bg ?? classic?.bg ?? null,
    modeLock,
    chrome: deepMerge(data.chromeDefaults, skin.chrome, variant.chrome),
    glass: variant.glass ?? null,
    colors,
    variantColors: { ...(variantPalette?.colors ?? {}) },
    page: { treatment: variant.page, flags },
  };
}

// MARK: Page calls

const literal = (value: string | null): string => (value === null ? 'null' : `'${value}'`);

/**
 * The call after applyTheme.js: the look's theme, the accent 𝕏's pages get (lime only for 𝕏's own
 * look without an accent) and the accent made readable on the page's background. Every value is
 * checked, so nothing else ends up in the script.
 */
export function lookThemeCallScript(data: SkinData, look: Look): string {
  const id = isLookThemeId(data, look.themeId) ? look.themeId : 'x';
  const color = normalizeAccent(look.accent) ?? (id === 'x' ? LIME : null);
  const bg = HEX.test(look.colors.bg) ? look.colors.bg : '#ffffff';
  const text = color === null ? null : normalizeAccent(accentTextOn(color, bg));
  return `window.__xdeckSetTheme && window.__xdeckSetTheme('${id}', ${literal(color)}, ${literal(text)});`;
}

/**
 * The call after applySkin.js: the variant's page treatment and the flags that are on. Only the
 * treatments and flags skins.json's `page` lists can end up in the script.
 */
export function skinCallScript(data: SkinData, treatment: string | null, flags: readonly string[]): string {
  const id = treatment !== null && ID.test(treatment) && data.page.treatments.includes(treatment) ? treatment : null;
  const allowed = id === null ? [] : flags.filter((flag, index) => ID.test(flag) && data.page.flags.includes(flag) && flags.indexOf(flag) === index);
  return `window.__xdeckSetSkin && window.__xdeckSetSkin(${literal(id)}, [${allowed.map((flag) => `'${flag}'`).join(', ')}]);`;
}

export function lookSkinCallScript(data: SkinData, look: Look): string {
  return skinCallScript(data, look.page.treatment, look.page.flags);
}

// MARK: Chrome as CSS

/** A color name or value of a chrome token as CSS, or null when it isn't a color (a word like "glass"). */
export function resolveColor(value: string, look: Pick<Look, 'colors' | 'variantColors' | 'glass'>): string | null {
  if (/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(value)) return value.toLowerCase();
  if (value === 'transparent') return value;
  const match = /^([A-Za-z][\w.]*)(?:\/(\d{1,3}))?$/.exec(value);
  if (match === null) return null;
  const [, name = '', alpha] = match;
  let base: string | null = null;
  if (Object.hasOwn(look.colors, name)) base = look.colors[name as keyof LookColors];
  else if (Object.hasOwn(look.variantColors, name)) base = look.variantColors[name] ?? null;
  else if (name.startsWith('glass.') && look.glass !== null) {
    let node: ChromeValue | undefined = look.glass;
    for (const part of name.slice(6).split('.')) node = isChromeGroup(node) ? node[part] : undefined;
    base = typeof node === 'string' && /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(node) ? node.toLowerCase() : null;
  }
  if (base === null) return null;
  if (alpha === undefined) return base;
  const percent = Math.min(100, Number(alpha));
  if (HEX.test(base)) return `${base}${Math.round((percent / 100) * 255).toString(16).padStart(2, '0')}`;
  return `color-mix(in srgb, ${base} ${percent}%, transparent)`;
}

type ColorLook = Pick<Look, 'colors' | 'variantColors' | 'glass'>;

function isShadow(value: ChromeValue[]): boolean {
  return value.length > 0 && value.every((item) => Array.isArray(item) && item.length === 5);
}

function isStops(value: ChromeValue[]): boolean {
  return value.length > 0 && value.every((item) => Array.isArray(item) && item.length === 2 && typeof item[1] === 'number');
}

function cssColor(value: ChromeValue | undefined, look: ColorLook): string {
  return typeof value === 'string' ? (resolveColor(value, look) ?? 'transparent') : 'transparent';
}

function cssShadow(value: ChromeValue[], look: ColorLook): string {
  return value
    .map((item) => {
      const [x, y, blur, spread, color] = item as [number, number, number, number, string];
      return `${x}px ${y}px ${blur}px ${spread}px ${cssColor(color, look)}`;
    })
    .join(', ');
}

function cssStops(value: ChromeValue[], look: ColorLook, angle = 180): string {
  const stops = value.map((item) => {
    const [color, at] = item as [string, number];
    return `${cssColor(color, look)} ${at}%`;
  });
  return `linear-gradient(${angle}deg, ${stops.join(', ')})`;
}

const NULL_AS_TRANSPARENT = /(color|Color|fg|Fg|fill|Fill|track|Track|border|Border|prefixColor|undo)$/;

/** A chrome value as the text of a CSS custom property, or null to leave it out. */
function cssValue(key: string, value: ChromeValue, look: ColorLook): string | null {
  if (value === null) return NULL_AS_TRANSPARENT.test(key) ? 'transparent' : 'none';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : null;
  if (typeof value === 'boolean') return value ? '1' : '0';
  if (typeof value === 'string') {
    const color = resolveColor(value, look);
    if (color !== null) return color;
    if (/^[A-Za-z][\w-]*$/.test(value)) return value;
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    if (isShadow(value)) return cssShadow(value, look);
    if (isStops(value)) return cssStops(value, look);
    return null;
  }
  if (Array.isArray(value.gradient)) {
    const angle = typeof value.angle === 'number' ? value.angle : 90;
    return `linear-gradient(${angle}deg, ${value.gradient.map((color) => cssColor(color, look)).join(', ')})`;
  }
  if (Array.isArray(value.cycle)) return 'cycle';
  return null;
}

function flatten(prefix: string, group: ChromeGroup, look: ColorLook, out: Record<string, string>): void {
  for (const [key, value] of Object.entries(group)) {
    if (!/^[A-Za-z][A-Za-z0-9]*$/.test(key)) continue;
    const name = `${prefix}-${key}`;
    if (isChromeGroup(value) && !Array.isArray(value.gradient)) {
      if (Array.isArray(value.cycle)) {
        out[name] = 'cycle';
        value.cycle.forEach((color, index) => {
          out[`${name}-${index + 1}`] = cssColor(color, look);
        });
        continue;
      }
      if (key === 'aurora') {
        if (typeof value.css === 'string' && !/[;{}<>]|url\(/i.test(value.css)) out[name] = value.css;
        continue;
      }
      out[name] = 'group';
      flatten(name, value, look, out);
      continue;
    }
    if (Array.isArray(value) && value.length > 0 && value.every((item) => typeof item === 'string')) {
      value.forEach((color, index) => {
        out[`${name}-${index + 1}`] = cssColor(color, look);
      });
      continue;
    }
    const css = cssValue(key, value, look);
    if (css !== null) out[name] = css;
  }
}

const GRAIN_FILE = /^textures\/[\w-]+\.png$/;

/** The textures' colors and images the host page needs (skins.css draws them). */
function textureVars(data: SkinData, look: Look, out: Record<string, string>): void {
  const grain = data.textures.grain;
  if (isChromeGroup(grain) && Array.isArray(grain.layers)) {
    // Layers of PNG tiles from shared/textures (copy-assets.mjs puts them next to host.html), each
    // drawn at its own (prime) size so together they don't visibly repeat.
    const images: string[] = [];
    const sizes: string[] = [];
    for (const layer of grain.layers) {
      if (!isChromeGroup(layer)) continue;
      const file = layer[look.isDark ? 'dark' : 'light'];
      const size = layer.size;
      if (typeof file !== 'string' || !GRAIN_FILE.test(file)) continue;
      if (typeof size !== 'number' || !Number.isInteger(size) || size <= 0 || size > 2048) continue;
      images.push(`url("${file}")`);
      sizes.push(`${size}px ${size}px`);
    }
    if (images.length > 0) {
      out['--sk-tex-grain'] = images.join(', ');
      out['--sk-tex-grain-size'] = sizes.join(', ');
      // One `fixed` per layer, for rules that put another image before them.
      out['--sk-tex-grain-fixed'] = images.map(() => 'fixed').join(', ');
    }
  }
  const halftone = data.textures.halftone;
  if (isChromeGroup(halftone)) out['--sk-tex-halftone'] = cssColor(halftone.dot, look);
  const horizon = data.textures.horizon;
  if (isChromeGroup(horizon) && isChromeGroup(horizon.wash)) {
    out['--sk-tex-horizon-wash'] = cssColor(horizon.wash.from, look);
    out['--sk-tex-horizon-stripe'] = cssColor(horizon.stripe, look);
  }
  const ruler = data.textures.ruler;
  if (isChromeGroup(ruler)) out['--sk-tex-ruler'] = cssColor(ruler.color, look);
}

/** A switch color: a color name or value, null (transparent) or a list of colors (a gradient). */
function switchPaint(value: ChromeValue | undefined, look: ColorLook, angle: number): string {
  if (Array.isArray(value)) {
    const colors = value.filter((item): item is string => typeof item === 'string').map((item) => cssColor(item, look));
    if (colors.length === 1) return colors[0] as string;
    if (colors.length > 1) return `linear-gradient(${angle}deg, ${colors.join(', ')})`;
    return 'transparent';
  }
  return cssColor(value ?? null, look);
}

function switchShadows(value: ChromeValue | undefined, look: ColorLook): string[] {
  return Array.isArray(value) && isShadow(value) ? [cssShadow(value, look)] : [];
}

/** A switch color as one opaque '#rrggbb' over `under` (a gradient as the mix of its ends), or null. */
function solidColor(value: ChromeValue | undefined, look: ColorLook, under: string): string | null {
  if (Array.isArray(value)) {
    const ends = [value[0], value[value.length - 1]].map((item) => solidColor(item, look, under));
    return ends[0] && ends[1] ? mixColors(ends[0], ends[1], 0.5) : null;
  }
  if (value === null || value === undefined) return under;
  if (typeof value !== 'string') return null;
  const color = resolveColor(value, look);
  if (color === 'transparent') return under;
  if (color === null || !/^#[0-9a-f]{6}([0-9a-f]{2})?$/.test(color)) return null;
  if (color.length === 7) return color;
  return mixColors(under, color.slice(0, 7), parseInt(color.slice(7), 16) / 255);
}

function switchIcon(track: ChromeValue | undefined, knob: ChromeValue | undefined, look: Look): string {
  const under = look.colors.bg;
  const behind = solidColor(track, look, under) ?? under;
  const knobColor = solidColor(knob, look, behind);
  if (knobColor !== null && contrastRatio(knobColor, behind) >= 3) return knobColor;
  return contrastRatio(look.colors.fg, behind) >= contrastRatio(look.colors.bg, behind) ? look.colors.fg : look.colors.bg;
}

/**
 * The toolbar switches' paint from `chrome.switch` (merged like every token: defaults, skin,
 * variant), as the --sk-sw-… variables skins.css draws with. Borders are inset shadows so the
 * switch keeps its size and the knob its place; `-hc` is the Increase Contrast ring (no glow,
 * gloss or shadow; the border in fg).
 */
function switchVars(look: Look, out: Record<string, string>): void {
  const token = chromeAt(look.chrome, 'switch');
  const sw: ChromeGroup = isChromeGroup(token) ? token : {};
  const gloss = sw.gloss === true;
  // A gradient track runs across (Neon Drift) or, glossy, top to bottom (Glasshouse).
  const angle = gloss ? 180 : 90;
  const radius = typeof sw.radius === 'number' && Number.isFinite(sw.radius) ? Math.max(0, sw.radius) : 999;
  const borderWidth = typeof sw.borderWidth === 'number' && Number.isFinite(sw.borderWidth) ? Math.min(4, Math.max(0, sw.borderWidth)) : 0;
  out['--sk-sw-radius'] = `${radius}px`;
  out['--sk-sw-knob-radius'] = radius >= 15 ? '50%' : `${Math.min(radius, 8)}px`;
  out['--sk-sw-track'] = switchPaint(sw.track, look, angle);
  out['--sk-sw-track-on'] = switchPaint(sw.trackOn, look, angle);
  out['--sk-sw-knob'] = switchPaint(sw.knob, look, 180);
  out['--sk-sw-knob-on'] = switchPaint(sw.knobOn, look, 180);
  // The sun and moon sit on the track beside the knob: the knob's color when it reads there, else
  // fg or bg, whichever contrasts more with the track.
  out['--sk-sw-icon'] = switchIcon(sw.track, sw.knob, look);
  out['--sk-sw-icon-on'] = switchIcon(sw.trackOn, sw.knobOn, look);
  const ring = (color: ChromeValue | undefined): string[] =>
    borderWidth > 0 ? [`inset 0 0 0 ${borderWidth}px ${cssColor(color ?? null, look)}`] : [];
  const shadow = switchShadows(sw.shadow, look);
  const glow = typeof sw.glow === 'string' ? [`0 0 8px 1px ${cssColor(sw.glow, look)}`] : [];
  const list = (items: string[]): string => (items.length === 0 ? 'none' : items.join(', '));
  out['--sk-sw-ring'] = list([...ring(sw.borderColor), ...shadow]);
  out['--sk-sw-ring-on'] = list([...ring(sw.borderColorOn ?? sw.borderColor), ...shadow, ...glow]);
  out['--sk-sw-ring-hc'] = list(borderWidth > 0 ? [`inset 0 0 0 ${borderWidth}px ${look.colors.fg}`] : []);
  out['--sk-sw-gloss'] = gloss ? 'linear-gradient(180deg, #ffffff66, #ffffff1a 48%, #ffffff00 52%)' : 'none';
  out['--sk-sw-knob-gloss'] = gloss ? 'radial-gradient(circle at 38% 30%, #ffffffcc 0, #ffffff00 55%)' : 'none';
  out['--sk-sw-knob-shadow'] = gloss ? '0 1px 2px #00000059' : 'none';
}

/** A chrome token's value, by path ("toolbar.fg"). */
export function chromeAt(chrome: ChromeGroup, path: string): ChromeValue | undefined {
  let node: ChromeValue | undefined = chrome;
  for (const part of path.split('.')) node = isChromeGroup(node) ? node[part] : undefined;
  return node;
}

/**
 * The CSS custom properties the host page paints a skin with: the look's colors (--sk-c-…), every
 * chrome token by its path (--sk-titleBar-fill…, colors resolved, lengths as plain numbers), the
 * variant's glass values (--sk-glass-…), the textures, and what host.css's own variables become.
 * Empty for 𝕏 Default, which keeps 1.13.0's look exactly.
 */
export function chromeCssVars(data: SkinData, look: Look): Record<string, string> {
  if (look.skin.id === 'none') return {};
  const out: Record<string, string> = {};
  for (const [name, color] of Object.entries(look.colors) as [string, string][]) out[`--sk-c-${name}`] = color;
  for (const [name, color] of Object.entries(look.variantColors)) {
    if (ID.test(name) && HEX.test(color)) out[`--sk-c-${name}`] = color.toLowerCase();
  }
  flatten('--sk', look.chrome, look, out);
  if (look.glass !== null) flatten('--sk-glass', look.glass, look, out);
  textureVars(data, look, out);
  switchVars(look, out);
  // What host.css's own variables are under this skin.
  const toolbarFg = chromeAt(look.chrome, 'toolbar.fg');
  out['--sk-toolbar-strong'] = toolbarFg === 'text' ? look.colors.fg : cssColor(toolbarFg, look);
  out['--text'] = look.colors.text;
  out['--text-strong'] = look.colors.fg;
  out['--border'] = cssColor(chromeAt(look.chrome, 'rule.color') ?? 'rule', look);
  out['--sheet'] = look.colors.sheet;
  out['--error'] = look.colors.error;
  out['--focus-ring'] = cssColor(chromeAt(look.chrome, 'focusRing.color') ?? 'brandText', look);
  return out;
}

/** A word-valued chrome token (marker.type, button.style…), or the fallback. */
export function chromeWord(look: Look, path: string, fallback: string): string {
  const value = chromeAt(look.chrome, path);
  return typeof value === 'string' && /^[A-Za-z]+$/.test(value) ? value : fallback;
}

// MARK: Fonts

/** host.css declares every font of shared/fonts as 'XDeck <family>'. */
function faceFamily(data: SkinData, face: Face, fallback: string): string {
  const family = data.fonts[face.file]?.family;
  return family === undefined || !/^[\w ]+$/.test(family) ? fallback : `'XDeck ${family}', ${fallback}`;
}

function faceWeight(data: SkinData, face: Face, fallback: number): string {
  if (face.axes !== undefined && Number.isFinite(face.axes.wght)) return String(face.axes.wght);
  const weight = Number(data.fonts[face.file]?.weight);
  return Number.isFinite(weight) ? String(weight) : String(fallback);
}

function faceVariation(face: Face): string {
  const axes = face.axes;
  if (axes === undefined) return 'normal';
  const parts = (['SOFT', 'WONK'] as const).flatMap((axis) => {
    const value = axes[axis];
    return typeof value === 'number' && Number.isFinite(value) ? [`'${axis}' ${value}`] : [];
  });
  return parts.length === 0 ? 'normal' : parts.join(', ');
}

const MONO_FALLBACK = 'ui-monospace, monospace';

/**
 * The CSS variables of a typography piece for host.css: each role's family, weight and
 * variation; a role the piece leaves out is the system font.
 */
export function typographyCssVars(data: SkinData, piece: TypographyPiece): Record<string, string> {
  const ui = 'var(--font-ui)';
  const vars: Record<string, string> = {};
  const roles: [TypographyRole, string, number][] = [
    ['display', 'display', 600],
    ['text', 'text', 400],
    ['numeric', 'num', 400],
    ['control', 'control', 600],
  ];
  for (const [role, name, weight] of roles) {
    const face = piece[role];
    const isMono = face !== null && /mono/i.test(data.fonts[face.file]?.family ?? '');
    vars[`--font-${name}`] = face === null ? ui : faceFamily(data, face, isMono ? MONO_FALLBACK : ui);
    vars[`--${name}-weight`] = face === null ? (role === 'text' ? '400' : role === 'display' ? '600' : 'inherit') : faceWeight(data, face, weight);
    vars[`--${name}-variation`] = face === null ? 'normal' : faceVariation(face);
    vars[`--${name}-figures`] = face?.tabular === true || role === 'numeric' ? 'tabular-nums' : 'normal';
  }
  return vars;
}

/** A post font's CSS family list for the app's own previews (the Post Font rows, the skin cards). */
export function postFontCss(data: SkinData, font: PostFont): { family: string; weight: string } {
  if (font.stack === null) return { family: "TwitterChirp, var(--font-ui)", weight: 'inherit' };
  if (font.file === null) return { family: font.stack, weight: 'inherit' };
  const family = data.fonts[font.file]?.family;
  const weight = Number(data.fonts[font.file]?.weight);
  return {
    family: family === undefined ? font.stack : `'XDeck ${family}', ${font.stack}`,
    weight: Number.isFinite(weight) ? String(weight) : 'inherit',
  };
}

// MARK: The Skins sheet

/** The theme cards of Customize: this skin's palettes, the classic themes, then the other skins' palettes. */
export function themeChoices(data: SkinData, skin: Skin, isDarkMode: boolean): XDeckIpc.ThemeCard[] {
  const own = skin.variants.map((variant) => variant.palette).filter((id) => id !== 'x');
  const card = (id: string): XDeckIpc.ThemeCard => {
    const palette = data.palettes[id];
    if (palette !== undefined) return { id, name: palette.name, bg: palette.bg, fg: palette.fg, brand: palette.brand };
    const theme = themeById(isThemeId(id) ? id : 'x');
    const colors = pageColors(theme.id, isDarkMode);
    return { id: theme.id, name: theme.name, bg: colors.bg, fg: colors.fg, brand: theme.brand };
  };
  const others = Object.keys(data.palettes).filter((id) => !own.includes(id));
  return [...own, ...THEMES.map((theme) => theme.id), ...others].map(card);
}

/**
 * A skin card's miniature, in that skin's own look (its stored variant for a locked skin, the
 * variant for 𝕏's mode for the others), never the current one's.
 */
export function skinPreview(data: SkinData, skin: Skin, custom: SkinCustom, isDarkMode: boolean): Record<string, string> {
  const variant = custom[skin.id]?.variant;
  const look = resolveLook(data, skin.id, variant === undefined ? {} : { [skin.id]: { variant } }, isDarkMode);
  const piece = typographyById(data, look.typographyId);
  const display = piece.display;
  const post = postFontCss(data, postFontById(data, look.postFontId));
  // Glasshouse's recipes (gel, orb) show as their main glass color.
  const recipe: Record<string, string> = { gel: 'glass.gel.top', orb: 'glass.orb.top', secondaryGel: 'glass.secondary.bottom' };
  const color = (path: string, fallback: string): string => {
    const raw = chromeAt(look.chrome, path);
    const value = typeof raw === 'string' && Object.hasOwn(recipe, raw) ? recipe[raw] : raw;
    if (isChromeGroup(value) && Array.isArray(value.gradient)) return cssValue('fill', value, look) ?? fallback;
    if (isChromeGroup(value) && Array.isArray(value.cycle)) return cssColor(value.cycle[0], look);
    return typeof value === 'string' ? (resolveColor(value, look) ?? fallback) : fallback;
  };
  const markerType = chromeWord(look, 'marker.type', 'line');
  const aurora = look.glass === null ? undefined : chromeAt(look.glass, 'aurora.css');
  const wall = typeof aurora === 'string' ? aurora : look.colors.bg;
  const barFill = color('titleBar.fill', look.colors.bg);
  const glassBar = chromeAt(look.chrome, 'titleBar.fill') === 'glass';
  return {
    '--pv-bg': look.colors.bg,
    '--pv-fg': look.colors.fg,
    '--pv-text': look.colors.text,
    '--pv-rule': color('titleBar.ruleColor', look.colors.rule),
    '--pv-bar': glassBar ? (look.glass === null ? look.colors.bg2 : (cssValue('stops', chromeAt(look.glass, 'barOpaque') ?? null, look) ?? look.colors.bg2)) : barFill,
    '--pv-bar-fg': color('titleBar.fg', look.colors.text),
    '--pv-wall': wall,
    '--pv-marker':
      markerType === 'invert' || markerType === 'gel' || markerType === 'titleBlock'
        ? color(markerType === 'titleBlock' ? 'marker.titleBlock.fill' : 'marker.barFill', look.colors.brand)
        : markerType === 'doubleRule'
          ? look.colors.fg
          : color('marker.line.color', look.colors.brandText),
    '--pv-marker-fg':
      markerType === 'titleBlock' ? color('marker.titleBlock.fg', look.colors.onBrand) : color('marker.barFg', look.colors.bg),
    '--pv-pill': color('pill.fill', look.colors.brand),
    '--pv-pill-fg': color('pill.fg', look.colors.onBrand),
    '--pv-button': color('button.primary.fill', look.colors.brand),
    '--pv-button-fg': color('button.primary.fg', look.colors.onBrand),
    '--pv-radius': `${Number(chromeAt(look.chrome, 'radius.control') ?? 6)}px`,
    '--pv-radius-pill': `${Number(chromeAt(look.chrome, 'radius.pill') ?? 999)}px`,
    '--pv-radius-card': `${Math.min(10, Number(chromeAt(look.chrome, 'radius.card') ?? 10))}px`,
    '--pv-title-case': chromeWord(look, 'title.case', 'none'),
    '--pv-display': display === null ? 'var(--font-ui)' : faceFamily(data, display, 'var(--font-ui)'),
    '--pv-display-weight': display === null ? '600' : faceWeight(data, display, 600),
    '--pv-display-variation': display === null ? 'normal' : faceVariation(display),
    '--pv-post': post.family,
    '--pv-post-weight': post.weight,
    '--pv-marker-type': markerType,
  };
}
