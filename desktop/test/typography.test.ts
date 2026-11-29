import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Script, createContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { parsePrefs } from '../src/main/prefs';
import { TYPOGRAPHY_ROLES, loadSkinData, typographyCssVars } from '../src/main/skins';
import { createFontLoader, postFontCallScript } from '../src/main/typography';

const root = join(__dirname, '..', '..');
const fontsDirectory = join(root, 'shared', 'fonts');
const applyPostFont = readFileSync(join(root, 'shared', 'scripts', 'applyPostFont.js'), 'utf8');
const hostCss = readFileSync(join(__dirname, '..', 'src', 'renderer', 'host.css'), 'utf8').replaceAll('\r\n', '\n');
const data = loadSkinData(join(root, 'shared', 'skins.json'));
const loadFont = createFontLoader(fontsDirectory);
const call = (id: string, loader = loadFont): string => postFontCallScript(data.postFonts, id, loader);

/** Runs applyPostFont.js and a call in a tiny document; returns the style it writes. */
function runPostFont(script: string): string {
  const style = { id: '', textContent: '' };
  const document = {
    documentElement: { appendChild: () => undefined },
    head: { appendChild: () => undefined },
    getElementById: (key: string) => (style.id === key ? style : null),
    createElement: () => style,
  };
  new Script(applyPostFont + '\n' + script).runInContext(createContext({ window: {}, document }));
  return style.textContent;
}

describe('fonts', () => {
  it('exist in shared/fonts for every file the code and skins.json name', () => {
    const files = [
      ...Object.keys(data.fonts),
      ...data.postFonts.flatMap((font) => [font.file, font.boldFile].filter((file): file is string => typeof file === 'string')),
      ...[...hostCss.matchAll(/url\('fonts\/([^']+)'\)/g)].map((match) => match[1] ?? ''),
    ];
    expect(files.length).toBeGreaterThan(12);
    for (const file of files) expect(existsSync(join(fontsDirectory, file)), file).toBe(true);
    // Every woff2 is listed in skins.json and declared in host.css (copy-assets.mjs ships them all).
    const shipped = readdirSync(fontsDirectory).filter((name) => name.endsWith('.woff2'));
    expect(shipped.toSorted()).toEqual(Object.keys(data.fonts).toSorted());
    for (const file of shipped) expect(hostCss).toContain(`url('fonts/${file}')`);
  });

  it('declare every family the typography pieces and post fonts use', () => {
    const declared = new Set([...hostCss.matchAll(/font-family: '(XDeck [^']+)';/g)].map((match) => match[1]));
    for (const { family } of Object.values(data.fonts)) expect(declared).toContain(`XDeck ${family}`);
    expect(hostCss).toContain("src: url('fonts/IBMPlexMono-Light.woff2') format('woff2');\n  font-weight: 300;");
  });

  it('give each typography role its family and weight', () => {
    const terminal = data.typography.find((piece) => piece.id === 'terminal');
    expect(terminal).toBeDefined();
    if (terminal === undefined) return;
    const vars = typographyCssVars(data, terminal);
    expect(vars['--font-display']).toBe("'XDeck IBM Plex Mono', ui-monospace, monospace");
    expect(vars['--display-weight']).toBe('600');
    expect(vars['--font-control']).toContain('XDeck IBM Plex Mono');
    const system = data.typography.find((piece) => piece.id === 'system');
    if (system === undefined) return;
    const plain = typographyCssVars(data, system);
    for (const role of ['display', 'text', 'num', 'control']) expect(plain[`--font-${role}`]).toBe('var(--font-ui)');
    const soft = data.typography.find((piece) => piece.id === 'softSerif');
    if (soft !== undefined) expect(typographyCssVars(data, soft)['--display-variation']).toBe("'SOFT' 50, 'WONK' 0");
    expect(TYPOGRAPHY_ROLES).toEqual(['display', 'text', 'numeric', 'control']);
  });
});

describe('postFontCallScript', () => {
  it("calls with null for 𝕏's own font, and the stack alone for System", () => {
    expect(call('x')).toBe('window.__xdeckSetPostFont && window.__xdeckSetPostFont(null, null);');
    expect(call('system')).toBe(
      'window.__xdeckSetPostFont && window.__xdeckSetPostFont("-apple-system, system-ui, \'Segoe UI\', Ubuntu, Cantarell, sans-serif", null);',
    );
  });

  it('sends the bundled fonts as data: URLs, read once', () => {
    let reads = 0;
    const counting = createFontLoader(fontsDirectory);
    const loader = (file: string): string | null => {
      reads += 1;
      return counting(file);
    };
    const script = call('literata', loader);
    const base64 = readFileSync(join(fontsDirectory, 'Literata.woff2')).toString('base64');
    expect(script).toContain(`"Georgia, 'Times New Roman', serif", 'data:font/woff2;base64,${base64}');`);
    expect(reads).toBe(1);
    expect(counting('Literata.woff2')).toBe(counting('Literata.woff2'));
  });

  it('passes the bold file and the size adjustment only for a font that has them', () => {
    const script = call('plexMono');
    const light = readFileSync(join(fontsDirectory, 'IBMPlexMono-Light.woff2')).toString('base64');
    const bold = readFileSync(join(fontsDirectory, 'IBMPlexMono-SemiBold.woff2')).toString('base64');
    expect(script).toContain(`'data:font/woff2;base64,${light}', 'data:font/woff2;base64,${bold}', 93);`);
    const style = runPostFont(script);
    expect(style).toContain('font-weight: 100 500; font-style: normal; font-display: swap; size-adjust: 93%;');
    expect(style).toContain('font-weight: 600 900;');
    // Two arguments for the others, as before.
    expect(call('inter')).toMatch(/^window\.__xdeckSetPostFont && window\.__xdeckSetPostFont\("[^"]+", '[^']+'\);$/);
  });

  it('lets only the fixed fonts reach the script', () => {
    expect(call("x'); alert(1); ('")).toBe(call('x'));
    // A data: URL that isn't one (a broken loader) isn't sent; the stack still is.
    const script = call('inter', () => "data:font/woff2;base64,AA'); alert(1); ('");
    expect(script).not.toContain('alert');
    expect(script).toContain(', null);');
    // A missing file gives the stack without the font.
    expect(call('inter', createFontLoader(join(root, 'missing')))).toContain(', null);');
  });

  it('runs with applyPostFont.js and sets the font of the page', () => {
    for (const { id } of data.postFonts) {
      const style = runPostFont(call(id));
      if (id === 'x') expect(style).toBe('');
      else expect(style).toContain('font-family: ');
      if (id === 'inter') expect(style).toContain("'XDeck Post', TwitterChirp");
    }
  });
});

describe('prefs', () => {
  it('read the legacy Typography and Post Font, with the defaults for unknown ids', () => {
    expect(parsePrefs('{"typography": "softSerif", "postFont": "literata"}')).toMatchObject({
      typography: 'softSerif',
      postFont: 'literata',
    });
    expect(parsePrefs('{"typography": "comic", "postFont": "\'); alert(1)"}')).toMatchObject({
      typography: 'system',
      postFont: 'x',
    });
  });
});
