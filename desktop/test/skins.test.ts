import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Script, createContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import {
  chromeCssVars,
  isCustomized,
  loadSkinData,
  lookSkinCallScript,
  lookThemeCallScript,
  migrateSkinPrefs,
  normalizeSkinCustom,
  resolveColor,
  resolveLook,
  skinCallScript,
  skinPreview,
  themeChoices,
  validateSkinData,
  withCustomization,
  withExtra,
  type SkinCustom,
} from '../src/main/skins';
import { LIME, contrastRatio, themeCallScript } from '../src/main/themes';

const root = join(__dirname, '..', '..');
const text = readFileSync(join(root, 'shared', 'skins.json'), 'utf8');
const data = loadSkinData(join(root, 'shared', 'skins.json'));
const applySkin = readFileSync(join(root, 'shared', 'scripts', 'applySkin.js'), 'utf8');
const legacy = { theme: 'x', accentColor: null, typography: 'system', postFont: 'x' };

describe('skins.json', () => {
  it('references only ids that exist', () => {
    expect(data.skins.map((skin) => skin.id)).toEqual([
      'none',
      'broadsheetInk',
      'broadsheetColor',
      'neonDrift',
      'root',
      'monolith',
      'glasshouse',
    ]);
    for (const skin of data.skins) {
      expect(data.typography.map((piece) => piece.id)).toContain(skin.typography);
      expect(data.postFonts.map((font) => font.id)).toContain(skin.postFont);
      for (const extra of skin.extras) expect(Object.keys(data.extras)).toContain(extra.id);
      for (const variant of skin.variants) {
        if (variant.palette !== 'x') expect(Object.keys(data.palettes)).toContain(variant.palette);
        if (variant.page !== null) expect(data.page.treatments).toContain(variant.page);
      }
    }
  });

  it("lists exactly applySkin.js's treatments and flags", () => {
    const block = /const skins = \{([\s\S]*?)\n {4}\};/.exec(applySkin)?.[1] ?? '';
    const keys = [...block.matchAll(/^ {8}(\w+): \{/gm)].map((match) => match[1]);
    expect(keys).toEqual(data.page.treatments);
    for (const flag of data.page.flags) expect(applySkin).toContain(`'${flag}'`);
  });

  it('rejects a file with a broken reference', () => {
    const broken = JSON.parse(text) as { skins: { typography: string }[] };
    const second = broken.skins[1];
    if (second !== undefined) second.typography = 'comic';
    expect(() => validateSkinData(broken)).toThrow(/typography/);
    expect(() => validateSkinData(null)).toThrow();
  });
});

describe('resolveLook', () => {
  it('gives 𝕏 Default its lime and 𝕏 its own look, following Appearance', () => {
    const light = resolveLook(data, 'none', {}, false);
    expect(light).toMatchObject({ themeId: 'x', accent: null, typographyId: 'system', postFontId: 'x', isDark: false });
    expect(light.colors).toMatchObject({ bg: '#ffffff', fg: '#0f1419', brand: LIME, brandText: '#5a6b00' });
    expect(light.modeLock).toBeNull();
    expect(light.page).toEqual({ treatment: null, flags: [] });
    expect(resolveLook(data, 'none', {}, true).colors.bg).toBe('#000000');
    // A classic theme sets 𝕏's mode, as before skins.
    expect(resolveLook(data, 'none', { none: { theme: 'nord' } }, false)).toMatchObject({
      isDark: true,
      modeLock: { isDark: true, label: 'Nord theme' },
    });
    // Unknown skins are 𝕏 Default.
    expect(resolveLook(data, 'comic', {}, false).skin.id).toBe('none');
  });

  it('picks the Day or Night variant from the mode for skins that follow Appearance', () => {
    const day = resolveLook(data, 'broadsheetInk', {}, false);
    expect(day.variant.id).toBe('day');
    expect(day).toMatchObject({ themeId: 'broadsheetInk', typographyId: 'broadsheet', postFontId: 'sourceSerif', modeLock: null });
    expect(day.extras).toEqual({ grain: true, monoMedia: true, linkUnderline: true });
    expect(day.page).toEqual({ treatment: 'broadsheetInk', flags: ['grain', 'monoMedia', 'linkUnderline'] });
    const night = resolveLook(data, 'broadsheetInk', {}, true);
    expect(night.variant.id).toBe('night');
    expect(night.page.flags).toEqual(['night', 'grain', 'monoMedia', 'linkUnderline']);
    // A stored variant is ignored for these.
    expect(resolveLook(data, 'broadsheetInk', { broadsheetInk: { variant: 'night' } }, false).variant.id).toBe('day');
    // A theme chosen in Customize locks the mode.
    expect(resolveLook(data, 'broadsheetInk', { broadsheetInk: { theme: 'nord' } }, false).modeLock).toEqual({
      isDark: true,
      label: 'Nord theme',
    });
  });

  it('keeps the stored variant of a locked skin, else the first, and its overrides', () => {
    const slab = resolveLook(data, 'monolith', {}, false);
    expect(slab.variant.id).toBe('slab');
    expect(slab).toMatchObject({ isDark: true, modeLock: { isDark: true, label: 'Slab variant' } });
    const candy = resolveLook(data, 'monolith', { monolith: { variant: 'candyBlock' } }, true);
    expect(candy).toMatchObject({ themeId: 'candyBlock', typographyId: 'candy', isDark: false });
    expect(candy.variantColors.candy1).toBe('#ffd43b');
    // Variant chrome merges over the skin's and the defaults.
    expect(candy.chrome).toMatchObject({ radius: { control: 8 }, rule: { width: 2, color: 'rule' } });
    expect(resolveLook(data, 'monolith', { monolith: { variant: 'nope' } }, false).variant.id).toBe('slab');
    const acid = resolveLook(data, 'neonDrift', { neonDrift: { variant: 'acid', typography: 'plex', postFont: 'literata' } }, false);
    expect(acid).toMatchObject({ typographyId: 'plex', postFontId: 'literata' });
  });

  it('uses the accent the user set for fills, accent text and accent2', () => {
    const root = resolveLook(data, 'root', { root: { accent: '#ffd400' } }, false);
    expect(root.colors).toMatchObject({ brand: '#ffd400', onBrand: '#0f1419', accent2: '#ffd400', onAccent2: '#050a06' });
    const ink = resolveLook(data, 'broadsheetInk', {}, false);
    expect(ink.colors).toMatchObject({ brand: '#111111', text: '#45423d', rule: '#c9c4b8', accent2: '#111111' });
    // A classic theme under a skin: derived chrome colors.
    const nordRoot = resolveLook(data, 'root', { root: { theme: 'nord' } }, true);
    expect(nordRoot.colors.bg).toBe('#2e3440');
    expect(nordRoot.colors.rule).not.toBe(nordRoot.colors.border);
    // Variant colors stay the variant's own under another theme.
    expect(resolveLook(data, 'monolith', { monolith: { variant: 'beton', theme: 'nord' } }, false).variantColors.signal).toBe('#ff5a1f');
  });
});

describe('migration', () => {
  it('writes an empty 𝕏 Default entry on a fresh install', () => {
    expect(migrateSkinPrefs(data, { skin: 'none', skinCustom: null }, legacy)).toEqual({ skin: 'none', skinCustom: { none: {} } });
  });

  it('moves Nord, an accent, Plex and Literata into 𝕏 Default', () => {
    const migrated = migrateSkinPrefs(
      data,
      { skin: 'root', skinCustom: null },
      { theme: 'nord', accentColor: '#FFD400', typography: 'plex', postFont: 'literata' },
    );
    expect(migrated).toEqual({
      skin: 'none',
      skinCustom: { none: { theme: 'nord', accent: '#ffd400', typography: 'plex', postFont: 'literata' } },
    });
    const look = resolveLook(data, migrated.skin, migrated.skinCustom, false);
    expect(lookThemeCallScript(data, look)).toBe(themeCallScript('nord', '#ffd400', true));
  });

  it('drops garbage, and runs only once', () => {
    expect(
      migrateSkinPrefs(data, { skin: 7, skinCustom: undefined }, { theme: 'comic', accentColor: 'red', typography: 'zz', postFont: "'); x(" }),
    ).toEqual({ skin: 'none', skinCustom: { none: {} } });
    const saved: SkinCustom = { none: {}, root: { variant: 'amber' } };
    expect(migrateSkinPrefs(data, { skin: 'root', skinCustom: saved }, { ...legacy, theme: 'nord' })).toEqual({
      skin: 'root',
      skinCustom: saved,
    });
  });

  it('checks saved customizations', () => {
    const raw = {
      none: { theme: 'nord', accent: '#ABCDEF', typography: 'acid', postFont: 'comic', variant: 'x' },
      root: { variant: 'amber', extras: { scanlines: true, grain: true, bogus: 1 } },
      broadsheetInk: { variant: 'night' },
      comic: { theme: 'nord' },
    };
    expect(normalizeSkinCustom(data, raw)).toEqual({
      none: { theme: 'nord', accent: '#abcdef' },
      root: { variant: 'amber', extras: { scanlines: true } },
      broadsheetInk: {},
    });
    expect(migrateSkinPrefs(data, { skin: 'comic', skinCustom: raw }, legacy).skin).toBe('none');
  });
});

describe('customization', () => {
  it('stores only what differs from the skin default, per skin', () => {
    let custom: SkinCustom = { none: { theme: 'nord' } };
    custom = withCustomization(data, custom, 'root', false, 'variant', 'amber');
    expect(custom).toEqual({ none: { theme: 'nord' }, root: { variant: 'amber' } });
    custom = withCustomization(data, custom, 'root', false, 'theme', 'rootAmber');
    expect(custom.root).toEqual({ variant: 'amber' });
    custom = withCustomization(data, custom, 'root', false, 'postFont', 'inter');
    custom = withCustomization(data, custom, 'root', false, 'variant', 'green');
    expect(custom.root).toEqual({ postFont: 'inter' });
    custom = withExtra(data, custom, 'root', 'scanlines', true);
    expect(custom.root).toEqual({ postFont: 'inter', extras: { scanlines: true } });
    custom = withExtra(data, custom, 'root', 'scanlines', false);
    expect(custom.root).toEqual({ postFont: 'inter' });
    expect(isCustomized(custom, 'root')).toBe(true);
    expect(withCustomization(data, custom, 'root', false, 'postFont', null).root).toEqual({});
    expect(custom.none).toEqual({ theme: 'nord' });
  });
});

describe('page calls', () => {
  it('emit only whitelisted treatments and flags', () => {
    expect(skinCallScript(data, null, ['grain'])).toBe('window.__xdeckSetSkin && window.__xdeckSetSkin(null, []);');
    expect(skinCallScript(data, 'root', ['night', 'scanlines', 'scanlines'])).toBe(
      "window.__xdeckSetSkin && window.__xdeckSetSkin('root', ['night', 'scanlines']);",
    );
    expect(skinCallScript(data, "root'); alert(1); ('", ['night'])).toBe(skinCallScript(data, null, []));
    expect(skinCallScript(data, 'root', ["night'])", 'evil', 'grain'])).toBe(
      "window.__xdeckSetSkin && window.__xdeckSetSkin('root', ['grain']);",
    );
    expect(skinCallScript(data, 'toString', [])).toBe(skinCallScript(data, null, []));
  });

  it("match 1.13.0's theme calls under 𝕏 Default", () => {
    expect(lookThemeCallScript(data, resolveLook(data, 'none', {}, false))).toBe(themeCallScript('x', null, false));
    expect(lookThemeCallScript(data, resolveLook(data, 'none', {}, true))).toBe(themeCallScript('x', null, true));
    expect(lookThemeCallScript(data, resolveLook(data, 'none', { none: { theme: 'sepia', accent: '#f91880' } }, false))).toBe(
      themeCallScript('sepia', '#f91880', false),
    );
    expect(lookThemeCallScript(data, resolveLook(data, 'root', {}, false))).toBe(
      "window.__xdeckSetTheme && window.__xdeckSetTheme('rootGreen', null, null);",
    );
  });

  it('run with applySkin.js for every skin and variant', () => {
    for (const skin of data.skins) {
      for (const variant of skin.variants) {
        const look = resolveLook(data, skin.id, { [skin.id]: { variant: variant.id } }, variant.isDark === true);
        const style = { id: '', textContent: '' };
        // The paper grain is drawn on a canvas.
        const canvas = {
          getContext: () => ({
            createImageData: (width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4) }),
            putImageData: () => undefined,
          }),
          toDataURL: () => 'data:image/png;base64,grain',
        };
        const document = {
          documentElement: { classList: { contains: () => false, toggle: () => undefined }, appendChild: () => undefined },
          head: { appendChild: () => undefined },
          getElementById: (key: string) => (style.id === key ? style : null),
          createElement: (tag: string) => (tag === 'canvas' ? canvas : style),
          addEventListener: () => undefined,
        };
        const context = createContext({
          window: { addEventListener: () => undefined },
          document,
          getComputedStyle: () => ({ getPropertyValue: () => '' }),
        });
        new Script(`${applySkin}\n${lookSkinCallScript(data, look)}`).runInContext(context);
        if (skin.id === 'none') expect(style.textContent).toBe('');
        else expect(style.textContent, `${skin.id}/${variant.id}`).toContain('html.xdeck-skin');
        expect(style.textContent.includes('data:image/png;base64,grain')).toBe(look.page.flags.includes('grain'));
      }
    }
  });
});

describe('chrome', () => {
  it("leaves 𝕏 Default's chrome alone", () => {
    expect(chromeCssVars(data, resolveLook(data, 'none', { none: { theme: 'nord' } }, true))).toEqual({});
  });

  it('turns tokens into CSS variables', () => {
    const vars = chromeCssVars(data, resolveLook(data, 'monolith', { monolith: { variant: 'candyBlock' } }, false));
    expect(vars).toMatchObject({
      '--sk-c-bg': '#f3eeff',
      '--sk-titleBar-fill': 'cycle',
      '--sk-titleBar-fill-2': '#ff8fd8',
      '--sk-radius-control': '8',
      '--sk-pill-shadow': '2px 2px 0px 0px #0d0d0d',
      '--sk-marker-type': 'titleBlock',
      '--text': '#3a3644',
    });
    const sunset = chromeCssVars(data, resolveLook(data, 'neonDrift', {}, false));
    expect(sunset['--sk-marker-line-color']).toBe('linear-gradient(90deg, #ff7d66, #ffc24a)');
    expect(sunset['--sk-toolbar-button-hoverFill']).toBe('#ff7d6624');
    const root = chromeCssVars(data, resolveLook(data, 'root', {}, false));
    expect(root['--sk-marker-prompt-prefix']).toBe('"> "');
    expect(root['--sk-sheet-shadow']).toBe('none');
    const glass = chromeCssVars(data, resolveLook(data, 'glasshouse', {}, true));
    expect(glass['--sk-glass-gel-top']).toBe('#0b6fa0');
    expect(glass['--sk-glass-aurora']).toContain('radial-gradient(');
    expect(glass['--sk-glass-gloss']).toBe('linear-gradient(180deg, #ffffff4d 0%, #ffffff14 46%, #ffffff00 50%, #ffffff0d 100%)');
    expect(glass['--sk-tex-grain']).toBeDefined();
    for (const [name, value] of Object.entries({ ...vars, ...sunset, ...root, ...glass })) {
      expect(name).toMatch(/^--[\w-]+$/);
      expect(value).not.toMatch(/[;{}]/);
    }
  });

  it('draws the grain with the PNG tiles of shared/textures: two layers of prime sizes, light or dark', () => {
    const vars = (skin: string, isDark: boolean): Record<string, string> => chromeCssVars(data, resolveLook(data, skin, {}, isDark));
    const light = 'url("textures/paper-light-a.png"), url("textures/paper-light-b.png")';
    const dark = 'url("textures/paper-dark-a.png"), url("textures/paper-dark-b.png")';
    expect(vars('broadsheetInk', false)['--sk-tex-grain']).toBe(light);
    expect(vars('broadsheetInk', true)['--sk-tex-grain']).toBe(dark);
    expect(vars('broadsheetColor', false)['--sk-tex-grain']).toBe(light);
    expect(vars('broadsheetColor', true)['--sk-tex-grain']).toBe(dark);
    expect(vars('broadsheetInk', false)['--sk-tex-grain-size']).toBe('241px 241px, 389px 389px');
    expect(vars('broadsheetInk', false)['--sk-tex-grain-fixed']).toBe('fixed, fixed');
    for (const name of ['paper-light-a.png', 'paper-light-b.png', 'paper-dark-a.png', 'paper-dark-b.png']) {
      expect(existsSync(join(root, 'shared', 'textures', name))).toBe(true);
    }
    // copy-assets.mjs puts the tiles next to host.html, where the relative url() points.
    expect(readFileSync(join(__dirname, '..', 'scripts', 'copy-assets.mjs'), 'utf8')).toContain("'textures'");
    // skins.css tiles them in window coordinates, at the layers' sizes, with no extra opacity.
    const css = readFileSync(join(__dirname, '..', 'src', 'renderer', 'skins.css'), 'utf8');
    const rule = /\[data-extras~='grain'\] :is\(body,[^{]*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(rule).toContain('background-image: var(--sk-tex-grain)');
    expect(rule).toContain('background-size: var(--sk-tex-grain-size)');
    expect(rule).toContain('background-attachment: fixed');
    expect(rule).not.toContain('opacity');
  });

  it('merges chrome.switch like the other tokens: defaults, skin, variant', () => {
    const vars = (skin: string, custom: SkinCustom = {}, isDark = false): Record<string, string> =>
      chromeCssVars(data, resolveLook(data, skin, custom, isDark));
    // Broadsheet Ink: skin override, square-ish knob, transparent track, 1 px border.
    const ink = vars('broadsheetInk');
    expect(ink['--sk-sw-radius']).toBe('2px');
    expect(ink['--sk-sw-knob-radius']).toBe('2px');
    expect(ink['--sk-sw-track']).toBe('transparent');
    expect(ink['--sk-sw-track-on']).toBe(ink['--sk-c-fg']);
    expect(ink['--sk-sw-knob-on']).toBe(ink['--sk-c-bg']);
    expect(ink['--sk-sw-ring']).toBe(`inset 0 0 0 1px ${ink['--sk-c-fg']}`);
    expect(ink['--sk-sw-gloss']).toBe('none');
    // Broadsheet Color: radius from the defaults (pill), the rest from the skin.
    const color = vars('broadsheetColor');
    expect(color['--sk-sw-radius']).toBe('999px');
    expect(color['--sk-sw-knob-radius']).toBe('50%');
    expect(color['--sk-sw-ring-on']).toBe(`inset 0 0 0 1px ${color['--sk-c-brand']}`);
    // Neon Drift: variant overrides on a skin without one; a horizontal gradient and a glow.
    const sunset = vars('neonDrift', { neonDrift: { variant: 'sunsetStrip' } });
    expect(sunset['--sk-sw-track-on']).toBe('linear-gradient(90deg, #ff7d66, #ffc24a)');
    expect(sunset['--sk-sw-ring']).toBe('none');
    expect(sunset['--sk-sw-ring-on']).toMatch(/^0 0 8px 1px #ff7d66[0-9a-f]{2}$/);
    expect(sunset['--sk-sw-knob-on']).toBe('#ffffff');
    const acid = vars('neonDrift', { neonDrift: { variant: 'acid' } });
    expect(acid['--sk-sw-radius']).toBe('0px');
    expect(acid['--sk-sw-ring-on']).toBe('none');
    // Monolith Slab: hard offset shadow after the border; Increase Contrast keeps only the border.
    const slab = vars('monolith', { monolith: { variant: 'slab' } });
    expect(slab['--sk-sw-ring']).toBe(`inset 0 0 0 2px ${slab['--sk-c-fg']}, 2px 2px 0px 0px ${slab['--sk-c-fg']}`);
    expect(slab['--sk-sw-ring-hc']).toBe(`inset 0 0 0 2px ${slab['--sk-c-fg']}`);
    // Glasshouse: gloss turns the gradient vertical and adds the highlights.
    const glass = vars('glasshouse');
    expect(glass['--sk-sw-track-on']).toBe('linear-gradient(180deg, #56b6ff, #0b63c4)');
    expect(glass['--sk-sw-gloss']).toContain('linear-gradient(');
    expect(glass['--sk-sw-knob-gloss']).toContain('radial-gradient(');
    // The sun and moon read on their track: the knob's color, or fg/bg when the knob's doesn't.
    expect(ink['--sk-sw-icon']).toBe(ink['--sk-c-fg']);
    expect(ink['--sk-sw-icon-on']).toBe(ink['--sk-c-bg']);
    const glassDay = vars('glasshouse', {}, false);
    expect(glassDay['--sk-sw-icon']).toBe(glassDay['--sk-c-fg']);
    expect(glassDay['--sk-sw-icon-on']).toBe('#ffffff');
    // 𝕏 Default keeps 1.13.0's switches: no variables at all.
    expect(vars('none')).toEqual({});
  });

  it('resolves color names, alpha and glass paths', () => {
    const look = resolveLook(data, 'glasshouse', {}, false);
    expect(resolveColor('brand/14', look)).toBe('#0858b024');
    expect(resolveColor('glass.gel.fg', look)).toBe('#ffffff');
    expect(resolveColor('glass', look)).toBeNull();
    expect(resolveColor('#ABCDEF', look)).toBe('#abcdef');
  });

  it('previews each skin in its own look, and orders the theme choices', () => {
    const custom: SkinCustom = { monolith: { variant: 'beton' } };
    const monolith = data.skins.find((skin) => skin.id === 'monolith');
    if (monolith === undefined) throw new Error('monolith');
    expect(skinPreview(data, monolith, custom, true)['--pv-bg']).toBe('#d2d3d2');
    const choices = themeChoices(data, monolith, false).map((card) => card.id);
    expect(choices.slice(0, 4)).toEqual(['slab', 'beton', 'candyBlock', 'x']);
    expect(choices).toHaveLength(28);
  });
});

describe('contrast (§8)', () => {
  it('keeps every text pair of the 13 palettes at 4.5:1 or more', () => {
    for (const [id, p] of Object.entries(data.palettes)) {
      const pairs: [string, string, string][] = [
        ['fg/bg', p.fg, p.bg],
        ['fg2/bg', p.fg2, p.bg],
        ['fg3/bg', p.fg3, p.bg],
        ['fg3/bg2', p.fg3, p.bg2],
        ['fg3/bg3', p.fg3, p.bg3],
        ['brand/bg', p.brand, p.bg],
        ['brand/bg2', p.brand, p.bg2],
        ['onBrand/brand', p.onBrand, p.brand],
        ['onBrand/brandHover', p.onBrand, p.brandHover],
        ['onBrand/brandPressed', p.onBrand, p.brandPressed],
        ['text/bg', p.chrome.text, p.bg],
        ['text/sheet', p.chrome.text, p.chrome.sheet],
        ['error/bg', p.chrome.error, p.bg],
        ['error/sheet', p.chrome.error, p.chrome.sheet],
        ['accent2/bg', p.chrome.accent2, p.bg],
        ['onAccent2/accent2', p.chrome.onAccent2, p.chrome.accent2],
      ];
      for (const [name, a, b] of pairs) expect(contrastRatio(a, b), `${id} ${name}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});
