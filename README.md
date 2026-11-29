<div align="center">
  <img src=".github/assets/icon.png" width="128" alt="XDeck Multi icon">
  <h1>XDeck Multi</h1>
  <p><b>A TweetDeck-style 𝕏 client for macOS, Windows and Linux, with several accounts in one window.</b></p>
  <p><b>English</b> · <a href="README.es.md">Español</a></p>
  <a href="https://github.com/danielcamposlozada/XDeck-Multi/releases/latest"><img src="https://img.shields.io/github/v/release/danielcamposlozada/XDeck-Multi?style=flat-square" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-blue?style=flat-square" alt="Platforms">
  <a href="https://github.com/danielcamposlozada/XDeck-Multi/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/danielcamposlozada/XDeck-Multi/ci.yml?style=flat-square&label=CI" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/danielcamposlozada/XDeck-Multi?style=flat-square" alt="License"></a>
  <br><br>
  <img src=".github/assets/hero-dark.png" width="900" alt="XDeck Multi in dark mode with four columns side by side: posts from NASA, the International Space Station, GitHub and Figma">
</div>

> [!NOTE]
> XDeck Multi is a fork of [XDeck](https://github.com/morishin/XDeck) by [Shintaro Morikawa](https://github.com/morishin). It adds multiple accounts, a column editor, a Search column and a Windows and Linux edition.

## Why XDeck Multi?

- **TweetDeck is gone for most people.** X Pro needs a paid plan. XDeck Multi shows your timeline, notifications, lists and searches side by side with a free account.
- **One window for every account.** Personal and work accounts each get their own columns, their own login and their own Post button. No more logging out and in.
- **No API keys, no server.** Each column is x.com itself, so everything X offers keeps working, and your data only goes to X.

## Features

### Columns
- For You, Following, Notifications, Profile, Search, and any 𝕏 page you want (a list, a search, a community).
- Search columns: type a query like `from:NASA` when adding a column and it shows the latest posts.
- **Columns** button: add, remove and reorder columns. Changes show up right away.
- Drag a column by its title bar to move it right in the window: the whole column follows the cursor and the others slide out of its way. Right-click a title bar to move it one place over. No page reloads while you rearrange.
- When a column moves on from its own page (a search, a post, a profile), a ‹ button on its title bar takes it back a page. Right-click the title bar to go back to the column's own page.
- A title bar on each column with its type and account. With two or more accounts, a colored dot tells them apart. Right-click → **Rename…** to give a column your own name.
- Drag the edge between two columns to make a column wider or narrower (240–900). Double-click the edge to go back to the default width.
- ⌘K: type part of a column's name to jump to it, or a query to add a search column next to the one you're using.
- XDeck Multi reopens where you left it: same window size, position and screen, and the same active column.
- If a column's page closes (often to free memory), it reloads on its own.
- Unread counts: a pill in your accent color on each account's Notifications column (or its first column) and the total on the Dock or taskbar icon. Turn it off with **Show Unread Counts**.
- **Auto Refresh** per column (right-click its title bar): every 1, 5 or 15 minutes, only while you're not reading or writing in it.
- Light, Dark or **Match System**: right-click the dark mode switch.
- **Themes** (in **Skins → Customize**): Nord, Dracula, Solarized Dark and Light, Sepia, High Contrast, Catppuccin Mocha and Latte, Tokyo Night, Gruvbox Dark and Light, Rosé Pine, One Dark and Everforest, plus an accent color of your choice (lime by default, or 𝕏 Blue and five more). They recolor 𝕏's pages and the app's own bars, and keep links readable on light pages.
- **Typography** for the app's titles, sheets and numbers (System, Technical, Plex, Character, Editorial, Soft Serif) and a **Post Font** for 𝕏's pages (Inter, Atkinson Hyperlegible Next, IBM Plex Sans, Literata, Source Serif 4 or the system font). All fonts ship with the app under the SIL Open Font License.
- Right-click a link to a profile or post: **Open Link in New Column**, **Open Link in Column ▸** or **Open Link in Browser**.
- Columns show an outline of their posts while they load, then fade in once 𝕏 has drawn them.
- Removed a column by mistake? Click **Undo** in the notice that shows for a few seconds.
- Opening a photo or video expands that column to the full window.

### Skins
Change the whole look in one click: colors, type, borders, title bars and a few effects inside 𝕏's pages. Open **Skins** in the toolbar (View → Skin on macOS).

![The six skins side by side: Broadsheet Ink, Broadsheet Color, Neon Drift, Root, Monolith and Glasshouse](.github/assets/skins/all-skins.jpg)

| Skin | Look | Variants |
|---|---|---|
| **Broadsheet Ink** | A morning paper: ink on paper, serif headlines, a fine paper grain. Photos and videos in grayscale (optional) | Day, Night |
| **Broadsheet Color** | The weekend edition: ivory paper, vermilion and navy | Day, Night |
| **Neon Drift** | Night city: coral-to-gold gradients, or acid lime and ultraviolet | Sunset Strip, Acid |
| **Root** | A terminal: IBM Plex Mono everywhere, a `>` prompt on the active column | Green, Amber |
| **Monolith** | Brutalist: black slab with huge column numbers, raw concrete with a ruler, or candy colors with hard shadows | Slab, Béton, Candy Block |
| **Glasshouse** | Early-2000s glass: translucent bars over an aurora, gel buttons and glowing orbs | Day, Night |

Day/Night skins follow the app's light or dark mode. Each skin remembers what you change under **Customize** (theme, accent, typography and post font), and **𝕏 Default** keeps the look you had before.

### Multiple accounts
- Each column can use a different 𝕏 account.
- A column whose account isn't signed in shows a **Sign In** button on its title bar. Sign in with your username and password: passkeys and “Sign in with Google/Apple” don't work inside the app.
- Every account keeps its own isolated, persistent session.
- Guided login, one account at a time, showing which account comes next, with a "Skip for Now" option.
- The first column of each account keeps the Post button, so you always post from the right account.

### Reading
- Hide ads and promoted posts with one switch.
- Light and dark mode.
- **Download videos and GIFs** with the ⬇︎ button on each one. They're saved to your Downloads folder in the best quality 𝕏 offers, with the progress on the button and in the toolbar.
- Zoom in and out of every column at once, and refresh them all, from the bottom toolbar or the keyboard.
- 𝕏's mobile navigation bar is hidden, so narrow columns show only posts.

## Gallery

#### Skins
![The Skins sheet with the six skins, Root selected, its variants and effects](.github/assets/skins/skins-sheet.jpg)

| | |
|---|---|
| ![Broadsheet Ink](.github/assets/skins/broadsheet-ink.jpg) **Broadsheet Ink** | ![Broadsheet Color](.github/assets/skins/broadsheet-color.jpg) **Broadsheet Color** |
| ![Neon Drift, Sunset Strip](.github/assets/skins/neon-drift.jpg) **Neon Drift** | ![Root, Green](.github/assets/skins/root.jpg) **Root** |
| ![Monolith, Slab](.github/assets/skins/monolith.jpg) **Monolith** | ![Glasshouse, Day](.github/assets/skins/glasshouse.jpg) **Glasshouse** |

#### Add and reorder columns
![The Columns window, with the list of columns and the form to add one](.github/assets/columns-sheet.png)

#### Searches as columns
![A search column with its search box, next to another column](.github/assets/search.png)

## Installation

Download the file for your system from the [latest release](https://github.com/danielcamposlozada/XDeck-Multi/releases/latest).

| System | File |
|---|---|
| macOS 13.3 or later (Apple silicon and Intel) | `XDeck-Multi-<version>-macOS.zip` |
| Windows 10 or later | `XDeck-Multi-Setup-<version>.exe` |
| Linux (x86-64) | `XDeck-Multi-<version>-x86_64.AppImage` or `xdeck-multi_<version>_amd64.deb` |

### First launch

The apps aren't signed by Apple or Microsoft, so the first launch needs one extra step.

- **macOS:** unzip the file and move **XDeck Multi** to Applications. Open it once, then go to **System Settings → Privacy & Security** and click **Open Anyway**.
- **Windows:** if SmartScreen shows "Windows protected your PC", click **More info → Run anyway**.
- **Linux (AppImage):** make it executable with `chmod +x XDeck-Multi-*.AppImage` and open it. On Ubuntu 24.04 and Linux Mint 22 it needs FUSE 2: `sudo apt install libfuse2t64`.
- **Linux (.deb):** `sudo apt install ./xdeck-multi_*_amd64.deb`.

## Usage

### Keyboard shortcuts

On Windows and Linux, use Ctrl instead of ⌘.

| Shortcut | Action |
|---|---|
| ⌘ 1 … ⌘ 9 | Go to column 1–9 |
| ⌃ Tab / ⌃ ⇧ Tab | Next / previous column (Ctrl+Tab / Ctrl+Shift+Tab) |
| ⌘ [ | Back in the active column (Alt+← or Ctrl+[ on Windows and Linux) |
| ⇧ ⌘ R | Reload the active column |
| ⌥ ⌘ ← / ⌥ ⌘ → | Move the active column (Ctrl+Shift+PageUp / PageDown on Windows and Linux) |
| ⌘ + / ⌘ − | Zoom in / out |
| ⌘ 0 or ⌘ . | Reset zoom |
| ⌘ R | Refresh all columns (also F5 on Windows and Linux) |
| ⌘ F | Fit the window to the columns |
| ⌘ E | Edit columns |
| ⌘ K | Go to a column by name, or add a search column |
| ⌘ , | Open the settings folder |
| ⌘ / | Show the keyboard shortcuts |
| Alt ← / Alt → | Move the focused column's title bar left or right (Windows and Linux) |

The active column, the one you last clicked or jumped to, has a line in your accent color on its title bar. On macOS every command is also in the menu bar (View, Columns, Help). Click a column's title bar to scroll it to the top. Right-click it for Back, Reload Column, Move Left/Right, Remove Column and Edit Columns….

### Configuration

The **Columns** button covers adding, removing and reordering columns. Everything else lives in `settings.json`: press ⌘, to open its folder, edit the file and restart the app.

```json
{
  "$schema": "./schema.json",
  "columnWidth": 400,
  "columns": [
    { "type": "forYou" },
    { "type": "search" },
    { "type": "custom", "url": "https://x.com/i/lists/123456789" },
    { "type": "following", "account": "work" },
    { "type": "notifications", "account": "work" }
  ]
}
```

| Field | Meaning |
|---|---|
| `columnWidth` | Width of every column in points. Leave it out to split the window evenly. |
| `type` | `forYou`, `following`, `notifications`, `profile`, `search` or `custom`. |
| `url` | For `custom` columns: any web address, such as a list or a search. |
| `account` | Optional name of the 𝕏 account for that column. Columns with the same name share one login; columns without it use the default login. Not case-sensitive. |
| `title` | Optional name for the column's title bar. Set it with **Rename…** in the title bar's menu. |
| `width` | Optional width in points at 100% zoom (240–900), set by dragging the edge between columns. Older `narrow` / `wide` values still work. |
| `refresh` | Optional: reload the column every `1`, `5` or `15` minutes while you're not using it. Set it with **Auto Refresh** in the title bar's menu. |

Where `settings.json` lives:

| System | Path |
|---|---|
| macOS | `~/Library/Containers/com.danielcamposlozada.XDeckMulti/Data/.config/XDeckMulti/` |
| Windows | `%APPDATA%\XDeckMulti\` |
| Linux | `~/.config/XDeckMulti/` |

## Requirements

- **macOS 13.3 or later.** Separate, persistent sessions for extra accounts need **macOS 14 or later**. On macOS 13 they last until you quit the app, because older WebKit can't keep more than one saved session.
- **Windows 10 or later**, 64-bit.
- **Linux** x86-64 with GTK 3.

## FAQ

**Does it use the 𝕏 API?**
No. Each column is x.com in a web view, and XDeck Multi only adjusts how the page looks. There are no API keys and no rate limits beyond the website's own.

**Is my password safe?**
You log in on x.com itself, inside the app. XDeck Multi never sees or stores your password. Sessions are kept on your computer, one per account.

**Passkeys don't work. Why?**
Passkeys only work in browsers, not inside other apps. Log in with your password and, if you use it, your two-factor code.

**A column stays empty or 𝕏 looks different.**
𝕏 changes its website often. Press ⌘R to refresh. If it's still broken, [open an issue](https://github.com/danielcamposlozada/XDeck-Multi/issues) with a screenshot.

**Can I use it next to the original XDeck?**
Yes. XDeck Multi has its own name, app identifier and settings folder.

## Building from source

### macOS

Needs Xcode 26 or later (the app icon uses the Icon Composer format).

```sh
git clone https://github.com/danielcamposlozada/XDeck-Multi.git
cd XDeck-Multi
xcodebuild -project XDeck.xcodeproj -scheme XDeck -configuration Release -derivedDataPath build \
  CODE_SIGN_STYLE=Manual CODE_SIGN_IDENTITY=- DEVELOPMENT_TEAM= build
open "build/Build/Products/Release/XDeck Multi.app"
```

### Windows and Linux

Needs Node.js 22.12 or later. See [`desktop/README.md`](desktop/README.md) for packaging.

```sh
cd desktop
npm ci
npm start
```

How the two editions work inside is explained in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Contributing

Bug reports and pull requests are welcome. Please open an issue first for larger changes. Both editions share the page scripts in [`shared/`](shared), and `npm run check` in `desktop/` verifies they match the macOS sources.

## Credits

- [XDeck](https://github.com/morishin/XDeck) by [Shintaro Morikawa](https://github.com/morishin), the app this fork is built on.
- Multiple accounts, column editor and the Windows and Linux edition by [Daniel Campos Lozada](https://noamdan.com).

## License

[MIT](LICENSE). XDeck Multi is not affiliated with 𝕏 Corp.
