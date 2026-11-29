// Typography (the app's own fonts) and Post Font (𝕏's pages), in the Themes sheet. The fonts are
// shared/fonts/*.woff2, copied to dist/renderer/fonts by scripts/copy-assets.mjs: host.css declares
// them for the app, and Post Font sends them to the pages as data: URLs (applyPostFont.js).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export type TypographyId = XDeckIpc.TypographyId;
export type PostFontId = XDeckIpc.PostFontId;

/** The routes in the order the sheet shows them. Their fonts are in host.css ([data-typography]). */
export const TYPOGRAPHIES: readonly { id: TypographyId; name: string }[] = [
  { id: 'system', name: 'System' },
  { id: 'technical', name: 'Technical' },
  { id: 'plex', name: 'Plex' },
  { id: 'character', name: 'Character' },
  { id: 'editorial', name: 'Editorial' },
  { id: 'softSerif', name: 'Soft Serif' },
];

export const DEFAULT_TYPOGRAPHY_ID: TypographyId = 'system';

export interface PostFont {
  id: PostFontId;
  name: string;
  /** A CSS font-family list; null is 𝕏's own font. */
  stack: string | null;
  /** The woff2 in shared/fonts the app brings for it; null for fonts the system has. */
  file: string | null;
}

const SANS_FALLBACK = "TwitterChirp, -apple-system, system-ui, 'Segoe UI', sans-serif";
const SERIF_FALLBACK = "Georgia, 'Times New Roman', serif";

export const POST_FONTS: readonly PostFont[] = [
  { id: 'x', name: '𝕏 Default', stack: null, file: null },
  { id: 'system', name: 'System', stack: "-apple-system, system-ui, 'Segoe UI', Ubuntu, Cantarell, sans-serif", file: null },
  { id: 'inter', name: 'Inter', stack: SANS_FALLBACK, file: 'Inter.woff2' },
  { id: 'atkinson', name: 'Atkinson Hyperlegible Next', stack: SANS_FALLBACK, file: 'AtkinsonHyperlegibleNext.woff2' },
  { id: 'plexSans', name: 'IBM Plex Sans', stack: SANS_FALLBACK, file: 'IBMPlexSans.woff2' },
  { id: 'literata', name: 'Literata', stack: SERIF_FALLBACK, file: 'Literata.woff2' },
  { id: 'sourceSerif', name: 'Source Serif 4', stack: SERIF_FALLBACK, file: 'SourceSerif4.woff2' },
];

export const DEFAULT_POST_FONT_ID: PostFontId = 'x';

export function isTypographyId(value: unknown): value is TypographyId {
  return TYPOGRAPHIES.some((typography) => typography.id === value);
}

export function isPostFontId(value: unknown): value is PostFontId {
  return POST_FONTS.some((font) => font.id === value);
}

export function postFontById(id: PostFontId): PostFont {
  return POST_FONTS.find((font) => font.id === id) ?? (POST_FONTS[0] as PostFont);
}

/** Turns a font file of shared/fonts into a data: URL; null when it can't be read. */
export type FontLoader = (file: string) => string | null;

/** Reads each font once, the first time a page needs it, and keeps its data: URL. */
export function createFontLoader(directory: string): FontLoader {
  const cache = new Map<string, string | null>();
  return (file) => {
    const cached = cache.get(file);
    if (cached !== undefined) return cached;
    let url: string | null;
    try {
      url = `data:font/woff2;base64,${readFileSync(join(directory, file)).toString('base64')}`;
    } catch {
      // Without the file, the page gets the fallback fonts of the stack.
      url = null;
    }
    cache.set(file, url);
    return url;
  };
}

const DATA_URL = /^data:font\/woff2;base64,[A-Za-z0-9+/]*={0,2}$/;

/**
 * Runs after applyPostFont.js, at the start of every 𝕏 page and in the open ones when Post Font
 * changes. Only the fixed fonts of POST_FONTS (and their files) can end up in the script.
 */
export function postFontCallScript(id: PostFontId, loadFont: FontLoader): string {
  const font = postFontById(id);
  const src = font.stack !== null && font.file !== null ? loadFont(font.file) : null;
  const args =
    font.stack === null
      ? 'null, null'
      : `${JSON.stringify(font.stack)}, ${src !== null && DATA_URL.test(src) ? `'${src}'` : 'null'}`;
  return `window.__xdeckSetPostFont && window.__xdeckSetPostFont(${args});`;
}
