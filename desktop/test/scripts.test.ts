import { join } from 'node:path';
import { Script, createContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import {
  LOGIN_SCRIPTS,
  buildPageScript,
  columnScripts,
  compactScript,
  loadScriptLibrary,
  nightModeScript,
  type ColumnScriptOptions,
} from '../src/main/scripts';

const library = loadScriptLibrary(join(__dirname, '..', '..', 'shared', 'scripts'));

const column: ColumnScriptOptions = {
  type: 'following',
  columnId: 2,
  isXColumn: true,
  showsSideHeader: false,
  hideAds: false,
  themeCall: "window.__xdeckSetTheme && window.__xdeckSetTheme('x', '#d9f46a', '#5a6b00');",
  skinCall: 'window.__xdeckSetSkin && window.__xdeckSetSkin(null, []);',
  postFontCall: 'window.__xdeckSetPostFont && window.__xdeckSetPostFont(null, null);',
  skeletonCall: "window.__xdeckSkeleton && window.__xdeckSkeleton('timeline', '#ffffff', '#0f1419', 0.12);",
};

describe('columnScripts', () => {
  it('matches ContentView.makeColumn on macOS', () => {
    expect(columnScripts(column).map((script) => script.name)).toEqual([
      'skeleton',
      'global',
      'detectMediaOverlay',
      'findThemeColor',
      'findAvatar',
      'hideBottomBar',
      'videoDownload',
      'replyLaterMenu',
      'applyTheme',
      'applySkin',
      'applyPostFont',
      'hideSideHeader',
      'hidePostArea',
      'clickFollowingTab',
    ]);
    expect(
      columnScripts({ ...column, type: 'forYou', showsSideHeader: true, hideAds: true }).map(
        (script) => script.name,
      ),
    ).toEqual(['skeleton', 'global', 'detectMediaOverlay', 'findThemeColor', 'findAvatar', 'hideBottomBar', 'videoDownload', 'replyLaterMenu', 'applyTheme', 'applySkin', 'applyPostFont', 'hideAds', 'clickForYouTab']);
    expect(columnScripts({ ...column, type: 'custom', isXColumn: false }).map((script) => script.name)).toEqual([
      'skeleton',
      'global',
      'detectMediaOverlay',
    ]);
    expect(columnScripts({ ...column, skeletonCall: null })[0]?.name).toBe('global');
  });
});

describe('buildPageScript', () => {
  it('runs the early scripts first and the rest after the page loads', () => {
    const script = buildPageScript(library, columnScripts(column));
    const onLoad = script.indexOf('const __xdeckOnLoad');
    expect(script.indexOf('window.console.error')).toBeLessThan(onLoad);
    expect(script.indexOf('history.pushState')).toBeLessThan(onLoad);
    expect(script.indexOf("role='tab']\", 1")).toBeGreaterThan(onLoad);
    expect(script.indexOf("role='tab']\", 1")).toBeLessThan(script.indexOf("document.readyState === 'loading'"));
    expect(script).toContain('body: "2"');
    expect(script).not.toContain('__COLUMN_ID__');
    // The theme at document start, and right after it, the call that sets it.
    const call = "window.__xdeckSetTheme && window.__xdeckSetTheme('nord', '#ffd400', null);";
    const themed = buildPageScript(library, columnScripts({ ...column, themeCall: call }));
    expect(themed.indexOf('window.__xdeckSetTheme = ')).toBeLessThan(themed.indexOf(call));
    expect(themed.indexOf(call)).toBeLessThan(themed.indexOf('const __xdeckOnLoad'));
    // 𝕏 Default gets the lime, with the darker lime for links on its light page.
    expect(script).toContain("window.__xdeckSetTheme('x', '#d9f46a', '#5a6b00');");
    // The skeleton first of all, with its call right after it.
    expect(script.indexOf('window.__xdeckSkeleton = ')).toBeLessThan(script.indexOf(column.skeletonCall ?? ''));
    expect(script.indexOf(column.skeletonCall ?? '')).toBeLessThan(script.indexOf('window.console.error'));
    // Post Font too, at document start.
    expect(script.indexOf('window.__xdeckSetPostFont = ')).toBeLessThan(script.indexOf(column.postFontCall));
    expect(script.indexOf(column.postFontCall)).toBeLessThan(onLoad);
    // The skin's treatment right after the theme, before Post Font.
    expect(script.indexOf('window.__xdeckSetSkin = ')).toBeGreaterThan(script.indexOf(column.themeCall));
    expect(script.indexOf(column.skinCall)).toBeGreaterThan(script.indexOf('window.__xdeckSetSkin = '));
    expect(script.indexOf(column.skinCall)).toBeLessThan(script.indexOf('window.__xdeckSetPostFont = '));
  });

  it('is valid JavaScript', () => {
    for (const scripts of [columnScripts({ ...column, hideAds: true }), LOGIN_SCRIPTS]) {
      expect(() => new Script(buildPageScript(library, scripts))).not.toThrow();
    }
    expect(() => new Script(library.showAds)).not.toThrow();
  });

  it("waits for the page's <html> element before the theme", () => {
    const observed: unknown[] = [];
    const document = { documentElement: null, readyState: 'loading', addEventListener: () => undefined };
    const context = createContext({
      window: {},
      document,
      MutationObserver: class {
        observe(target: unknown): void {
          observed.push(target);
        }
      },
    });
    const script = buildPageScript(library, [{ name: 'applyTheme', call: "window.__xdeckSetTheme && window.__xdeckSetTheme('nord', null, null);" }]);
    expect(() => {
      new Script(script).runInContext(context);
    }).not.toThrow();
    expect(observed).toEqual([document]);
  });

  it('toggles the side navigation in place', () => {
    const hide = compactScript(library, true);
    expect(hide).toContain("getElementById('xdeck-hide-side-header')");
    expect(hide).toContain(library.hideSideHeader);
    expect(() => new Script(hide)).not.toThrow();
    const show = compactScript(library, false);
    expect(show).toContain("getElementById('xdeck-hide-post-area')?.remove()");
    expect(() => new Script(show)).not.toThrow();
  });

  it('sets the night mode cookie', () => {
    expect(nightModeScript(library, true)).toContain('night_mode=1;');
    expect(nightModeScript(library, false)).toContain('night_mode=0;');
  });
});
