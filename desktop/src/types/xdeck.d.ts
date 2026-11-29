// Types shared by the main process, the preload scripts and the host page.
// Kept ambient (no imports or exports) so the host page can use them without a module loader.

declare namespace XDeckIpc {
  interface Rect {
    x: number;
    y: number;
    width: number;
    height: number;
  }

  interface VersionInfo {
    /** MAJOR.MINOR.PATCH, for example "1.3.0". */
    current: string;
    isDev: boolean;
    /** Set when a newer release exists on GitHub. */
    latest: string | null;
  }

  type ThemeId = 'x' | 'nord' | 'dracula' | 'solarizedDark' | 'solarizedLight' | 'sepia' | 'highContrast'
    | 'catppuccinMocha' | 'catppuccinLatte' | 'tokyoNight' | 'gruvboxDark' | 'gruvboxLight' | 'rosePine' | 'oneDark' | 'everforest';

  type TypographyId = 'system' | 'technical' | 'plex' | 'character' | 'editorial' | 'softSerif';
  type PostFontId = 'x' | 'system' | 'inter' | 'atkinson' | 'plexSans' | 'literata' | 'sourceSerif';

  /** A card of the Themes sheet: the theme's name and its preview's colors. */
  interface ThemeCard {
    id: ThemeId;
    name: string;
    bg: string;
    fg: string;
    brand: string;
  }

  /** The Themes sheet, while it is open. */
  interface ThemesSheet {
    cards: ThemeCard[];
    theme: ThemeId;
    /** null is Theme Default. */
    accent: string | null;
    /** The accent swatches after Theme Default. */
    accents: { name: string; color: string }[];
    /** The app's fonts (Typography cards, drawn in their own fonts by host.css). */
    typographies: { id: TypographyId; name: string }[];
    /** The font of 𝕏's pages (Post Font list, each name in its own font). */
    postFonts: { id: PostFontId; name: string }[];
    postFont: PostFontId;
  }

  type HostState =
    | { mode: 'loading'; background: string; typography: TypographyId }
    | {
        mode: 'login';
        background: string;
        /** The app's own fonts (Typography): host.css switches them with data-typography on <html>. */
        typography: TypographyId;
        isDarkMode: boolean;
        /**
         * The app's own accent (the chosen one, else the theme's) for fills, the text color on it,
         * and the color for lines and accent-colored text (the accent, or a darker one where it's too
         * light to read on the app's background, like lime on white).
         */
        accent: string;
        onAccent: string;
        accentText: string;
        /** The account being signed in, named in the banner; null for the default account ("Sign in to 𝕏"). */
        accountLabel: string | null;
        /** "Account 2 of 3", when there is more than one account. */
        progress: string | null;
        canSkip: boolean;
      }
    | {
        mode: 'deck';
        background: string;
        typography: TypographyId;
        isDarkMode: boolean;
        isDarkModeUpdating: boolean;
        /** Light, Dark or Match System (the switch's right-click menu). */
        appearance: 'light' | 'dark' | 'system';
        /**
         * The theme that sets 𝕏's mode, by name ("Nord"); the switch and its menu are disabled
         * meanwhile. null with 𝕏 Default.
         */
        themeLock: string | null;
        /**
         * The app's own accent (the chosen one, else the theme's) for fills, the text color on it,
         * and the color for lines and accent-colored text (the accent, or a darker one where it's too
         * light to read on the app's background, like lime on white).
         */
        accent: string;
        onAccent: string;
        accentText: string;
        /** The Themes sheet, while it is open. */
        themes: ThemesSheet | null;
        hideAds: boolean;
        /** Total width of the columns, in CSS pixels of the host page. */
        contentWidth: number;
        /**
         * The gap on the right of every column where the page shows through and its divider can be
         * dragged (6), or 0 when fewer than two columns are on screen (no dividers).
         */
        gutter: number;
        isWindowFittingEnabled: boolean;
        zoomPercent: number;
        canZoomIn: boolean;
        canZoomOut: boolean;
        /** The columns in order, with where their title bars go. */
        columns: ColumnInfo[];
        /** The Columns window, while it is open. */
        dialog: ColumnsDialog | null;
        /** The Rename Column sheet, while it is open: the column and its current name. */
        rename: { id: number; title: string } | null;
        /** The Go to Column or Search sheet (Ctrl+K), while it is open. */
        quickSearch: QuickSearch | null;
        /** The Undo toast after Remove Column: the removed column's name. */
        undo: { title: string; serial: number } | null;
        /** The Keyboard Shortcuts sheet is open. */
        isShortcutsOpen: boolean;
        /** The last video download. */
        notice: Notice | null;
        /** The unread counts' sum on the taskbar ("23", "23+"); "" for none. Windows shows it as an overlay icon the host page draws. */
        badge: string;
        version: VersionInfo;
      }
    | { mode: 'error'; background: string; typography: TypographyId; message: string; settingsPath: string };

  type ColumnIcon =
    | 'forYou'
    | 'following'
    | 'notifications'
    | 'profile'
    | 'search'
    | 'custom'
    | 'searchQuery';

  interface ColumnInfo {
    /** Stays the same while the app runs, even when the column moves. */
    id: number;
    title: string;
    icon: ColumnIcon;
    /** The account's @handle, or its name until it signs in. */
    handle: string | null;
    /** The column's `account` as settings.json has it; null for the default account. */
    accountName: string | null;
    /** Position and width in the scrollable row of columns; width 0 when hidden. */
    x: number;
    width: number;
    /** The column's own width in points at 100% zoom, without the side header (the divider's value). */
    points: number;
    /** What Reset Width (or a double-click on the divider) gives it, in points at 100% zoom. */
    defaultPoints: number;
    /** settings.json gives the column a `width`, so Reset Width has something to reset. */
    hasCustomWidth: boolean;
    /** The column moved on from the page it opened with (a search, a post, a profile…). */
    canGoBack: boolean;
    /** The main frame is loading (first load, refresh, Back to…, Try Again). */
    isLoading: boolean;
    /**
     * Why the page isn't showing: it couldn't load, its page process died or it stopped
     * responding. The column shows an error card instead of the page.
     */
    loadError: ColumnError | null;
    /** The column the keyboard shortcuts act on: its page or title bar was last used. */
    isActive: boolean;
    /** A profile column whose account isn't signed in: it shows a Sign In card instead of a page. */
    needsSignIn: boolean;
    /**
     * An 𝕏 column (any type) of an account that was skipped or isn't signed in: its title bar
     * shows a Sign In chip.
     */
    isSignedOut: boolean;
    /** The account's dot color, when the deck uses two or more accounts. */
    accountColor: string | null;
    /** "Refreshes every 5 minutes." while Auto Refresh is on, for the title bar's tooltip; else null. */
    autoRefresh: string | null;
    /**
     * The account's unread count on its pill ("3", "20+"), on one column per account (its
     * Notifications column, else its first); null for no pill (0, another column, or turned off).
     */
    unread: string | null;
  }

  /** What a column's error card says, and its button. */
  interface ColumnError {
    /** "Couldn't load this column", "This column stopped", "This column isn't responding". */
    title: string;
    detail: string;
    /** "Try Again" or "Reload". */
    action: string;
  }

  /** Go to Column or Search (Ctrl+K). The host page lists the columns that match what's typed. */
  interface QuickSearch {
    /**
     * The deck's accounts by key ("" is the default one), named as in the Columns window, for the
     * search row ("Search with"); empty with one account.
     */
    accounts: { key: string; name: string }[];
    /** The account picked when it opens: the active column's. */
    account: string;
    /** Opened with Ctrl+K from a column's page, which gets the keyboard back on Cancel. */
    isFromPage: boolean;
  }

  interface ColumnsDialogRow {
    title: string;
    subtitle: string | null;
    icon: ColumnIcon;
    account: string | null;
    /** The account's dot color, when the columns use two or more accounts. */
    accountColor: string | null;
  }

  interface ColumnsDialog {
    rows: ColumnsDialogRow[];
    /** Account names already used by some column, in order. */
    accounts: string[];
    error: string | null;
  }

  interface Notice {
    kind: 'working' | 'done' | 'failed';
    text: string;
    /** "45% · 12.0 MB of 40.0 MB" while downloading, then the file name or what to do next. */
    detail: string | null;
    /** Share done, or null while unknown. */
    fraction: number | null;
    /** The saved file can be shown in the file manager. */
    canShowFile: boolean;
  }

  type NewColumnType = 'forYou' | 'following' | 'notifications' | 'profile' | 'search' | 'custom';

  type HostAction =
    | { type: 'skip-login' }
    | { type: 'toggle-dark-mode' }
    /** Right-click on the dark-mode switch: Light, Dark, Match System. */
    | { type: 'appearance-menu' }
    | { type: 'toggle-hide-ads' }
    | { type: 'open-settings-folder' }
    | { type: 'zoom'; direction: 'in' | 'out' | 'reset' }
    | { type: 'refresh' }
    | { type: 'fit-window' }
    | { type: 'column-menu'; id: number }
    | { type: 'column-back'; id: number }
    | { type: 'column-retry'; id: number }
    | { type: 'column-scroll-top'; id: number }
    /** The title bar or the card of a column was clicked or dragged. */
    | { type: 'column-activate'; id: number }
    /**
     * The Sign In card of a profile column, the Sign In chip of a title bar or its menu's Sign In…:
     * sign in to the column's account, then back to the deck.
     */
    | { type: 'column-sign-in'; id: number }
    | { type: 'move-column'; id: number; delta: -1 | 1 }
    | { type: 'reorder-columns'; order: number[] }
    /** A divider is being dragged: the column's width so far, in points at 100% zoom. Not saved. */
    | { type: 'column-resize'; id: number; width: number }
    /** The divider drag was cancelled: the columns go back to their saved widths. */
    | { type: 'column-resize-cancel' }
    /** Dropping a divider, a key on it or a double-click: saves the width (null is the default width). */
    | { type: 'column-set-width'; id: number; width: number | null }
    | { type: 'columns-open' }
    | { type: 'shortcuts-open' }
    | { type: 'shortcuts-close' }
    | { type: 'themes-open' }
    | { type: 'themes-close' }
    | { type: 'set-theme'; theme: ThemeId }
    /** null is Theme Default. */
    | { type: 'set-accent'; accent: string | null }
    | { type: 'set-typography'; typography: TypographyId }
    | { type: 'set-post-font'; postFont: PostFontId }
    | { type: 'columns-cancel' }
    | { type: 'rename-cancel' }
    /** Empty goes back to the default name. */
    | { type: 'rename-save'; title: string }
    | { type: 'columns-save' }
    | { type: 'quick-search-cancel' }
    /** A column's row in Go to Column or Search: close it and go to that column. */
    | { type: 'quick-open-column'; id: number }
    /** A search column right after the active one; `account` is an account key. */
    | { type: 'quick-search-add'; text: string; account: string }
    | { type: 'undo-remove' }
    /** The pointer is over the Undo toast, which pauses its timer. */
    | { type: 'undo-hover'; isHovering: boolean }
    | {
        type: 'columns-add';
        columnType: NewColumnType;
        /** The search query or the custom URL, depending on the type. */
        text: string;
        /** null for the default session. */
        account: string | null;
      }
    | { type: 'columns-remove'; index: number }
    | { type: 'columns-move'; index: number; delta: -1 | 1 }
    | { type: 'show-downloaded-file' }
    | { type: 'dismiss-notice' }
    /** The overlay icon for the taskbar badge `text`, as a PNG data URL (Windows). */
    | { type: 'badge-image'; text: string; dataUrl: string }
    /** `update` is the release page of the newer version the update check found. */
    | { type: 'open-link'; link: 'github' | 'release' | 'update' };

  /** Where the dragged column and the ones around it are right now, in content coordinates. */
  interface DragFrame {
    draggedId: number;
    positions: { id: number; x: number }[];
  }

  /** Where the host page wants the web views: the login area or the columns area. */
  interface HostLayout {
    area: Rect;
    scrollLeft: number;
  }
}

interface XDeckHostApi {
  onState(callback: (state: XDeckIpc.HostState) => void): void;
  onScrollBy(callback: (deltaX: number) => void): void;
  /**
   * Ctrl+1…9, Ctrl+Tab: scroll the column into view and flash its title bar. At launch, the
   * column that was active last time only scrolls into view (`flash` false).
   */
  onFocusColumn(callback: (id: number, flash: boolean) => void): void;
  send(action: XDeckIpc.HostAction): void;
  reportLayout(layout: XDeckIpc.HostLayout): void;
  /** null when the drag is over. */
  reportDragFrame(frame: XDeckIpc.DragFrame | null): void;
}

interface Window {
  xdeckHost: XDeckHostApi;
}
