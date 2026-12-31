import CryptoKit
import Foundation
import WebKit

/// One persistent, isolated WebKit session per account named in settings.json, so each account
/// keeps its own cookies and login. Columns without an account use the default session, which
/// keeps existing logins working.
enum AccountSessions {
    private static var dataStores: [String: WKWebsiteDataStore] = [:]

    static func dataStore(for accountKey: String) -> WKWebsiteDataStore {
        if accountKey.isEmpty {
            return .default()
        }
        if let dataStore = dataStores[accountKey] {
            return dataStore
        }
        let dataStore: WKWebsiteDataStore
        if #available(macOS 14.0, *) {
            dataStore = WKWebsiteDataStore(forIdentifier: identifier(for: accountKey))
        } else {
            // Persistent per-account sessions need macOS 14. On older systems the session
            // lasts until the app quits.
            dataStore = .nonPersistent()
        }
        dataStores[accountKey] = dataStore
        return dataStore
    }

    /// A stable UUID for an account key, so the same key always reopens the same session.
    private static func identifier(for accountKey: String) -> UUID {
        var bytes = Array(SHA256.hash(data: Data("XDeck.account.\(accountKey)".utf8)).prefix(16))
        bytes[6] = (bytes[6] & 0x0F) | 0x50 // version 5 (name-based)
        bytes[8] = (bytes[8] & 0x3F) | 0x80 // RFC 4122 variant
        return NSUUID(uuidBytes: bytes) as UUID
    }
}

struct WebViewConfigurations {
    enum OnLoadScript {
        case global
        case findUserName
        case findAvatar
        case findThemeColor
        case clickForYouTab
        case hidePostArea
        case clickFollowingTab
        case hideSideHeader
        case hideAds
        case hideBottomBar
        case detectMediaOverlay(columnID: String)
        case videoDownload
        /// Reply Later in the three-dots menu of a post.
        case replyLaterMenu
        case applyTheme
        /// The generated call that picks the theme; goes right after `applyTheme`.
        case setTheme(theme: String, accent: String?, accentText: String?)
        /// The loading skeleton (shared/scripts/skeleton.js) and, right after it, its generated call.
        case skeleton
        case showSkeleton(kind: SkeletonKind, background: String, foreground: String, delay: Double)
        case applySkin
        /// The generated call that picks the skin's page treatment; goes right after `applySkin`.
        case setSkin(treatment: String?, flags: [String])
        case applyPostFont
        /// The generated call that picks the Post Font; goes right after `applyPostFont`.
        case setPostFont(id: String)
        /// Tells the app which link a right click is on, for the "Open Link in…" menu items.
        case contextLink

        var scriptContent: String {
            switch self {
            case .global: return WebViewConfigurations.global
            case .findUserName: return WebViewConfigurations.findUserName
            case .findAvatar: return WebViewConfigurations.findAvatar
            case .findThemeColor: return WebViewConfigurations.findThemeColor
            case .clickForYouTab: return WebViewConfigurations.clickForYouTab
            case .hidePostArea: return WebViewConfigurations.hidePostArea
            case .clickFollowingTab: return WebViewConfigurations.clickFollowingTab
            case .hideSideHeader: return WebViewConfigurations.hideSideHeader
            case .hideAds: return WebViewConfigurations.hideAds
            case .hideBottomBar: return WebViewConfigurations.hideBottomBar
            case .detectMediaOverlay(let columnID): return WebViewConfigurations.detectMediaOverlay(columnID: columnID)
            case .videoDownload: return WebViewConfigurations.videoDownload
            case .replyLaterMenu: return WebViewConfigurations.replyLaterMenu
            case .applyTheme: return WebViewConfigurations.applyTheme
            case .setTheme(let theme, let accent, let accentText):
                return WebViewConfigurations.setThemeScript(theme: theme, accent: accent, accentText: accentText)
            case .skeleton: return WebViewConfigurations.skeleton
            case .showSkeleton(let kind, let background, let foreground, let delay):
                return WebViewConfigurations.showSkeletonScript(
                    kind: kind, background: background, foreground: foreground, delay: delay)
            case .applySkin: return WebViewConfigurations.applySkin
            case .setSkin(let treatment, let flags):
                return WebViewConfigurations.setSkinScript(treatment: treatment, flags: flags)
            case .applyPostFont: return WebViewConfigurations.applyPostFont
            case .setPostFont(let id): return WebViewConfigurations.setPostFontScript(id: id)
            case .contextLink: return WebViewConfigurations.contextLink
            }
        }

        var runAfterLoad: Bool {
            switch self {
            case .findUserName, .findAvatar, .findThemeColor, .clickForYouTab, .clickFollowingTab, .hideSideHeader, .hidePostArea, .hideAds, .hideBottomBar:
                return true
            case .global, .detectMediaOverlay, .videoDownload, .replyLaterMenu, .applyTheme, .setTheme, .applySkin, .setSkin, .applyPostFont, .setPostFont,
                 .contextLink, .skeleton, .showSkeleton:
                return false
            }
        }
    }

    static let handlerName = "handler";
    /// Receives the link and the post under a right click (`contextLink`), each "" when there's none.
    static let contextLinkHandlerName = "contextLink"
    /// Receives whether anything under the pointer can still scroll sideways (`reportHorizontalScroll`).
    static let horizontalScrollHandlerName = "horizontalScroll"

    /// Mac only: Electron gets the link from its own context-menu event. Capturing, so it runs before
    /// 𝕏's own handlers, and before WebKit builds its menu.
    private static let contextLink: String = """
        document.addEventListener('contextmenu', (event) => {
            const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
            const post = (\(Self.findPost))(event.target);
            webkit.messageHandlers.\(Self.contextLinkHandlerName).postMessage({
                link: link ? link.href : '', post: post ? post.url : '', text: post ? post.text : '',
            });
        }, true);
        """

    /// shared/scripts/replyLaterMenu.js.
    private static let replyLaterMenu: String = """
        (() => {
            // Reply Later at the top of a post's three-dots menu. The item is a copy of one of 𝕏's own, so it
            // looks like the rest; 𝕏 drops it with the menu. If 𝕏 changes that menu, nothing is added.
            const findPost = \(Self.findPost);
            const makeItem = (menu, model, post, dots) => {
                const item = model.cloneNode(true);
                for (const part of [item, ...item.querySelectorAll('*')]) {
                    for (const name of ['id', 'data-highlighted', 'aria-disabled', 'data-disabled']) part.removeAttribute(name);
                }
                item.dataset.xdeckReplyLater = '';
                const texts = document.createTreeWalker(item, NodeFilter.SHOW_TEXT);
                let isNamed = false;
                while (texts.nextNode()) {
                    texts.currentNode.data = isNamed ? '' : 'Reply Later';
                    isNamed = true;
                }
                if (!isNamed) return null;
                const icon = item.querySelector('svg');
                if (icon) {
                    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                    const look = {
                        fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round',
                        'stroke-linejoin': 'round', d: 'M12 7v5l3 2M21 12a9 9 0 1 1-4-7.5',
                    };
                    for (const name in look) path.setAttribute(name, look[name]);
                    icon.setAttribute('viewBox', '0 0 24 24');
                    icon.replaceChildren(path);
                }
                const light = (isOn) => {
                    item.style.backgroundColor = isOn ? 'color-mix(in srgb, currentColor 10%, transparent)' : '';
                };
                item.addEventListener('pointerenter', () => light(true));
                item.addEventListener('pointerleave', () => light(false));
                const choose = (event) => {
                    if (!event.isTrusted) return;
                    event.preventDefault();
                    event.stopPropagation();
                    const message = JSON.stringify({ type: "replyLater", body: JSON.stringify(post) });
                    webkit.messageHandlers.\(Self.handlerName).postMessage(message);
                    menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
                    // In case Escape doesn't close it.
                    setTimeout(() => {
                        if (menu.isConnected && dots.getAttribute('aria-expanded') === 'true') dots.click();
                    }, 400);
                };
                item.addEventListener('click', choose);
                item.addEventListener('keydown', (event) => {
                    if (event.key === 'Enter' || event.key === ' ') choose(event);
                });
                return item;
            };
            document.addEventListener('click', (event) => {
                const dots = event.target instanceof Element ? event.target.closest('article button[aria-haspopup="menu"]') : null;
                const article = dots?.closest('article');
                // The three dots come first in a post; Repost and Share open menus too.
                if (!article || article.querySelector('button[aria-haspopup="menu"]') !== dots) return;
                const post = findPost(dots);
                if (!post) return;
                const until = performance.now() + 1500;
                const add = () => {
                    const menu = [...document.querySelectorAll('[role="menu"]')].find(
                        (one) => (dots.id && one.getAttribute('aria-labelledby') === dots.id)
                            || (one.id && dots.getAttribute('aria-controls') === one.id));
                    const first = menu?.querySelector('[role="menuitem"]');
                    if (first && !menu.querySelector('[data-xdeck-reply-later]')) {
                        const item = makeItem(menu, first, post, dots);
                        if (item) first.before(item);
                    }
                    // 𝕏 may draw the menu again while it opens.
                    if (performance.now() < until) requestAnimationFrame(add);
                };
                add();
            }, true);
        })();
        """

    private static let findPost: String = """
        ((element) => {
            // The post under a right click, for Reply Later: its address and what it says. A quoted post
            // has no link of its own, so the one that quotes it counts.
            let post = element?.closest?.('article');
            while (post) {
                const own = (selector) => [...post.querySelectorAll(selector)].filter((item) => item.closest('article') === post);
                const links = own('a[href*="/status/"]');
                const link = links.find((item) => item.querySelector('time')) ?? links[0];
                if (link) {
                    // A post 𝕏 translated has no language on its text: then it's the longest one outside a link.
                    const said = own('div[lang]:not([lang=""])')[0]?.innerText
                        ?? own('[dir="auto"]').filter((item) => !item.closest('a')).map((item) => item.innerText)
                            .reduce((longest, text) => (text.length > longest.length ? text : longest), '');
                    return { url: link.href, text: said };
                }
                post = post.parentElement?.closest('article');
            }
            return null;
        })
        """

    static func makeConfiguration(onLoadScripts: [OnLoadScript], accountKey: String = "") -> WKWebViewConfiguration {
        let script = [
            onLoadScripts.filter({ !$0.runAfterLoad }).map(\.scriptContent).joined(separator: "\n"),
            wrapOnLoad(contents: onLoadScripts.filter({ $0.runAfterLoad }).map(\.scriptContent)),
        ].joined(separator: "\n")
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = AccountSessions.dataStore(for: accountKey)
        let userContentController = WKUserContentController()
        configuration.userContentController = userContentController
        let userScript = WKUserScript(
            source: script,
            injectionTime: .atDocumentStart, forMainFrameOnly: true)
        userContentController.addUserScript(userScript)
        userContentController.addUserScript(WKUserScript(
            source: reportHorizontalScroll, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        return configuration
    }

    /// Mac only (Electron: preload/column.ts). Tells DeckWebView whether anything under the pointer can
    /// scroll further left or right. It's checked when the pointer moves or something scrolls, and
    /// reported only when the answer changes.
    private static let reportHorizontalScroll: String = """
        (() => {
          let path = [];
          let scheduled = false;
          let last = '';
          const report = () => {
            scheduled = false;
            let left = false;
            let right = false;
            for (const element of path) {
              if (!(element instanceof Element)) continue;
              const range = element.scrollWidth - element.clientWidth;
              if (range <= 1) continue;
              const style = getComputedStyle(element);
              const isRoot = element === document.documentElement;
              const scrolls = isRoot ? !['hidden', 'clip'].includes(style.overflowX) : ['auto', 'scroll'].includes(style.overflowX);
              if (!scrolls) continue;
              const start = style.direction === 'rtl' ? -range : 0;
              left = left || element.scrollLeft > start + 1;
              right = right || element.scrollLeft < start + range - 1;
            }
            const state = JSON.stringify({ left, right });
            if (state !== last) {
              last = state;
              webkit.messageHandlers.\(horizontalScrollHandlerName).postMessage({ left, right });
            }
          };
          const schedule = () => {
            if (!scheduled) {
              scheduled = true;
              requestAnimationFrame(report);
            }
          };
          document.addEventListener('mousemove', (event) => {
            path = event.composedPath();
            schedule();
          }, { capture: true, passive: true });
          document.addEventListener('scroll', schedule, { capture: true, passive: true });
          report();
        })();
        """

    private static let global: String = """
        window.onerror = function(msg, url, line, column, error) {
            const message = JSON.stringify({ type: "debug", body: `❌️ ${msg}` });
            webkit.messageHandlers.\(Self.handlerName).postMessage(message);
        };
        window.console.error = function(msg) {
            const message = JSON.stringify({ type: "debug", body: `❌️ ${msg}` });
            webkit.messageHandlers.\(Self.handlerName).postMessage(message);
        };
        window.console.warn = function(msg) {
            const message = JSON.stringify({ type: "debug", body: `⚠️ ${msg}` });
            webkit.messageHandlers.\(Self.handlerName).postMessage(message);
        };
        window.console.info = function(msg) {
            const message = JSON.stringify({ type: "debug", body: `ℹ️ ${msg}` });
            webkit.messageHandlers.\(Self.handlerName).postMessage(message);
        };
        window.console.log = function(msg) {
            const message = JSON.stringify({ type: "debug", body: `ℹ️ ${msg}` });
            webkit.messageHandlers.\(Self.handlerName).postMessage(message);
        };

        \(getElementsByXPath)

        \(waitForElement)
    """

    private static let hidePostArea: String = """
        const style = document.createElement('style');
        style.type = 'text/css';
        style.id = 'xdeck-hide-post-area';
        style.innerHTML = "div:has(> main):has(> :nth-child(4)) > main div:has(> div > div[role='progressbar']) { display: none; }";
        document.querySelector('head').appendChild(style);
    """

    private static let findAvatar: String = """
        (() => {
            // The photo of the account the page is signed in as, for the Replies sheet. 𝕏 names every
            // photo "@name", so the app can tell whose it is and drops any that isn't the user's.
            let tries = 0;
            const look = () => {
                const photo = [...document.querySelectorAll('header img[alt^="@"], nav img[alt^="@"]')]
                    .find((image) => image.src.startsWith('https://pbs.twimg.com/profile_images/'));
                if (photo) {
                    const message = JSON.stringify({ type: "avatar", body: `${photo.alt} ${photo.src}` });
                    webkit.messageHandlers.handler.postMessage(message);
                } else if (++tries < 30) {
                    setTimeout(look, 2000);
                }
            };
            look();
        })();
        """

    static let readComposer: String = """
        (() => {
            // What the Replies sheet shows around 𝕏's reply: whether it's still being written, as whom, and
            // the posts linked on the page, where the new one appears. The texts go back to the draft. It only reads.
            const dialog = document.querySelector('[role="dialog"]');
            const photo = [...(dialog?.querySelectorAll('form img[alt^="@"]') ?? [])].at(-1);
            return JSON.stringify({
                isWriting: Boolean(dialog?.querySelector('textarea, [role="textbox"]')),
                account: photo?.alt ?? '',
                photo: photo?.src ?? '',
                texts: [...(dialog?.querySelectorAll('form textarea') ?? [])].map((field) => field.value),
                posts: [...new Set([...document.querySelectorAll('a[href*="/status/"]')].map((link) => link.href))].slice(0, 300),
            });
        })();
        """

    static let addThreadPost: String = """
        (async (text, hasFiles) => {
            // Adds the next post of a thread to 𝕏's composer, as its + button does, and writes its text there. It
            // never presses Post. False when 𝕏's page isn't as expected.
            const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
            const until = async (seconds, isDone) => {
                const end = Date.now() + seconds * 1000;
                while (!isDone() && Date.now() < end) await wait(100);
                return isDone();
            };
            const fields = () => [...document.querySelectorAll('[role="dialog"] form textarea')];
            const count = fields().length;
            if (count === 0) return false;
            // The files of the post before come first: its form has more than the account's photo by then.
            const form = () => fields().at(-1)?.closest('form');
            if (hasFiles) await until(20, () => form()?.querySelectorAll('img, video').length > 1);
            // The + has no name that's the same in every language: it's the button right before Post.
            const findAdd = () => {
                const buttons = [...(form()?.querySelectorAll('button') ?? [])].filter((button) => button.offsetWidth > 0);
                const post = buttons.findLast((button) => !button.hasAttribute('aria-label') && button.textContent.trim() !== '');
                const add = buttons[buttons.indexOf(post) - 1];
                if (!add?.hasAttribute('aria-label') || add.disabled) return null;
                const gap = post.getBoundingClientRect().left - add.getBoundingClientRect().right;
                return gap >= 0 && gap < 30 ? add : null;
            };
            fields().at(-1).focus();
            if (!(await until(10, () => findAdd() !== null))) return false;
            findAdd().click();
            if (!(await until(5, () => fields().length === count + 1))) return false;
            await wait(300);
            const field = fields().at(-1);
            field.focus();
            if (text === '') return true;
            Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(field, text);
            field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
            await wait(300);
            return fields().at(-1).value.trim() === text.trim();
        })
        """

    private static let findUserName: String = """
        (() => {
            // Paths in 𝕏's side navigation that aren't a profile.
            const reservedPaths = new Set([
                "home", "explore", "search", "notifications", "messages", "settings", "compose",
                "i", "jobs", "communities", "bookmarks", "lists", "login", "logout", "tos", "privacy"
            ]);
            // 𝕏 used to tag the profile link with a test id or an English label. It no longer does,
            // and the label follows the UI language, so fall back to the side navigation link that
            // points at a bare username ("/name").
            const findProfileLink = () => {
                const tagged = document.querySelector("a[data-testid='AppTabBar_Profile_Link'], a[aria-label='Profile']");
                if (tagged) return tagged;
                return [...document.querySelectorAll("nav a[href]")].find((link) => {
                    const match = (link.getAttribute('href') || '').match(/^\\/([A-Za-z0-9_]{1,15})$/);
                    return match && !reservedPaths.has(match[1].toLowerCase());
                });
            };
            const report = (element) => {
                const href = element.getAttribute('href') || element.href || '';
                let userName = null;
                try {
                    const url = new URL(href, window.location.origin);
                    const segments = url.pathname.split('/').filter(Boolean);
                    userName = segments[0] || null;
                } catch (_) {}
                if (userName) {
                    const message = JSON.stringify({ type: "userName", body: userName });
                    webkit.messageHandlers.\(Self.handlerName).postMessage(message);
                }
            };
            const found = findProfileLink();
            if (found) {
                report(found);
                return;
            }
            const observer = new MutationObserver(() => {
                const element = findProfileLink();
                if (element) {
                    observer.disconnect();
                    report(element);
                }
            });
            observer.observe(document.body, { childList: true, subtree: true });
        })();
    """

    private static let findThemeColor: String = """
        waitForElement("meta[name='theme-color']", 0, (meta) => {
            // The theme-color meta tag can be rewritten multiple times while the SPA hydrates
            // (e.g. a default value first, then the value derived from the night_mode cookie),
            // so wait for it to stop changing before reporting it back.
            let debounceTimer = null;
            const reportWhenStable = () => {
                clearTimeout(debounceTimer);
                debounceTimer = setTimeout(() => {
                    const message = JSON.stringify({ type: "themeColor", body: meta.getAttribute('content') });
                    webkit.messageHandlers.\(Self.handlerName).postMessage(message);
                }, 500);
            };
            new MutationObserver(reportWhenStable).observe(meta, { attributes: true, attributeFilter: ['content'] });
            reportWhenStable();
        });
    """

    private static let hideSideHeader: String = """
        const style = document.createElement('style');
        style.type = 'text/css';
        style.id = 'xdeck-hide-side-header';
        // header: the side navigation of 𝕏's wide layout (older markup).
        // div:has(> nav[data-bottom-bar]): what narrow columns pin to the bottom, the navigation bar and
        // the floating Post button above it. Only the account's first column keeps the Post button.
        style.innerHTML = "header, div:has(> nav[data-bottom-bar]) { display: none !important; }";
        document.querySelector('head').appendChild(style);
        """

    /// Ids of the styles that hideSideHeader and hidePostArea add, so they can be taken out again.
    private static let compactStyleIDs = ["xdeck-hide-side-header", "xdeck-hide-post-area"]

    /// Shows or hides 𝕏's side navigation and post area on the page already loaded, without a
    /// reload, for a column whose role changed because the columns moved.
    static func setCompactScript(_ isCompact: Bool) -> String {
        if isCompact {
            return """
                if (!document.getElementById('\(compactStyleIDs[0])')) {
                    (() => { \(hideSideHeader) })();
                    (() => { \(hidePostArea) })();
                }
                """
        }
        return compactStyleIDs.map { "document.getElementById('\($0)')?.remove();" }.joined(separator: "\n")
    }

    // Themes 𝕏's page by overriding its design tokens (the --x-… variables), and keeps its
    // theme-color meta tag on the theme's background. Runs at document start; the generated
    // setThemeScript call right after it picks the theme (shared/scripts/applyTheme.js).
    private static let applyTheme: String = """
        (() => {
            if (window.__xdeckSetTheme) return;
            // Colors for 𝕏's design tokens (the --x-… variables its web app is styled with), by theme. Each
            // theme goes with 𝕏's own dark or light mode (the app switches it), and only overrides the
            // tokens that make up the look; everything else keeps 𝕏's values for that mode.
            const themes = {
                nord: {
                    bg: '#2e3440', bg2: '#3b4252', bg3: '#434c5e', fg: '#eceff4', fg2: '#b4bccb', fg3: '#8a93a6',
                    brand: '#88c0d0', brandHover: '#8fbcbb', brandPressed: '#81a1c1', onBrand: '#2e3440', border: '#4c566a',
                },
                dracula: {
                    bg: '#282a36', bg2: '#343746', bg3: '#44475a', fg: '#f8f8f2', fg2: '#c3c5d6', fg3: '#9095b5',
                    brand: '#bd93f9', brandHover: '#caa6fb', brandPressed: '#a97ff0', onBrand: '#282a36', border: '#44475a',
                },
                solarizedDark: {
                    bg: '#002b36', bg2: '#073642', bg3: '#0a4250', fg: '#eee8d5', fg2: '#a3b1b1', fg3: '#7a8e92',
                    brand: '#268bd2', brandHover: '#3a98da', brandPressed: '#1f76b3', onBrand: '#fdf6e3', border: '#0f4b59',
                },
                solarizedLight: {
                    bg: '#fdf6e3', bg2: '#eee8d5', bg3: '#e4dcc4', fg: '#073642', fg2: '#586e75', fg3: '#7c8b8f',
                    brand: '#1f76b3', brandHover: '#268bd2', brandPressed: '#1a6599', onBrand: '#fdf6e3', border: '#ddd5bd',
                },
                sepia: {
                    bg: '#f4ecd8', bg2: '#ebe1c8', bg3: '#e2d6b8', fg: '#3b2f22', fg2: '#65543f', fg3: '#85735b',
                    brand: '#a0522d', brandHover: '#b5653c', brandPressed: '#8a4424', onBrand: '#fff8ec', border: '#d9cbab',
                },
                highContrast: {
                    bg: '#000000', bg2: '#0d0d0d', bg3: '#1a1a1a', fg: '#ffffff', fg2: '#e6e6e6', fg3: '#c7c7c7',
                    brand: '#ffd400', brandHover: '#ffe042', brandPressed: '#dcab00', onBrand: '#000000', border: '#8c8c8c',
                },
                catppuccinMocha: {
                    bg: '#1e1e2e', bg2: '#313244', bg3: '#45475a', fg: '#cdd6f4', fg2: '#bac2de', fg3: '#9399b2',
                    brand: '#cba6f7', brandHover: '#d5b8f9', brandPressed: '#b48ef0', onBrand: '#1e1e2e', border: '#45475a',
                },
                catppuccinLatte: {
                    bg: '#eff1f5', bg2: '#e6e9ef', bg3: '#dce0e8', fg: '#4c4f69', fg2: '#5c5f77', fg3: '#6c6f85',
                    brand: '#8839ef', brandHover: '#9a55f2', brandPressed: '#7429d6', onBrand: '#ffffff', border: '#ccd0da',
                },
                tokyoNight: {
                    bg: '#1a1b26', bg2: '#24283b', bg3: '#2f3549', fg: '#c0caf5', fg2: '#a9b1d6', fg3: '#7f84a3',
                    brand: '#7aa2f7', brandHover: '#8db0f8', brandPressed: '#6690e8', onBrand: '#1a1b26', border: '#3b4261',
                },
                gruvboxDark: {
                    bg: '#282828', bg2: '#3c3836', bg3: '#504945', fg: '#ebdbb2', fg2: '#d5c4a1', fg3: '#a89984',
                    brand: '#fe8019', brandHover: '#fe9440', brandPressed: '#d65d0e', onBrand: '#282828', border: '#504945',
                },
                gruvboxLight: {
                    bg: '#fbf1c7', bg2: '#f2e5bc', bg3: '#ebdbb2', fg: '#3c3836', fg2: '#504945', fg3: '#7c6f64',
                    brand: '#af3a03', brandHover: '#c24a0f', brandPressed: '#8f3002', onBrand: '#fbf1c7', border: '#d5c4a1',
                },
                rosePine: {
                    bg: '#191724', bg2: '#1f1d2e', bg3: '#26233a', fg: '#e0def4', fg2: '#bfbbd9', fg3: '#908caa',
                    brand: '#ebbcba', brandHover: '#f0cbc9', brandPressed: '#d9a3a1', onBrand: '#191724', border: '#403d52',
                },
                oneDark: {
                    bg: '#282c34', bg2: '#2f343e', bg3: '#3a3f4b', fg: '#dcdfe4', fg2: '#abb2bf', fg3: '#8b919c',
                    brand: '#61afef', brandHover: '#7bbdf2', brandPressed: '#4d9de0', onBrand: '#282c34', border: '#3e4451',
                },
                everforest: {
                    bg: '#2d353b', bg2: '#343f44', bg3: '#3d484d', fg: '#d3c6aa', fg2: '#b9b096', fg3: '#939f91',
                    brand: '#a7c080', brandHover: '#b5cb93', brandPressed: '#93ab6d', onBrand: '#2d353b', border: '#475258',
                },
                // The palettes of the skins' variants (shared/skins.json has the same colors).
                broadsheetInk: {
                    bg: '#f5f3ee', bg2: '#eae7e0', bg3: '#dedad1', fg: '#111111', fg2: '#45423d', fg3: '#5f5b54',
                    brand: '#111111', brandHover: '#2b2b2b', brandPressed: '#000000', onBrand: '#f5f3ee', border: '#c9c4b8',
                },
                broadsheetInkNight: {
                    bg: '#0f0f0e', bg2: '#1a1a18', bg3: '#262624', fg: '#f2efe8', fg2: '#bdb9b0', fg3: '#96928a',
                    brand: '#f2efe8', brandHover: '#ffffff', brandPressed: '#d6d2c9', onBrand: '#0f0f0e', border: '#3b3b37',
                },
                broadsheetColor: {
                    bg: '#faf5ea', bg2: '#f1e9d8', bg3: '#e6dcc6', fg: '#1a2433', fg2: '#465264', fg3: '#545e6e',
                    brand: '#a8201a', brandHover: '#bf2a22', brandPressed: '#8c1812', onBrand: '#fff8ee', border: '#d8ccb2',
                },
                broadsheetColorNight: {
                    bg: '#17130f', bg2: '#221c16', bg3: '#2e261e', fg: '#f1e8d8', fg2: '#c2b6a2', fg3: '#998d7a',
                    brand: '#ff8f7a', brandHover: '#ffa391', brandPressed: '#e87a66', onBrand: '#17130f', border: '#43382b',
                },
                sunsetStrip: {
                    bg: '#190d1f', bg2: '#24132c', bg3: '#311b3b', fg: '#fff0ea', fg2: '#d3b6c6', fg3: '#a98a9f',
                    brand: '#ff7d66', brandHover: '#ff957f', brandPressed: '#ea6a54', onBrand: '#2a0a0a', border: '#4d2c59',
                },
                acid: {
                    bg: '#0b0d10', bg2: '#14171c', bg3: '#1e232a', fg: '#f1f4f6', fg2: '#b3bcc6', fg3: '#8a94a0',
                    brand: '#c8ff3e', brandHover: '#d6ff6e', brandPressed: '#aee02a', onBrand: '#111a00', border: '#2f363f',
                },
                rootGreen: {
                    bg: '#050a06', bg2: '#0b150d', bg3: '#122216', fg: '#b9f5c5', fg2: '#7fd494', fg3: '#58a86c',
                    brand: '#39ff6a', brandHover: '#6bff8f', brandPressed: '#22d94f', onBrand: '#031006', border: '#1f4a2a',
                },
                rootAmber: {
                    bg: '#0a0700', bg2: '#151004', bg3: '#231a08', fg: '#ffdf9e', fg2: '#dba94a', fg3: '#b08535',
                    brand: '#ffb000', brandHover: '#ffc23d', brandPressed: '#db9700', onBrand: '#140d00', border: '#4d3a10',
                },
                slab: {
                    bg: '#050505', bg2: '#111111', bg3: '#1f1f1f', fg: '#ffffff', fg2: '#c9c9c9', fg3: '#999999',
                    brand: '#ff5630', brandHover: '#ff7757', brandPressed: '#e8431f', onBrand: '#0a0a0a', border: '#3d3d3d',
                },
                beton: {
                    bg: '#d2d3d2', bg2: '#c2c4c3', bg3: '#b1b3b2', fg: '#0b0b0b', fg2: '#2e3030', fg3: '#3f4242',
                    brand: '#8f2b00', brandHover: '#a63300', brandPressed: '#752300', onBrand: '#ffffff', border: '#8e9190',
                },
                candyBlock: {
                    bg: '#f3eeff', bg2: '#e6defc', bg3: '#d8cdf7', fg: '#0d0d0d', fg2: '#3a3644', fg3: '#524d5e',
                    brand: '#5a23e0', brandHover: '#6b38e8', brandPressed: '#4a1bc0', onBrand: '#ffffff', border: '#0d0d0d',
                },
                glasshouse: {
                    bg: '#eef7ff', bg2: '#dcedfb', bg3: '#c6e0f6', fg: '#0a2540', fg2: '#33506b', fg3: '#3f5871',
                    brand: '#0858b0', brandHover: '#0a66c8', brandPressed: '#064a94', onBrand: '#ffffff', border: '#a7c9e8',
                },
                glasshouseNight: {
                    bg: '#071626', bg2: '#0e2540', bg3: '#173657', fg: '#eaf6ff', fg2: '#a9c6e0', fg3: '#8fb0d0',
                    brand: '#5cc8ff', brandHover: '#80d5ff', brandPressed: '#3fb3ee', onBrand: '#04213a', border: '#24486f',
                },
            };

            // Text on an accent color: dark on light accents (yellow), white on the others.
            const textOn = (hex) => {
                const channel = (start) => parseInt(hex.slice(start, start + 2), 16) / 255;
                const lighten = (value) => (value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4));
                const luminance = 0.2126 * lighten(channel(1)) + 0.7152 * lighten(channel(3)) + 0.0722 * lighten(channel(5));
                return luminance > 0.4 ? '#0f1419' : '#ffffff';
            };

            const brandTokens = (brand, hover, pressed, onBrand) => ({
                '--x-fg-brand': brand,
                '--x-btn-brand': brand,
                '--x-btn-brand-hover': hover,
                '--x-btn-brand-pressed': pressed,
                '--x-blue-500': brand,
                '--x-fg-on-brand': onBrand,
            });

            const themeTokens = (theme) => Object.assign({
                '--x-bg-primary': theme.bg,
                '--x-bg-secondary': theme.bg2,
                '--x-bg-tertiary': theme.bg3,
                '--x-bg-modal': theme.bg2,
                '--x-bg-sheets': theme.bg2,
                '--x-bg-inputs': theme.bg3,
                '--x-fg-primary': theme.fg,
                '--x-fg-secondary': theme.fg2,
                '--x-fg-tertiary': theme.fg3,
                '--x-fg-inverted': theme.bg,
                '--x-fg-on-color': theme.onBrand,
                '--x-btn-primary': theme.fg,
                '--x-btn-primary-hover': 'color-mix(in srgb, ' + theme.fg + ' 85%, ' + theme.bg + ')',
                '--x-btn-primary-pressed': 'color-mix(in srgb, ' + theme.fg + ' 75%, ' + theme.bg + ')',
                '--x-btn-secondary': theme.bg3,
                '--x-border-normal': theme.border,
                '--x-border-divider': theme.border,
                '--x-border-hover': 'color-mix(in srgb, ' + theme.border + ' 80%, ' + theme.fg + ')',
                '--x-border-active': 'color-mix(in srgb, ' + theme.border + ' 65%, ' + theme.fg + ')',
                '--x-hover-subtle': 'color-mix(in srgb, ' + theme.fg + ' 8%, transparent)',
                '--x-hover-faint': 'color-mix(in srgb, ' + theme.fg + ' 4%, transparent)',
            }, brandTokens(theme.brand, theme.brandHover, theme.brandPressed, theme.onBrand));

            let pinnedColor = null;
            // What 𝕏 itself last put in the tag, to give it back when the theme is turned off.
            let pageColor = null;
            const pinnedColors = new Set();
            // 𝕏 rewrites its theme-color meta tag; while a theme is on it keeps the theme's background, which
            // is also what tells the app to color its own title bars and toolbar.
            // Only 𝕏's newer web app has the tokens (its older one would end up half themed), so the page
            // background and the app's bars only change once they're there. --x-blue-000 isn't overridden.
            const hasTokens = () => document.documentElement !== null
                && getComputedStyle(document.documentElement).getPropertyValue('--x-blue-000').trim() !== '';
            const pinThemeColor = () => {
                if (!document.documentElement) return;
                const themed = pinnedColor !== null && hasTokens();
                if (document.documentElement.classList.contains('xdeck-themed') !== themed) {
                    document.documentElement.classList.toggle('xdeck-themed', themed);
                }
                const meta = document.querySelector("meta[name='theme-color']");
                if (!meta) return;
                const content = meta.getAttribute('content');
                if (!pinnedColors.has(content)) pageColor = content;
                if (themed && content !== pinnedColor) meta.setAttribute('content', pinnedColor);
            };
            // The document itself, since this can run before its root element exists.
            new MutationObserver(pinThemeColor).observe(document, {
                subtree: true, childList: true, attributes: true, attributeFilter: ['content'],
            });
            // The stylesheet with the tokens loads after this script runs.
            window.addEventListener('load', pinThemeColor);

            // name: a key of `themes`, or anything else for 𝕏's own look. accent: '#rrggbb' or null for the
            // theme's own. accentText: '#rrggbb' for links and accent-colored text when the accent itself is
            // too light to read on the page (the lime on a light page), or null to use the accent.
            window.__xdeckSetTheme = (name, accent, accentText) => {
                const theme = themes[name] || null;
                let tokens = theme ? themeTokens(theme) : {};
                if (accent) {
                    const on = textOn(accent);
                    Object.assign(tokens, brandTokens(
                        accent,
                        'color-mix(in srgb, ' + accent + ' 88%, ' + on + ')',
                        'color-mix(in srgb, ' + accent + ' 76%, ' + on + ')',
                        on
                    ));
                    if (accentText) {
                        tokens['--x-fg-brand'] = accentText;
                        tokens['--x-blue-500'] = accentText;
                    }
                }
                const declarations = Object.keys(tokens).map((key) => key + ': ' + tokens[key] + ' !important;').join(' ');
                let style = document.getElementById('xdeck-theme');
                if (!style && !document.documentElement) {
                    // Too early for any element: try again once the root exists.
                    new MutationObserver((records, observer) => {
                        if (!document.documentElement) return;
                        observer.disconnect();
                        window.__xdeckSetTheme(name, accent, accentText);
                    }).observe(document, { childList: true });
                    return;
                }
                if (!style) {
                    style = document.createElement('style');
                    style.id = 'xdeck-theme';
                    (document.head || document.documentElement).appendChild(style);
                }
                // 𝕏 forces its other mode on some parts of a page (the full-screen video viewer is always dark):
                // those keep 𝕏's own colors, so their text stays readable over the media. A theme's mode comes
                // from its background; with only an accent, accentText means the page is light.
                const pageMode = theme ? (textOn(theme.bg) === '#ffffff' ? 'dark' : 'light') : (accentText ? 'light' : null);
                const scopes = pageMode ? 'html [data-theme="' + pageMode + '"]' : 'html [data-theme]';
                style.textContent = declarations === ''
                    ? ''
                    : 'html:root, html:root[data-theme], ' + scopes + ' { ' + declarations + ' }'
                        + (theme ? ' html.xdeck-themed, html.xdeck-themed body { background-color: ' + theme.bg + ' !important; }' : '');
                const wasPinned = pinnedColor;
                pinnedColor = theme ? theme.bg : null;
                if (pinnedColor) pinnedColors.add(pinnedColor);
                const meta = document.querySelector("meta[name='theme-color']");
                if (meta && wasPinned && !pinnedColor && pageColor) meta.setAttribute('content', pageColor);
                pinThemeColor();
            };
        })();
        """

    /// Picks the theme (and accent) on the page: at document start on every load, and on the page
    /// already open when they change. Only a known theme id and '#rrggbb' colors reach the page
    /// (anything else is 𝕏's own look, or null).
    static func setThemeScript(theme: String, accent: String?, accentText: String?) -> String {
        let themeArgument = DeckTheme.all.contains { $0.id == theme } ? theme : DeckTheme.x.id
        let accentArgument = colorArgument(accent)
        let accentTextArgument = accent == nil ? "null" : colorArgument(accentText)
        return "window.__xdeckSetTheme && window.__xdeckSetTheme('\(themeArgument)', \(accentArgument), "
            + "\(accentTextArgument));"
    }

    /// '#rrggbb' as a quoted JavaScript string, or null for anything else.
    private static func colorArgument(_ hex: String?) -> String {
        guard let hex = hex?.lowercased(), isHexColor(hex) else { return "null" }
        return "'\(hex)'"
    }

    static func isHexColor(_ hex: String) -> Bool {
        hex.count == 7 && hex.hasPrefix("#") && hex.dropFirst().allSatisfy(\.isHexDigit)
    }

    /// What a column's skeleton outlines (shared/scripts/skeleton.js).
    enum SkeletonKind: String {
        case timeline, notifications, search, explore, profile, page
    }

    // Covers a column's page while it loads with the outline of its content, in the page's colors,
    // and fades away once 𝕏 draws its first item. Runs at document start; the generated
    // showSkeletonScript call right after it mounts it (shared/scripts/skeleton.js).
    private static let skeleton: String = """
        (() => {
            if (window.__xdeckSkeleton) return;
            // While a column's page loads, covers it with the outline of what's coming (posts, notifications,
            // trends…) in the page's colors, then fades it away once 𝕏 has drawn its first item (or after
            // 10 s, so a column never stays covered). kind: 'timeline', 'notifications', 'search', 'explore',
            // 'profile' or 'page'. bg, fg: '#rrggbb'. delay: seconds the shimmer waits, so columns ripple.
            window.__xdeckSkeleton = (kind, bg, fg, delay) => {
                const shownAt = Date.now();
                const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                const block = 'color-mix(in srgb, ' + fg + ' 9%, ' + bg + ')';
                const shine = 'color-mix(in srgb, ' + fg + ' 15%, ' + bg + ')';
                const css = '#xdeck-skeleton { position: fixed; inset: 0; z-index: 2147483647; background: ' + bg + ';'
                    + ' overflow: hidden; transition: opacity 200ms ease-out; }'
                    + ' #xdeck-skeleton.xdeck-gone { opacity: 0; }'
                    + ' #xdeck-skeleton .s { background: ' + block + '; border-radius: 6px; position: relative; overflow: hidden; }'
                    + (reduced ? '' : ' #xdeck-skeleton .s::after { content: ""; position: absolute; inset: 0; transform: translateX(-100%);'
                        + ' background: linear-gradient(90deg, transparent, ' + shine + ', transparent);'
                        + ' animation: xdeck-shimmer 1.4s ease-in-out ' + (Number(delay) || 0) + 's infinite; }'
                        + ' @keyframes xdeck-shimmer { to { transform: translateX(100%); } }')
                    + ' #xdeck-skeleton .row { display: grid; grid-template-columns: 40px 1fr; gap: 12px; padding: 12px 16px;'
                    + ' border-bottom: 1px solid ' + block + '; }'
                    + ' #xdeck-skeleton .lines { display: grid; gap: 9px; padding-top: 3px; }'
                    + ' #xdeck-skeleton .av { width: 40px; height: 40px; border-radius: 50%; }'
                    + ' #xdeck-skeleton .l { height: 10px; }'
                    + ' #xdeck-skeleton .media { aspect-ratio: 16 / 9; border-radius: 16px; margin-top: 3px; }'
                    + ' #xdeck-skeleton .acts { display: flex; justify-content: space-between; max-width: 85%; margin-top: 3px; }'
                    + ' #xdeck-skeleton .acts .s { width: 28px; height: 8px; }'
                    + ' #xdeck-skeleton .tabs { display: flex; gap: 28px; padding: 16px; border-bottom: 1px solid ' + block + '; }'
                    + ' #xdeck-skeleton .tabs .s { width: 72px; height: 10px; }'
                    + ' #xdeck-skeleton .box { height: 40px; border-radius: 999px; margin: 8px 16px; }'
                    + ' #xdeck-skeleton .ic { width: 26px; height: 26px; justify-self: end; }'
                    + ' #xdeck-skeleton .avs { display: flex; gap: 5px; }'
                    + ' #xdeck-skeleton .avs .s { width: 30px; height: 30px; border-radius: 50%; }'
                    + ' #xdeck-skeleton .banner { aspect-ratio: 3 / 1; border-radius: 0; }'
                    + ' #xdeck-skeleton .pav { width: 84px; height: 84px; border-radius: 50%; margin: -42px 16px 0;'
                    + ' outline: 4px solid ' + bg + '; }'
                    + ' #xdeck-skeleton .pad { padding: 12px 16px; display: grid; gap: 10px; }';

                const s = (cls, width) => '<div class="s ' + cls + '"' + (width ? ' style="width:' + width + '"' : '') + '></div>';
                const acts = '<div class="acts">' + s('') + s('') + s('') + s('') + '</div>';
                const post = (widths, media) => '<div class="row">' + s('av') + '<div class="lines">'
                    + widths.map((width) => s('l', width)).join('') + (media ? s('media') : '') + acts + '</div></div>';
                const notification = (avatars, widths) => '<div class="row">' + s('ic') + '<div class="lines"><div class="avs">'
                    + new Array(avatars).fill(s('')).join('') + '</div>' + widths.map((width) => s('l', width)).join('') + '</div></div>';
                const trend = (widths) => '<div class="pad">' + widths.map((width) => s('l', width)).join('') + '</div>';
                const tabs = (count) => '<div class="tabs">' + new Array(count).fill(s('')).join('') + '</div>';
                const posts = post(['55%', '95%', '80%'], true) + post(['45%', '90%', '60%'], false)
                    + post(['50%', '85%', '92%', '40%'], false) + post(['40%', '70%'], true);
                const layouts = {
                    timeline: tabs(2) + posts,
                    notifications: tabs(3) + notification(3, ['85%', '50%']) + notification(1, ['75%'])
                        + post(['50%', '92%', '70%'], false) + notification(2, ['80%']) + notification(1, ['65%', '40%']),
                    search: s('box') + tabs(4) + posts,
                    explore: s('box') + tabs(4) + trend(['30%', '55%', '25%']) + trend(['35%', '45%', '20%'])
                        + trend(['25%', '60%', '30%']) + trend(['30%', '50%', '25%']) + trend(['35%', '40%', '20%']),
                    profile: s('banner') + s('pav') + '<div class="pad">' + s('l', '45%') + s('l', '30%') + s('l', '85%')
                        + s('l', '60%') + '</div>' + tabs(4) + post(['50%', '90%', '70%'], false) + post(['45%', '80%'], true),
                    page: '<div class="pad">' + s('l', '40%') + s('l', '95%') + s('l', '90%') + s('l', '70%') + '</div>'
                        + '<div class="pad">' + s('media') + s('l', '85%') + s('l', '60%') + '</div>',
                };

                let overlay = null;
                let finished = false;
                const mount = () => {
                    if (finished || overlay || !document.documentElement) return;
                    const style = document.createElement('style');
                    style.id = 'xdeck-skeleton-style';
                    style.textContent = css;
                    overlay = document.createElement('div');
                    overlay.id = 'xdeck-skeleton';
                    overlay.setAttribute('aria-hidden', 'true');
                    overlay.innerHTML = layouts[kind] || layouts.page;
                    document.documentElement.appendChild(style);
                    document.documentElement.appendChild(overlay);
                };
                const remove = () => {
                    const style = document.getElementById('xdeck-skeleton-style');
                    if (overlay) overlay.remove();
                    if (style) style.remove();
                };
                const finish = () => {
                    if (finished) return;
                    finished = true;
                    observer.disconnect();
                    if (!overlay) return;
                    // At least 300 ms on screen, so a fast load doesn't flash it.
                    setTimeout(() => {
                        if (reduced) return remove();
                        overlay.classList.add('xdeck-gone');
                        setTimeout(remove, 220);
                    }, Math.max(0, 300 - (Date.now() - shownAt)));
                };

                // Ready: 𝕏 drew its first list item, trend or form, or (outside 𝕏) the page loaded.
                const isX = /(^|\\.)(x|twitter)\\.com$/.test(location.hostname);
                const readySelector = '[data-testid="primaryColumn"] [data-testid="cellInnerDiv"], [data-testid="trend"],'
                    + ' [data-testid="primaryColumn"] article, main article, input[name="text"], input[autocomplete="username"]';
                const check = () => {
                    mount();
                    if (isX ? document.querySelector(readySelector) : document.readyState === 'complete') finish();
                };
                const observer = new MutationObserver(check);
                observer.observe(document, { childList: true, subtree: true });
                window.addEventListener('load', check);
                setTimeout(finish, 10000);
                check();
            };
        })();
        """

    /// Mounts the skeleton at document start. Colors that aren't '#rrggbb' fall back to 𝕏's dark
    /// page; the delay (the shimmer's ripple across columns) stays between 0 and 1 second.
    static func showSkeletonScript(kind: SkeletonKind, background: String, foreground: String, delay: Double) -> String {
        let background = isHexColor(background.lowercased()) ? background.lowercased() : "#000000"
        let foreground = isHexColor(foreground.lowercased()) ? foreground.lowercased() : "#e7e9ea"
        let delay = delay.isFinite ? min(max(delay, 0), 1) : 0
        let delayArgument = String(format: "%.2f", delay)
        return "window.__xdeckSkeleton && window.__xdeckSkeleton('\(kind.rawValue)', '\(background)', "
            + "'\(foreground)', \(delayArgument));"
    }

    // Sets the font of 𝕏's pages (Post Font). Runs at document start; the generated
    // setPostFontScript call right after it picks the font (shared/scripts/applyPostFont.js).
    private static let applyPostFont: String = """
        (() => {
            if (window.__xdeckSetPostFont) return;
            // Sets the font of 𝕏's pages (Post Font). stack: a CSS font-family list, or null for 𝕏's own
            // font. src: a data: URL with the woff2 of a font the app brings (it goes first in the list as
            // 'XDeck Post'), or null for one the system has. 𝕏's policy allows fonts from data: URLs.
            // boldSrc (optional): a second data: URL for a family that comes as static files; src then covers
            // weights 100 to 500 and boldSrc 600 to 900. sizeAdjust (optional): a percentage (50 to 150) the
            // lighter face is drawn at, without changing 𝕏's font sizes or line heights.
            // SVG text (𝕏's icons) keeps its own font.
            window.__xdeckSetPostFont = (stack, src, boldSrc, sizeAdjust) => {
                if (!document.documentElement) {
                    // Too early for any element: try again once the root exists.
                    new MutationObserver((records, observer) => {
                        if (!document.documentElement) return;
                        observer.disconnect();
                        window.__xdeckSetPostFont(stack, src, boldSrc, sizeAdjust);
                    }).observe(document, { childList: true });
                    return;
                }
                let style = document.getElementById('xdeck-post-font');
                if (!style) {
                    style = document.createElement('style');
                    style.id = 'xdeck-post-font';
                    (document.head || document.documentElement).appendChild(style);
                }
                if (!stack) {
                    style.textContent = '';
                    return;
                }
                const size = Number(sizeAdjust);
                const adjust = size >= 50 && size <= 150 ? ' size-adjust: ' + size + '%;' : '';
                const faceOf = (url, weights, extra) => "@font-face { font-family: 'XDeck Post'; src: url(" + url + ") format('woff2');"
                    + ' font-weight: ' + weights + '; font-style: normal; font-display: swap;' + extra + ' } ';
                const face = !src
                    ? ''
                    : boldSrc
                        ? faceOf(src, '100 500', adjust) + faceOf(boldSrc, '600 900', '')
                        : faceOf(src, '100 900', adjust);
                const family = (src ? "'XDeck Post', " : '') + stack;
                style.textContent = face + 'body, body *:not(svg):not(svg *) { font-family: ' + family + ' !important; }';
            };
        })();
        """

    // A skin's treatment of 𝕏's pages (radius, shadows, focus ring, optional effects). Runs at
    // document start; the generated setSkinScript call right after it picks the treatment
    // (shared/scripts/applySkin.js).
    private static let applySkin: String = """
        (() => {
            if (window.__xdeckSetSkin) return;
            // A skin's treatment of 𝕏's pages, on top of its palette (applyTheme.js) and its font
            // (applyPostFont.js): corner radius, shadows, focus ring and a few optional effects. Paint only,
            // through 𝕏's own --x-… tokens where there is one; no sizes, positions or fonts change, nothing
            // moves, and no filter touches the page's root. Colors come from the tokens, so they follow
            // whatever palette and accent are on.
            const fg = 'var(--x-fg-primary)';
            const brand = 'var(--x-fg-brand)';
            const outline = (color) => '0 0 0 1px ' + color;
            const tint = (percent) => 'color-mix(in srgb, ' + brand + ' ' + percent + '%, transparent)';
            const all = (shadow) => [shadow, shadow, shadow, shadow, shadow];
            const soft = (color) => [null, '0 6px 16px ' + color, '0 12px 32px ' + color, '0 12px 32px ' + color, '0 12px 32px ' + color];
            const neon = outline(tint(40)) + ', 0 8px 32px rgb(0 0 0 / 67%)';
            // radius: what 𝕏's corner radii are multiplied by (none: 𝕏's own). shadows: 𝕏's small, medium,
            // large, popup and toast shadows (null: 𝕏's own); nightShadows replaces them on a dark page.
            // ring: the focus ring. media: the border of photos and videos. names: Root's post header.
            const skins = {
                broadsheetInk: { radius: 0.25, shadows: ['none', 'none', outline(fg), outline(fg), outline(fg)], ring: fg, media: 'var(--x-fg-tertiary)' },
                broadsheetColor: { radius: 0.5, ring: brand },
                sunsetStrip: { shadows: [null, null, null, neon, neon], ring: brand },
                acid: { radius: 0, shadows: [null, null, '4px 4px 0 ' + tint(55), '4px 4px 0 ' + tint(55), '4px 4px 0 ' + tint(55)], ring: brand },
                root: { radius: 0, shadows: all(outline(brand)), ring: brand, media: 'var(--x-border-normal)', names: true },
                slab: { radius: 0, shadows: all(outline(fg) + ', 4px 4px 0 ' + brand), ring: fg },
                beton: { radius: 0, shadows: all(outline(fg)), ring: fg },
                candyBlock: { shadows: all('0 0 0 2px ' + fg + ', 4px 4px 0 2px ' + fg), ring: brand, media: fg },
                glasshouse: { radius: 1.25, shadows: soft('rgb(14 42 71 / 18%)'), nightShadows: soft('rgb(0 0 0 / 45%)'), ring: brand },
            };
            const shadowNames = ['sm', 'md', 'lg', 'popup', 'toast'];
            const rounded = ':is(.rounded-xs, .rounded-sm, .rounded, .rounded-md, .rounded-lg, .rounded-xl)';

            // Paper grain: two layers with prime tile sizes (167 and 271 px) so the pattern never shows. Dark
            // specks on a light page, light ones on a dark one. Drawn here, two pixels per CSS pixel, since
            // WebKit draws an SVG filter at one, which made every speck twice as big on a Retina display.
            const grainSpread = 0.17; // How much of each speck its neighbors get: 0 is the finest grain.
            const grainTile = (size, seed, night) => {
                const side = size * 2;
                const noise = new Float32Array(side * side);
                let state = seed;
                for (let index = 0; index < noise.length; index += 1) {
                    // xorshift: the same paper in every column.
                    state ^= state << 13;
                    state ^= state >>> 17;
                    state ^= state << 5;
                    noise[index] = (state >>> 0) / 4294967296 - 0.5;
                }
                // Spread across, then down, wrapping around so the tile has no seams.
                const spread = (from, stepX, stepY) => from.map((value, index) => {
                    const x = index % side;
                    const y = (index - x) / side;
                    const before = ((y + side - stepY) % side) * side + ((x + side - stepX) % side);
                    const after = ((y + stepY) % side) * side + ((x + stepX) % side);
                    return value + grainSpread * (from[before] + from[after]);
                });
                const soft = spread(spread(noise, 1, 0), 0, 1);
                const canvas = document.createElement('canvas');
                canvas.width = side;
                canvas.height = side;
                const context = canvas.getContext('2d');
                if (!context) return 'none';
                const image = context.createImageData(side, side);
                const [mean, depth] = night ? [6.5, 10.2] : [9, 13.4];
                soft.forEach((value, index) => {
                    image.data.fill(night ? 255 : 0, index * 4, index * 4 + 3);
                    image.data[index * 4 + 3] = Math.round(mean + depth * value);
                });
                context.putImageData(image, 0, 0);
                return 'url("' + canvas.toDataURL('image/png') + '")';
            };
            const grains = {};
            const grain = (night) => {
                const key = night ? 'night' : 'day';
                grains[key] = grains[key] || grainTile(167, 11, night) + ', ' + grainTile(271, 29, night);
                return grains[key];
            };
            // Glasshouse's aurora, softened by a veil of the page's own color so text keeps its contrast.
            const aurora = (night) => (night
                ? 'linear-gradient(rgb(5 16 30 / 80%), rgb(5 16 30 / 80%)), radial-gradient(60% 60% at 18% 100%, #12a86a 0, transparent 70%),'
                    + ' radial-gradient(50% 50% at 78% 92%, #0fa3b8 0, transparent 70%), radial-gradient(26% 18% at 62% 0%, #0fa3b8 0, transparent 75%),'
                    + ' linear-gradient(160deg, #020a18, #06203c 45%, #04303a 75%, #063a26)'
                : 'linear-gradient(rgb(242 249 255 / 86%), rgb(242 249 255 / 86%)), radial-gradient(60% 60% at 18% 100%, #7dff9a 0, transparent 70%),'
                    + ' radial-gradient(50% 50% at 78% 92%, #5ff2ff 0, transparent 70%), radial-gradient(26% 18% at 62% 0%, #7af6ff 0, transparent 75%),'
                    + ' linear-gradient(160deg, #0a56b8, #0b86d8 45%, #0aa39a 75%, #22b866)');

            const cssFor = (skin, flags) => {
                // Every rule waits for the class, which is only there once 𝕏's tokens are.
                const on = 'html.xdeck-skin';
                const night = flags.includes('night');
                let css = '';
                const tokens = [];
                if (skin) {
                    const shadows = (night && skin.nightShadows) || skin.shadows || [];
                    shadowNames.forEach((name, index) => {
                        if (shadows[index]) tokens.push('--x-shadow-' + name + ': ' + shadows[index] + ' !important;');
                    });
                    if (skin.ring) tokens.push('--x-ring: ' + skin.ring + ' !important;');
                    if (skin.media) tokens.push('--x-border-media: ' + skin.media + ' !important;');
                }
                if (tokens.length > 0) css += on + ':root, ' + on + ':root[data-theme], ' + on + ' [data-theme] { ' + tokens.join(' ') + ' }';
                if (skin && typeof skin.radius === 'number') {
                    // Where squircle corners exist, 𝕏 sets its own multiplier on the rounded elements themselves;
                    // those are already rounder, so only a skin that sharpens corners replaces it there.
                    css += ' ' + on + ':root { --x-radius-m: ' + skin.radius + ' !important; }';
                    if (skin.radius < 1) css += ' ' + on + ' ' + rounded + ' { --x-radius-m: ' + skin.radius + ' !important; corner-shape: round !important; }';
                }
                if (skin && skin.names) {
                    // The display name in the accent, the handle and the time dimmer (both of 𝕏's web apps).
                    css += ' ' + on + ' :is(main article a.x-link > .font-bold, [data-testid="User-Name"] a:not([tabindex="-1"]) span) { color: ' + brand + ' !important; }'
                        + ' ' + on + ' :is(main article .x-middot-group, main article .x-middot-group .text-secondary,'
                        + ' [data-testid="User-Name"] a[tabindex="-1"] span, [data-testid="User-Name"] time) { color: var(--x-fg-tertiary) !important; }';
                }
                if (flags.includes('grain')) {
                    // A fixed layer over everything, so the grain covers 𝕏's opaque columns and posts too, the
                    // same everywhere. Only alpha, no blending, so scrolling stays cheap; clicks go through.
                    css += ' ' + on + '::after { content: ""; position: fixed; inset: 0; z-index: 2147483646; pointer-events: none;'
                        + ' background-image: ' + grain(night) + '; background-size: 167px 167px, 271px 271px; }'
                        + ' @media (prefers-contrast: more) { ' + on + '::after { display: none; } }';
                }
                if (flags.includes('monoMedia')) {
                    // 𝕏 builds its own filters (a blur over sensitive media) from these variables, so media it
                    // already filters gains the grayscale without losing them; the rest gets a plain filter.
                    css += ' ' + on + ' body :is(img, video) { --tw-grayscale: grayscale(100%) !important; }'
                        + ' ' + on + ' body :is(img, video, [style*="twimg.com/"]):not([class*="blur"], [class*="brightness"], [class*="filter"])'
                        + ' { filter: grayscale(1) contrast(1.05); }';
                }
                if (flags.includes('linkUnderline')) {
                    css += ' ' + on + ' :is(main a.text-brand, [data-testid="tweetText"] a, [data-testid="UserDescription"] a)'
                        + ' { text-decoration: underline !important; text-decoration-thickness: 1px !important; text-underline-offset: 2px !important; }';
                }
                if (flags.includes('aurora')) {
                    css += ' ' + on + '.xdeck-skin body { background-color: transparent !important; }'
                        + ' ' + on + '::before { content: ""; position: fixed; inset: 0; z-index: -1; pointer-events: none; background: ' + aurora(night) + '; }'
                        + ' @media (prefers-contrast: more) { ' + on + '::before { display: none; } }';
                }
                if (flags.includes('scanlines')) {
                    css += ' ' + on + '::after { content: ""; position: fixed; inset: 0; z-index: 2147483646; pointer-events: none;'
                        + ' background: repeating-linear-gradient(to bottom, rgb(0 0 0 / 14%) 0 1px, transparent 1px 3px); }'
                        + ' @media (prefers-contrast: more) { ' + on + '::after { display: none; } }';
                }
                return css.trim();
            };

            let active = false;
            // Only 𝕏's newer web app has the tokens (its older one would end up half skinned), and its
            // stylesheet loads after this script runs. --x-blue-000 isn't overridden by any theme.
            const hasTokens = () => document.documentElement !== null
                && getComputedStyle(document.documentElement).getPropertyValue('--x-blue-000').trim() !== '';
            const sync = () => {
                if (!document.documentElement) return;
                const skinned = active && hasTokens();
                if (document.documentElement.classList.contains('xdeck-skin') !== skinned) {
                    document.documentElement.classList.toggle('xdeck-skin', skinned);
                }
            };
            // Stylesheets report their load on the document while it's captured; so does the page itself.
            document.addEventListener('load', sync, true);
            window.addEventListener('load', sync);
            document.addEventListener('DOMContentLoaded', sync);

            // id: a key of `skins`, or anything else for no treatment. flags: the names that are on, out of
            // 'night' (the page is dark), 'grain', 'monoMedia', 'linkUnderline', 'scanlines' and 'aurora';
            // others are ignored. Calling it again replaces what the last call set.
            window.__xdeckSetSkin = (id, flags) => {
                if (!document.documentElement) {
                    // Too early for any element: try again once the root exists.
                    new MutationObserver((records, observer) => {
                        if (!document.documentElement) return;
                        observer.disconnect();
                        window.__xdeckSetSkin(id, flags);
                    }).observe(document, { childList: true });
                    return;
                }
                const skin = Object.prototype.hasOwnProperty.call(skins, id) ? skins[id] : null;
                const css = cssFor(skin, Array.isArray(flags) ? flags : []);
                let style = document.getElementById('xdeck-skin');
                if (!style) {
                    style = document.createElement('style');
                    style.id = 'xdeck-skin';
                    (document.head || document.documentElement).appendChild(style);
                }
                style.textContent = css;
                active = css !== '';
                sync();
            };
        })();
        """

    /// Picks the skin's page treatment and its flags: at document start on every load, and on the
    /// pages already open when they change. Only the treatments and flags skins.json lists reach
    /// the page.
    static func setSkinScript(treatment: String?, flags: [String]) -> String {
        let page = SkinCatalog.shared.page
        let treatmentArgument = treatment.flatMap { page.treatments.contains($0) ? "'\($0)'" : nil } ?? "null"
        let flagArguments = flags.filter { page.flags.contains($0) }.map { "'\($0)'" }.joined(separator: ", ")
        return "window.__xdeckSetSkin && window.__xdeckSetSkin(\(treatmentArgument), [\(flagArguments)]);"
    }

    private static var postFontScripts: [String: String] = [:]

    /// Picks the Post Font on the page: at document start on every load, and on the pages already
    /// open when it changes. Only the fixed fonts of `PostFont.all` reach the page (any other id is
    /// 𝕏 Default), with the bundled file as a data URL. Cached, so the same font is the same string.
    static func setPostFontScript(id: String) -> String {
        let font = PostFont.named(id)
        if let cached = postFontScripts[font.id] { return cached }
        let stack = font.stack.map { "\"\($0)\"" } ?? "null"
        let src = font.stack == nil ? nil : font.file.flatMap(BundledFonts.base64(of:))
        let srcArgument = src.map { "\"data:font/woff2;base64,\($0)\"" } ?? "null"
        var arguments = "\(stack), \(srcArgument)"
        // The last two only for a font that has them (IBM Plex Mono: Light, SemiBold, 93 %).
        if font.boldFile != nil || font.sizeAdjust != nil {
            let boldSrc = src == nil ? nil : font.boldFile.flatMap(BundledFonts.base64(of:))
            let boldArgument = boldSrc.map { "\"data:font/woff2;base64,\($0)\"" } ?? "null"
            let sizeArgument = font.sizeAdjust.map { $0 == $0.rounded() ? String(Int($0)) : String($0) } ?? "null"
            arguments += ", \(boldArgument), \(sizeArgument)"
        }
        let script = "window.__xdeckSetPostFont && window.__xdeckSetPostFont(\(arguments));"
        postFontScripts[font.id] = script
        return script
    }

    // Adds a download button to 𝕏 videos and GIFs. Runs at document start, so it sees the API
    // responses that list each video's MP4 files (shared/scripts/videoDownload.js).
    private static let videoDownload: String = """
        (() => {
            if (window.__xdeckVideos) return;
            // Video and GIF files 𝕏 lists in its own API responses, by media key: the best MP4 of each.
            const videos = new Map();
            window.__xdeckVideos = videos;

            // The key is in both the poster image and the video file addresses:
            // ext_tw_video(_thumb)/ID/, amplify_video(_thumb)/ID/ and tweet_video(_thumb)/KEY for GIFs.
            const patterns = [
                new RegExp('(?:ext_tw_video|amplify_video)(?:_thumb)?/([0-9]+)/'),
                new RegExp('tweet_video(?:_thumb)?/([A-Za-z0-9_-]+)'),
            ];
            const keyFromUrl = (url) => {
                for (const pattern of patterns) {
                    const match = (url || '').match(pattern);
                    if (match) return match[1];
                }
                return null;
            };

            const remember = (media) => {
                const variants = ((media.video_info || {}).variants || []).filter(
                    (variant) => variant.content_type === 'video/mp4' && variant.url
                );
                if (variants.length === 0) return;
                const best = variants.reduce((a, b) => ((b.bitrate || 0) > (a.bitrate || 0) ? b : a));
                const key = keyFromUrl(media.media_url_https) || keyFromUrl(best.url) || media.id_str;
                if (!key) return;
                // expanded_url is https://x.com/USER/status/ID/video/1: name the file after them.
                const parts = (media.expanded_url || '').split('/');
                const statusIndex = parts.indexOf('status');
                const name = statusIndex > 0 && parts[statusIndex + 1]
                    ? parts[statusIndex - 1] + '-' + parts[statusIndex + 1]
                    : key;
                videos.set(key, { url: best.url, name: name });
            };

            const scan = (value, depth) => {
                if (!value || typeof value !== 'object' || depth > 80) return;
                if (Array.isArray(value)) {
                    value.forEach((item) => scan(item, depth + 1));
                    return;
                }
                if (value.video_info && typeof value.video_info === 'object') remember(value);
                for (const key in value) {
                    const child = value[key];
                    if (child && typeof child === 'object') scan(child, depth + 1);
                }
            };

            let pending = false;
            const scheduleButtons = () => {
                if (pending) return;
                pending = true;
                setTimeout(() => {
                    pending = false;
                    addButtons();
                }, 300);
            };

            const inspectText = (text) => {
                if (typeof text !== 'string' || text.indexOf('video_info') === -1) return;
                try {
                    scan(JSON.parse(text), 0);
                } catch (_) {}
                scheduleButtons();
            };

            const originalSend = XMLHttpRequest.prototype.send;
            XMLHttpRequest.prototype.send = function () {
                this.addEventListener('load', () => {
                    try {
                        if (this.responseType === '' || this.responseType === 'text') {
                            inspectText(this.responseText);
                        } else if (this.responseType === 'json' && this.response) {
                            scan(this.response, 0);
                            scheduleButtons();
                        }
                    } catch (_) {}
                });
                return originalSend.apply(this, arguments);
            };
            const originalFetch = window.fetch;
            window.fetch = function () {
                return originalFetch.apply(this, arguments).then((response) => {
                    try {
                        const type = response.headers.get('content-type') || '';
                        if (type.indexOf('json') !== -1) {
                            response.clone().text().then(inspectText).catch(() => {});
                        }
                    } catch (_) {}
                    return response;
                });
            };

            const svgNamespace = 'http://www.w3.org/2000/svg';
            const iconPaths = {
                download: 'M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19h14',
                done: 'm6 12.5 4 4 8-9',
                failed: 'M12 7v6M12 17h.01',
            };
            const makeIcon = (name) => {
                const svg = document.createElementNS(svgNamespace, 'svg');
                svg.setAttribute('viewBox', '0 0 24 24');
                svg.setAttribute('width', '18');
                svg.setAttribute('height', '18');
                svg.setAttribute('aria-hidden', 'true');
                const path = document.createElementNS(svgNamespace, 'path');
                path.setAttribute('fill', 'none');
                path.setAttribute('stroke', 'currentColor');
                path.setAttribute('stroke-width', '2');
                path.setAttribute('stroke-linecap', 'round');
                path.setAttribute('stroke-linejoin', 'round');
                path.setAttribute('d', iconPaths[name]);
                svg.appendChild(path);
                return svg;
            };

            // What the app reports about each download, by video address: downloading (with the share
            // done so far, or null when the size is unknown), done or failed.
            const states = new Map();
            const paint = (button) => {
                const status = states.get(button.dataset.url);
                button.classList.remove('xdeck-downloading', 'xdeck-done', 'xdeck-failed');
                while (button.firstChild) button.removeChild(button.firstChild);
                let label = 'Download video';
                if (status && status.state === 'downloading') {
                    button.classList.add('xdeck-downloading');
                    const fraction = typeof status.fraction === 'number' ? status.fraction : null;
                    button.style.setProperty('--xdeck-progress', String(fraction === null ? 0.25 : fraction));
                    const text = document.createElement('span');
                    text.textContent = fraction === null ? '…' : Math.round(fraction * 100) + '%';
                    button.appendChild(text);
                    label = fraction === null ? 'Downloading video' : 'Downloading video, ' + Math.round(fraction * 100) + '%';
                } else if (status && status.state === 'done') {
                    button.classList.add('xdeck-done');
                    button.appendChild(makeIcon('done'));
                    label = 'Saved to Downloads. Click to download again';
                } else if (status && status.state === 'failed') {
                    button.classList.add('xdeck-failed');
                    button.appendChild(makeIcon('failed'));
                    label = 'Download failed. Click to try again';
                } else {
                    button.appendChild(makeIcon('download'));
                }
                button.title = label;
                button.setAttribute('aria-label', label);
            };
            // Called by the app whenever a download moves on.
            window.__xdeckDownloadStates = (all) => {
                states.clear();
                Object.keys(all || {}).forEach((url) => states.set(url, all[url]));
                document.querySelectorAll('.xdeck-download').forEach(paint);
            };

            const addButtons = () => {
                document.querySelectorAll('video').forEach((video) => {
                    const key = keyFromUrl(video.getAttribute('poster')) || keyFromUrl(video.getAttribute('src'));
                    const info = key ? videos.get(key) : null;
                    const player = video.closest('[data-testid="videoPlayer"]') || video.parentElement;
                    if (!info || !player || player.querySelector('.xdeck-download')) return;
                    const button = document.createElement('button');
                    button.type = 'button';
                    button.className = 'xdeck-download';
                    button.dataset.url = info.url;
                    paint(button);
                    // 𝕏 plays or opens the video on press; the button keeps its clicks to itself.
                    ['pointerdown', 'mousedown', 'mouseup', 'touchstart'].forEach((type) => {
                        button.addEventListener(type, (event) => event.stopPropagation(), true);
                    });
                    button.addEventListener('click', (event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        const status = states.get(info.url);
                        if (status && status.state === 'downloading') return;
                        // Shows the download starting right away; the app reports the rest.
                        states.set(info.url, { state: 'downloading', fraction: null });
                        paint(button);
                        const message = JSON.stringify({
                            type: 'downloadVideo',
                            body: JSON.stringify({ url: info.url, name: info.name }),
                        });
                        webkit.messageHandlers.handler.postMessage(message);
                    }, true);
                    if (getComputedStyle(player).position === 'static') player.style.position = 'relative';
                    player.appendChild(button);
                });
            };

            const start = () => {
                const style = document.createElement('style');
                style.type = 'text/css';
                style.innerHTML = '.xdeck-download { position: absolute; top: 8px; right: 8px; z-index: 10; display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; padding: 0; border: 0; border-radius: 50%; background: rgba(15, 20, 25, 0.75); color: #fff; cursor: pointer; opacity: 0.85; transition: opacity 0.15s, transform 0.15s; } .xdeck-download:hover { opacity: 1; transform: scale(1.06); } .xdeck-download:focus-visible { outline: 2px solid #1d9bf0; outline-offset: 2px; } .xdeck-download span { font: 700 10px/1 system-ui, sans-serif; } .xdeck-download.xdeck-downloading { opacity: 1; background: radial-gradient(circle, rgba(15, 20, 25, 0.9) 57%, transparent 59%), conic-gradient(#1d9bf0 calc(var(--xdeck-progress, 0) * 360deg), rgba(255, 255, 255, 0.3) 0); } .xdeck-download.xdeck-done { opacity: 1; background: #00ba7c; } .xdeck-download.xdeck-failed { opacity: 1; background: #f4a100; }';
                document.head.appendChild(style);
                new MutationObserver(scheduleButtons).observe(document.body, { childList: true, subtree: true });
                scheduleButtons();
            };
            if (document.body) {
                start();
            } else {
                document.addEventListener('DOMContentLoaded', start);
            }
        })();
        """

    // 𝕏's main navigation, which narrow columns show as an iPhone-style bar pinned to the bottom.
    // It overlaps the last post and repeats what the first column's header already offers.
    private static let hideBottomBar: String = """
        const style = document.createElement('style');
        style.type = 'text/css';
        style.innerHTML = "nav[data-bottom-bar] { display: none !important; }";
        document.querySelector('head').appendChild(style);
        """

    private static let clickForYouTab: String = """
        waitForElement("a[href='/home'][role='tab']", 0, (element) => {
            element.click();
        });
        """

    private static let clickFollowingTab: String = """
        waitForElement("a[href='/home'][role='tab']", 1, (element) => {
            element.click();
        });
        """

    private static func wrapOnLoad(contents: [String]) -> String {
        return """
            \(waitForElement)
            document.addEventListener('DOMContentLoaded', () => {
                \(contents.map {
                    """
                    (() => {
                        \($0)
                    })();
                    """
                }.joined(separator: "\n"))
            });
            """
    }

    private static let waitForElement: String = """
        function waitForElement(selector, index, callback, once=true) {
            const observer = new MutationObserver((mutationsList, observer) => {
                const element = document.querySelectorAll(selector)[index];
                if (element) {
                    callback(element);
                    if (once) {
                        observer.disconnect();
                    }
                }
            });
            observer.observe(document.body, { childList: true, subtree: true });
        }
        """

    private static let getElementsByXPath: String = """
        function getElementsByXPath(xpath, parent) {
          let results = [];
          let query = document.evaluate(
            xpath,
            parent || document,
            null,
            XPathResult.ORDERED_NODE_SNAPSHOT_TYPE,
            null
          );
          for (let i = 0, length = query.snapshotLength; i < length; i++) {
            results.push(query.snapshotItem(i));
          }
          return results;
        }
        """

    static let hideAds: String = """
        function hideAds() {
          const cells = document.querySelectorAll('div[data-testid="cellInnerDiv"]');
          cells.forEach((cell) => {
            // Ads carry *-impression-pixel elements; placementTracking alone also wraps regular video tweets
            if (cell.querySelector('[data-testid$="-impression-pixel"]')) {
              cell.style.display = "none";
            }
          });
        }

        if (!window.hideAdsMutationObserver) {
          let hideAdsTimer;
          let observer = new MutationObserver(() => {
            clearTimeout(hideAdsTimer);
            hideAdsTimer = setTimeout(hideAds, 100);
          });

          observer.observe(document.body, {
            childList: true,
            subtree: true,
          });

          window.hideAdsMutationObserver = observer;
        }

        hideAds();
        """

    static let showAds: String = """
        (() => {
          if (window.hideAdsMutationObserver) {
            window.hideAdsMutationObserver.disconnect();
            window.hideAdsMutationObserver = null;
          }

          const cells = document.querySelectorAll('div[data-testid="cellInnerDiv"]');
          cells.forEach((cell) => {
            if (cell.querySelector('[data-testid$="-impression-pixel"]')) {
              cell.style.display = "flex";
            }
          });
        })();
    """

    private static func detectMediaOverlay(columnID: String) -> String {
        return """
            (function() {
                var mediaExpanded = false;
                const originalPushState = history.pushState;
                history.pushState = function() {
                    originalPushState.apply(this, arguments);
                    const url = window.location.href;
                    if (!mediaExpanded && /\\/(photo|video)\\/\\d+/.test(url)) {
                        mediaExpanded = true;
                        const message = JSON.stringify({ type: "mediaOverlay", body: "\(columnID)" });
                        webkit.messageHandlers.\(Self.handlerName).postMessage(message);
                    }
                };
                window.addEventListener('popstate', function() {
                    const url = window.location.href;
                    if (mediaExpanded && !/\\/(photo|video)\\/\\d+/.test(url)) {
                        mediaExpanded = false;
                        const message = JSON.stringify({ type: "mediaOverlay", body: "close" });
                        webkit.messageHandlers.\(Self.handlerName).postMessage(message);
                    }
                });
            })();
        """
    }
}

