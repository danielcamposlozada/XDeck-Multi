// Typography (the app's own fonts) and Post Font (𝕏's pages). Both are pieces of a skin, listed
// in shared/skins.json (skins.ts loads it). The fonts are shared/fonts/*.woff2, copied to
// dist/renderer/fonts by scripts/copy-assets.mjs: host.css declares them for the app, and Post
// Font sends them to the pages as data: URLs (applyPostFont.js).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PostFont } from './skins';

/** The Typography ids of 1.13.0, which old preferences can have (the migration reads them). */
export const LEGACY_TYPOGRAPHY_IDS = ['system', 'technical', 'plex', 'character', 'editorial', 'softSerif'] as const;
/** The Post Font ids of 1.13.0. */
export const LEGACY_POST_FONT_IDS = ['x', 'system', 'inter', 'atkinson', 'plexSans', 'literata', 'sourceSerif'] as const;

export const DEFAULT_TYPOGRAPHY_ID = 'system';
export const DEFAULT_POST_FONT_ID = 'x';

export function isLegacyTypographyId(value: unknown): value is string {
  return (LEGACY_TYPOGRAPHY_IDS as readonly unknown[]).includes(value);
}

export function isLegacyPostFontId(value: unknown): value is string {
  return (LEGACY_POST_FONT_IDS as readonly unknown[]).includes(value);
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
const FILE = /^[\w-]+\.woff2$/;

/**
 * Runs after applyPostFont.js, at the start of every 𝕏 page and in the open ones when Post Font
 * changes. Only the fixed fonts of skins.json (and their files) can end up in the script; the bold
 * file and the size adjustment are passed only for a font that has them (IBM Plex Mono).
 */
export function postFontCallScript(fonts: readonly PostFont[], id: string, loadFont: FontLoader): string {
  const font = fonts.find((item) => item.id === id) ?? fonts.find((item) => item.id === 'x');
  const source = (file: string | null | undefined): string => {
    if (file === null || file === undefined || !FILE.test(file)) return 'null';
    const url = loadFont(file);
    return url !== null && DATA_URL.test(url) ? `'${url}'` : 'null';
  };
  let args = 'null, null';
  if (font !== undefined && font.stack !== null && !/[\\\n\r]/.test(font.stack)) {
    args = `${JSON.stringify(font.stack)}, ${source(font.file)}`;
    const size = font.sizeAdjust;
    if (font.boldFile !== undefined || size !== undefined) {
      const adjust = typeof size === 'number' && Number.isFinite(size) && size >= 50 && size <= 150 ? String(size) : 'null';
      args += `, ${source(font.boldFile)}, ${adjust}`;
    }
  }
  return `window.__xdeckSetPostFont && window.__xdeckSetPostFont(${args});`;
}
