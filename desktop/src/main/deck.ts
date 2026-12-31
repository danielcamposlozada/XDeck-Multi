// The window: login screens one account at a time, then a row of columns, each a WebContentsView
// with its account's session. The port of ContentView, LoginView and WebView from the macOS edition.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import {
  BaseWindow,
  Menu,
  WebContentsView,
  app,
  clipboard,
  dialog,
  ipcMain,
  nativeImage,
  nativeTheme,
  net,
  screen,
  session,
  shell,
  type ContextMenuParams,
  type IpcMainEvent,
  type Session,
  type WebContents,
} from 'electron';
import {
  DEFAULT_WINDOW_HEIGHT,
  DEFAULT_WINDOW_WIDTH,
  accountColors,
  accountKey,
  accountKeys,
  columnIcon,
  columnTitle,
  columnUrl,
  COLUMN_WIDTH_STEP,
  MAX_COLUMN_WIDTH,
  MIN_COLUMN_WIDTH,
  clampColumnWidth,
  columnPoints,
  columnWeight,
  defaultColumnTitle,
  isXColumn,
  normalizeCustomUrl,
  partitionFor,
  profileUrlFor,
  refreshDescription,
  searchColumn,
  searchQuery,
  sideHeaderColumnIndices,
  withColumnRefresh,
  withColumnWidth,
  withColumns,
  type AppConfig,
  type Column,
  type RefreshInterval,
} from './config';
import { combinedFraction, parseVideoRequest, progressText, uniqueVideoPath } from './download';
import {
  COLUMN_GUTTER,
  computeLayout,
  defaultColumnWidth,
  hasDividers,
  hasSlot,
  needsSignIn,
  type LayoutInput,
} from './layout';
import { isLoadFailure, loadErrorText, shouldAutoRecover } from './loading';
import { decideNavigation, isWebUrl, isXLink } from './navigation';
import { LOGIN_REVEAL_DELAY_MS, LOGIN_REVEAL_FALLBACK_MS, SPLASH_MINIMUM_MS, splashFact } from './splash';
import {
  MAX_ZOOM,
  MIN_ZOOM,
  ZOOM_STEP,
  clampZoom,
  defaultBackground,
  isDarkThemeColor,
  isWindowVisible,
  normalizeThemeColor,
  restoredColumnIndex,
  type Appearance,
  type Prefs,
} from './prefs';
import {
  LOGIN_SCRIPTS,
  buildPageScript,
  columnScripts,
  compactScript,
  nightModeScript,
  type ScriptLibrary,
} from './scripts';
import { skeletonCallScript, skeletonDelay, skeletonKind } from './skeleton';
import {
  chromeAt,
  chromeCssVars,
  chromeWord,
  isCustomized,
  isLookThemeId,
  isListedTypography,
  isPostFontId,
  isSkinId,
  lookSkinCallScript,
  lookThemeCallScript,
  postFontCss,
  resolveLook,
  skinById,
  skinPreview,
  themeChoices,
  typographyById,
  typographyCssVars,
  withCustomization,
  withExtra,
  withoutKeys,
  type CustomizationField,
  type Look,
  type SkinData,
} from './skins';
import { ACCENTS, accentTextOn, normalizeAccent, textOnAccent } from './themes';
import { parsePostUrl } from './replies';
import { ReplyTray } from './reply-tray';
import { postFontCallScript, type FontLoader } from './typography';
import { badgeText, parseUnreadCount, unreadPillIndices, unreadText, type UnreadCount } from './unread';
import {
  LATEST_RELEASE_URL,
  REPOSITORY_URL,
  extractVersion,
  isNewerVersion,
  isUpdateCheckDue,
  releaseUrl,
} from './version';

const LOGIN_URL = 'https://x.com/login';
/** The Auto Refresh submenu of the title bar's menu. */
const REFRESH_MENU: readonly { label: string; minutes: RefreshInterval | null }[] = [
  { label: 'Off', minutes: null },
  { label: 'Every Minute', minutes: 1 },
  { label: 'Every 5 Minutes', minutes: 5 },
  { label: 'Every 15 Minutes', minutes: 15 },
];
/** How long Undo stays after Remove Column. */
const UNDO_REMOVE_MS = 8000;
/** Covers the reload plus the theme-color debounce; a fallback if the page never confirms. */
const DARK_MODE_UPDATE_TIMEOUT_MS = 5000;
/** Match System waits this long after the system's appearance changes, in case it changes back. */
const SYSTEM_APPEARANCE_DELAY_MS = 2000;
/** Moving or resizing the window saves where it is once it stays put this long. */
const SAVE_WINDOW_DELAY_MS = 500;
/** How often a running app looks at whether a day has passed since the last update check. */
const UPDATE_CHECK_POLL_MS = 60 * 60 * 1000;
/** Auto Refresh: a column that can't refresh when it's due tries again this much later. */
const AUTO_REFRESH_RETRY_MS = 30_000;
/** How long Auto Refresh waits for a page to say whether it's in use. */
const AUTO_REFRESH_CHECK_TIMEOUT_MS = 5000;
/**
 * Auto Refresh asks the page whether it's at the top and not being written in. The macOS edition
 * uses the same.
 */
const AUTO_REFRESH_CHECK =
  "(() => { const element = document.activeElement; const isEditing = element !== null && (element.matches('input, textarea, [contenteditable]') || element.isContentEditable); return window.scrollY < 5 && !isEditing; })()";

/** XDECK_CAPTURE_DIR (development only, main.ts): the views are captured and the app quits. */
const IS_CAPTURING = !app.isPackaged && process.env.XDECK_CAPTURE_DIR !== undefined;

export interface DeckOptions {
  /** settings.json, or the reason it couldn't be loaded. */
  config: AppConfig | { error: string };
  configDirectory: string;
  settingsPath: string;
  library: ScriptLibrary;
  /** The fonts of Post Font, as data: URLs (typography.ts). */
  loadFont: FontLoader;
  /** shared/skins.json (skins.ts). */
  skins: SkinData;
  prefsPath: string;
  /** Where 𝕏's API key and tokens go, encrypted (the Replies sheet). */
  secretsPath: string;
  prefs: Prefs;
  userAgent: string;
  icon: string | undefined;
  distDirectory: string;
  /** Exit right after the first screen is ready (CI). */
  smokeTest: boolean;
  /** Development aid: go straight to the columns, as if every login was skipped. */
  skipLogins: boolean;
}

type PageInfo = { kind: 'login'; accountKey: string } | { kind: 'column'; id: number };

/** A column and its web view. The id stays the same when the column moves. */
interface ColumnEntry {
  id: number;
  column: Column;
  view: WebContentsView | null;
  url: string | null;
  /** Whether the page hides X's side navigation (it isn't its account's first column). */
  isCompact: boolean;
  /** The main frame is loading a new document (not 𝕏's own in-page navigations). */
  isLoading: boolean;
  /** Why the last load failed, until a load succeeds. */
  loadError: string | null;
  /**
   * The page process died and the column didn't reload it on its own ('stopped'), or the page
   * stopped responding ('unresponsive'). Shows a card with Reload until the column reloads (or,
   * when unresponsive, until the page responds again).
   */
  failure: 'stopped' | 'unresponsive' | null;
  /** When the column last reloaded on its own after its page process died. */
  lastRecoveryAt: number | null;
  /**
   * Reload on a page that isn't responding ends its process first, and loads the page once it's
   * gone; that end isn't a crash.
   */
  isReplacingProcess: boolean;
}

interface VideoDownload {
  url: string;
  fileName: string;
  state: 'downloading' | 'done' | 'failed';
  received: number;
  total: number;
  path: string | null;
}

/** A row of the Columns window: an existing column (with its id) or one added there. */
interface DraftColumn {
  id: number | null;
  column: Column;
}

/** What Undo puts back: the column with all its settings, where it was. */
interface RemovedColumn {
  column: Column;
  index: number;
  /** Changes with every removal, so the host page shows a new toast even for the same name. */
  serial: number;
  timer: NodeJS.Timeout | null;
  /** When the toast goes away, or how long it has left while the pointer is over it. */
  deadline: number;
  remaining: number;
}

interface PageMessage {
  type: string;
  body: string;
}

function parsePageMessage(raw: string): PageMessage | null {
  try {
    const data: unknown = JSON.parse(raw);
    if (typeof data !== 'object' || data === null) return null;
    const { type, body } = data as Record<string, unknown>;
    return typeof type === 'string' && typeof body === 'string' ? { type, body } : null;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export class Deck {
  private readonly window: BaseWindow;
  private readonly host: WebContentsView;
  private readonly pages = new Map<number, PageInfo>();
  private readonly profileUrls = new Map<string, string>();
  private readonly skippedAccountKeys = new Set<string>();
  private readonly preparedSessions = new Set<Session>();
  private entries: ColumnEntry[] = [];
  private nextColumnId = 1;
  private loginView: WebContentsView | null = null;
  /** The launch screen has gone for good; sign-ins started from the deck don't bring it back. */
  private isLaunchSplashDone = false;
  /** The launch screen has been up long enough not to flash. */
  private hasSplashMinimumElapsed = false;
  /** The account whose login page turned out to need the user; the launch screen steps aside for it. */
  private revealedLoginAccountKey: string | null = null;
  /** Decides when the login page under the launch screen needs the user (see showLogin). */
  private loginRevealTimer: ReturnType<typeof setTimeout> | null = null;
  /** The column the keyboard shortcuts act on. */
  private activeColumnId: number | null = null;
  /** The account a profile column's Sign In card is signing in; its login can always be skipped. */
  private signInFromDeckKey: string | null = null;
  private mode: XDeckIpc.HostState['mode'] = 'loading';
  private hostLayout: XDeckIpc.HostLayout | null = null;
  private expandedColumnId: number | null = null;
  /** Where the host page has the columns while one is being dragged. */
  private dragFrame: XDeckIpc.DragFrame | null = null;
  /**
   * While a divider is dragged: the column's width so far (points at 100% zoom), and the widths
   * the other columns had when it started, which they keep until the drop.
   */
  private resizePreview: { id: number; width: number; frozen: Map<number, number> } | null = null;
  private columnsDraft: { rows: DraftColumn[]; error: string | null } | null = null;
  /** The column whose Rename sheet is open. */
  private renamingColumnId: number | null = null;
  private isShortcutsOpen = false;
  private isSkinsOpen = false;
  private isRepliesOpen = false;
  private readonly replyTray: ReplyTray;
  /**
   * The Go to Column or Search sheet (Ctrl+K), while it is open, and the page that had the keyboard
   * before (null when it was the host page), which gets it back on Cancel.
   */
  private quickSearch: { returnFocus: WebContents | null } | null = null;
  /** The last column removed with Remove Column, while its Undo toast shows. */
  private removedColumn: RemovedColumn | null = null;
  private undoSerial = 0;
  /** Each account's latest unread count (from any of its columns' page titles), by account key. */
  private readonly unreadCounts = new Map<string, UnreadCount>();
  /** What the dock or taskbar badge shows now ("" for none). */
  private badge = '';
  /** The Auto Refresh timer of each column that has it on, by column id, and the interval it's for. */
  private readonly refreshTimers = new Map<number, { minutes: RefreshInterval; timer: NodeJS.Timeout }>();
  /** Video downloads of this session, newest last. */
  private downloads: VideoDownload[] = [];
  /** The last finished download stays in the toolbar for a while. */
  private finishedDownload: VideoDownload | null = null;
  private noticeTimer: NodeJS.Timeout | null = null;
  private lastProgressUpdate = 0;
  private background: string;
  private isDarkModeUpdating = false;
  private darkModeTimer: NodeJS.Timeout | null = null;
  /** Match System: the system's dark mode as last applied (null: not yet), and the debounce timer. */
  private appliedSystemDark: boolean | null = null;
  private systemAppearanceTimer: NodeJS.Timeout | null = null;
  /** 𝕏 Default was just chosen after a theme: the Appearance setting gets 𝕏's mode back. */
  private isRestoringAppearance = false;
  private latestVersion: string | null = null;
  private lastUpdateCheckAt: number | null = null;
  private isCheckingForUpdate = false;
  private updateTimer: NodeJS.Timeout | null = null;
  /** The window fits the columns by itself only on the first launch, before any window was saved. */
  private hasFitWindow: boolean;
  private isFinishingSmokeTest = false;
  private savePrefsTimer: NodeJS.Timeout | null = null;
  /** The saved active column is made active once, when the columns first show. */
  private hasRestoredActiveColumn = false;
  /** That column, to bring into view once the host page has placed the columns. */
  private revealColumnId: number | null = null;

  constructor(private readonly options: DeckOptions) {
    this.background = this.placeholderBackground(options.prefs.isDarkMode);
    // Where the window was last time, if enough of it is on a screen there is now; else the
    // default size, centered.
    const saved = options.prefs.window;
    const workAreas = screen.getAllDisplays().map((display) => display.workArea);
    const restored = saved !== undefined && isWindowVisible(saved, workAreas) ? saved : null;
    this.hasFitWindow = saved !== undefined;
    this.window = new BaseWindow({
      ...(restored === null
        ? { width: DEFAULT_WINDOW_WIDTH, height: DEFAULT_WINDOW_HEIGHT }
        : { x: restored.x, y: restored.y, width: restored.width, height: restored.height }),
      minWidth: 400,
      minHeight: 300,
      title: 'XDeck Multi',
      backgroundColor: this.background,
      autoHideMenuBar: true,
      show: false,
      ...(options.icon === undefined ? {} : { icon: options.icon }),
    });
    this.window.setMenuBarVisibility(false);

    this.host = new WebContentsView({
      webPreferences: {
        preload: join(options.distDirectory, 'preload', 'host.js'),
        // Captures (development) keep drawing while the window is hidden or the screen is locked.
        backgroundThrottling: !IS_CAPTURING,
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
      },
    });
    this.host.setBackgroundColor(this.background);
    this.window.contentView.addChildView(this.host);
    this.fitHostToWindow();
    this.attachCommonHandlers(this.host.webContents);
    this.host.webContents.on('will-navigate', (event) => {
      event.preventDefault();
    });

    this.window.on('resize', () => {
      this.fitHostToWindow();
      this.scheduleSaveWindow();
    });
    const saveWindow = (): void => {
      this.scheduleSaveWindow();
    };
    this.window.on('move', saveWindow);
    this.window.on('maximize', saveWindow);
    this.window.on('unmaximize', saveWindow);
    this.window.on('enter-full-screen', saveWindow);
    this.window.on('leave-full-screen', saveWindow);
    // Back to the app after a day or more (a laptop that slept, say): look for a new version.
    this.window.on('focus', () => {
      this.checkForUpdateIfDue();
    });
    this.window.on('close', () => {
      this.rememberWindow();
      this.savePrefs();
    });
    this.window.on('closed', () => {
      this.dispose();
    });

    if ('error' in options.config) {
      this.entries = [];
    } else {
      this.entries = options.config.columns.map((column) => this.newEntry(column));
    }

    this.replyTray = new ReplyTray({
      configDirectory: options.configDirectory,
      secretsPath: options.secretsPath,
      icon: options.icon,
      parent: this.window,
      readComposerScript: options.library.readComposer,
      addThreadPostScript: options.library.addThreadPost,
      accounts: () => this.replyAccounts(),
      sessionFor: (key) => this.prepareSession(partitionFor(key)),
      onChange: () => {
        if (this.mode === 'deck' && !this.window.isDestroyed()) this.sendState();
      },
    });

    this.registerIpc();
    nativeTheme.on('updated', this.onNativeThemeUpdated);
    this.host.webContents.once('did-finish-load', () => {
      this.window.show();
      if (restored?.isMaximized === true) this.window.maximize();
      if (restored?.isFullScreen === true) this.window.setFullScreen(true);
      this.start();
    });
    void this.host.webContents.loadFile(join(options.distDirectory, 'renderer', 'host.html'));
  }

  focus(): void {
    if (this.window.isMinimized()) this.window.restore();
    this.window.focus();
  }

  // MARK: Flow

  private get hasConfig(): boolean {
    return !('error' in this.options.config);
  }

  /** The current columns, in order, as settings.json has them. */
  private get config(): AppConfig | null {
    if (!this.hasConfig) return null;
    const base = this.options.config as AppConfig;
    return {
      ...(base.columnWidth === undefined ? {} : { columnWidth: base.columnWidth }),
      columns: this.entries.map((entry) => entry.column),
    };
  }

  private newEntry(column: Column): ColumnEntry {
    return {
      id: this.nextColumnId++,
      column,
      view: null,
      url: null,
      isCompact: false,
      isLoading: false,
      loadError: null,
      failure: null,
      lastRecoveryAt: null,
      isReplacingProcess: false,
    };
  }

  private start(): void {
    const config = this.config;
    if (config === null) {
      this.mode = 'error';
      this.sendState();
      return;
    }
    this.checkForUpdateIfDue();
    this.updateTimer = setInterval(() => {
      this.checkForUpdateIfDue();
    }, UPDATE_CHECK_POLL_MS);
    if (this.options.skipLogins) {
      for (const key of accountKeys(config)) this.skippedAccountKeys.add(key);
    }
    setTimeout(() => {
      this.hasSplashMinimumElapsed = true;
      this.updateSplash();
    }, SPLASH_MINIMUM_MS);
    this.advance();
  }

  /**
   * Whether the launch screen covers the window: while each account's session is checked behind
   * it, and for a moment at least, so it never flashes.
   */
  private showsLaunchSplash(): boolean {
    if (this.isLaunchSplashDone || this.mode === 'error' || this.options.smokeTest) return false;
    const key = this.pendingLoginAccountKey();
    if (key !== undefined) return this.revealedLoginAccountKey !== key;
    return !this.hasSplashMinimumElapsed;
  }

  private splashState(): XDeckIpc.HostSplash | null {
    const config = this.config;
    if (config === null || !this.showsLaunchSplash()) return null;
    return { fact: splashFact(config.columns.length, accountKeys(config).length), version: app.getVersion() };
  }

  /** Called when what the launch screen depends on changes: it shows or hides the web views too. */
  private updateSplash(): void {
    if (!this.showsLaunchSplash() && this.mode === 'deck') this.isLaunchSplashDone = true;
    this.sendState();
    this.layoutViews();
  }

  /** The account whose login screen is showing, or undefined once every account is ready. */
  private pendingLoginAccountKey(): string | undefined {
    const config = this.config;
    if (config === null) return undefined;
    return accountKeys(config).find(
      (key) => !this.profileUrls.has(key) && !this.skippedAccountKeys.has(key),
    );
  }

  private advance(): void {
    const key = this.pendingLoginAccountKey();
    if (key === undefined) {
      this.showColumns();
    } else {
      this.showLogin(key);
    }
  }

  private showLogin(key: string): void {
    this.closeLoginView();
    for (const entry of this.entries) entry.view?.setVisible(false);
    // A fresh web view for each account, so each one uses its own session.
    const view = this.createPageView(key);
    this.pages.set(view.webContents.id, { kind: 'login', accountKey: key });
    this.loginView = view;
    this.window.contentView.addChildView(view);
    view.setVisible(false);
    this.mode = 'login';
    this.hostLayout = null;
    this.sendState();
    if (!this.isLaunchSplashDone) {
      // Under the launch screen: a signed-in session goes on from /login to the home page and
      // reports its username soon after. If none shows up a moment after the page settles (or it
      // takes too long), the account needs the user and the login page comes out.
      const reveal = (delay: number): void => {
        if (this.loginRevealTimer !== null) clearTimeout(this.loginRevealTimer);
        this.loginRevealTimer = setTimeout(() => {
          this.loginRevealTimer = null;
          if (this.loginView !== view) return;
          this.revealedLoginAccountKey = key;
          this.updateSplash();
        }, delay);
      };
      reveal(LOGIN_REVEAL_FALLBACK_MS);
      view.webContents.on('did-stop-loading', () => {
        reveal(LOGIN_REVEAL_DELAY_MS);
      });
    }
    void view.webContents.loadURL(LOGIN_URL).catch(() => undefined);
  }

  private closeLoginView(): void {
    if (this.loginRevealTimer !== null) {
      clearTimeout(this.loginRevealTimer);
      this.loginRevealTimer = null;
    }
    if (this.loginView === null) return;
    this.pages.delete(this.loginView.webContents.id);
    this.window.contentView.removeChildView(this.loginView);
    this.loginView.webContents.close();
    this.loginView = null;
  }

  /** Creates the web views the columns still need; columns that already have one keep it. */
  private showColumns(): void {
    if (this.config === null) return;
    this.closeLoginView();
    this.signInFromDeckKey = null;
    this.updateCompactRoles();
    for (const entry of this.entries) {
      const key = accountKey(entry.column);
      const url = columnUrl(entry.column, this.profileUrls.get(key));
      if (entry.view !== null && entry.url === url) continue;
      this.closeColumnView(entry);
      if (url !== null) this.openColumnView(entry, key, url);
    }
    if (!this.hasRestoredActiveColumn) {
      // The column that was active when the app quit, brought into view quietly: no flash, and the
      // keyboard stays where it is.
      this.hasRestoredActiveColumn = true;
      const index = restoredColumnIndex(this.options.prefs.activeColumnIndex, this.entries.length);
      const entry = index === null ? undefined : this.entries[index];
      if (entry !== undefined) {
        this.activeColumnId = entry.id;
        if (index !== 0) this.revealColumnId = entry.id;
      }
      // Development aid (README): open the Skins or Replies sheet right away, for captures.
      if (!app.isPackaged && process.env.XDECK_OPEN_SHEET === 'skins') {
        setTimeout(() => {
          this.openSkins();
        }, 0);
      }
      if (!app.isPackaged && process.env.XDECK_OPEN_SHEET === 'replies') {
        setTimeout(() => {
          this.openReplies();
        }, 0);
      }
    }
    if (this.activeColumnId === null || this.entryById(this.activeColumnId) === undefined) {
      this.activeColumnId = this.entries[0]?.id ?? null;
    }
    this.mode = 'deck';
    this.hostLayout = null;
    this.updateRefreshTimers();
    this.applyMode();
    this.sendState();
  }

  /** Gives a column its web view, hidden until layoutViews places it, and loads its page. */
  private openColumnView(entry: ColumnEntry, key: string, url: string): void {
    const view = this.createPageView(key);
    entry.view = view;
    entry.url = url;
    this.pages.set(view.webContents.id, { kind: 'column', id: entry.id });
    this.window.contentView.addChildView(view);
    view.setVisible(false);
    this.watchHistory(entry, view);
    this.watchLoading(entry, view);
    this.watchProcess(entry, view);
    this.watchTitle(entry, view);
    view.webContents.on('focus', () => {
      if (entry.view === view) this.setActiveColumn(entry.id);
    });
    this.loadColumnStart(entry);
  }

  /**
   * The search row of Go to Column or Search, and Undo: puts a column at `index`, saves, makes it active and goes to it.
   * Only the new column loads a page; the others keep theirs.
   */
  private insertColumn(column: Column, index: number): void {
    const entry = this.newEntry(column);
    const at = Math.min(Math.max(index, 0), this.entries.length);
    this.entries.splice(at, 0, entry);
    this.activeColumnId = entry.id;
    this.updateCompactRoles();
    const key = accountKey(column);
    const url = columnUrl(column, this.profileUrls.get(key));
    if (url !== null) this.openColumnView(entry, key, url);
    this.saveColumns();
    this.updateRefreshTimers();
    this.sendState();
    this.layoutViews();
    this.focusColumn(at);
  }

  /** The title bar shows a Back button while the column can go back, so it follows each navigation. */
  private watchHistory(entry: ColumnEntry, view: WebContentsView): void {
    let canGoBack = false;
    const update = (): void => {
      const now = view.webContents.navigationHistory.canGoBack();
      if (now === canGoBack || entry.view !== view) return;
      canGoBack = now;
      if (this.mode === 'deck') this.sendState();
    };
    view.webContents.on('did-navigate', update);
    view.webContents.on('did-navigate-in-page', update);
  }

  /**
   * The title bar shows a loading bar while the main frame loads, and the column shows an error
   * card instead of its page when the load fails. The card stays until a load succeeds.
   */
  private watchLoading(entry: ColumnEntry, view: WebContentsView): void {
    let failed = false;
    const update = (isLoading: boolean, loadError: string | null): void => {
      if (entry.view !== view || (entry.isLoading === isLoading && entry.loadError === loadError)) return;
      const errorChanged = entry.loadError !== loadError;
      entry.isLoading = isLoading;
      entry.loadError = loadError;
      if (this.mode !== 'deck') return;
      this.sendState();
      // The page's view is hidden while the card shows in its place.
      if (errorChanged) this.layoutViews();
    };
    view.webContents.on('did-start-navigation', (_event, _url, isInPlace, isMainFrame) => {
      if (!isMainFrame || isInPlace) return;
      failed = false;
      update(true, entry.loadError);
    });
    view.webContents.on('did-fail-load', (_event, errorCode, errorDescription, _url, isMainFrame) => {
      if (!isLoadFailure(errorCode, isMainFrame)) return;
      failed = true;
      update(false, loadErrorText(errorCode, errorDescription));
    });
    view.webContents.on('did-stop-loading', () => {
      update(false, failed ? entry.loadError : null);
    });
  }

  /**
   * A column's page process can end (a crash, or the system freeing memory) or stop responding.
   * The first time in a minute it ends, the column reloads by itself, showing only its loading
   * bar; after that, and while it doesn't respond, a card with Reload shows in its place.
   */
  private watchProcess(entry: ColumnEntry, view: WebContentsView): void {
    view.webContents.on('render-process-gone', (_event, details) => {
      if (entry.view !== view || details.reason === 'clean-exit') return;
      entry.isLoading = false;
      if (entry.isReplacingProcess) {
        entry.isReplacingProcess = false;
        this.loadColumnStart(entry);
        return;
      }
      const now = Date.now();
      if (shouldAutoRecover(entry.lastRecoveryAt, now)) {
        entry.lastRecoveryAt = now;
        this.setColumnFailure(entry, null);
        this.loadColumnStart(entry);
      } else {
        this.setColumnFailure(entry, 'stopped');
      }
    });
    view.webContents.on('unresponsive', () => {
      if (entry.view === view && entry.failure === null) this.setColumnFailure(entry, 'unresponsive');
    });
    view.webContents.on('responsive', () => {
      if (entry.view === view && entry.failure === 'unresponsive') this.setColumnFailure(entry, null);
    });
  }

  /**
   * 𝕏 puts the account's unread count at the start of the page title. The count belongs to the
   * account, so the latest one from any of its columns wins; a title without one means 0, but only
   * once the page has loaded (registered after watchLoading, so isLoading is up to date).
   */
  private watchTitle(entry: ColumnEntry, view: WebContentsView): void {
    const update = (): void => {
      if (entry.view !== view || !isXColumn(entry.column) || view.webContents.isDestroyed()) return;
      const unread = parseUnreadCount(view.webContents.getTitle());
      if (unread === null && (entry.isLoading || this.columnError(entry) !== null)) return;
      this.setUnreadCount(accountKey(entry.column), unread ?? { count: 0, plus: false });
    };
    view.webContents.on('page-title-updated', update);
    view.webContents.on('did-stop-loading', update);
  }

  private setUnreadCount(key: string, unread: UnreadCount): void {
    const previous = this.unreadCounts.get(key);
    if (previous?.count === unread.count && previous.plus === unread.plus) return;
    this.unreadCounts.set(key, unread);
    if (this.mode === 'deck') this.sendState();
    else this.updateBadge();
  }

  /** The unread counts of the accounts the columns use now. */
  private deckUnreadCounts(): Map<string, UnreadCount> {
    const counts = new Map<string, UnreadCount>();
    for (const { column } of this.entries) {
      const key = accountKey(column);
      const unread = this.unreadCounts.get(key);
      if (isXColumn(column) && unread !== undefined) counts.set(key, unread);
    }
    return counts;
  }

  /**
   * The dock (macOS, for development) or the taskbar shows the sum over the accounts: a number on
   * Linux (launchers that support it), an overlay icon the host page draws on Windows.
   */
  private updateBadge(): void {
    const text = this.options.prefs.showUnreadCounts ? badgeText(this.deckUnreadCounts().values()) : '';
    if (text === this.badge) return;
    this.badge = text;
    if (process.platform === 'darwin') app.dock?.setBadge(text);
    else if (process.platform === 'win32') {
      if (text === '') this.window.setOverlayIcon(null, '');
    } else app.setBadgeCount(Number.parseInt(text, 10) || 0);
  }

  /** The overlay icon the host page drew for the badge (Windows). */
  private setBadgeImage(text: unknown, dataUrl: unknown): void {
    if (process.platform !== 'win32' || text !== this.badge || text === '' || typeof dataUrl !== 'string') return;
    if (!dataUrl.startsWith('data:image/png;base64,')) return;
    const image = nativeImage.createFromDataURL(dataUrl);
    if (!image.isEmpty()) this.window.setOverlayIcon(image, `${text} unread`);
  }

  private setColumnFailure(entry: ColumnEntry, failure: ColumnEntry['failure']): void {
    if (entry.failure === failure) return;
    entry.failure = failure;
    if (this.mode !== 'deck') return;
    this.sendState();
    // The page's view is hidden while the card shows in its place.
    this.layoutViews();
  }

  /** What the column's error card says, or null when its page shows. */
  private columnError(entry: ColumnEntry): XDeckIpc.ColumnError | null {
    switch (entry.failure) {
      case 'stopped':
        return {
          title: 'This column stopped',
          detail: 'Its page closed unexpectedly, often to free memory.',
          action: 'Reload',
        };
      case 'unresponsive':
        return { title: "This column isn't responding", detail: 'It may recover on its own.', action: 'Reload' };
      case null:
        return entry.loadError === null
          ? null
          : { title: "Couldn't load this column", detail: entry.loadError, action: 'Try Again' };
    }
  }

  /**
   * Reload Column, Back to…, Try Again and Reload on its card, Ctrl+Shift+R, Refresh: the column's
   * own page from the start. The card of a page that stopped goes away right away.
   */
  private reloadColumn(entry: ColumnEntry): void {
    const view = entry.view;
    if (view === null) return;
    const isHung = entry.failure === 'unresponsive' && !view.webContents.isCrashed();
    this.setColumnFailure(entry, null);
    if (!isHung) {
      this.loadColumnStart(entry);
      return;
    }
    // A page that doesn't respond can't take a navigation; a new process can. The page loads
    // when the old process is gone (render-process-gone), or after a while if that never comes.
    if (entry.isReplacingProcess) return;
    entry.isReplacingProcess = true;
    view.webContents.forcefullyCrashRenderer();
    setTimeout(() => {
      if (!entry.isReplacingProcess || entry.view !== view) return;
      entry.isReplacingProcess = false;
      this.loadColumnStart(entry);
    }, 3000);
  }

  /** Opens the column's own page again, with no history to go back through. */
  private loadColumnStart(entry: ColumnEntry): void {
    const { view, url } = entry;
    if (view === null || url === null) return;
    const contents = view.webContents;
    void contents
      .loadURL(url)
      .catch(() => undefined)
      .finally(() => {
        // The column may be gone by then, or the app quitting.
        if (entry.view !== view || contents.isDestroyed()) return;
        contents.navigationHistory.clear();
        if (this.mode === 'deck') this.sendState();
      });
  }

  /**
   * Ctrl+1…9, Ctrl+Tab: brings the column into view, makes it the active one, gives its page the
   * keyboard and flashes its title bar.
   */
  private focusColumn(index: number): boolean {
    const entry = this.entries[index];
    if (this.mode !== 'deck' || this.isSheetOpen || entry === undefined) return false;
    if (entry.view === null && !this.needsSignIn(entry)) return false;
    const slot = this.computeColumnsLayout(this.hostLayout?.area.width ?? 0).slots[index];
    if (slot?.visible !== true) return false;
    this.setActiveColumn(entry.id);
    this.host.webContents.send('xdeck:host-focus-column', entry.id);
    // A failed column's page is hidden, and a signed-out profile has none, so the host page
    // focuses the button of the card in its place instead.
    if (entry.view !== null && this.columnError(entry) === null) entry.view.webContents.focus();
    else this.host.webContents.focus();
    return true;
  }

  /** Ctrl+Tab and Ctrl+Shift+Tab: the next or previous column that can be shown, wrapping around. */
  private focusNextColumn(step: 1 | -1): void {
    const count = this.entries.length;
    if (count === 0) return;
    const current = this.entries.findIndex((entry) => entry.id === this.activeColumnId);
    const start = current === -1 ? (step === 1 ? -1 : 0) : current;
    for (let offset = 1; offset <= count; offset++) {
      if (this.focusColumn((((start + step * offset) % count) + count) % count)) return;
    }
  }

  private get activeEntry(): ColumnEntry | undefined {
    return this.activeColumnId === null ? undefined : this.entryById(this.activeColumnId);
  }

  private setActiveColumn(id: number): void {
    if (this.mode !== 'deck' || this.activeColumnId === id || this.entryById(id) === undefined) return;
    this.activeColumnId = id;
    this.sendState();
  }

  /**
   * When the active column goes away, its right neighbor (else its left one) becomes active.
   * `previousIds` is the order before the change.
   */
  private keepActiveColumn(previousIds: readonly number[]): void {
    const remaining = new Set(this.entries.map((entry) => entry.id));
    if (this.activeColumnId !== null && remaining.has(this.activeColumnId)) return;
    const index = this.activeColumnId === null ? -1 : previousIds.indexOf(this.activeColumnId);
    const right = previousIds.slice(index + 1).find((id) => remaining.has(id));
    const left = previousIds
      .slice(0, Math.max(index, 0))
      .reverse()
      .find((id) => remaining.has(id));
    this.activeColumnId = right ?? left ?? this.entries[0]?.id ?? null;
  }

  /** A profile column has no page until its account signs in; it shows a Sign In card meanwhile. */
  private needsSignIn(entry: ColumnEntry): boolean {
    return needsSignIn(entry.column, this.profileUrls.has(accountKey(entry.column)));
  }

  /**
   * An 𝕏 column of an account that was skipped or isn't signed in yet, of any type: its title bar
   * shows a Sign In chip and its menu a Sign In… item. (Only a profile column also needs the card.)
   */
  private isSignedOut(entry: ColumnEntry): boolean {
    return isXColumn(entry.column) && !this.profileUrls.has(accountKey(entry.column));
  }

  /**
   * A Sheet that covers the deck is open: the Columns window, the shortcuts, Themes, Rename Column
   * or Go to Column or Search.
   */
  private get isSheetOpen(): boolean {
    return (
      this.columnsDraft !== null ||
      this.isShortcutsOpen ||
      this.isSkinsOpen ||
      this.isRepliesOpen ||
      this.renamingColumnId !== null ||
      this.quickSearch !== null
    );
  }

  /**
   * The Sign In card, the title bar's Sign In chip and its menu's Sign In…: the login screen of
   * that account only, then back to the deck.
   */
  private signInColumn(id: number): void {
    const entry = this.entryById(id);
    if (this.mode !== 'deck' || this.isSheetOpen || entry === undefined || !this.isSignedOut(entry)) return;
    const key = accountKey(entry.column);
    this.activeColumnId = id;
    this.skippedAccountKeys.delete(key);
    this.signInFromDeckKey = key;
    this.advance();
  }

  /** A click on the title bar, like on macOS: back to the newest posts. */
  private scrollColumnToTop(id: number): void {
    const script =
      "window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });";
    void this.entryById(id)?.view?.webContents.executeJavaScript(script).catch(() => undefined);
  }

  private goBack(id: number | null): void {
    if (id === null) return;
    const history = this.entryById(id)?.view?.webContents.navigationHistory;
    if (history?.canGoBack() === true) history.goBack();
  }

  /** Ctrl+Shift+R: the active column's Reload Column. */
  private reloadActiveColumn(): void {
    const entry = this.activeEntry;
    if (this.mode === 'deck' && entry !== undefined) this.reloadColumn(entry);
  }

  private closeColumnView(entry: ColumnEntry): void {
    if (entry.view === null) return;
    this.pages.delete(entry.view.webContents.id);
    this.window.contentView.removeChildView(entry.view);
    entry.view.webContents.close();
    entry.view = null;
    entry.url = null;
    entry.isLoading = false;
    entry.loadError = null;
    entry.failure = null;
  }

  /**
   * Which columns hide X's side navigation follows their order. A column whose role changed is
   * updated in place, without reloading its page; its next load gets the new scripts anyway,
   * since they are built when the page asks for them.
   */
  private updateCompactRoles(): void {
    const config = this.config;
    if (config === null) return;
    const sideHeaders = sideHeaderColumnIndices(config);
    this.entries.forEach((entry, index) => {
      const isCompact = isXColumn(entry.column) && !sideHeaders.has(index);
      if (isCompact === entry.isCompact) return;
      entry.isCompact = isCompact;
      void entry.view?.webContents
        .executeJavaScript(compactScript(this.options.library, isCompact))
        .catch(() => undefined);
    });
  }

  // MARK: Views

  private prepareSession(partition: string): Session {
    const accountSession = session.fromPartition(partition);
    if (this.preparedSessions.has(accountSession)) return accountSession;
    this.preparedSessions.add(accountSession);
    accountSession.setUserAgent(this.options.userAgent);
    const allowed = new Set(['clipboard-sanitized-write', 'fullscreen']);
    accountSession.setPermissionRequestHandler((_contents, permission, callback) => {
      callback(allowed.has(permission));
    });
    accountSession.setPermissionCheckHandler((_contents, permission) => allowed.has(permission));
    return accountSession;
  }

  private createPageView(key: string): WebContentsView {
    const view = new WebContentsView({
      webPreferences: {
        session: this.prepareSession(partitionFor(key)),
        preload: join(this.options.distDirectory, 'preload', 'column.js'),
        backgroundThrottling: !IS_CAPTURING,
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        webSecurity: true,
      },
    });
    view.setBackgroundColor(this.pageBackground());
    const contents = view.webContents;
    this.attachCommonHandlers(contents);
    contents.setZoomFactor(this.options.prefs.pageZoom);
    contents.on('dom-ready', () => {
      contents.setZoomFactor(this.options.prefs.pageZoom);
    });
    contents.setWindowOpenHandler(({ url }) => {
      if (isWebUrl(url)) void shell.openExternal(url);
      return { action: 'deny' };
    });
    contents.on('will-navigate', (event) => {
      const info = this.pages.get(contents.id);
      const startUrl =
        info?.kind === 'column' ? (this.entryById(info.id)?.url ?? LOGIN_URL) : LOGIN_URL;
      const decision = decideNavigation(event.url, startUrl);
      if (decision === 'allow') return;
      event.preventDefault();
      if (decision === 'external') void shell.openExternal(event.url);
    });
    contents.on('context-menu', (_event, params) => {
      void this.showPageMenu(contents, params);
    });
    return view;
  }

  /**
   * Right click in a column's page: for links, Open Link in New Column and Open Link in Column ▸
   * (X pages only), Open Link in Browser and Copy Link; Copy for selected text. Anywhere on a post,
   * Reply Later.
   */
  private async showPageMenu(contents: WebContents, params: ContextMenuParams): Promise<void> {
    const post = await this.postAt(contents, params);
    if (contents.isDestroyed()) return;
    const info = this.pages.get(contents.id);
    if (info?.kind !== 'column' || this.mode !== 'deck') return;
    const sourceId = info.id;
    const link = params.linkURL;
    const template: Electron.MenuItemConstructorOptions[] = [];
    if (post !== null) {
      template.push({
        label: 'Reply Later',
        click: () => {
          this.replyTray.addThread(post.url, post.text);
        },
      });
      if (isWebUrl(link)) template.push({ type: 'separator' });
    }
    if (isXLink(link)) {
      template.push({
        label: 'Open Link in New Column',
        click: () => {
          this.openLinkInNewColumn(sourceId, link);
        },
      });
      const showsAccount = this.deckAccounts().length > 1;
      const targets = this.entries.filter((entry) => entry.id !== sourceId && entry.view !== null);
      if (targets.length > 0) {
        template.push({
          label: 'Open Link in Column',
          submenu: targets.map((entry) => {
            const account = (entry.column.account ?? '').trim();
            const title = columnTitle(entry.column);
            return {
              label:
                showsAccount && isXColumn(entry.column)
                  ? `${title} · ${account === '' ? 'Default account' : account}`
                  : title,
              click: () => {
                this.openLinkInColumn(entry.id, link);
              },
            };
          }),
        });
      }
    }
    if (isWebUrl(link)) {
      template.push(
        {
          label: 'Open Link in Browser',
          click: () => {
            void shell.openExternal(link);
          },
        },
        {
          label: 'Copy Link',
          click: () => {
            void clipboard.writeText(link);
          },
        },
      );
    }
    if (params.selectionText.trim() !== '') {
      if (template.length > 0) template.push({ type: 'separator' });
      template.push({ role: 'copy' });
    }
    if (template.length > 0) Menu.buildFromTemplate(template).popup();
  }

  /** Reply Later in a post's three-dots menu (shared/scripts/replyLaterMenu.js). */
  private addReplyLater(body: string): void {
    try {
      const post: unknown = JSON.parse(body);
      if (!isRecord(post) || typeof post.url !== 'string' || typeof post.text !== 'string') return;
      this.replyTray.addThread(post.url, post.text);
    } catch {
      // Not from our script.
    }
  }

  /** The post under a right click (shared/scripts/findPost.js), or the one its link goes to. */
  private async postAt(contents: WebContents, params: ContextMenuParams): Promise<{ url: string; text: string } | null> {
    const linked = isXLink(params.linkURL) && parsePostUrl(params.linkURL) !== null ? params.linkURL : null;
    const fallback = linked === null ? null : { url: linked, text: '' };
    if (!isXLink(contents.getURL())) return fallback;
    const zoom = contents.getZoomFactor();
    const place = `${Math.round(params.x / zoom)}, ${Math.round(params.y / zoom)}`;
    try {
      const found: unknown = await Promise.race([
        contents.executeJavaScript(`(${this.options.library.findPost})(document.elementFromPoint(${place}))`),
        // A page that's busy must not keep the menu from opening.
        new Promise((resolve) => setTimeout(resolve, 400, null)),
      ]);
      if (!isRecord(found) || typeof found.url !== 'string' || parsePostUrl(found.url) === null) return fallback;
      return { url: found.url, text: typeof found.text === 'string' ? found.text : '' };
    } catch {
      return fallback;
    }
  }

  /** A column for the link right after the one it was in, with the same account. */
  private openLinkInNewColumn(sourceId: number, link: string): void {
    if (this.mode !== 'deck') return;
    const index = this.entries.findIndex((entry) => entry.id === sourceId);
    const source = this.entries[index];
    const column: Column = { type: 'custom', url: link };
    const account = source?.column.account?.trim() ?? '';
    if (account !== '') column.account = account;
    this.insertColumn(column, index === -1 ? this.entries.length : index + 1);
  }

  /** The column goes to the link (Back brings it back to where it was) and becomes active. */
  private openLinkInColumn(targetId: number, link: string): void {
    if (this.mode !== 'deck') return;
    const index = this.entries.findIndex((entry) => entry.id === targetId);
    const view = this.entries[index]?.view;
    if (view == null || view.webContents.isDestroyed()) return;
    void view.webContents.loadURL(link).catch(() => undefined);
    this.setActiveColumn(targetId);
    this.focusColumn(index);
  }

  private entryById(id: number): ColumnEntry | undefined {
    return this.entries.find((entry) => entry.id === id);
  }

  /** Keyboard shortcuts work wherever the focus is, so every web contents gets them. */
  private attachCommonHandlers(contents: WebContents): void {
    contents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown') return;
      // Alt+← in a column's page takes that column back, like a browser. (On a focused title bar,
      // the host page moves the column instead.)
      if (input.alt && !input.control && !input.meta && !input.shift && input.key === 'ArrowLeft') {
        const info = this.pages.get(contents.id);
        if (info?.kind === 'column' && this.mode === 'deck') {
          this.goBack(info.id);
          event.preventDefault();
        }
        return;
      }
      if (input.alt) return;
      if (!(input.control || input.meta)) {
        if (input.key === 'F5') {
          this.refresh();
          event.preventDefault();
        }
        return;
      }
      const key = input.key.toLowerCase();
      let handled = true;
      if (key === '+' || key === '=' || key === 'add') this.changeZoom(ZOOM_STEP);
      else if (key === '-' || key === '_' || key === 'subtract') this.changeZoom(-ZOOM_STEP);
      else if (key === '.' || key === '0') this.setZoom(1);
      else if (key >= '1' && key <= '9' && key.length === 1) this.focusColumn(Number(key) - 1);
      else if (key === 'tab') this.focusNextColumn(input.shift ? -1 : 1);
      else if (key === '[') this.goBack(this.mode === 'deck' ? this.activeColumnId : null);
      else if (key === 'r' && input.shift) this.reloadActiveColumn();
      else if ((key === 'pageup' || key === 'pagedown') && input.shift) this.moveActiveColumn(key === 'pageup' ? -1 : 1);
      else if (key === 'r') this.refresh();
      else if (key === 'f') this.fitWindowToContent();
      else if (key === 'e') this.openColumnsDialog();
      else if (key === 'k') this.openQuickSearch(contents);
      else if (key === ',') this.openSettingsFolder();
      else if (key === '/') this.openShortcuts();
      else if (key === 'i' && input.shift && !app.isPackaged) contents.openDevTools({ mode: 'detach' });
      else handled = false;
      if (handled) event.preventDefault();
    });
  }

  private pageViews(): WebContentsView[] {
    const views = this.entries.flatMap((entry) => (entry.view === null ? [] : [entry.view]));
    if (this.loginView !== null) views.push(this.loginView);
    return views;
  }

  private fitHostToWindow(): void {
    const [width = 0, height = 0] = this.window.getContentSize();
    this.host.setBounds({ x: 0, y: 0, width, height });
  }

  /** Puts the web views where the host page says the login area or the columns are. */
  private layoutViews(): void {
    const hostLayout = this.hostLayout;
    if (hostLayout === null) return;
    // The launch screen is drawn by the host page, under the web views: they stay out of sight.
    if (this.showsLaunchSplash()) {
      for (const view of this.pageViews()) view.setVisible(false);
      return;
    }
    const { area } = hostLayout;

    if (this.mode === 'login' && this.loginView !== null) {
      this.loginView.setBounds(roundRect(area));
      this.loginView.setVisible(area.width > 0 && area.height > 0);
      return;
    }
    const config = this.config;
    if (this.mode !== 'deck' || config === null) return;

    // The Columns window, the shortcuts sheet and Rename Column cover the whole deck.
    const isDialogOpen = this.isSheetOpen;
    const layout = this.computeColumnsLayout(area.width);
    const dragged = new Map((this.dragFrame?.positions ?? []).map(({ id, x }) => [id, x]));
    const gutter = hasDividers(layout) ? COLUMN_GUTTER : 0;
    layout.slots.forEach((slot, index) => {
      const entry = this.entries[index];
      if (entry === undefined || entry.view === null) return;
      const contentX = dragged.get(entry.id) ?? slot.x;
      const x = area.x + contentX - hostLayout.scrollLeft;
      const isOnScreen = x + slot.width > area.x && x < area.x + area.width;
      entry.view.setVisible(!isDialogOpen && slot.visible && isOnScreen && this.columnError(entry) === null);
      if (slot.visible) {
        // The gutter on the right of each column shows the host page's divider.
        const width = Math.max(0, slot.width - gutter);
        entry.view.setBounds(roundRect({ x, y: area.y, width, height: area.height }));
      }
    });

    if (!this.hasFitWindow && config.columnWidth !== undefined) {
      this.hasFitWindow = true;
      this.fitWindowToContent();
    }
  }

  private computeColumnsLayout(areaWidth: number): ReturnType<typeof computeLayout> {
    return computeLayout(this.columnsLayoutInput(areaWidth, true));
  }

  /** What computeLayout needs; with the preview, a divider being dragged and the frozen widths count. */
  private columnsLayoutInput(areaWidth: number, withPreview: boolean): LayoutInput {
    const config = this.config;
    const expandedIndex =
      this.expandedColumnId === null
        ? -1
        : this.entries.findIndex((entry) => entry.id === this.expandedColumnId);
    const preview = withPreview ? this.resizePreview : null;
    return {
      columnCount: config?.columns.length ?? 0,
      columnWidth: config?.columnWidth,
      weights: this.entries.map((entry) => columnWeight(entry.column)),
      points: this.entries.map((entry) =>
        preview?.id === entry.id
          ? preview.width
          : (preview?.frozen.get(entry.id) ?? columnPoints(entry.column)),
      ),
      areaWidth,
      zoom: this.options.prefs.pageZoom,
      sideHeaderIndices: config === null ? new Set() : sideHeaderColumnIndices(config),
      expandedIndex: expandedIndex === -1 ? null : expandedIndex,
      isPresent: this.entries.map((entry) =>
        hasSlot(entry.column, entry.view !== null, this.profileUrls.has(accountKey(entry.column))),
      ),
    };
  }

  /** A column's width now, in points at 100% zoom (without the side header), and its default width. */
  private columnWidths(id: number): { width: number; defaultWidth: number } | null {
    const index = this.entries.findIndex((entry) => entry.id === id);
    if (index === -1) return null;
    const input = this.columnsLayoutInput(this.hostLayout?.area.width ?? 0, false);
    return {
      width: computeLayout(input).columnPoints[index] ?? 0,
      defaultWidth: defaultColumnWidth(input, index),
    };
  }

  // MARK: Host page

  private sendState(): void {
    if (!this.isLaunchSplashDone && this.mode === 'deck' && !this.showsLaunchSplash()) this.isLaunchSplashDone = true;
    this.host.webContents.send('xdeck:host-state', this.hostState());
    this.rememberActiveColumn();
    this.updateBadge();
  }

  /** The active column's place is saved whenever it changes, for the next launch. */
  private rememberActiveColumn(): void {
    if (this.mode !== 'deck' || !this.hasRestoredActiveColumn) return;
    const index = this.entries.findIndex((entry) => entry.id === this.activeColumnId);
    if (index === -1 || index === this.options.prefs.activeColumnIndex) return;
    this.options.prefs.activeColumnIndex = index;
    this.scheduleSavePrefs();
  }

  /** The @handle of a signed-in account, or the account's name until then. */
  private handleFor(column: Column): string | null {
    const profileUrl = this.profileUrls.get(accountKey(column));
    if (profileUrl !== undefined) return `@${profileUrl.split('/').pop() ?? ''}`;
    return accountKey(column) === '' ? null : (column.account ?? '').trim();
  }

  private columnsDialogState(): XDeckIpc.ColumnsDialog | null {
    const draft = this.columnsDraft;
    if (draft === null) return null;
    const accounts: string[] = [];
    const seen = new Set<string>();
    for (const { column } of draft.rows) {
      const key = accountKey(column);
      if (key !== '' && !seen.has(key)) {
        seen.add(key);
        accounts.push((column.account ?? '').trim());
      }
    }
    const colors = accountColors(draft.rows.map(({ column }) => column));
    return {
      rows: draft.rows.map(({ column }) => ({
        title: columnTitle(column),
        subtitle:
          searchQuery(column) !== null
            ? 'Search · Latest'
            : column.type === 'custom'
              ? (column.url ?? null)
              : null,
        icon: columnIcon(column),
        account: accountKey(column) === '' ? null : (column.account ?? '').trim(),
        accountColor: colors.get(accountKey(column)) ?? null,
      })),
      accounts,
      error: draft.error,
    };
  }

  private hostState(): XDeckIpc.HostState {
    return { ...this.hostModeState(), splash: this.splashState() };
  }

  private hostModeState(): XDeckIpc.HostModeState {
    const { prefs } = this.options;
    const background = this.background;
    switch (this.mode) {
      case 'loading':
        return { mode: 'loading', background, look: this.hostLook() };
      case 'error': {
        const message = 'error' in this.options.config ? this.options.config.error : '';
        return {
          mode: 'error',
          background,
          look: this.hostLook(),
          message,
          settingsPath: this.options.settingsPath,
        };
      }
      case 'login': {
        const config = this.config;
        const keys = config === null ? [] : accountKeys(config);
        const hasMultipleAccounts = keys.length > 1;
        const key = this.pendingLoginAccountKey() ?? '';
        // From a Sign In card, the banner names the account and offers to go back to the deck.
        const isFromDeck = this.signInFromDeckKey === key;
        return {
          mode: 'login',
          background,
          look: this.hostLook(),
          isDarkMode: this.look().isDark,
          ...this.accentState(),
          accountLabel: key === '' ? null : key,
          progress:
            hasMultipleAccounts && !isFromDeck ? `Account ${keys.indexOf(key) + 1} of ${keys.length}` : null,
          canSkip: hasMultipleAccounts || isFromDeck,
        };
      }
      case 'deck': {
        const areaWidth = this.hostLayout?.area.width ?? 0;
        const layout = this.computeColumnsLayout(areaWidth);
        const savedInput = this.columnsLayoutInput(areaWidth, false);
        const colors = accountColors(this.entries.map((entry) => entry.column));
        const pills = prefs.showUnreadCounts ? unreadPillIndices(this.entries.map((entry) => entry.column)) : new Map();
        const renaming = this.renamingColumnId === null ? undefined : this.entryById(this.renamingColumnId);
        return {
          mode: 'deck',
          background,
          look: this.hostLook(),
          isDarkMode: prefs.isDarkMode,
          isDarkModeUpdating: this.isDarkModeUpdating,
          appearance: prefs.appearance,
          themeLock: this.themeLock(),
          ...this.accentState(),
          skins: this.isSkinsOpen ? this.skinsSheet() : null,
          hideAds: prefs.hideAds,
          contentWidth: layout.contentWidth,
          gutter: hasDividers(layout) ? COLUMN_GUTTER : 0,
          isWindowFittingEnabled: this.config?.columnWidth !== undefined,
          zoomPercent: Math.round(prefs.pageZoom * 100),
          canZoomIn: prefs.pageZoom < MAX_ZOOM,
          canZoomOut: prefs.pageZoom > MIN_ZOOM,
          columns: this.entries.map((entry, index) => ({
            id: entry.id,
            title: columnTitle(entry.column),
            icon: columnIcon(entry.column),
            handle: this.handleFor(entry.column),
            accountName: accountKey(entry.column) === '' ? null : (entry.column.account ?? '').trim(),
            x: layout.slots[index]?.x ?? 0,
            width: layout.slots[index]?.width ?? 0,
            points: Math.round(layout.columnPoints[index] ?? 0),
            defaultPoints: Math.round(defaultColumnWidth(savedInput, index)),
            hasCustomWidth: entry.column.width !== undefined,
            canGoBack: entry.view?.webContents.navigationHistory.canGoBack() ?? false,
            isLoading: entry.isLoading,
            loadError: this.columnError(entry),
            isActive: entry.id === this.activeColumnId,
            needsSignIn: this.needsSignIn(entry),
            isSignedOut: this.isSignedOut(entry),
            accountColor: colors.get(accountKey(entry.column)) ?? null,
            autoRefresh: entry.column.refresh === undefined ? null : refreshDescription(entry.column.refresh),
            unread:
              pills.get(accountKey(entry.column)) === index
                ? unreadText(this.unreadCounts.get(accountKey(entry.column)))
                : null,
          })),
          dialog: this.columnsDialogState(),
          rename: renaming === undefined ? null : { id: renaming.id, title: columnTitle(renaming.column) },
          replies: this.isRepliesOpen ? this.replyTray.sheet() : null,
          replyCount: this.replyTray.count,
          quickSearch: this.quickSearchState(),
          undo:
            this.removedColumn === null
              ? null
              : { title: columnTitle(this.removedColumn.column), serial: this.removedColumn.serial },
          isShortcutsOpen: this.isShortcutsOpen,
          notice: this.downloadNotice(),
          badge: this.badge,
          version: {
            current: app.getVersion(),
            isDev: !app.isPackaged,
            latest: this.latestVersion,
          },
        };
      }
    }
  }

  private readonly onHostLayout = (event: IpcMainEvent, layout: XDeckIpc.HostLayout): void => {
    if (event.sender !== this.host.webContents) return;
    const previousWidth = this.hostLayout?.area.width;
    this.hostLayout = layout;
    this.layoutViews();
    this.finishSmokeTest();
    // The automatic column width depends on the area's width, and so does the scroll width.
    if (this.mode === 'deck' && previousWidth !== layout.area.width) this.sendState();
    if (this.mode === 'deck' && this.revealColumnId !== null && layout.area.width > 0) {
      this.host.webContents.send('xdeck:host-focus-column', this.revealColumnId, false);
      this.revealColumnId = null;
    }
  };

  private readonly onHostDragFrame = (event: IpcMainEvent, frame: unknown): void => {
    if (event.sender !== this.host.webContents || this.mode !== 'deck') return;
    if (frame === null) {
      this.dragFrame = null;
      this.layoutViews();
      return;
    }
    if (!isRecord(frame) || typeof frame.draggedId !== 'number' || !Array.isArray(frame.positions)) {
      return;
    }
    const positions = frame.positions.filter(
      (item): item is { id: number; x: number } =>
        isRecord(item) && typeof item.id === 'number' && typeof item.x === 'number' && Number.isFinite(item.x),
    );
    // The dragged column passes over the others, so its view goes on top.
    if (this.dragFrame?.draggedId !== frame.draggedId) {
      const view = this.entryById(frame.draggedId)?.view;
      if (view) this.window.contentView.addChildView(view);
    }
    this.dragFrame = { draggedId: frame.draggedId, positions };
    this.layoutViews();
  };

  private readonly onHostAction = (event: IpcMainEvent, action: XDeckIpc.HostAction): void => {
    if (event.sender !== this.host.webContents) return;
    switch (action.type) {
      case 'skip-login': {
        const key = this.pendingLoginAccountKey();
        if (key !== undefined && this.mode === 'login') {
          this.skippedAccountKeys.add(key);
          this.advance();
        }
        break;
      }
      case 'toggle-dark-mode':
        this.toggleDarkMode();
        break;
      case 'appearance-menu':
        this.showAppearanceMenu();
        break;
      case 'toggle-hide-ads':
        this.toggleHideAds();
        break;
      case 'open-settings-folder':
        this.openSettingsFolder();
        break;
      case 'zoom':
        if (action.direction === 'reset') this.setZoom(1);
        else this.changeZoom(action.direction === 'in' ? ZOOM_STEP : -ZOOM_STEP);
        break;
      case 'refresh':
        this.refresh();
        break;
      case 'fit-window':
        this.fitWindowToContent();
        break;
      case 'column-back':
        this.goBack(action.id);
        break;
      case 'column-scroll-top':
        this.scrollColumnToTop(action.id);
        break;
      case 'column-activate':
        this.setActiveColumn(action.id);
        break;
      case 'column-sign-in':
        this.signInColumn(action.id);
        break;
      case 'column-retry': {
        const entry = this.entryById(action.id);
        if (entry !== undefined) this.reloadColumn(entry);
        break;
      }
      case 'column-menu':
        this.showColumnMenu(action.id);
        break;
      case 'move-column':
        this.moveColumn(action.id, action.delta);
        break;
      case 'column-resize':
        this.previewColumnWidth(action.id, action.width);
        break;
      case 'column-resize-cancel':
        this.cancelColumnResize();
        break;
      case 'column-set-width':
        this.setColumnWidth(
          action.id,
          typeof action.width === 'number' && Number.isFinite(action.width) ? action.width : null,
        );
        break;
      case 'reorder-columns':
        if (Array.isArray(action.order)) this.reorderColumns(action.order);
        break;
      case 'columns-open':
        this.openColumnsDialog();
        break;
      case 'shortcuts-open':
        this.openShortcuts();
        break;
      case 'shortcuts-close':
        this.isShortcutsOpen = false;
        this.sendState();
        this.layoutViews();
        break;
      case 'skins-open':
        this.openSkins();
        break;
      case 'skins-close':
        this.isSkinsOpen = false;
        this.sendState();
        this.layoutViews();
        break;
      case 'replies-open':
        this.openReplies();
        break;
      case 'replies-close':
        this.isRepliesOpen = false;
        this.replyTray.closeComposer();
        this.sendState();
        this.layoutViews();
        break;
      case 'replies-find':
      case 'replies-copy':
      case 'replies-paste':
      case 'replies-add':
      case 'replies-set-key':
      case 'replies-remove-key':
      case 'replies-settings':
      case 'replies-cap':
      case 'replies-account':
      case 'replies-client-id':
      case 'replies-connect':
      case 'replies-disconnect':
      case 'post-edit':
      case 'post-add-part':
      case 'post-edit-part':
      case 'post-remove-part':
      case 'post-publish':
      case 'post-open':
      case 'post-done':
      case 'reply-edit':
      case 'reply-open':
      case 'reply-done':
      case 'reply-add-files':
      case 'reply-drop-files':
      case 'reply-remove-file':
      case 'reply-put-back':
      case 'composer-bounds':
      case 'composer-back':
      case 'composer-posted':
      case 'composer-view':
      case 'composer-retry':
      case 'composer-show-files':
        if (this.isRepliesOpen) void this.replyTray.handle(action);
        break;
      case 'set-skin':
        if (isSkinId(this.options.skins, action.skin)) this.setSkin(action.skin);
        break;
      case 'set-variant':
        if (typeof action.variant === 'string') this.setVariant(action.variant);
        break;
      case 'set-extra':
        if (typeof action.extra === 'string' && typeof action.isOn === 'boolean') this.setExtra(action.extra, action.isOn);
        break;
      case 'reset-skin':
        this.resetSkin();
        break;
      case 'set-theme':
        if (isLookThemeId(this.options.skins, action.theme)) this.customize('theme', action.theme);
        break;
      case 'set-accent':
        this.customize('accent', action.accent === null ? null : normalizeAccent(action.accent));
        break;
      case 'set-typography':
        if (action.typography === null || isListedTypography(this.options.skins, action.typography)) {
          this.customize('typography', action.typography);
        }
        break;
      case 'set-post-font':
        if (isPostFontId(this.options.skins, action.postFont)) this.customize('postFont', action.postFont);
        break;
      case 'columns-cancel':
        this.closeColumnsDialog();
        break;
      case 'rename-cancel':
        this.closeRename();
        break;
      case 'rename-save':
        this.saveRename(action.title);
        break;
      case 'columns-save':
        this.saveColumnsDialog();
        break;
      case 'quick-search-cancel':
        this.closeQuickSearch();
        break;
      case 'quick-search-add':
        this.addQuickSearch(action.text, action.account);
        break;
      case 'quick-open-column':
        this.goToColumnFromQuickSearch(action.id);
        break;
      case 'undo-remove':
        this.undoRemove();
        break;
      case 'undo-hover':
        this.pauseUndo(action.isHovering);
        break;
      case 'columns-add':
        this.addDraftColumn(action);
        break;
      case 'columns-remove':
        this.columnsDraft?.rows.splice(action.index, 1);
        this.sendState();
        break;
      case 'columns-move': {
        const rows = this.columnsDraft?.rows;
        const target = action.index + action.delta;
        if (rows !== undefined && target >= 0 && target < rows.length) {
          const [row] = rows.splice(action.index, 1);
          if (row !== undefined) rows.splice(target, 0, row);
          this.sendState();
        }
        break;
      }
      case 'show-downloaded-file':
        if (this.finishedDownload?.path) shell.showItemInFolder(this.finishedDownload.path);
        break;
      case 'dismiss-notice':
        this.finishedDownload = null;
        this.sendState();
        break;
      case 'badge-image':
        this.setBadgeImage(action.text, action.dataUrl);
        break;
      case 'open-link': {
        const version = app.getVersion();
        const urls = {
          github: REPOSITORY_URL,
          release: releaseUrl(version),
          // What's new in the version the update check found.
          update: this.latestVersion === null ? LATEST_RELEASE_URL : releaseUrl(this.latestVersion),
        };
        const url = urls[action.link];
        if (typeof url === 'string') void shell.openExternal(url);
        break;
      }
    }
  };

  // MARK: Moving columns

  private showColumnMenu(id: number): void {
    const index = this.entries.findIndex((entry) => entry.id === id);
    if (index === -1 || this.mode !== 'deck') return;
    const entry = this.entries[index];
    const width = this.columnWidths(id)?.width ?? null;
    const signIn: Electron.MenuItemConstructorOptions[] =
      entry !== undefined && this.isSignedOut(entry)
        ? [
            {
              label: 'Sign In…',
              click: () => {
                this.signInColumn(id);
              },
            },
            { type: 'separator' },
          ]
        : [];
    Menu.buildFromTemplate([
      ...signIn,
      {
        label: 'Back',
        enabled: entry?.view?.webContents.navigationHistory.canGoBack() ?? false,
        click: () => {
          this.goBack(id);
        },
      },
      {
        label: `Back to ${entry === undefined ? 'Start' : columnTitle(entry.column)}`,
        enabled: entry?.view != null,
        click: () => {
          if (entry !== undefined) this.reloadColumn(entry);
        },
      },
      {
        label: 'Reload Column',
        enabled: entry?.view != null,
        click: () => {
          if (entry !== undefined) this.reloadColumn(entry);
        },
      },
      {
        label: 'Rename…',
        click: () => {
          this.openRename(id);
        },
      },
      {
        label: 'Width',
        submenu: [
          {
            label: 'Narrower',
            enabled: width !== null && Math.round(width) > MIN_COLUMN_WIDTH,
            click: () => {
              this.stepColumnWidth(id, -1);
            },
          },
          {
            label: 'Wider',
            enabled: width !== null && Math.round(width) < MAX_COLUMN_WIDTH,
            click: () => {
              this.stepColumnWidth(id, 1);
            },
          },
          { type: 'separator' },
          {
            label: 'Reset Width',
            enabled: entry?.column.width !== undefined,
            click: () => {
              this.setColumnWidth(id, null);
            },
          },
        ],
      },
      {
        label: 'Auto Refresh',
        submenu: REFRESH_MENU.map(({ label, minutes }) => ({
          label,
          type: 'radio' as const,
          checked: (entry?.column.refresh ?? null) === minutes,
          click: () => {
            this.setColumnRefresh(id, minutes);
          },
        })),
      },
      { type: 'separator' },
      {
        label: 'Move Left',
        enabled: index > 0,
        click: () => {
          this.moveColumn(id, -1);
        },
      },
      {
        label: 'Move Right',
        enabled: index < this.entries.length - 1,
        click: () => {
          this.moveColumn(id, 1);
        },
      },
      { type: 'separator' },
      {
        label: 'Remove Column',
        enabled: this.entries.length > 1,
        click: () => {
          this.removeColumn(id);
        },
      },
      {
        label: 'Edit Columns…',
        click: () => {
          this.openColumnsDialog();
        },
      },
      { type: 'separator' },
      {
        label: 'Show Unread Counts',
        type: 'checkbox',
        checked: this.options.prefs.showUnreadCounts,
        click: () => {
          this.toggleUnreadCounts();
        },
      },
    ]).popup();
  }

  /** Move Left/Right, Alt+←/→ on a title bar, Ctrl+Shift+PageUp/PageDown: the column moved becomes active. */
  private moveColumn(id: number, delta: -1 | 1): void {
    const order = this.entries.map((entry) => entry.id);
    const index = order.indexOf(id);
    const target = index + delta;
    if (this.mode !== 'deck' || index === -1 || target < 0 || target >= order.length) return;
    order.splice(index, 1);
    order.splice(target, 0, id);
    this.activeColumnId = id;
    this.reorderColumns(order);
  }

  /** Ctrl+Shift+PageUp/PageDown. The page keeps the keyboard, since moving never recreates it. */
  private moveActiveColumn(delta: -1 | 1): void {
    if (this.isSheetOpen || this.activeColumnId === null) return;
    this.moveColumn(this.activeColumnId, delta);
  }

  /** Removes a column and saves, without asking. The other columns keep their pages. */
  private removeColumn(id: number): void {
    const entry = this.entryById(id);
    if (this.mode !== 'deck' || entry === undefined || this.entries.length <= 1) return;
    const previousIds = this.entries.map((item) => item.id);
    const index = previousIds.indexOf(id);
    this.closeColumnView(entry);
    this.entries = this.entries.filter((item) => item !== entry);
    this.keepActiveColumn(previousIds);
    if (this.expandedColumnId === id) this.expandedColumnId = null;
    this.updateCompactRoles();
    this.saveColumns();
    this.updateRefreshTimers();
    this.showUndo(entry.column, index);
    this.sendState();
    this.layoutViews();
  }

  // MARK: Undo Remove Column

  /** Only the last removal can be undone: a new one replaces the toast. */
  private showUndo(column: Column, index: number): void {
    this.clearUndo();
    this.removedColumn = {
      column: { ...column },
      index,
      serial: ++this.undoSerial,
      timer: null,
      deadline: 0,
      remaining: UNDO_REMOVE_MS,
    };
    this.startUndoTimer();
  }

  private startUndoTimer(): void {
    const removed = this.removedColumn;
    if (removed === null) return;
    if (removed.timer !== null) clearTimeout(removed.timer);
    removed.deadline = Date.now() + removed.remaining;
    removed.timer = setTimeout(() => {
      if (this.removedColumn !== removed) return;
      this.removedColumn = null;
      this.sendState();
    }, removed.remaining);
  }

  /** The pointer over the toast stops its clock; leaving it starts the time left again. */
  private pauseUndo(isHovering: boolean): void {
    const removed = this.removedColumn;
    if (removed === null) return;
    if (isHovering) {
      if (removed.timer === null) return;
      clearTimeout(removed.timer);
      removed.timer = null;
      removed.remaining = Math.max(0, removed.deadline - Date.now());
    } else if (removed.timer === null) {
      this.startUndoTimer();
    }
  }

  private clearUndo(): void {
    if (this.removedColumn?.timer != null) clearTimeout(this.removedColumn.timer);
    this.removedColumn = null;
  }

  /** Puts the removed column back where it was, with all its settings. Its page loads fresh. */
  private undoRemove(): void {
    const removed = this.removedColumn;
    if (this.mode !== 'deck' || removed === null || this.isSheetOpen) return;
    this.clearUndo();
    this.insertColumn(removed.column, removed.index);
  }

  // MARK: Go to Column or Search

  /** The deck's accounts, in order of first appearance, named as in the Columns window. */
  private deckAccounts(): { key: string; name: string; account: string | undefined }[] {
    const accounts: { key: string; name: string; account: string | undefined }[] = [];
    for (const { column } of this.entries) {
      const key = accountKey(column);
      if (accounts.some((item) => item.key === key)) continue;
      const account = key === '' ? undefined : (column.account ?? '').trim();
      accounts.push({ key, name: account ?? 'Default', account });
    }
    return accounts;
  }

  private quickSearchState(): XDeckIpc.QuickSearch | null {
    if (this.quickSearch === null) return null;
    const accounts = this.deckAccounts();
    const active = this.activeEntry;
    return {
      // With one account, there's nothing to choose.
      accounts: accounts.length < 2 ? [] : accounts.map(({ key, name }) => ({ key, name })),
      account: active === undefined ? (accounts[0]?.key ?? '') : accountKey(active.column),
      isFromPage: this.quickSearch.returnFocus !== null,
    };
  }

  /** Ctrl+K, from a page or the host page. Not while another sheet is open. */
  private openQuickSearch(from: WebContents): void {
    if (this.mode !== 'deck' || this.isSheetOpen) return;
    this.quickSearch = { returnFocus: from === this.host.webContents ? null : from };
    this.host.webContents.focus();
    this.sendState();
    this.layoutViews();
  }

  /** Cancel and Esc: the keyboard goes back where it was (the host page restores its own focus). */
  private closeQuickSearch(): void {
    const sheet = this.quickSearch;
    if (sheet === null) return;
    this.quickSearch = null;
    this.sendState();
    this.layoutViews();
    const page = sheet.returnFocus;
    if (page !== null && !page.isDestroyed() && this.pages.has(page.id)) page.focus();
  }

  /** The search row: a search column right after the active one, which becomes active. */
  private addQuickSearch(text: unknown, key: unknown): void {
    if (this.quickSearch === null || this.mode !== 'deck') return;
    const query = typeof text === 'string' ? text.trim() : '';
    if (query === '') return;
    const accounts = this.deckAccounts();
    const active = this.activeEntry;
    const chosen =
      accounts.find((item) => item.key === key) ??
      accounts.find((item) => active !== undefined && item.key === accountKey(active.column));
    const activeIndex = active === undefined ? -1 : this.entries.indexOf(active);
    this.quickSearch = null;
    this.insertColumn(
      searchColumn(query, chosen?.account),
      activeIndex === -1 ? this.entries.length : activeIndex + 1,
    );
  }

  /**
   * A column's row: closes the sheet and goes to the column like Ctrl+1…9 (into view, the keyboard,
   * the flash). If it can't be shown, the keyboard goes back where it was.
   */
  private goToColumnFromQuickSearch(id: unknown): void {
    const sheet = this.quickSearch;
    if (sheet === null || this.mode !== 'deck') return;
    const index = this.entries.findIndex((entry) => entry.id === id);
    if (index === -1) return;
    this.quickSearch = null;
    this.sendState();
    this.layoutViews();
    if (this.focusColumn(index)) return;
    const page = sheet.returnFocus;
    if (page !== null && !page.isDestroyed() && this.pages.has(page.id)) page.focus();
  }

  /** Puts the columns in the order the host page sent and saves it. No page reloads. */
  private reorderColumns(order: unknown[]): void {
    if (this.mode !== 'deck') return;
    const byId = new Map(this.entries.map((entry) => [entry.id, entry]));
    const reordered = order.flatMap((id) => {
      const entry = typeof id === 'number' ? byId.get(id) : undefined;
      if (entry === undefined) return [];
      byId.delete(id as number);
      return [entry];
    });
    // Anything the host page didn't mention keeps its place at the end.
    reordered.push(...byId.values());
    const changed = reordered.some((entry, index) => entry !== this.entries[index]);
    this.entries = reordered;
    this.dragFrame = null;
    if (changed) {
      this.updateCompactRoles();
      this.saveColumns();
    }
    this.sendState();
    this.layoutViews();
  }

  // MARK: Column widths

  /**
   * Dropping a divider, a key on it, Width in the title bar's menu: saves the width in points (null
   * is the default width) and moves the columns; no page reloads.
   */
  private setColumnWidth(id: number, points: number | null): void {
    const entry = this.entryById(id);
    const hadPreview = this.resizePreview !== null;
    this.resizePreview = null;
    if (this.mode !== 'deck' || entry === undefined) {
      if (hadPreview) this.updateColumns();
      return;
    }
    const column = withColumnWidth(entry.column, points);
    if (column.width !== entry.column.width) {
      entry.column = column;
      this.saveColumns();
    } else if (!hadPreview) {
      return;
    }
    this.updateColumns();
  }

  /** Narrower and Wider: the width it has now, 40 points less or more. */
  private stepColumnWidth(id: number, direction: -1 | 1): void {
    const widths = this.columnWidths(id);
    if (widths === null) return;
    this.setColumnWidth(id, clampColumnWidth(Math.round(widths.width) + direction * COLUMN_WIDTH_STEP));
  }

  /**
   * A divider being dragged: only that column's width changes, and the columns to its right move.
   * The others keep the width they had when the drag started, even those sharing the window.
   */
  private previewColumnWidth(id: number, points: unknown): void {
    if (this.mode !== 'deck' || typeof points !== 'number' || !Number.isFinite(points)) return;
    if (this.entryById(id) === undefined || this.isSheetOpen) return;
    let frozen = this.resizePreview?.id === id ? this.resizePreview.frozen : null;
    if (frozen === null) {
      const { columnPoints: widths } = computeLayout(
        this.columnsLayoutInput(this.hostLayout?.area.width ?? 0, false),
      );
      frozen = new Map(this.entries.map((entry, index) => [entry.id, widths[index] ?? 0]));
      frozen.delete(id);
    }
    this.resizePreview = { id, width: clampColumnWidth(points), frozen };
    this.updateColumns();
  }

  private cancelColumnResize(): void {
    if (this.resizePreview === null) return;
    this.resizePreview = null;
    this.updateColumns();
  }

  private updateColumns(): void {
    this.sendState();
    this.layoutViews();
  }

  // MARK: Auto Refresh

  /** Auto Refresh in the title bar's menu: saves `refresh` (null is off). No page reloads. */
  private setColumnRefresh(id: number, minutes: RefreshInterval | null): void {
    const entry = this.entryById(id);
    if (this.mode !== 'deck' || entry === undefined) return;
    const column = withColumnRefresh(entry.column, minutes);
    if (column.refresh === entry.column.refresh) return;
    entry.column = column;
    this.saveColumns();
    this.updateRefreshTimers();
    this.sendState();
  }

  /** Starts, restarts or stops each column's timer to match its Auto Refresh setting. */
  private updateRefreshTimers(): void {
    for (const [id, item] of this.refreshTimers) {
      if (this.entryById(id)?.column.refresh === item.minutes) continue;
      clearTimeout(item.timer);
      this.refreshTimers.delete(id);
    }
    for (const entry of this.entries) {
      const minutes = entry.column.refresh;
      if (minutes !== undefined && !this.refreshTimers.has(entry.id)) {
        this.scheduleRefresh(entry.id, minutes, minutes * 60_000);
      }
    }
  }

  private scheduleRefresh(id: number, minutes: RefreshInterval, delay: number): void {
    const item = {
      minutes,
      timer: setTimeout(() => {
        void this.autoRefresh(id, item);
      }, delay),
    };
    this.refreshTimers.set(id, item);
  }

  /** A column's Auto Refresh is due: Reload Column if it isn't in use, else try again in 30 s. */
  private async autoRefresh(id: number, item: { minutes: RefreshInterval; timer: NodeJS.Timeout }): Promise<void> {
    const entry = this.entryById(id);
    if (entry === undefined || this.refreshTimers.get(id) !== item) return;
    const canRefresh = await this.canAutoRefresh(entry);
    // The setting may have changed, or the column gone, meanwhile.
    if (this.refreshTimers.get(id) !== item || this.entryById(id) !== entry) return;
    if (canRefresh) this.reloadColumn(entry);
    this.scheduleRefresh(id, item.minutes, canRefresh ? item.minutes * 60_000 : AUTO_REFRESH_RETRY_MS);
  }

  /**
   * Only a column nobody is using refreshes: the window shows, it isn't the active column, its page
   * has loaded and is its own start page, no photo or video is open, and the page is at the top
   * with nothing being written.
   */
  private async canAutoRefresh(entry: ColumnEntry): Promise<boolean> {
    const view = entry.view;
    if (
      this.mode !== 'deck' ||
      view === null ||
      !this.window.isVisible() ||
      this.window.isMinimized() ||
      entry.id === this.activeColumnId ||
      entry.isLoading ||
      entry.isReplacingProcess ||
      this.columnError(entry) !== null ||
      view.webContents.navigationHistory.canGoBack() ||
      this.expandedColumnId === entry.id
    ) {
      return false;
    }
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<boolean>((resolve) => {
      timer = setTimeout(() => {
        resolve(false);
      }, AUTO_REFRESH_CHECK_TIMEOUT_MS);
    });
    try {
      const answer: unknown = await Promise.race([view.webContents.executeJavaScript(AUTO_REFRESH_CHECK), timeout]);
      return answer === true;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  // MARK: Renaming a column

  private openRename(id: number): void {
    if (this.mode !== 'deck' || this.isSheetOpen || this.entryById(id) === undefined) return;
    this.renamingColumnId = id;
    this.host.webContents.focus();
    this.sendState();
    this.layoutViews();
  }

  private closeRename(): void {
    if (this.renamingColumnId === null) return;
    this.renamingColumnId = null;
    this.sendState();
    this.layoutViews();
  }

  /**
   * Saves the new name. Empty (or the default name itself) goes back to the default name. Only the
   * title bar, the Columns window and settings.json change; the page isn't reloaded.
   */
  private saveRename(text: unknown): void {
    const entry = this.renamingColumnId === null ? undefined : this.entryById(this.renamingColumnId);
    if (entry === undefined || typeof text !== 'string') {
      this.closeRename();
      return;
    }
    const title = text.trim();
    const { title: previous, ...rest } = entry.column;
    const column: Column = rest;
    if (title !== '' && title !== defaultColumnTitle(column)) column.title = title;
    entry.column = column;
    this.renamingColumnId = null;
    if (column.title !== previous) this.saveColumns();
    this.sendState();
    this.layoutViews();
  }

  // MARK: Columns window

  private openColumnsDialog(): void {
    // Already open (Ctrl+E again): keep the edits.
    if (
      this.mode !== 'deck' ||
      this.columnsDraft !== null ||
      this.renamingColumnId !== null ||
      this.quickSearch !== null
    ) {
      return;
    }
    this.columnsDraft = {
      rows: this.entries.map((entry) => ({ id: entry.id, column: { ...entry.column } })),
      error: null,
    };
    this.isShortcutsOpen = false;
    this.isSkinsOpen = false;
    this.isRepliesOpen = false;
    this.replyTray.closeComposer();
    // Opened with Ctrl+E from a page, the keyboard has to move to the dialog.
    this.host.webContents.focus();
    this.sendState();
    this.layoutViews();
  }

  private openShortcuts(): void {
    if (this.mode !== 'deck' || this.isSheetOpen) return;
    this.isShortcutsOpen = true;
    this.host.webContents.focus();
    this.sendState();
    this.layoutViews();
  }

  private openSkins(): void {
    if (this.mode !== 'deck' || this.isSheetOpen) return;
    this.isSkinsOpen = true;
    this.host.webContents.focus();
    this.sendState();
    this.layoutViews();
  }

  private openReplies(): void {
    if (this.mode !== 'deck' || this.isSheetOpen) return;
    this.isRepliesOpen = true;
    this.host.webContents.focus();
    this.sendState();
    this.layoutViews();
  }

  /** The deck's 𝕏 accounts, by their @name once they're signed in. */
  private replyAccounts(): { key: string; name: string }[] {
    const accounts: { key: string; name: string }[] = [];
    for (const { column } of this.entries) {
      const key = accountKey(column);
      if (!isXColumn(column) || accounts.some((item) => item.key === key)) continue;
      accounts.push({ key, name: this.handleFor(column) ?? 'Default' });
    }
    return accounts;
  }

  private closeColumnsDialog(): void {
    this.columnsDraft = null;
    this.sendState();
    this.layoutViews();
  }

  private addDraftColumn(action: Extract<XDeckIpc.HostAction, { type: 'columns-add' }>): void {
    const draft = this.columnsDraft;
    if (draft === null) return;
    const account = typeof action.account === 'string' && action.account.trim() !== '' ? action.account.trim() : undefined;
    const text = typeof action.text === 'string' ? action.text.trim() : '';
    let column: Column;
    if (action.columnType === 'search' && text !== '') {
      column = searchColumn(text, account);
    } else if (action.columnType === 'custom') {
      const url = normalizeCustomUrl(text);
      if (url === null) {
        draft.error = 'Type a web address, such as https://x.com/i/lists/123456789.';
        this.sendState();
        return;
      }
      column = { type: 'custom', url };
    } else {
      column = { type: action.columnType };
    }
    if (account !== undefined) column.account = account;
    draft.rows.push({ id: null, column });
    draft.error = null;
    this.sendState();
  }

  /** Applies the Columns window: keeps the web views of the columns that stay, and saves. */
  private saveColumnsDialog(): void {
    const draft = this.columnsDraft;
    if (draft === null) return;
    if (draft.rows.length === 0) {
      draft.error = 'Keep at least one column.';
      this.sendState();
      return;
    }
    const kept = new Set(draft.rows.flatMap((row) => (row.id === null ? [] : [row.id])));
    for (const entry of this.entries) {
      if (!kept.has(entry.id)) this.closeColumnView(entry);
    }
    if (this.expandedColumnId !== null && !kept.has(this.expandedColumnId)) this.expandedColumnId = null;
    const previousIds = this.entries.map((entry) => entry.id);
    this.entries = draft.rows.map((row) => {
      const existing = row.id === null ? undefined : this.entryById(row.id);
      return existing ?? this.newEntry(row.column);
    });
    this.keepActiveColumn(previousIds);
    this.columnsDraft = null;
    // The Columns window has its own Cancel; what it saved can't be undone from the toast.
    this.clearUndo();
    this.saveColumns();
    this.updateRefreshTimers();
    // A new account signs in first; the other columns are kept meanwhile.
    this.advance();
  }

  private saveColumns(): void {
    const config = this.config;
    if (config === null) return;
    try {
      writeFileSync(this.options.settingsPath, withColumns(readTextFile(this.options.settingsPath), config.columns));
    } catch (error) {
      void dialog.showMessageBox(this.window, {
        type: 'warning',
        message: "Couldn't save settings.json",
        detail: `The new columns will be lost when the app quits. ${(error as Error).message}`,
      });
    }
  }

  // MARK: Video downloads

  /** Progress of the downloads still running, or the last one that finished. */
  private downloadNotice(): XDeckIpc.Notice | null {
    const active = this.downloads.filter((download) => download.state === 'downloading');
    const [first] = active;
    if (first !== undefined) {
      return {
        kind: 'working',
        text: active.length === 1 ? `Downloading ${first.fileName}` : `Downloading ${active.length} videos`,
        detail: progressText(active),
        fraction: combinedFraction(active),
        canShowFile: false,
      };
    }
    const finished = this.finishedDownload;
    if (finished === null) return null;
    return finished.state === 'done'
      ? {
          kind: 'done',
          text: 'Saved to Downloads',
          detail: finished.fileName,
          fraction: null,
          canShowFile: finished.path !== null,
        }
      : {
          kind: 'failed',
          text: "Couldn't download the video",
          detail: 'Click its button to try again',
          fraction: null,
          canShowFile: false,
        };
  }

  /** Updates the toolbar, the pages' download buttons and the taskbar progress. */
  private reportDownloads(): void {
    const states: Record<string, { state: string; fraction?: number }> = {};
    for (const download of this.downloads) {
      states[download.url] = {
        state: download.state,
        ...(download.total > 0 ? { fraction: Math.min(1, download.received / download.total) } : {}),
      };
    }
    this.broadcast(`window.__xdeckDownloadStates && window.__xdeckDownloadStates(${JSON.stringify(states)});`, true);
    const active = this.downloads.filter((download) => download.state === 'downloading');
    if (active.length === 0) {
      this.window.setProgressBar(-1);
    } else {
      const fraction = combinedFraction(active);
      if (fraction === null) this.window.setProgressBar(2, { mode: 'indeterminate' });
      else this.window.setProgressBar(fraction);
    }
    this.sendState();
  }

  private finishDownload(download: VideoDownload): void {
    this.finishedDownload = download;
    if (this.noticeTimer !== null) clearTimeout(this.noticeTimer);
    this.noticeTimer = setTimeout(() => {
      if (this.finishedDownload === download) {
        this.finishedDownload = null;
        this.sendState();
      }
    }, 10_000);
    if (!this.window.isFocused()) this.window.flashFrame(true);
    this.reportDownloads();
  }

  /** Saves a video a column's download button asked for to the Downloads folder. */
  private async downloadVideo(body: string): Promise<void> {
    const request = parseVideoRequest(body);
    if (request === null) return;
    if (this.downloads.some((item) => item.url === request.url && item.state === 'downloading')) return;
    // A finished or failed earlier try of the same video starts over.
    this.downloads = this.downloads.filter((item) => item.url !== request.url);
    const download: VideoDownload = {
      url: request.url,
      fileName: `${request.baseName}.mp4`,
      state: 'downloading',
      received: 0,
      total: 0,
      path: null,
    };
    this.downloads.push(download);
    this.reportDownloads();
    try {
      const response = await net.fetch(request.url);
      if (!response.ok || response.body === null) throw new Error(`HTTP ${response.status}`);
      download.total = Number(response.headers.get('content-length') ?? 0) || 0;
      const chunks: Uint8Array[] = [];
      const reader = response.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        download.received += value.byteLength;
        // About ten updates a second is plenty for a progress bar.
        const now = Date.now();
        if (now - this.lastProgressUpdate > 100) {
          this.lastProgressUpdate = now;
          this.reportDownloads();
        }
      }
      const path = uniqueVideoPath(app.getPath('downloads'), request.baseName, existsSync);
      writeFileSync(path, Buffer.concat(chunks));
      download.state = 'done';
      download.path = path;
      download.fileName = basename(path);
    } catch {
      download.state = 'failed';
    }
    this.finishDownload(download);
  }

  // MARK: Pages

  private readonly onPageScript = (event: IpcMainEvent): void => {
    const info = this.pages.get(event.sender.id);
    event.returnValue = info === undefined ? '' : this.pageScript(info);
  };

  private pageScript(info: PageInfo): string {
    const { library, prefs } = this.options;
    if (info.kind === 'login') return buildPageScript(library, LOGIN_SCRIPTS);
    const config = this.config;
    const index = this.entries.findIndex((entry) => entry.id === info.id);
    const column = this.entries[index]?.column;
    if (config === null || column === undefined) return '';
    return buildPageScript(
      library,
      columnScripts({
        type: column.type,
        columnId: info.id,
        isXColumn: isXColumn(column),
        showsSideHeader: sideHeaderColumnIndices(config).has(index),
        hideAds: prefs.hideAds,
        ...this.lookCalls(this.look()),
        skeletonCall: this.skeletonCall(column, index),
      }),
    );
  }

  /**
   * The loading skeleton of a column's page, in the page's colors, at the start of every page the
   * column loads (first load, Reload Column, Try Again, crash recovery, Refresh, Auto Refresh,
   * Open Link in Column). Never on the login screen.
   */
  private skeletonCall(column: Column, index: number): string | null {
    const { bg, fg } = this.look().colors;
    return skeletonCallScript(skeletonKind(column), bg, fg, skeletonDelay(index));
  }

  private readonly onPageMessage = (event: IpcMainEvent, raw: unknown): void => {
    const info = this.pages.get(event.sender.id);
    if (info === undefined || typeof raw !== 'string') return;
    const message = parsePageMessage(raw);
    if (message === null) return;

    switch (message.type) {
      case 'userName': {
        // Usernames come from the login screen, one per account.
        if (info.kind !== 'login' || info.accountKey !== this.pendingLoginAccountKey()) return;
        const url = profileUrlFor(message.body);
        if (url === null) return;
        this.profileUrls.set(info.accountKey, url);
        this.advance();
        break;
      }
      case 'avatar': {
        const [name = '', source = ''] = message.body.split(' ');
        this.replyTray.photos.receive(name, source);
        break;
      }
      case 'themeColor': {
        const color = normalizeThemeColor(message.body);
        if (color === null) return;
        const changed = color !== this.background;
        const wasDarkMode = this.options.prefs.isDarkMode;
        this.setBackground(color);
        const { prefs } = this.options;
        const before = this.look();
        const themeBg = before.themeBg;
        if (themeBg === null) {
          prefs.isDarkMode = isDarkThemeColor(color);
          // Changed in 𝕏's own settings: Light or Dark follows it (Match System stays).
          if (prefs.appearance !== 'system') prefs.appearance = prefs.isDarkMode ? 'dark' : 'light';
        } else if (color !== themeBg.toUpperCase()) {
          // While a theme is on, applyTheme.js gives 𝕏's theme color the theme's background, which
          // says nothing about 𝕏's mode; any other color is 𝕏's own (a page without the theme).
          // The Appearance setting stays as it was.
          prefs.isDarkMode = isDarkThemeColor(color);
        }
        if (changed) this.savePrefs();
        if (prefs.isDarkMode !== wasDarkMode) {
          // 𝕏's mode changed in place: links in the accent are picked against the new background,
          // and a Day/Night skin takes the variant for the new mode.
          this.applyLookChange(before, this.look());
        }
        if (info.kind === 'column') this.setDarkModeUpdating(false);
        // Every X column reports the theme, so only redraw when something changed.
        if (changed || info.kind === 'column') this.sendState();
        break;
      }
      case 'mediaOverlay': {
        if (info.kind !== 'column') return;
        if (message.body === 'close') {
          this.expandedColumnId = null;
        } else {
          const id = Number(message.body);
          if (Number.isInteger(id) && this.entryById(id) !== undefined) this.expandedColumnId = id;
        }
        this.sendState();
        this.layoutViews();
        break;
      }
      case 'replyLater':
        if (info.kind === 'column' && isXLink(event.sender.getURL())) this.addReplyLater(message.body);
        break;
      case 'downloadVideo':
        if (info.kind === 'column') void this.downloadVideo(message.body);
        break;
      case 'debug':
        if (!app.isPackaged) console.log(`[column ${info.kind === 'column' ? info.id : 'login'}] ${message.body}`);
        break;
    }
  };

  private readonly onScrollBy = (event: IpcMainEvent, deltaX: unknown): void => {
    if (!this.pages.has(event.sender.id) || typeof deltaX !== 'number' || !Number.isFinite(deltaX)) return;
    this.host.webContents.send('xdeck:host-scroll-by', deltaX);
  };

  private registerIpc(): void {
    ipcMain.on('xdeck:host-layout', this.onHostLayout);
    ipcMain.on('xdeck:host-drag-frame', this.onHostDragFrame);
    ipcMain.on('xdeck:host-action', this.onHostAction);
    ipcMain.on('xdeck:page-script', this.onPageScript);
    ipcMain.on('xdeck:page-message', this.onPageMessage);
    ipcMain.on('xdeck:scroll-by', this.onScrollBy);
  }

  private dispose(): void {
    ipcMain.off('xdeck:host-layout', this.onHostLayout);
    ipcMain.off('xdeck:host-drag-frame', this.onHostDragFrame);
    ipcMain.off('xdeck:host-action', this.onHostAction);
    ipcMain.off('xdeck:page-script', this.onPageScript);
    ipcMain.off('xdeck:page-message', this.onPageMessage);
    ipcMain.off('xdeck:scroll-by', this.onScrollBy);
    nativeTheme.off('updated', this.onNativeThemeUpdated);
    if (this.darkModeTimer !== null) clearTimeout(this.darkModeTimer);
    if (this.systemAppearanceTimer !== null) clearTimeout(this.systemAppearanceTimer);
    if (this.noticeTimer !== null) clearTimeout(this.noticeTimer);
    if (this.savePrefsTimer !== null) clearTimeout(this.savePrefsTimer);
    if (this.updateTimer !== null) clearInterval(this.updateTimer);
    for (const { timer } of this.refreshTimers.values()) clearTimeout(timer);
    this.refreshTimers.clear();
    this.clearUndo();
  }

  private broadcast(script: string, onlyXColumns: boolean): void {
    for (const entry of this.entries) {
      if (entry.view === null) continue;
      if (onlyXColumns && !isXColumn(entry.column)) continue;
      void entry.view.webContents.executeJavaScript(script).catch(() => undefined);
    }
  }

  // MARK: Commands

  private setBackground(color: string): void {
    this.background = color;
    this.window.setBackgroundColor(color);
    this.host.setBackgroundColor(color);
    this.updatePageBackgrounds();
  }

  /**
   * What a page's view shows before its document exists: the page's own background (the same as
   * the skeleton's), so a load never flashes white or another theme's color.
   */
  private pageBackground(): string {
    return this.look().colors.bg;
  }

  private updatePageBackgrounds(): void {
    const color = this.pageBackground();
    for (const view of this.pageViews()) {
      if (!view.webContents.isDestroyed()) view.setBackgroundColor(color);
    }
  }

  private setDarkModeUpdating(isUpdating: boolean): void {
    this.isDarkModeUpdating = isUpdating;
    if (this.darkModeTimer !== null) clearTimeout(this.darkModeTimer);
    this.darkModeTimer = null;
    if (isUpdating) {
      this.darkModeTimer = setTimeout(() => {
        this.setDarkModeUpdating(false);
        this.sendState();
      }, DARK_MODE_UPDATE_TIMEOUT_MS);
    }
  }

  /** The switch sets Light or Dark explicitly, leaving Match System. */
  private toggleDarkMode(): void {
    if (this.mode !== 'deck' || this.isDarkModeUpdating || this.themeLock() !== null) return;
    this.setAppearance(this.options.prefs.isDarkMode ? 'light' : 'dark');
  }

  /** Right-click on the switch: Light, Dark or Match System. */
  private showAppearanceMenu(): void {
    if (this.mode !== 'deck') return;
    const items: { label: string; appearance: Appearance }[] = [
      { label: 'Light', appearance: 'light' },
      { label: 'Dark', appearance: 'dark' },
      { label: 'Match System', appearance: 'system' },
    ];
    Menu.buildFromTemplate(
      items.map(({ label, appearance }) => ({
        label,
        type: 'radio' as const,
        checked: this.options.prefs.appearance === appearance,
        // Like the switch, nothing changes while a change is on its way or a theme sets the mode.
        enabled: !this.isDarkModeUpdating && this.themeLock() === null,
        click: () => {
          this.setAppearance(appearance);
        },
      })),
    ).popup();
  }

  private setAppearance(appearance: Appearance): void {
    if (this.mode !== 'deck' || this.isDarkModeUpdating || this.themeLock() !== null) return;
    const { prefs } = this.options;
    prefs.appearance = appearance;
    this.appliedSystemDark = null;
    this.savePrefs();
    if (appearance === 'system') this.followSystemAppearance();
    else this.setDarkMode(appearance === 'dark');
    this.sendState();
  }

  /**
   * The dark-mode path: 𝕏's night_mode cookie and a reload of every 𝕏 column. False when nothing
   * changed or a change is still on its way.
   */
  private setDarkMode(isDarkMode: boolean): boolean {
    const { prefs, library } = this.options;
    if (this.mode !== 'deck' || this.isDarkModeUpdating || prefs.isDarkMode === isDarkMode) return false;
    prefs.isDarkMode = isDarkMode;
    this.savePrefs();
    this.setBackground(this.placeholderBackground(isDarkMode));
    this.setDarkModeUpdating(true);
    this.broadcast(nightModeScript(library, isDarkMode), true);
    this.sendState();
    return true;
  }

  private readonly onNativeThemeUpdated = (): void => {
    this.scheduleApplyMode();
  };

  private scheduleApplyMode(): void {
    if (this.systemAppearanceTimer !== null) clearTimeout(this.systemAppearanceTimer);
    this.systemAppearanceTimer = setTimeout(() => {
      this.systemAppearanceTimer = null;
      this.applyMode();
    }, SYSTEM_APPEARANCE_DELAY_MS);
  }

  /**
   * 𝕏's mode as it should be: the theme's, through the dark-mode path, or else the Appearance
   * setting's (right after 𝕏 Default replaces a theme, and with Match System).
   */
  private applyMode(): void {
    if (this.mode !== 'deck') return;
    const { prefs } = this.options;
    const isDark =
      this.isRestoringAppearance && prefs.appearance !== 'system'
        ? prefs.appearance === 'dark'
        : (this.look().modeLock?.isDark ?? null);
    if (isDark === null) {
      // Match System (with appliedSystemDark reset, when 𝕏 Default just replaced a theme).
      this.isRestoringAppearance = false;
      this.followSystemAppearance();
      return;
    }
    if (isDark !== prefs.isDarkMode && !this.setDarkMode(isDark)) {
      // A change is still on its way: try again in a moment.
      this.scheduleApplyMode();
      return;
    }
    this.isRestoringAppearance = false;
  }

  /** What sets 𝕏's mode ("Nord theme", "Slab variant"); null when Appearance does. */
  private themeLock(): string | null {
    return this.look().modeLock?.label ?? null;
  }

  /** What the window shows until the page reports its color: the theme's background, or 𝕏's for the mode. */
  private placeholderBackground(isDarkMode: boolean): string {
    const bg = this.look(isDarkMode).themeBg;
    return bg === null ? defaultBackground(isDarkMode) : bg.toUpperCase();
  }

  /**
   * The app's accent: fills use `accent` with `onAccent` text; lines and accent-colored text use
   * `accentText`, the accent made readable on the app's background when it's too light (lime on white).
   */
  private accentState(): { accent: string; onAccent: string; accentText: string } {
    const look = this.look();
    if (look.skin.id !== 'none') {
      return { accent: look.colors.brand, onAccent: look.colors.onBrand, accentText: look.colors.brandText };
    }
    const accent = look.colors.brand;
    // 𝕏 can report '#FFF'.
    const background = this.background.replace(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i, '#$1$1$2$2$3$3');
    return { accent, onAccent: textOnAccent(accent), accentText: accentTextOn(accent, background) ?? accent };
  }

  // MARK: Skins

  /** The current skin's look, for 𝕏's mode now (or the one given). */
  private look(isDarkMode = this.options.prefs.isDarkMode): Look {
    const { prefs, skins } = this.options;
    return resolveLook(skins, prefs.skin, prefs.skinCustom ?? {}, isDarkMode);
  }

  /** The calls that set a look in 𝕏's pages: theme and accent, page treatment, post font. */
  private lookCalls(look: Look): { themeCall: string; skinCall: string; postFontCall: string } {
    const { skins, loadFont } = this.options;
    return {
      themeCall: lookThemeCallScript(skins, look),
      skinCall: lookSkinCallScript(skins, look),
      postFontCall: postFontCallScript(skins.postFonts, look.postFontId, loadFont),
    };
  }

  private hostLook(): XDeckIpc.HostLook {
    const { skins } = this.options;
    const look = this.look();
    const piece = typographyById(skins, look.typographyId);
    const index = chromeWord(look, 'titleBar.index.type', '');
    return {
      skin: look.skin.id,
      variant: look.variant.id,
      extras: Object.entries(look.extras).flatMap(([id, isOn]) => (isOn ? [id] : [])),
      typography: piece.id,
      hasNumeric: piece.numeric !== null,
      hasControl: piece.control !== null,
      marker: chromeWord(look, 'marker.type', 'line'),
      loading: chromeWord(look, 'loading.style', 'slide'),
      button: chromeWord(look, 'button.style', 'flat'),
      heading: chromeWord(look, 'sheet.heading.decoration', 'none'),
      index: index === 'numeral' || index === 'coordinate' ? index : null,
      metrics: chromeAt(look.chrome, 'titleBar.metrics') === true,
      vars: { ...typographyCssVars(skins, piece), ...chromeCssVars(skins, look) },
    };
  }

  private skinsSheet(): XDeckIpc.SkinsSheet {
    const { skins, prefs } = this.options;
    const look = this.look();
    const custom = prefs.skinCustom ?? {};
    const skin = look.skin;
    const ownPiece = typographyById(skins, look.custom.typography ?? look.variant.typography ?? skin.typography);
    const brandLook = resolveLook(skins, skin.id, { [skin.id]: withoutKeys(look.custom, ['accent']) }, prefs.isDarkMode);
    return {
      cards: skins.skins.map((item) => ({
        id: item.id,
        name: item.name,
        description: item.description,
        isCustomized: isCustomized(custom, item.id),
        preview: skinPreview(skins, item, custom, prefs.isDarkMode),
      })),
      skin: skin.id,
      skinName: skin.name,
      variants: skin.variants.map(({ id, name }) => ({ id, name })),
      variant: look.variant.id,
      variantsFollowAppearance: skin.appearance === 'follows',
      variantsDisabled: skin.appearance === 'follows' && (look.modeLock !== null || this.isDarkModeUpdating),
      extras: skin.extras.map(({ id }) => ({
        id,
        name: skins.extras[id]?.name ?? id,
        hint: skins.extras[id]?.hint ?? '',
        isOn: look.extras[id] === true,
      })),
      themes: themeChoices(skins, skin, prefs.isDarkMode),
      theme: look.themeId,
      accent: look.accent,
      skinBrand: brandLook.colors.brand,
      accents: ACCENTS.map((accent) => ({ ...accent })),
      typographies: skins.typography
        .filter((piece) => piece.listed)
        .map((piece) => ({ id: piece.id, name: piece.name, vars: typographyCssVars(skins, piece) })),
      typography: ownPiece.listed ? look.typographyId : null,
      defaultTypography: ownPiece.listed ? null : { name: 'Skin Default', vars: typographyCssVars(skins, ownPiece) },
      postFonts: skins.postFonts.map((font) => ({ id: font.id, name: font.name, ...postFontCss(skins, font) })),
      postFont: look.postFontId,
      canReset: isCustomized(custom, skin.id),
    };
  }

  /**
   * Applies what changed between two looks, in place: the theme and accent, the page treatment
   * and the post font in every 𝕏 page, the views' background, the host page, and 𝕏's mode when
   * the new look sets another one (the dark-mode path, which reloads the pages).
   */
  private applyLookChange(before: Look, after: Look): void {
    const was = this.lookCalls(before);
    const now = this.lookCalls(after);
    if (now.themeCall !== was.themeCall) this.broadcast(now.themeCall, true);
    if (now.skinCall !== was.skinCall) this.broadcast(now.skinCall, true);
    if (now.postFontCall !== was.postFontCall) this.broadcast(now.postFontCall, true);
    this.updatePageBackgrounds();
    if (after.modeLock === null) {
      if (before.modeLock !== null) {
        // Appearance gets 𝕏's mode back.
        this.isRestoringAppearance = true;
        this.appliedSystemDark = null;
      }
    } else {
      this.isRestoringAppearance = false;
    }
    if ((before.modeLock?.isDark ?? null) !== (after.modeLock?.isDark ?? null)) this.applyMode();
  }

  /** Changes the skin preferences with `change`, saves them and applies the difference. */
  private changeLook(change: () => void): void {
    if (this.mode !== 'deck') return;
    const before = this.look();
    change();
    this.savePrefs();
    this.applyLookChange(before, this.look());
    this.sendState();
  }

  private setSkin(id: string): void {
    if (this.options.prefs.skin === id) return;
    this.changeLook(() => {
      this.options.prefs.skin = id;
    });
  }

  /** A locked skin stores its variant; a Day/Night one sets Appearance to Light or Dark. */
  private setVariant(id: string): void {
    const look = this.look();
    const variant = look.skin.variants.find((item) => item.id === id);
    if (variant === undefined || variant.id === look.variant.id) return;
    if (look.skin.appearance === 'follows') {
      if (variant.isDark !== null) this.setAppearance(variant.isDark ? 'dark' : 'light');
      return;
    }
    this.customize('variant', id);
  }

  private customize(field: CustomizationField, value: string | null): void {
    const { prefs, skins } = this.options;
    this.changeLook(() => {
      prefs.skinCustom = withCustomization(skins, prefs.skinCustom ?? {}, prefs.skin, prefs.isDarkMode, field, value);
    });
  }

  private setExtra(id: string, isOn: boolean): void {
    const { prefs, skins } = this.options;
    this.changeLook(() => {
      prefs.skinCustom = withExtra(skins, prefs.skinCustom ?? {}, prefs.skin, id, isOn);
    });
  }

  /** Reset to Skin Defaults: deletes the current skin's customization (the others stay). */
  private resetSkin(): void {
    const { prefs } = this.options;
    const skin = skinById(this.options.skins, prefs.skin).id;
    this.changeLook(() => {
      prefs.skinCustom = withoutKeys(prefs.skinCustom ?? {}, [skin]);
    });
  }

  /**
   * Match System: dark mode follows the system's, through the dark-mode path, but only when the
   * system's changed since it was last applied (𝕏's own theme setting wins until then).
   */
  private followSystemAppearance(): void {
    if (this.options.prefs.appearance !== 'system' || this.mode !== 'deck') return;
    const isDark = nativeTheme.shouldUseDarkColors;
    if (isDark === this.appliedSystemDark) return;
    if (isDark !== this.options.prefs.isDarkMode && !this.setDarkMode(isDark)) {
      // A change is still on its way: try again in a moment.
      this.scheduleApplyMode();
      return;
    }
    this.appliedSystemDark = isDark;
  }

  private toggleHideAds(): void {
    if (this.mode !== 'deck') return;
    const { prefs, library } = this.options;
    prefs.hideAds = !prefs.hideAds;
    this.savePrefs();
    this.broadcast(prefs.hideAds ? library.hideAds : library.showAds, false);
    this.sendState();
  }

  /** Show Unread Counts, at the bottom of the title bar's menu: the pills and the badge. */
  private toggleUnreadCounts(): void {
    const { prefs } = this.options;
    prefs.showUnreadCounts = !prefs.showUnreadCounts;
    this.savePrefs();
    this.sendState();
  }

  private setZoom(zoom: number): void {
    const { prefs } = this.options;
    const next = clampZoom(zoom);
    if (next === prefs.pageZoom) return;
    prefs.pageZoom = next;
    this.savePrefs();
    for (const view of this.pageViews()) view.webContents.setZoomFactor(next);
    this.sendState();
    this.layoutViews();
  }

  private changeZoom(delta: number): void {
    this.setZoom(this.options.prefs.pageZoom + delta);
  }

  private refresh(): void {
    if (this.mode === 'login') {
      this.loginView?.webContents.reload();
      return;
    }
    for (const entry of this.entries) this.reloadColumn(entry);
  }

  /** Resizes the window to the columns' width (only with a fixed columnWidth, like on macOS). */
  private fitWindowToContent(): void {
    const area = this.hostLayout?.area;
    if (this.mode !== 'deck' || this.config?.columnWidth === undefined || area === undefined) return;
    const { naturalWidth } = this.computeColumnsLayout(area.width);
    if (naturalWidth <= 0) return;
    if (this.window.isMaximized()) this.window.unmaximize();
    const [contentWidth = 0, contentHeight = 0] = this.window.getContentSize();
    const frameWidth = this.window.getBounds().width - contentWidth;
    const workArea = screen.getDisplayMatching(this.window.getBounds()).workArea;
    const extra = contentWidth - area.width; // anything beside the columns area
    const width = Math.min(naturalWidth + extra, workArea.width - frameWidth);
    this.window.setContentSize(Math.round(width), contentHeight);
  }

  /** Ctrl+, and the gear do the same, with no confirmation; the gear's tooltip says to restart. */
  private openSettingsFolder(): void {
    void shell.openPath(this.options.configDirectory);
  }

  /** Where the window is: its normal bounds, even while maximized or full screen. */
  private rememberWindow(): void {
    if (this.window.isDestroyed()) return;
    this.options.prefs.window = {
      ...this.window.getNormalBounds(),
      isMaximized: this.window.isMaximized(),
      isFullScreen: this.window.isFullScreen(),
    };
  }

  private scheduleSaveWindow(): void {
    if (!this.window.isVisible()) return;
    this.scheduleSavePrefs();
  }

  /** Saves the preferences, with the window where it is, once things stay put for a moment. */
  private scheduleSavePrefs(): void {
    if (this.savePrefsTimer !== null) clearTimeout(this.savePrefsTimer);
    this.savePrefsTimer = setTimeout(() => {
      this.savePrefsTimer = null;
      this.savePrefs();
    }, SAVE_WINDOW_DELAY_MS);
  }

  private savePrefs(): void {
    if (this.savePrefsTimer !== null) clearTimeout(this.savePrefsTimer);
    this.savePrefsTimer = null;
    // Saved with every write, so the file always has the window as it is now (but not on the
    // first launch before the window shows, which would save the default size).
    if (!this.window.isDestroyed() && this.window.isVisible()) this.rememberWindow();
    try {
      writeFileSync(this.options.prefsPath, JSON.stringify(this.options.prefs, null, 2));
    } catch (error) {
      console.error('Could not save preferences:', error);
    }
  }

  /** At launch, then once a day while the app runs; never two checks at once. */
  private checkForUpdateIfDue(): void {
    if (this.isCheckingForUpdate || !isUpdateCheckDue(this.lastUpdateCheckAt, Date.now())) return;
    void this.checkForUpdate();
  }

  private async checkForUpdate(): Promise<void> {
    if (this.options.smokeTest || this.isCheckingForUpdate) return;
    this.isCheckingForUpdate = true;
    this.lastUpdateCheckAt = Date.now();
    try {
      const response = await net.fetch(LATEST_RELEASE_URL, { method: 'HEAD', redirect: 'follow' });
      const latest = extractVersion(response.url);
      if (isNewerVersion(latest, app.getVersion())) {
        this.latestVersion = latest;
        this.sendState();
      }
    } catch {
      // Offline or no releases yet: keep showing the current version.
    } finally {
      this.isCheckingForUpdate = false;
    }
  }

  /**
   * Development aid: saves what the host page and each visible web view show, as PNG files.
   * Used to check the layout without looking at the screen (XDECK_CAPTURE_DIR).
   */
  async captureViews(directory: string): Promise<string[]> {
    const targets: [string, WebContentsView][] = [['host', this.host]];
    if (this.loginView !== null) targets.push(['login', this.loginView]);
    this.entries.forEach((entry, index) => {
      if (entry.view !== null) targets.push([`column-${index}`, entry.view]);
    });
    const written: string[] = [];
    for (const [name, view] of targets) {
      if (!view.getVisible()) continue;
      let image: Electron.NativeImage;
      try {
        image = await view.webContents.capturePage();
      } catch {
        // Without a display surface (a locked screen), the page draws itself through DevTools.
        try {
          const contents = view.webContents;
          if (!contents.debugger.isAttached()) contents.debugger.attach('1.3');
          const shot = (await contents.debugger.sendCommand('Page.captureScreenshot', { format: 'png' })) as { data: string };
          image = nativeImage.createFromBuffer(Buffer.from(shot.data, 'base64'));
        } catch (error) {
          console.log(`${name}: not captured (${(error as Error).message})`);
          continue;
        }
      }
      const path = join(directory, `${name}.png`);
      writeFileSync(path, image.toPNG());
      const { x, y, width, height } = view.getBounds();
      written.push(`${name}: ${x},${y} ${width}x${height}`);
    }
    return written;
  }

  private finishSmokeTest(): void {
    if (!this.options.smokeTest || this.isFinishingSmokeTest) return;
    this.isFinishingSmokeTest = true;
    console.log(`SMOKE TEST OK: ${this.mode} screen ready`);
    setTimeout(() => {
      app.exit(0);
    }, 500);
  }
}

export function readTextFile(path: string): string | null {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
}

function roundRect(rect: XDeckIpc.Rect): Electron.Rectangle {
  return {
    x: Math.round(rect.x),
    y: Math.round(rect.y),
    width: Math.max(0, Math.round(rect.width)),
    height: Math.max(0, Math.round(rect.height)),
  };
}

