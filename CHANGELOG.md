# Changelog

All notable changes to XDeck Multi are documented here. XDeck Multi is a fork of [XDeck](https://github.com/morishin/XDeck) 3.3.

## 1.20.0

### Added
- **Threads in Drafts**: **Add Another Post** adds the next post, with its own pictures and videos. **Continue** puts the whole thread in 𝕏's page, and you press **Post All** there.

### Fixed
- **Going back to Drafts no longer loses what you wrote on 𝕏's page**: the texts, and the posts added there with **+**, return to the draft. Pictures added there don't: add those in Drafts.

## 1.19.2

### Changed
- **The Reply Later button and window are now called Drafts**: they hold your own posts too, which now come first. **Reply Later** stays in a post's menu, and puts it in Drafts.

## 1.19.1

### Fixed
- **Reply Later keeps what a post says** when 𝕏 shows it translated. It used to keep only the link.

## 1.19.0

### Added
- **Reply Later in a post's three-dots menu**, at the top, next to 𝕏's own options. The right click still has it.

## 1.18.0

### Added
- **Reply Later on any post.** Right-click anywhere on a post, not only on its link, and choose **Reply Later**: it goes to your list with its author and what it says.
- **Reply without leaving XDeck.** 𝕏's own reply now opens in the same window, in place of the list, with your text and files already in it. You press Reply there, and **Back to Drafts** returns to the list.
- **The account's photo and @name** show at the top, on each draft, on its button (**Continue as @name**) and over 𝕏's page.
- **Another account for one reply.** **Change** on a draft only changes that one, and a tag says when it isn't your main account.
- **It notices when a reply was posted**: once 𝕏 shows the new post, the draft moves to Finished with the account it went out from. When there's no sign of it, it asks.
- A warning when 𝕏 is signed in as a different account from the one shown.

### Changed
- **Replies is now called Reply Later**, in the toolbar and in the menu.
- **Your main account stays put.** It used to remember the last account you used, so a reply could go out from the wrong one. Now it asks once which account you usually reply from, and only you change it.

## 1.17.0

### Added
- **Images and videos in Replies.** Each reply or post takes up to four pictures or videos: press **Add Image or Video…** or drop them on its card. They show as thumbnails, and they're already attached when 𝕏's window opens. It's free: it doesn't use 𝕏's API.
- **Finished.** What you take off the list is kept there for a while, with **Put Back**, and **Undo** right after.

### Changed
- **Replies is clearer.** Each card has one main button, **Open in 𝕏 to Reply**, and only then asks **Did you post it on 𝕏?** The old Posted, Skip and Automated links, which looked like text and didn't say what they did, are now **Yes, I Posted It**, **Remove** and **Hide This Account**. A line at the top says that nothing is posted from that window.

## 1.16.0

### Added
- **Replies.** A new toolbar button opens a place for drafts: 𝕏 threads you want to answer and posts you're working on, until you post them. **Open Reply** opens 𝕏's own reply window with your text in it, signed in as the account you pick: you edit it there, attach a file if you like, and post it. XDeck Multi never replies, likes or follows, and it needs no account or key for this.
  - **Add your own**: paste a thread's link, write a post, or both. Right-click a post's link → **Add to Replies** does the same.
  - **Write with Claude** (optional): **Copy for Claude** copies the threads that still need a reply, and **Paste Replies** brings back its answer, in order of importance and with a line on why. Threads older than 48 hours, or the limit you choose, leave the list on their own; the ones you add don't.
  - **Find threads and publish with 𝕏's API** (optional, with your own developer account): **Find Threads** looks for busy, recent threads with 𝕏's official API. Accounts whose profile says they're automated are left out, and **Automated** hides one for good. Your own posts can go out from an account you connect, one at a time: **Publish** shows the account and the price, and asks for a second press.
  - You choose the most the API can cost in any 31 days (US$5 to start with; 0 turns off anything paid), and the tray shows what was spent.
  - The key and the connected accounts are kept in the Keychain (macOS), or encrypted with the system's credential store (Windows, Linux).

### Changed
- **Broadsheet's paper grain** is one even sheet across title bars, toolbar and pages, over the posts too, without a visible pattern, and its specks are finer.
- **Hide Ads and the appearance switch** follow the skin.

### Fixed
- **Scroll sideways between columns from anywhere (macOS).** Swiping left or right with two fingers, or Shift + mouse wheel, over a column's page now moves the row of columns; before, it only worked over the title bars. Tabs and carousels inside 𝕏 that scroll sideways still do, and the columns move once they reach their end. (From the original XDeck.)

## 1.15.0

### Added
- **Launch screen.** While the app checks whether each account is already signed in, a screen with the XDeck Multi logo, its tagline and how many columns and accounts it's opening covers the window. The login page no longer flashes by at every launch: it only shows for an account that really needs to sign in.

## 1.14.1

### Fixed
- The Windows build of 1.14.0 didn't finish because of a test that read a file with Windows line endings; 1.14.1 is the same release with that fixed.

## 1.14.0

### Added
- **Skins.** The toolbar's palette button is now **Skins** (View → Skin on macOS): one click changes colors, type, borders, title bars, the toolbar, sheets and a few effects inside 𝕏's pages.
  - **Broadsheet Ink** (Day, Night): a morning paper with serif headlines, a fine paper grain, underlined links and, optionally, photos and videos in grayscale (on by default).
  - **Broadsheet Color** (Day, Night): ivory paper with vermilion and navy, and the same grain.
  - **Neon Drift** (Sunset Strip, Acid): coral-to-gold gradients on aubergine, or acid lime and ultraviolet on graphite. Optional scanlines.
  - **Root** (Green, Amber): a terminal in IBM Plex Mono, with a `> title ▮` prompt on the active column, phosphor names and a lighter post text.
  - **Monolith** (Slab, Béton, Candy Block): a black slab with huge column numbers, raw concrete with a ruler and coordinates, or neo-brutalist candy colors with hard shadows.
  - **Glasshouse** (Day, Night): translucent glass bars over an aurora, gel buttons and glowing orbs. Falls back to opaque glass with Reduce Transparency or Increase Contrast.
- **Customize** in the Skins sheet keeps the theme, accent, typography and post font pickers. Each skin remembers your changes; **Reset** goes back to the skin's own.
- Day/Night skins follow the light or dark mode, including Match System.

### Changed
- Your current theme, accent, typography and post font move into the **𝕏 Default** skin, so nothing changes until you pick another skin.
- Skins respect Reduce Motion (no shimmer or moving bars) and Increase Contrast (no textures or glows).

## 1.13.0

### Added
- **New icon.** XDeck Multi has its own logo: a lime mark on graphite.
- **Eight more themes:** Catppuccin Mocha and Latte, Tokyo Night, Gruvbox Dark and Light, Rosé Pine, One Dark and Everforest. The Themes sheet shows four per row.
- **Typography.** In the Themes sheet (and View → Typography on macOS), pick the type for the app's column titles, sheets and numbers: System, Technical (Space Grotesk + IBM Plex Mono), Plex (IBM Plex Sans + Mono), Character (Bricolage Grotesque + Atkinson Hyperlegible Next), Editorial (Newsreader + Inter) or Soft Serif (Fraunces + Atkinson Hyperlegible Next). Buttons and menus keep the system font.
- **Post Font.** Read 𝕏 in Inter, Atkinson Hyperlegible Next, IBM Plex Sans, Literata, Source Serif 4 or the system font, or keep 𝕏's own. It applies at once, without reloading.
- **Open links in another column.** Right-click a link to a profile or post for **Open Link in New Column** (right after the current one, same account), **Open Link in Column ▸** (Back brings that column back) or **Open Link in Browser**. On Windows and Linux the menu also has Copy Link, and Copy for selected text.
- **Loading outlines.** While a column loads, it shows the outline of what's coming (posts, notifications, trends or a profile) in the page's colors, with a soft shimmer across the columns, and fades in once 𝕏 has drawn it. No shimmer with Reduce Motion.

### Changed
- **Lime is the default accent.** 𝕏's blue is now an option, **𝕏 Blue**, next to the others; a color you already picked stays. On light pages, links and lines in a light accent (lime, yellow) use a darker shade so they stay readable, while buttons keep the accent itself.
- No white flash before a column's page appears: it starts in the page's own background.

The fonts ship with the app under the SIL Open Font License (`shared/fonts/licenses/`).

## 1.12.0

### Added
- **Themes.** The new **Themes** button (palette) in the toolbar, and View → Theme on macOS, offers 𝕏 Default, **Nord**, **Dracula**, **Solarized Dark**, **Solarized Light**, **Sepia** and **High Contrast**. A theme recolors 𝕏's pages (backgrounds, text, links, borders, buttons) and the app's title bars and toolbar, and switches 𝕏 to the dark or light mode it's made for. Images and videos are left alone.
- **Accent color.** Pick the theme's own accent, Blue, Yellow, Pink, Purple, Orange or Green, for 𝕏's buttons and links and the app's own highlights (active column, unread counts, Sign In).
- Changing theme or accent applies at once without reloading, unless 𝕏 has to switch between dark and light. While a theme is on, the dark mode switch is set by it; 𝕏 Default gives it back.
- Themes work with 𝕏's current web app, which is styled with design tokens; on pages that don't have them, nothing changes.

## 1.11.0

### Added
- **Unread counts.** 𝕏 puts each account's unread notifications and messages in its page title; XDeck Multi shows that number as a blue pill on the account's Notifications column (or its first column), lists it in the Columns menu on macOS, and puts the total on the Dock icon (macOS), the launcher (Linux) or the taskbar icon (Windows). **Show Unread Counts** turns it off (View menu on macOS, the title bar's menu on Windows and Linux).
- **Auto Refresh per column.** Right-click a title bar → **Auto Refresh** → every minute, 5 or 15 minutes. It only reloads a column when it's at the top, at its own page, not the active column, and you're not typing in it; otherwise it waits. Saved as `refresh` in `settings.json`.
- **Match System appearance.** Right-click the dark mode switch (or View → Appearance on macOS) for Light, Dark or **Match System**, which follows your computer's light and dark mode. New installs start in Match System; the switch still picks Light or Dark.

## 1.10.0

### Added
- **Columns recover on their own.** If a column's page closes unexpectedly (the system often does this to free memory), it reloads by itself. If it happens again within a minute, the column shows **This column stopped** with a **Reload** button instead of staying blank. Windows and Linux also show **This column isn't responding** while a page is stuck.
- **XDeck Multi reopens where you left it:** the window's size, position and screen (if that screen is still there), and the active column. The window only fits itself to the columns on the first launch or when you press ⌘F.
- **⌘K jumps to columns too.** It's now **Go to Column or Search**: type part of a column's name, handle or account to filter the list, pick one with ↑/↓ and Enter, or choose **Search 𝕏 for “…”** to add a search column as before.
- On macOS the Columns menu lists every column, not only the first nine.

### Changed
- XDeck Multi checks for updates every day while it runs, not only at launch, and the update button opens the notes of the new version.
- macOS: editing columns or their width no longer resizes the window by itself; press ⌘F to fit it.

## 1.9.0

### Changed
- **Resize a column by dragging the edge between columns.** The cursor turns into ↔ and the edge into a blue line; the column follows the pointer while a label shows its width. It snaps to the default width ("Default") when you get close, and a double-click on the edge resets it. Widths go from 240 to 900 and are saved as a number in `settings.json`. No page reloads.
- The **Width** menu (title bar, and the Columns menu on macOS) is now Narrower, Wider and Reset Width (±40). On Windows and Linux the edge also takes the keyboard: ←/→, Home/End, Enter or Delete to reset.
- Widths set with 1.8.0's Narrow and Wide still load; Reset Width clears them. Columns without a width of their own never get narrower than 240 because a wide column crowds them.

## 1.8.0

### Added
- **Width per column.** Right-click a title bar → **Width** → Narrow (¾), Normal or Wide (1.5×); on macOS also in the Columns menu. With a fixed `columnWidth` it scales that width; without one, the window is shared out in that proportion. Saved as `width` in `settings.json`. No page reloads.
- **Quick search: ⌘K** (Ctrl+K). Type a query such as `from:NASA`, press Enter, and a search column for the latest posts appears right after the column you're using, ready to read. With several accounts, pick which one searches. On macOS also in the Columns menu.
- **Undo after Remove Column.** A notice "Removed “…” · Undo" shows for 8 seconds (hovering it keeps it up). Undo puts the column back where it was, with its name, account and width.

## 1.7.0

### Added
- **Rename a column.** Right-click its title bar (or use the Columns menu on macOS) → **Rename…**. The name shows on the title bar, in the Columns window and the menu, and is saved as `title` in `settings.json`. Leave it empty to go back to the default name. No page reloads.
- **A color per account.** With two or more accounts, each title bar and each row of the Columns window has a colored dot for its account.
- **Sign In button on title bars.** Every 𝕏 column whose account isn't signed in shows a **Sign In** pill on its title bar, and **Sign In…** at the top of its menu. Signing in from there keeps the other columns as they are.

### Changed
- The sign-in screen always explains itself, even with a single account: "Sign in to 𝕏" (or the account's name) and a reminder to use your username and password, since passkeys and “Sign in with Google/Apple” don't work inside the app.

## 1.6.0

### Added
- **Active column.** The column you last clicked, jumped to or moved has a blue line on its title bar, and these shortcuts act on it:
  - ⌃Tab / ⌃⇧Tab: next / previous column (Ctrl+Tab / Ctrl+Shift+Tab).
  - ⌘[: back (Alt+← or Ctrl+[ on Windows and Linux).
  - ⇧⌘R: reload just that column (Ctrl+Shift+R).
  - ⌥⌘← / ⌥⌘→: move it (Ctrl+Shift+PageUp / PageDown).
- **A real menu bar on macOS:** View (zoom, refresh, fit), **Columns** (each column with ⌘1…⌘9, next/previous, back, reload, scroll to top, move, remove, edit) and Help (keyboard shortcuts, GitHub). The Settings item opens the settings folder.
- **A profile column whose account isn't signed in** keeps its place and shows **Sign in to see this profile** with a **Sign In** button, instead of an empty space (macOS) or disappearing (Windows and Linux). Signing in from there keeps the other columns as they are.
- When the bottom toolbar doesn't fit, its edges fade where more buttons are hidden.

### Changed
- The keyboard shortcuts sheet lists the new shortcuts.
- macOS: the menu bar no longer has New Window or the Find submenu, whose shortcuts (⌘N, ⌘F, ⌘E) belong to XDeck Multi.

## 1.5.0

A pass over navigation, feedback and accessibility in both editions.

### Added
- **Go to a column with ⌘1…⌘9** (Ctrl on Windows and Linux): it scrolls into view, takes the keyboard focus and its title bar flashes.
- **Click a title bar to scroll that column to the top.**
- **Each column shows when it's loading**, with a thin bar under its title, and **when it fails**, with a card that says why and a **Try Again** button, instead of staying blank.
- A fuller menu on each title bar: Back, Back to…, **Reload Column**, Move Left, Move Right, **Remove Column** and Edit Columns….
- **Keyboard Shortcuts** button (?) and ⌘/ to see every shortcut. ⌘E opens Columns, ⌘0 resets the zoom.

### Changed
- The download notice sits at the end of the toolbar, so the buttons no longer shift when a download starts or ends.
- ⌘, and the settings button both open the settings folder directly.
- Taller title bars (30 px) and a bigger Back button.
- The off state of the switches has enough contrast to see (3.5:1 on white).
- macOS: the switches work from the keyboard, and the rows of the Columns sheet have Move Up / Move Down in their menu.
- Windows and Linux: the keyboard focus no longer jumps away while the app updates; the Columns window keeps the focus on the row you moved, closes with Esc from anywhere and blocks the window behind it; an empty account name shows a message under the field.

## 1.4.2

### Added
- **Back button on each column.** After a search, a post or a profile, a ‹ button appears on the column's title bar and takes it back a page, so you can return to the search box. Right-click the title bar for **Back** and **Back to** the column's own page. A refresh starts each column over, without the Back button.

## 1.4.1

### Changed
- **You can follow every video download.** The ⬇︎ button turns into a ring with the percentage while the video downloads, a green ✓ when it's saved and an orange ⚠︎ if it fails (click it to try again).
- The bottom toolbar shows a progress bar with the percentage and megabytes ("45% · 12.0 MB of 40.0 MB"), then **Saved to Downloads** with the file name and **Show in Finder** (or **Show in folder**).
- When a download finishes, the Downloads stack in the Dock bounces and, if XDeck Multi is in the background, its icon asks for attention once (macOS). Windows and Linux show the progress on the taskbar and flash the window when it's done.

## 1.4.0

### Added
- **Download videos and GIFs.** Each video and GIF in an 𝕏 column gets a ⬇︎ button. The app saves the best quality 𝕏 offers to your Downloads folder, named after the account and the post (`x-NASA-1234567890.mp4`), and a notice in the toolbar shows the file. Only files from 𝕏's video server are downloaded, and nothing is overwritten.

## 1.3.0

The Windows and Linux edition catches up with macOS.

### Added
- A title bar on each column with its type, its name (a search shows its query) and its account (Windows and Linux).
- Drag a column by its title bar to move it: the whole column follows the pointer, the others slide out of its way, and the slot it will land in stays marked. Honors reduced motion. Right-click a title bar for **Move Left**, **Move Right** and **Edit Columns…**, or press Alt+← / Alt+→ on a focused title bar (Windows and Linux).
- **Columns** window to add, remove and reorder columns, with search columns from a query such as `from:NASA` and new accounts. Changes apply right away and are saved to `settings.json` (Windows and Linux).
- The sign-in screen shows which account comes next ("Account 2 of 3") (Windows and Linux).

### Changed
- Redesigned bottom toolbar, as on macOS: icon buttons with tooltips, the zoom level as a percentage, grouped controls (Windows and Linux).
- Zoom moves in 10% steps between 50% and 250% (Windows and Linux).
- Moving, adding or removing columns never reloads the pages of the columns that stay; 𝕏's side navigation moves to the new first column in place (Windows and Linux).
- Clearer settings prompt and error screen (Windows and Linux).

### Removed
- The "Buy me a coffee" button from the Windows and Linux toolbar, as on macOS since 1.0.0.

## 1.2.1

### Fixed
- Moving a column no longer reloads pages. When a column becomes (or stops being) an account's first column, 𝕏's side navigation now appears or hides in place (macOS).

## 1.2.0

### Added
- Search columns from the Columns window: pick **Search**, type a query such as `from:NASA`, and the column shows the latest posts (macOS).
- Right-click a column's title bar to **Move Left** or **Move Right**, also available to VoiceOver (macOS).
- The sign-in screen shows which account comes next ("Account 2 of 3").
- A clear error screen with an **Open Settings Folder** button when `settings.json` can't be read (macOS).

### Changed
- Dragging a column now moves the whole column: it follows the cursor, the others slide out of its way, and the slot it will land in stays marked. No column reloads until the drop. Honors **Reduce motion** (macOS).
- Redesigned bottom toolbar: real buttons with icons and tooltips for zoom, refresh, fit and settings instead of shortcut labels, the zoom level as a percentage (click to reset), and grouped controls (macOS).
- Zoom moves in 10% steps between 50% and 250%.
- Search columns are named after their query, with a magnifying glass, in the title bars and the Columns window (macOS).
- The Hide Ads and dark mode switches respond to clicks on their label too and work with VoiceOver (macOS).
- Clearer wording in the settings prompt.

### Fixed
- macOS's window tab bar no longer takes space above the columns.

## 1.1.0

### Added
- Drag a column by its title bar and drop it on another column's title bar to move it, right in the main window (macOS). A line shows where it will land, and the new order is saved to `settings.json`.

## 1.0.0

### Added
- Multiple 𝕏 accounts in the same window: each column can use a different account through the `account` field in `settings.json`.
- Isolated, persistent login session per account.
- Guided sign-in for each account, with a banner showing which account is being signed in and a "Skip for now" option.
- **Columns** button in the bottom toolbar to add, remove and reorder columns without editing `settings.json` (macOS). Changes apply right away.
- A title bar on each column with its type and the account's @handle (macOS).
- `search` column type: 𝕏's Explore page, with its search box.
- Windows and Linux edition (Electron + TypeScript) with the same settings and the same page scripts.

### Changed
- Renamed to XDeck Multi, with its own bundle identifier (`com.danielcamposlozada.XDeckMulti`) so it can be installed next to the original XDeck.
- Settings now live in `~/.config/XDeckMulti/`.
- The update check and the GitHub button point to this fork.
- 𝕏's iPhone-style navigation bar at the bottom of narrow columns is hidden, and only the first column of each account keeps the floating Post button.
- Fewer redraws: the console messages 𝕏 writes no longer redraw every column, and a removed column frees its memory.

### Fixed
- The app no longer stays on the login screen after signing in: 𝕏 removed the attributes the app used to find the profile link.

### Removed
- The "Buy me a coffee" button.
