import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Script, createContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { parsePrefs } from '../src/main/prefs';
import {
  POST_FONTS,
  TYPOGRAPHIES,
  createFontLoader,
  postFontCallScript,
  type PostFontId,
} from '../src/main/typography';

const root = join(__dirname, '..', '..');
const fontsDirectory = join(root, 'shared', 'fonts');
const applyPostFont = readFileSync(join(root, 'shared', 'scripts', 'applyPostFont.js'), 'utf8');
const hostCss = readFileSync(join(__dirname, '..', 'src', 'renderer', 'host.css'), 'utf8');
const loadFont = createFontLoader(fontsDirectory);

describe('fonts', () => {
  it('exist in shared/fonts for every file the code names', () => {
    const files = [
      ...POST_FONTS.flatMap((font) => (font.file === null ? [] : [font.file])),
      ...[...hostCss.matchAll(/url\('fonts\/([^']+)'\)/g)].map((match) => match[1] ?? ''),
    ];
    expect(files.length).toBeGreaterThan(12);
    for (const file of files) expect(existsSync(join(fontsDirectory, file)), file).toBe(true);
    // copy-assets.mjs copies every .woff2 of shared/fonts next to host.css.
    const shipped = readdirSync(fontsDirectory).filter((name) => name.endsWith('.woff2'));
    for (const file of files) expect(shipped).toContain(file);
  });

  it('declare every family the Typography routes and Post Font rows use', () => {
    const declared = new Set([...hostCss.matchAll(/font-family: '(XDeck [^']+)';/g)].map((match) => match[1]));
    const used = new Set([...hostCss.matchAll(/'(XDeck [^']+)'/g)].map((match) => match[1]));
    expect([...used].filter((family) => !declared.has(family))).toEqual([]);
    for (const { id } of TYPOGRAPHIES) expect(hostCss).toContain(`[data-typography='${id}'] {`);
    for (const { id } of POST_FONTS) expect(hostCss).toContain(`[data-post-font='${id}']`);
  });
});

describe('postFontCallScript', () => {
  it("calls with null for 𝕏's own font, and the stack alone for System", () => {
    expect(postFontCallScript('x', loadFont)).toBe('window.__xdeckSetPostFont && window.__xdeckSetPostFont(null, null);');
    expect(postFontCallScript('system', loadFont)).toBe(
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
    const script = postFontCallScript('literata', loader);
    const base64 = readFileSync(join(fontsDirectory, 'Literata.woff2')).toString('base64');
    expect(script).toContain(`"Georgia, 'Times New Roman', serif", 'data:font/woff2;base64,${base64}'`);
    expect(reads).toBe(1);
    expect(counting('Literata.woff2')).toBe(counting('Literata.woff2'));
  });

  it('lets only the fixed fonts reach the script', () => {
    const evil = "x'); alert(1); ('" as PostFontId;
    expect(postFontCallScript(evil, loadFont)).toBe(postFontCallScript('x', loadFont));
    // A data: URL that isn't one (a broken loader) isn't sent; the stack still is.
    const script = postFontCallScript('inter', () => "data:font/woff2;base64,AA'); alert(1); ('");
    expect(script).not.toContain('alert');
    expect(script).toContain(', null);');
    // A missing file gives the stack without the font.
    expect(postFontCallScript('inter', createFontLoader(join(root, 'missing')))).toContain(', null);');
  });

  it('runs with applyPostFont.js and sets the font of the page', () => {
    for (const { id } of POST_FONTS) {
      const style = { id: '', textContent: '' };
      const document = {
        documentElement: { appendChild: () => undefined },
        head: { appendChild: () => undefined },
        getElementById: (key: string) => (style.id === key ? style : null),
        createElement: () => style,
      };
      const context = createContext({ window: {}, document });
      new Script(applyPostFont + '\n' + postFontCallScript(id, loadFont)).runInContext(context);
      if (id === 'x') expect(style.textContent).toBe('');
      else expect(style.textContent).toContain('font-family: ');
      if (id === 'inter') expect(style.textContent).toContain("'XDeck Post', TwitterChirp");
    }
  });
});

describe('prefs', () => {
  it('read Typography and Post Font, with the defaults for unknown ids', () => {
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
