import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Script } from 'node:vm';
import { describe, expect, it } from 'vitest';
import {
  ACCENTS,
  LIME,
  THEMES,
  X_BLUE,
  accentTextOn,
  contrastRatio,
  effectiveAccent,
  pageAccent,
  pageColors,
  readableText,
  textOnAccent,
  themeCallScript,
  themeCards,
} from '../src/main/themes';
import { loadSkinData } from '../src/main/skins';

const applyTheme = readFileSync(join(__dirname, '..', '..', 'shared', 'scripts', 'applyTheme.js'), 'utf8');

const data = loadSkinData(join(__dirname, '..', '..', 'shared', 'skins.json'));
const KEYS = ['bg', 'bg2', 'bg3', 'fg', 'fg2', 'fg3', 'brand', 'brandHover', 'brandPressed', 'onBrand', 'border'] as const;

/** The palette records applyTheme.js defines, with every color. */
function pageThemes(): Map<string, Record<string, string>> {
  const block = /const themes = \{([\s\S]*?)\n {4}\};/.exec(applyTheme)?.[1] ?? '';
  const themes = new Map<string, Record<string, string>>();
  for (const match of block.matchAll(/(\w+): \{([^}]*)\}/g)) {
    const [, id = '', body = ''] = match;
    const color = (key: string): string => new RegExp(`\\b${key}: '(#[0-9a-f]{6})'`).exec(body)?.[1] ?? '';
    themes.set(id, Object.fromEntries(KEYS.map((key) => [key, color(key)])));
  }
  return themes;
}

describe('themes', () => {
  it('match shared/scripts/applyTheme.js: the 14 classic themes, then the 13 skin palettes', () => {
    const page = pageThemes();
    expect(page.size).toBe(27);
    const native = THEMES.filter((theme) => theme.id !== 'x');
    expect(native).toHaveLength(14);
    const palettes = Object.entries(data.palettes);
    expect(palettes).toHaveLength(13);
    expect([...native.map((theme) => theme.id), ...palettes.map(([id]) => id)]).toEqual([...page.keys()]);
    for (const theme of native) {
      expect({ bg: theme.bg, fg: theme.fg, brand: theme.brand }).toEqual({
        bg: page.get(theme.id)?.bg,
        fg: page.get(theme.id)?.fg,
        brand: page.get(theme.id)?.brand,
      });
    }
    for (const [id, palette] of palettes) {
      expect(Object.fromEntries(KEYS.map((key) => [key, palette[key]])), id).toEqual(page.get(id));
    }
    expect(THEMES[0]).toMatchObject({ id: 'x', name: '𝕏 Default', isDark: null, brand: LIME });
  });

  it('pick dark text on light accents, as applyTheme.js does', () => {
    expect(applyTheme).toContain("return luminance > 0.4 ? '#0f1419' : '#ffffff';");
    expect(ACCENTS.map((accent) => textOnAccent(accent.color))).toEqual([
      '#0f1419',
      '#ffffff',
      '#0f1419',
      '#ffffff',
      '#ffffff',
      '#ffffff',
      '#ffffff',
    ]);
    expect(textOnAccent('#88c0d0')).toBe('#0f1419');
  });

  it('give the app its accent', () => {
    expect(effectiveAccent('x', null)).toBe('#d9f46a');
    expect(effectiveAccent('x', X_BLUE)).toBe('#1d9bf0');
    expect(effectiveAccent('dracula', null)).toBe('#bd93f9');
    expect(effectiveAccent('dracula', '#00ba7c')).toBe('#00ba7c');
  });

  it("preview 𝕏 Default in 𝕏's mode", () => {
    expect(themeCards(true)[0]).toEqual({ id: 'x', name: '𝕏 Default', bg: '#000000', fg: '#e7e9ea', brand: '#d9f46a' });
    expect(themeCards(false)[0]).toMatchObject({ bg: '#ffffff', fg: '#0f1419' });
    expect(themeCards(false)[1]).toMatchObject({ id: 'nord', bg: '#2e3440' });
  });

  it('list Lime first, then 𝕏 Blue', () => {
    expect(ACCENTS.map((accent) => accent.name)).toEqual(['Lime', '𝕏 Blue', 'Yellow', 'Pink', 'Purple', 'Orange', 'Green']);
    expect(ACCENTS[0]?.color).toBe('#d9f46a');
    expect(ACCENTS[1]?.color).toBe('#1d9bf0');
  });

  it("give 𝕏's pages the lime under 𝕏 Default, and other themes their own brand", () => {
    expect(pageAccent('x', null)).toBe(LIME);
    expect(pageAccent('x', '#1D9BF0')).toBe('#1d9bf0');
    expect(pageAccent('nord', null)).toBeNull();
    expect(pageAccent('nord', '#ffd400')).toBe('#ffd400');
    expect(pageColors('x', false)).toEqual({ bg: '#ffffff', fg: '#0f1419' });
    expect(pageColors('x', true)).toEqual({ bg: '#000000', fg: '#e7e9ea' });
    expect(pageColors('sepia', true)).toEqual({ bg: '#f4ecd8', fg: '#3b2f22' });
  });

  it('make light accents readable as text on light pages', () => {
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 5);
    expect(contrastRatio(LIME, '#ffffff')).toBeCloseTo(1.23, 2);
    expect(contrastRatio('#5a6b00', '#ffffff')).toBeCloseTo(5.94, 2);
    expect(readableText(LIME, '#ffffff')).toBe('#5a6b00');
    expect(accentTextOn(LIME, '#ffffff')).toBe('#5a6b00');
    expect(accentTextOn(LIME, '#000000')).toBeNull();
    expect(accentTextOn(X_BLUE, '#ffffff')).toBeNull();
    // Yellow on white: darker, in 5 % steps toward black, until 4.5:1.
    const yellow = accentTextOn('#ffd400', '#ffffff');
    expect(yellow).not.toBeNull();
    expect(contrastRatio(yellow ?? '', '#ffffff')).toBeGreaterThanOrEqual(4.5);
    expect(yellow).toBe('#8c7500');
    expect(accentTextOn('#ffd400', '#000000')).toBeNull();
    // Too dark on a dark background: lighter instead.
    const dark = accentTextOn('#3b2f22', '#000000');
    expect(contrastRatio(dark ?? '', '#000000')).toBeGreaterThanOrEqual(4.5);
  });

  it('build the call that sets the theme', () => {
    expect(themeCallScript('nord', null, true)).toBe(
      "window.__xdeckSetTheme && window.__xdeckSetTheme('nord', null, null);",
    );
    expect(themeCallScript('x', null, false)).toBe(
      "window.__xdeckSetTheme && window.__xdeckSetTheme('x', '#d9f46a', '#5a6b00');",
    );
    // Follows 𝕏's mode: no darker lime on the dark page.
    expect(themeCallScript('x', null, true)).toBe(
      "window.__xdeckSetTheme && window.__xdeckSetTheme('x', '#d9f46a', null);",
    );
    expect(themeCallScript('x', '#FFD400', true)).toBe(
      "window.__xdeckSetTheme && window.__xdeckSetTheme('x', '#ffd400', null);",
    );
    expect(themeCallScript('x', '#FFD400', false)).toContain("('x', '#ffd400', '#");
    expect(themeCallScript('sepia', "'); alert(1); ('", false)).toContain("('sepia', null, null)");
    expect(() => new Script(applyTheme + themeCallScript('sepia', '#f91880', false))).not.toThrow();
  });
});
