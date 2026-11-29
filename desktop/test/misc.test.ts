import { describe, expect, it } from 'vitest';
import { decideNavigation, isWebUrl, isXLink } from '../src/main/navigation';
import {
  clampZoom,
  isDarkThemeColor,
  isWindowVisible,
  normalizeThemeColor,
  parsePrefs,
  restoredColumnIndex,
} from '../src/main/prefs';
import { extractVersion, isNewerVersion, isUpdateCheckDue, releaseUrl } from '../src/main/version';

describe('version', () => {
  it('reads MAJOR.MINOR.PATCH tags, and the older MAJOR.MINOR ones', () => {
    expect(extractVersion('https://github.com/a/b/releases/tag/1.0.1')).toBe('1.0.1');
    expect(extractVersion('https://github.com/a/b/releases/tag/1.2')).toBe('1.2');
    expect(extractVersion('https://github.com/a/b/releases')).toBe('0.0');
  });

  it('compares versions numerically', () => {
    expect(isNewerVersion('1.10', '1.9')).toBe(true);
    expect(isNewerVersion('1.0', '1.0')).toBe(false);
    expect(isNewerVersion('0.0', '1.0')).toBe(false);
    expect(isNewerVersion('1.0.1', '1.0.0')).toBe(true);
    expect(isNewerVersion('1.0.0', '1.0.0')).toBe(false);
  });

  it('checks for updates at launch and then once a day', () => {
    const day = 24 * 60 * 60 * 1000;
    expect(isUpdateCheckDue(null, 0)).toBe(true);
    expect(isUpdateCheckDue(1000, 1000 + day - 1)).toBe(false);
    expect(isUpdateCheckDue(1000, 1000 + day)).toBe(true);
  });

  it('links to the release page of a version', () => {
    expect(releaseUrl('1.10.0')).toBe('https://github.com/danielcamposlozada/XDeck-Multi/releases/tag/1.10.0');
  });
});

describe('navigation', () => {
  it('keeps X in the column and sends other sites to the browser', () => {
    expect(decideNavigation('https://x.com/home', 'https://x.com/home')).toBe('allow');
    expect(decideNavigation('https://mobile.twitter.com/a', 'https://x.com/home')).toBe('allow');
    expect(decideNavigation('https://example.com/a', 'https://example.com/')).toBe('allow');
    expect(decideNavigation('https://t.co/abc', 'https://x.com/home')).toBe('external');
    expect(decideNavigation('https://evilx.com/', 'https://x.com/home')).toBe('external');
    expect(decideNavigation('file:///etc/passwd', 'https://x.com/home')).toBe('block');
    expect(decideNavigation('javascript:alert(1)', 'https://x.com/home')).toBe('block');
  });

  it('only opens web links in the browser', () => {
    expect(isWebUrl('https://example.com')).toBe(true);
    expect(isWebUrl('smb://server/share')).toBe(false);
  });

  it('offers to open X links in a column', () => {
    expect(isXLink('https://x.com/noamxdan')).toBe(true);
    expect(isXLink('https://mobile.twitter.com/a/status/1')).toBe(true);
    expect(isXLink('http://x.com/a')).toBe(false);
    expect(isXLink('https://t.co/abc')).toBe(false);
    expect(isXLink('https://evilx.com/')).toBe(false);
    expect(isXLink('')).toBe(false);
  });
});

describe('prefs', () => {
  it('falls back to the defaults', () => {
    const defaults = { pageZoom: 1, isDarkMode: false, appearance: 'system', hideAds: false, showUnreadCounts: true, theme: 'x', accentColor: null, typography: 'system', postFont: 'x', skin: 'none', skinCustom: null };
    expect(parsePrefs(null)).toEqual(defaults);
    expect(parsePrefs('garbage')).toEqual(defaults);
    expect(parsePrefs('{"pageZoom": 9, "isDarkMode": true, "hideAds": "yes", "showUnreadCounts": 0}')).toEqual({
      pageZoom: 2.5,
      isDarkMode: true,
      appearance: 'dark',
      hideAds: false,
      showUnreadCounts: true,
      theme: 'x',
      accentColor: null,
      typography: 'system',
      postFont: 'x',
      skin: 'none',
      skinCustom: null,
    });
    expect(parsePrefs('{"showUnreadCounts": false}').showUnreadCounts).toBe(false);
  });

  it('reads the theme and the accent', () => {
    expect(parsePrefs('{"theme": "nord", "accentColor": "#FFD400"}')).toMatchObject({ theme: 'nord', accentColor: '#ffd400' });
    expect(parsePrefs('{"theme": "solarized", "accentColor": "red"}')).toMatchObject({ theme: 'x', accentColor: null });
    expect(parsePrefs('{"accentColor": "#ffd400\'); alert(1); (\'"}').accentColor).toBeNull();
  });

  it('matches the system on new installs, and keeps the mode of older preferences', () => {
    expect(parsePrefs(null).appearance).toBe('system');
    expect(parsePrefs('{"isDarkMode": true}').appearance).toBe('dark');
    expect(parsePrefs('{"isDarkMode": false}').appearance).toBe('light');
    expect(parsePrefs('{}').appearance).toBe('light');
    expect(parsePrefs('{"isDarkMode": false, "appearance": "system"}').appearance).toBe('system');
    expect(parsePrefs('{"isDarkMode": true, "appearance": "light"}').appearance).toBe('light');
    expect(parsePrefs('{"isDarkMode": true, "appearance": "auto"}').appearance).toBe('dark');
  });

  it('keeps the zoom in steps of 0.1 between 50% and 250%, like the macOS edition', () => {
    expect(clampZoom(1 + 0.1 + 0.1 + 0.1)).toBe(1.3);
    expect(clampZoom(0)).toBe(0.5);
    expect(clampZoom(3)).toBe(2.5);
  });

  it('reads the theme color like the macOS edition', () => {
    expect(normalizeThemeColor('#ffffff')).toBe('#FFFFFF');
    expect(normalizeThemeColor('red; background: url(x)')).toBeNull();
    expect(isDarkThemeColor('#FFFFFF')).toBe(false);
    expect(isDarkThemeColor('#000000')).toBe(true);
    expect(isDarkThemeColor('#15202B')).toBe(true);
  });
});

describe('window and active column', () => {
  const screens = [
    { x: 0, y: 25, width: 1512, height: 920 },
    { x: 1512, y: -200, width: 1920, height: 1080 },
  ];

  it('reads the saved window and active column, and ignores broken ones', () => {
    const text = JSON.stringify({
      window: { x: 10.4, y: 40, width: 900, height: 700, isMaximized: true },
      activeColumnIndex: 3,
    });
    expect(parsePrefs(text)).toEqual({
      pageZoom: 1,
      isDarkMode: false,
      appearance: 'light',
      hideAds: false,
      showUnreadCounts: true,
      theme: 'x',
      accentColor: null,
      typography: 'system',
      postFont: 'x',
      skin: 'none',
      skinCustom: null,
      window: { x: 10, y: 40, width: 900, height: 700, isMaximized: true, isFullScreen: false },
      activeColumnIndex: 3,
    });
    expect(parsePrefs('{"window": {"x": 0, "y": 0, "width": 0, "height": 500}, "activeColumnIndex": -1}')).toEqual({
      pageZoom: 1,
      isDarkMode: false,
      appearance: 'light',
      hideAds: false,
      showUnreadCounts: true,
      theme: 'x',
      accentColor: null,
      typography: 'system',
      postFont: 'x',
      skin: 'none',
      skinCustom: null,
    });
    expect(parsePrefs('{"window": {"x": "0", "y": 0, "width": 800, "height": 500}, "activeColumnIndex": 1.5}')).toEqual({
      pageZoom: 1,
      isDarkMode: false,
      appearance: 'light',
      hideAds: false,
      showUnreadCounts: true,
      theme: 'x',
      accentColor: null,
      typography: 'system',
      postFont: 'x',
      skin: 'none',
      skinCustom: null,
    });
  });

  it('restores a window only if at least 100×100 of it is on a screen', () => {
    expect(isWindowVisible({ x: 100, y: 100, width: 800, height: 600 }, screens)).toBe(true);
    // On the second screen, above the first one's top.
    expect(isWindowVisible({ x: 2000, y: -150, width: 800, height: 600 }, screens)).toBe(true);
    // Mostly off the right edge: 99 px visible.
    expect(isWindowVisible({ x: 3333, y: 100, width: 800, height: 600 }, screens)).toBe(false);
    expect(isWindowVisible({ x: 3332, y: 100, width: 800, height: 600 }, screens)).toBe(true);
    // Only its title strip is on the screen.
    expect(isWindowVisible({ x: 100, y: 900, width: 800, height: 600 }, screens.slice(0, 1))).toBe(false);
    // A screen that's gone.
    expect(isWindowVisible({ x: 4000, y: 100, width: 800, height: 600 }, screens)).toBe(false);
    expect(isWindowVisible({ x: 100, y: 100, width: 800, height: 600 }, [])).toBe(false);
  });

  it('keeps the active column within the columns there are now', () => {
    expect(restoredColumnIndex(2, 5)).toBe(2);
    expect(restoredColumnIndex(7, 5)).toBe(4);
    expect(restoredColumnIndex(undefined, 5)).toBe(0);
    expect(restoredColumnIndex(3, 0)).toBeNull();
  });
});
