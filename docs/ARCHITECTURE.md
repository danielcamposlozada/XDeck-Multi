# Architecture

XDeck Multi shows X (x.com) in several columns, each one a full web page, and changes those pages with small injected scripts. It has no server, and uses X's API only for the optional [Replies](#replies) tray.

There are two editions of the app in this repository:

| | macOS | Windows and Linux |
|---|---|---|
| Folder | `XDeck/`, `XDeck.xcodeproj` | `desktop/` |
| Language | Swift, SwiftUI | TypeScript (strict) |
| Web engine | WebKit (`WKWebView`) | Chromium (Electron `WebContentsView`) |
| Session per account | `WKWebsiteDataStore(forIdentifier:)` | `session.fromPartition('persist:account-<key>')` |
| Settings | `~/.config/XDeckMulti/settings.json` (inside the app container) | `~/.config/XDeckMulti/settings.json`, `%APPDATA%\XDeckMulti\settings.json` |

Both read the same `settings.json` format and run the same scripts from [`shared/`](../shared).

## Columns

`settings.json` lists the columns:

```json
{
  "columnWidth": 400,
  "columns": [
    { "type": "following" },
    { "type": "notifications" },
    { "type": "following", "account": "work" },
    { "type": "profile", "account": "work" }
  ]
}
```

| `type` | Page |
|---|---|
| `forYou` | `x.com/home`, then a script clicks the "For you" tab |
| `following` | `x.com/home`, then a script clicks the "Following" tab |
| `notifications` | `x.com/notifications` |
| `profile` | The profile of the column's account |
| `custom` | Any `url` (lists, searches, other sites) |

Without `columnWidth`, the columns share the window's width.

## Accounts

The `account` of a column names an X account. The **account key** is that name trimmed and in lowercase, so `"Work"` and `" work "` are the same account; a column without `account` (or with an empty one) uses the **default session**.

Each account key gets its own persistent browser session: its own cookies and storage, so each account stays signed in on its own.

- macOS: the default session is `WKWebsiteDataStore.default()`, as in XDeck, so existing logins keep working. Other accounts use `WKWebsiteDataStore(forIdentifier:)` with a UUID derived from the key (SHA-256), which needs macOS 14. On macOS 13 they use a session that lasts until the app quits.
- Windows and Linux: `persist:default` and `persist:account-<key>`.

### Login

On launch the app goes through the accounts the X columns need, in the order they first appear, and shows X's login page for each one in its session. When the page shows the signed-in user's profile link, a script reports the user name (`findUserName.js`). The app keeps the profile URL and moves to the next account, so accounts that are already signed in pass through on their own.

With more than one account, the login screen names the account and offers **Skip for now**. A skipped account's columns show X's own login page, where you can still sign in.

### Side navigation

X's side navigation (the menu, the Post button and the avatar) stays on the first X column of each account and is hidden on the rest (`hideSideHeader.js`, `hidePostArea.js`). That way each account can post, and you can see whose columns are whose. Those two scripts give their styles ids (`xdeck-hide-side-header`, `xdeck-hide-post-area`), so when moving columns changes which one is first, the app adds or removes the styles on the open page instead of reloading it.

## Moving columns

Every column has an id that stays the same while the app runs; moving, adding or removing columns never rebuilds the pages of the columns that stay. Dragging a column by its title bar moves the whole column with the pointer, and the others slide aside once it passes their middle. The order is saved to `settings.json` on drop, keeping the file's other keys. The **Columns** window does the same with a list, and adds search columns (`https://x.com/search?q=…&f=live`).

## Scripts

The scripts in `shared/scripts/` run inside x.com and talk back to the app with `webkit.messageHandlers.handler.postMessage(json)`:

| Script | Runs | Does |
|---|---|---|
| `console.js`, `getElementsByXPath.js`, `waitForElement.js` | At page start | Forwards errors to the app; helpers. |
| `detectMediaOverlay.js` | At page start | Reports when a photo or video opens, so its column fills the window. |
| `applyTheme.js` | At page start (X columns) | Defines `__xdeckSetTheme(name, accent)`: overrides 𝕏's design tokens (`--x-bg-*`, `--x-fg-*`, `--x-btn-*`, `--x-border-*`) for the chosen theme and accent, and pins the theme-color meta to the theme background so the app's bars follow. Only when the page has the tokens (𝕏's newer web app). |
| `videoDownload.js` | At page start (X columns) | Reads the MP4 files X lists in its own API responses (`video_info.variants`, through `fetch` and `XMLHttpRequest`), adds a download button to each video and GIF, and sends the best one's address. The app downloads it, only from `video.twimg.com`, into the Downloads folder. |
| `findUserName.js` | After load (login) | Reports the signed-in user name. |
| `findThemeColor.js` | After load (every X column, login) | Reports X's theme color; the app follows it (light or dark). |
| `clickForYouTab.js`, `clickFollowingTab.js` | After load | Selects the timeline tab. |
| `hideSideHeader.js`, `hidePostArea.js` | After load | Hides the side navigation and the post box. |
| `hideAds.js`, `showAds.js` | After load, or on toggle | Hides or shows promoted posts. |
| `setNightMode.js` | On toggle | Sets X's `night_mode` cookie and reloads. |

On macOS they are `WKUserScript`s. In the Windows and Linux edition, a sandboxed preload (`desktop/src/preload/column.ts`) defines the same `webkit.messageHandlers.handler.postMessage` with `contextBridge` and sends the messages over IPC, so the scripts run unchanged.

The macOS edition still embeds its own copy of the scripts in `WebViewConfigurations.swift`. `desktop/test/shared.test.ts` fails if the two copies differ.

## Replies

The Replies tray (**Drafts** in the app) keeps drafts: threads to answer, each with its reply, and the user's own posts. It works alone; writing with Claude and X's API are optional, and each folds away. Both editions keep it in `replies.json`, next to `settings.json`, and behave the same (`desktop/test/replies.test.ts` and `xapi.test.ts` describe how):

| | macOS (`XDeck/Replies/`) | Windows and Linux (`desktop/src/main/`) |
|---|---|---|
| Threads, posts, spending, pasting | `ReplyStore.swift` | `replies.ts` |
| Searching with the API | `XApi.swift` | `xapi.ts` |
| Publishing your own posts | `XPost.swift` | `xpost.ts` |
| Key and tokens | `ReplySecrets.swift` (Keychain) | `secrets.ts` (`safeStorage`) |
| Pictures and videos | `ReplyMedia.swift` | `reply-media.ts` |
| X's page inside the sheet | `ReplyComposer.swift` | `reply-composer.ts` |
| The accounts' photos | `AccountPhotos.swift`, `ReplyAccountViews.swift` | `account-photos.ts` |
| The sheet and X's windows | `ReplyTray.swift`, `View/RepliesSheet.swift` | `reply-tray.ts`, `src/renderer/` |

- **X's pages are never automated.** A reply opens in X's own reply page (`https://x.com/intent/tweet?in_reply_to=…&text=…`), inside the sheet, and the user presses Reply there. The app only fills in what the user wrote: it puts the draft's files in the composer's file field, as if they had been picked there, and adds the other posts of a thread (files: macOS from an isolated script world, Electron with `DOM.setFileInputFiles`). X's API turns away replies to people who didn't mention the account, and X asks for approval before AI-written replies go out by API, so the app doesn't send any.
- **Threads.** An own post can have more after it (`more`: `id`, `text`, `files`), and then it only goes out from X's page, not by the API. X's address takes only the first text, so the app adds the others there: `shared/scripts/addThreadPost.js` presses the composer's own + button and writes the text, and then the files go in as usual. It never presses Post. If a step fails, the sheet says the thread isn't complete, and Try Again starts the page over.
- **Going back.** `readComposer.js` also reads the texts being written. Back to Drafts keeps them in the draft (`takeBack`), unless there are fewer posts than were put there.
- **Reply Later.** The menu of a right click on a post adds it: `shared/scripts/findPost.js` gives the address and the text of the post under the pointer, only at that click. `replyLaterMenu.js` also puts it in the post's three-dots menu, as a copy of one of X's items; if X changes that menu, nothing is added.
- **Accounts.** `mainAccount` is the account the user usually replies from. Only the user sets it, and until then the sheet asks; it never falls back to the last one used. A draft can have its own (`account`), and `postedAs` keeps the @name it went out with. Photos come from the address X's pages give (`shared/scripts/findAvatar.js`), only for the deck's own accounts and only from `pbs.twimg.com`, and are kept in `avatars`.
- **Was it posted?** `shared/scripts/readComposer.js` reads the page twice a second, from an isolated world: whether the reply is still being written, as whom, and the posts it links to. It counts as posted only when, once the reply has closed, a new post by that account appears that wasn't there before. Without one, the sheet asks.
- **Files.** Up to four pictures or videos per reply or post, copied to `replies-media` next to `replies.json`, which keeps only their names (`files`). A copy goes when its file is removed from the card, or at launch once nothing uses it.
- **Finished.** Cards taken off the list stay for a while under Finished, and Put Back returns them. A post that went to the API comes back as `unknown`, so it can't be published twice.
- **A batch** is JSON: `threads` (`url`, `reply`, and optionally `author`, `text`, `replies`, `reposts`, `likes`, `views`, `why`, `clip`, `automated`), `posts` (`text`, `why`, `clip`), `searches`, `minReplies`, `maxAgeHours` and `criteria`. It can't change the spending limit. The order of `threads` is the order in the tray.
- **Spending.** Each request books its worst case in `replies.json` before it goes out and settles it when X answers; without an answer, the worst case stays. Nothing is sent if it would go over the user's limit (`capDollars`, 5 until changed) in 31 days, or if the file can't be saved. The prices are constants at the top of `ReplyStore.swift` and `replies.ts`.
- **Publishing** marks the post before sending it. If X doesn't answer, the post can't be sent again from the app, so it never goes out twice.
- X's API doesn't say whether an account has the "Automated" label, so the filter reads the profile's text, and the batch or the user can mark an account.

## Windows and Linux edition

- One `BaseWindow`. A **host page** (`desktop/src/renderer/`) fills it and draws the column title bars, the toolbar, the Columns window, the login banner and the horizontal scroll bar. While a column is dragged, the host page animates the title bars and reports each frame (`xdeck:host-drag-frame`), and the main process moves the web views to match. The Columns window hides the web views while it's open, since they sit above the host page. Each column is a `WebContentsView` placed on top of the host page: the host page reports where its columns area is and how far it's scrolled, and the main process positions the views (`layout.ts`).
- Sideways scrolling over a column (touchpad, Shift + wheel) is forwarded to the host page's scroll bar.
- The user agent is Chrome's, without "Electron".
- Pages run with `contextIsolation` and `sandbox` on and no Node.js. Links to other sites open in the default browser. Only clipboard and full-screen permissions are granted.
- Keyboard shortcuts (`Ctrl` 1–9, Tab, [, Shift+R, Shift+PageUp/PageDown, +/−/0/./R/F/E/K/,//; Alt+←) are handled in the main process (`before-input-event`), so they work wherever the focus is.

## Known limitations

- **Passkeys** don't work inside an embedded web view. Sign in with your password (and 2FA code).
- **"Continue with Google/Apple"** may fail; user name and password always work.
- **x.com changes**: the scripts rely on X's markup (`data-testid` and similar). If X changes it, a feature can break until the scripts are updated.
- **Memory**: every column is a full X page.
