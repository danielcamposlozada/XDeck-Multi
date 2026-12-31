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

  /** A Typography piece or a Post Font of shared/skins.json. */
  type TypographyId = string;
  type PostFontId = string;

  /** A card of the theme grid: the theme's name and its preview's colors. */
  interface ThemeCard {
    id: string;
    name: string;
    bg: string;
    fg: string;
    brand: string;
  }

  /**
   * How the host page paints the current skin and typography: data attributes on <html> and CSS
   * custom properties (skins.css reads them). Skin "none" has no variables, so 1.13.0's look stays.
   */
  interface HostLook {
    skin: string;
    variant: string;
    /** The extras that are on. */
    extras: string[];
    typography: string;
    /** The typography has a numeric or a control face (else those keep the system font). */
    hasNumeric: boolean;
    hasControl: boolean;
    /** Chrome words skins.css switches on: marker.type, loading.style, button.style, sheet.heading.decoration. */
    marker: string;
    loading: string;
    button: string;
    heading: string;
    /** The decorative column index before the icon, and Béton's column metrics. */
    index: 'numeral' | 'coordinate' | null;
    metrics: boolean;
    vars: Record<string, string>;
  }

  /** A skin card of the Skins sheet. */
  interface SkinCard {
    id: string;
    name: string;
    description: string;
    isCustomized: boolean;
    /** The miniature's colors and fonts, as CSS variables (--pv-…). */
    preview: Record<string, string>;
  }

  /** The Skins sheet, while it is open. */
  interface SkinsSheet {
    cards: SkinCard[];
    skin: string;
    skinName: string;
    variants: { id: string; name: string }[];
    variant: string;
    /** Day/Night variants follow Appearance; disabled while a theme sets the mode. */
    variantsFollowAppearance: boolean;
    variantsDisabled: boolean;
    extras: { id: string; name: string; hint: string; isOn: boolean }[];
    themes: ThemeCard[];
    theme: string;
    /** null is Skin Default. */
    accent: string | null;
    /** The skin's own accent, for the Skin Default swatch. */
    skinBrand: string;
    accents: { name: string; color: string }[];
    /** Typography cards, each with the CSS variables that draw it in its fonts. */
    typographies: { id: string; name: string; vars: Record<string, string> }[];
    /** The checked Typography card; null when the variant's own unlisted piece is in use ("Skin Default"). */
    typography: string | null;
    /** Shown first when the skin's own piece isn't listed. */
    defaultTypography: { name: string; vars: Record<string, string> } | null;
    postFonts: { id: string; name: string; family: string; weight: string }[];
    postFont: string;
    canReset: boolean;
  }

  /**
   * The launch screen: it covers the window while each account's session is checked, so the login
   * page only shows for an account that really needs it (SplashView in the macOS edition).
   */
  interface HostSplash {
    /** Such as "6 columns · 2 accounts". */
    fact: string;
    version: string;
  }

  type HostState = HostModeState & { splash: HostSplash | null };

  type HostModeState =
    | { mode: 'loading'; background: string; look: HostLook }
    | {
        mode: 'login';
        background: string;
        /** The skin and the app's own fonts. */
        look: HostLook;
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
        look: HostLook;
        isDarkMode: boolean;
        isDarkModeUpdating: boolean;
        /** Light, Dark or Match System (the switch's right-click menu). */
        appearance: 'light' | 'dark' | 'system';
        /**
         * What sets 𝕏's mode ("Nord theme", "Slab variant"); the switch and its menu are disabled
         * meanwhile. null when Appearance does.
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
        /** The Skins sheet, while it is open. */
        skins: SkinsSheet | null;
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
        /** The Replies sheet, while it's open. */
        replies: RepliesSheet | null;
        /** How many chosen replies wait, for the toolbar's Replies button. */
        replyCount: number;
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
    | { mode: 'error'; background: string; look: HostLook; message: string; settingsPath: string };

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

  /** A picture or video of a reply. */
  interface ReplyFile {
    /** Its name in replies-media. */
    name: string;
    title: string;
    isVideo: boolean;
    /** A data: URL, or null when there's no thumbnail. */
    thumbnail: string | null;
  }

  /** A thread or post out of the list. */
  interface FinishedCard {
    id: string;
    title: string;
    text: string;
    /** The @name it was posted with. */
    postedAs: string | null;
  }

  /** An account of the deck on the Replies sheet. */
  interface ReplyAccount {
    key: string;
    name: string;
    /** A data: URL, or null until there's one. */
    photo: string | null;
  }

  /** 𝕏's page for the draft being posted, over the list. */
  interface ReplyComposer {
    account: ReplyAccount;
    isReply: boolean;
    phase: 'writing' | 'posted' | 'unsure';
    files: 'ready' | 'adding' | 'failed';
    /** The posts being written: several in a thread. */
    postCount: number;
    /** The name 𝕏 shows on the reply, when it isn't the account's. */
    otherName: string | null;
  }

  /** A thread on the Replies sheet, with its reply. */
  interface ReplyCard {
    id: string;
    name: string;
    /** "@name", or null when unknown. */
    handle: string | null;
    /** "3h · 223 replies · 1.2K likes · 77K views" */
    detail: string;
    text: string;
    why: string;
    reply: string;
    /** As 𝕏 counts it. */
    length: number;
    /** The file the batch asked for by name; shown until there is one. */
    clip: string;
    files: ReplyFile[];
    /** The account it goes out with; null until the user says which. */
    account: string | null;
    /** Left 𝕏's page without a sign of the post: the card asks whether it was posted. */
    isOpened: boolean;
    /** Whoever chose it looked at the profile and it has no "Automated" label. */
    isProfileChecked: boolean;
  }

  /** A post of the user's own, waiting. */
  /** Another post of a thread, after the first one. */
  interface PartCard {
    id: string;
    text: string;
    length: number;
    files: ReplyFile[];
  }

  interface PostCard {
    id: string;
    text: string;
    length: number;
    why: string;
    /** The file the batch asked for by name; shown until there is one. */
    clip: string;
    files: ReplyFile[];
    parts: PartCard[];
    canAddPart: boolean;
    /** The account it goes out with; null until the user says which. */
    account: string | null;
    /** Left 𝕏's page without a sign of the post: the card asks whether it was posted. */
    isOpened: boolean;
    /** "$0.015", or null when it can't go out by the API (a file to attach, no connected account). */
    price: string | null;
    /** It was sent and 𝕏's answer never came: it may be up. */
    isUnknown: boolean;
    isPublishing: boolean;
  }

  interface RepliesSheet {
    cards: ReplyCard[];
    posts: PostCard[];
    finished: FinishedCard[];
    maxFiles: number;
    /** The last card taken off the list, for Undo. */
    undoId: string | null;
    /** Threads found that nobody has chosen from yet. */
    foundCount: number;
    /** Copy for Claude has something to hand over. */
    canCopy: boolean;
    /** Chosen threads that got too old and left the list on their own. */
    agedCount: number;
    /** "$0.16 of $5.00 spent in the last 31 days", and the share of it from 0 to 1. */
    spent: string;
    spentShare: number;
    /** The user's limit, in dollars. */
    capDollars: number;
    /** "Up to $0.16 each time" */
    runCost: string;
    hasKey: boolean;
    canSearch: boolean;
    isSearching: boolean;
    accounts: ReplyAccount[];
    /** The key of the one the user usually replies from; null until they say. */
    mainAccount: string | null;
    composer: ReplyComposer | null;
    clientId: string;
    /** The callback address to register in 𝕏's developer console. */
    callbackUrl: string;
    /** The @name connected to publish as, for the account chosen; null for none. */
    connectedAs: string | null;
    searches: string;
    minReplies: number;
    maxAgeHours: number;
    criteria: string;
    message: { text: string; isError: boolean } | null;
    /** replies.json couldn't be read: nothing here works until it's fixed. */
    isBroken: boolean;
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
    | { type: 'skins-open' }
    | { type: 'skins-close' }
    | { type: 'replies-open' }
    | { type: 'replies-close' }
    | { type: 'replies-find' }
    /** Copies the threads that need a reply, to write them elsewhere. */
    | { type: 'replies-copy' }
    /** Adds the batch on the clipboard. */
    | { type: 'replies-paste' }
    /** Adds a thread by its address, or a post of the user's own when url is empty. */
    | { type: 'replies-add'; url: string; text: string }
    | { type: 'replies-set-key'; key: string }
    | { type: 'replies-remove-key' }
    | { type: 'replies-settings'; searches: string; minReplies: number; maxAgeHours: number; criteria: string }
    | { type: 'replies-cap'; dollars: number }
    /** The account the user usually replies from, or with an id, the one of that draft. */
    | { type: 'replies-account'; account: string; id: string | null }
    /** Where 𝕏's page goes on the sheet. */
    | { type: 'composer-bounds'; x: number; y: number; width: number; height: number }
    | { type: 'composer-back' }
    | { type: 'composer-posted' }
    | { type: 'composer-view' }
    | { type: 'composer-retry' }
    | { type: 'composer-show-files' }
    | { type: 'replies-client-id'; clientId: string }
    /** 𝕏's own page to allow publishing as the chosen account. */
    | { type: 'replies-connect' }
    | { type: 'replies-disconnect' }
    | { type: 'post-edit'; id: string; text: string }
    /** Publishes it by the API; the price is the one the button showed. */
    | { type: 'post-add-part'; id: string }
    | { type: 'post-edit-part'; id: string; text: string }
    | { type: 'post-remove-part'; id: string }
    | { type: 'post-publish'; id: string; text: string; price: string }
    | { type: 'post-open'; id: string }
    | { type: 'post-done'; id: string; result: 'posted' | 'skipped' }
    | { type: 'reply-edit'; id: string; text: string }
    /** 𝕏's own reply window with the text in it, or the thread. The user posts there. */
    | { type: 'reply-open'; id: string; page: 'reply' | 'thread' }
    /** Chooses pictures or videos for a reply or a post. */
    | { type: 'reply-add-files'; id: string }
    /** Files dropped on the card, by their paths. */
    | { type: 'reply-drop-files'; id: string; paths: string[] }
    | { type: 'reply-remove-file'; id: string; name: string }
    /** From Finished, or Undo. */
    | { type: 'reply-put-back'; id: string }
    /** Takes the thread off the list; automated hides the account for good. */
    | { type: 'reply-done'; id: string; result: 'posted' | 'skipped' | 'automated' }
    | { type: 'set-skin'; skin: string }
    /** A locked skin stores it; Day/Night set Appearance. */
    | { type: 'set-variant'; variant: string }
    | { type: 'set-extra'; extra: string; isOn: boolean }
    /** Deletes the current skin's customization. */
    | { type: 'reset-skin' }
    | { type: 'set-theme'; theme: string }
    /** null is Skin Default. */
    | { type: 'set-accent'; accent: string | null }
    /** null is Skin Default (the variant's own piece). */
    | { type: 'set-typography'; typography: TypographyId | null }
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
  /** Files dropped on a reply's or a post's card. */
  dropFiles(id: string, files: File[]): void;
  reportLayout(layout: XDeckIpc.HostLayout): void;
  /** null when the drag is over. */
  reportDragFrame(frame: XDeckIpc.DragFrame | null): void;
}

interface Window {
  xdeckHost: XDeckHostApi;
}
