import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Script } from 'node:vm';
import { describe, expect, it } from 'vitest';
import {
  ACCENTS,
  THEMES,
  X_BLUE,
  effectiveAccent,
  textOnAccent,
  themeCallScript,
  themeCards,
} from '../src/main/themes';

const applyTheme = readFileSync(join(__dirname, '..', '..', 'shared', 'scripts', 'applyTheme.js'), 'utf8');

/** The themes applyTheme.js defines, with the colors the app shows for them. */
function pageThemes(): Map<string, { bg: string; fg: string; brand: string }> {
  const block = /const themes = \{([\s\S]*?)\n {4}\};/.exec(applyTheme)?.[1] ?? '';
  const themes = new Map<string, { bg: string; fg: string; brand: string }>();
  for (const match of block.matchAll(/(\w+): \{([^}]*)\}/g)) {
    const [, id = '', body = ''] = match;
    const color = (key: string): string => new RegExp(`\\b${key}: '(#[0-9a-f]{6})'`).exec(body)?.[1] ?? '';
    themes.set(id, { bg: color('bg'), fg: color('fg'), brand: color('brand') });
  }
  return themes;
}

describe('themes', () => {
  it('match shared/scripts/applyTheme.js', () => {
    const page = pageThemes();
    expect(page.size).toBe(6);
    const native = THEMES.filter((theme) => theme.id !== 'x');
    expect(native.map((theme) => theme.id)).toEqual([...page.keys()]);
    for (const theme of native) {
      expect({ bg: theme.bg, fg: theme.fg, brand: theme.brand }).toEqual(page.get(theme.id));
    }
    expect(THEMES[0]).toMatchObject({ id: 'x', name: '𝕏 Default', isDark: null, brand: X_BLUE });
  });

  it('pick dark text on light accents, as applyTheme.js does', () => {
    expect(applyTheme).toContain("return luminance > 0.4 ? '#0f1419' : '#ffffff';");
    expect(ACCENTS.map((accent) => textOnAccent(accent.color))).toEqual([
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
    expect(effectiveAccent('x', null)).toBe('#1d9bf0');
    expect(effectiveAccent('dracula', null)).toBe('#bd93f9');
    expect(effectiveAccent('dracula', '#00ba7c')).toBe('#00ba7c');
  });

  it("preview 𝕏 Default in 𝕏's mode", () => {
    expect(themeCards(true)[0]).toEqual({ id: 'x', name: '𝕏 Default', bg: '#000000', fg: '#e7e9ea', brand: '#1d9bf0' });
    expect(themeCards(false)[0]).toMatchObject({ bg: '#ffffff', fg: '#0f1419' });
    expect(themeCards(false)[1]).toMatchObject({ id: 'nord', bg: '#2e3440' });
  });

  it('build the call that sets the theme', () => {
    expect(themeCallScript('nord', null)).toBe("window.__xdeckSetTheme && window.__xdeckSetTheme('nord', null);");
    expect(themeCallScript('x', '#FFD400')).toBe("window.__xdeckSetTheme && window.__xdeckSetTheme('x', '#ffd400');");
    expect(themeCallScript('sepia', "'); alert(1); ('")).toContain("('sepia', null)");
    expect(() => new Script(applyTheme + themeCallScript('sepia', '#f91880'))).not.toThrow();
  });
});
