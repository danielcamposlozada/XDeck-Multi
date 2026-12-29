// The Replies sheet's side in the main process: replies.json, the API key, the searches, publishing
// the user's own posts and 𝕏's windows. deck.ts opens the sheet and hands over its actions.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BrowserWindow, clipboard, net, shell, type BaseWindow, type Session } from 'electron';
import { isWebUrl, isXLink } from './navigation';
import {
  MAX_RUN_MICROS,
  POSTS_PER_SEARCH,
  POST_READ_MICROS,
  SPEND_WINDOW_DAYS,
  addPost,
  addThread,
  agedCount,
  capMicros,
  chosenThreads,
  dollars,
  emptyStore,
  exportThreads,
  foundThreads,
  hideAutomated,
  importSummary,
  importThreads,
  parseCap,
  parseStore,
  postCostMicros,
  postIntentUrl,
  postLength,
  postUrl,
  price,
  remainingMicros,
  replyIntentUrl,
  sanitizeClientId,
  sanitizeCriteria,
  sanitizeMaxAge,
  sanitizeMinReplies,
  sanitizeSearches,
  serializeStore,
  spentMicros,
  threadDetail,
  unansweredThreads,
  waitingPosts,
  type OwnPost,
  type ReplyStore,
} from './replies';
import { SecretStore } from './secrets';
import { findThreads } from './xapi';
import { CALLBACK_URL, PublishError, beginAuthorization, finishAuthorization, isCallback, publish } from './xpost';

export interface ReplyTrayOptions {
  /** The settings folder, where replies.json lives. */
  configDirectory: string;
  /** Where the encrypted key and tokens go (the app's own data folder). */
  secretsPath: string;
  icon: string | undefined;
  parent: BaseWindow;
  accounts: () => { key: string; name: string }[];
  /** The account's signed-in session. */
  sessionFor: (accountKey: string) => Session;
  onChange: () => void;
}

type Message = XDeckIpc.RepliesSheet['message'];

export class ReplyTray {
  private readonly path: string;
  private readonly secrets: SecretStore;
  private store: ReplyStore = emptyStore();
  private isBroken = false;
  private isSearching = false;
  /** The post being sent; one at a time. */
  private publishingId: string | null = null;
  private message: Message = null;
  private window: BrowserWindow | null = null;

  constructor(private readonly options: ReplyTrayOptions) {
    this.path = join(options.configDirectory, 'replies.json');
    this.secrets = new SecretStore(options.secretsPath);
    void this.secrets.load().then(options.onChange);
    try {
      this.store = parseStore(this.read());
    } catch (error) {
      this.isBroken = true;
      this.message = {
        text: `${(error as Error).message} Fix it or delete it, then restart. It also keeps what the searches cost.`,
        isError: true,
      };
    }
  }

  private read(): string | null {
    try {
      return readFileSync(this.path, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  /** Throws when it can't write: nothing that costs money must run if its cost can't be recorded. */
  private save(): void {
    const temporary = `${this.path}.tmp`;
    writeFileSync(temporary, serializeStore(this.store), { mode: 0o600 });
    renameSync(temporary, this.path);
  }

  private saveQuietly(): void {
    try {
      this.save();
    } catch {
      this.message = { text: 'Couldn’t save replies.json. Changes will be lost when the app quits.', isError: true };
    }
  }

  get count(): number {
    return this.isBroken ? 0 : chosenThreads(this.store, Date.now()).length + waitingPosts(this.store).length;
  }

  private get account(): string {
    const accounts = this.options.accounts();
    return accounts.some(({ key }) => key === this.store.account) ? this.store.account : (accounts[0]?.key ?? '');
  }

  sheet(): XDeckIpc.RepliesSheet {
    const now = Date.now();
    const { store } = this;
    const spent = spentMicros(store, now);
    const cap = capMicros(store);
    const connection = this.secrets.value.accounts[this.account];
    return {
      cards: this.isBroken
        ? []
        : chosenThreads(store, now).map((thread) => ({
            id: thread.id,
            name: thread.name,
            handle: thread.handle === '' ? null : `@${thread.handle}`,
            detail: threadDetail(thread, now),
            text: thread.text,
            why: thread.why,
            reply: thread.reply,
            length: postLength(thread.reply),
            clip: thread.clip,
            isProfileChecked: thread.authorCheck === 'checked',
          })),
      posts: this.isBroken
        ? []
        : waitingPosts(store).map((post) => ({
            id: post.id,
            text: post.text,
            length: postLength(post.text),
            why: post.why,
            clip: post.clip,
            price: connection !== undefined && post.clip === '' ? price(postCostMicros(post.text)) : null,
            isUnknown: post.status === 'unknown' && this.publishingId !== post.id,
            isPublishing: this.publishingId === post.id,
          })),
      foundCount: foundThreads(store, now).length,
      canCopy: !this.isBroken && unansweredThreads(store).length + foundThreads(store, now).length > 0,
      agedCount: agedCount(store, now),
      spent: `${dollars(spent)} of ${dollars(cap)} spent in the last ${SPEND_WINDOW_DAYS} days`,
      spentShare: cap === 0 ? 0 : Math.min(1, spent / cap),
      capDollars: store.capDollars,
      runCost: `Up to ${dollars(MAX_RUN_MICROS)} each time`,
      hasKey: this.secrets.value.bearerToken !== null,
      canSearch:
        !this.isBroken &&
        !this.isSearching &&
        this.secrets.value.bearerToken !== null &&
        store.searches.length > 0 &&
        remainingMicros(store, now) >= POSTS_PER_SEARCH * POST_READ_MICROS,
      isSearching: this.isSearching,
      accounts: this.options.accounts(),
      account: this.account,
      clientId: store.clientId,
      callbackUrl: CALLBACK_URL,
      connectedAs: connection === undefined ? null : `@${connection.handle}`,
      searches: store.searches.join('\n'),
      minReplies: store.minReplies,
      maxAgeHours: store.maxAgeHours,
      criteria: store.criteria,
      message: this.message,
      isBroken: this.isBroken,
    };
  }

  /** Add to Replies, on a link's menu: only its address is used. */
  addThread(url: string): void {
    if (this.isBroken || !addThread(this.store, url, '', Date.now())) return;
    this.message = null;
    this.saveQuietly();
    this.options.onChange();
  }

  async handle(action: XDeckIpc.HostAction): Promise<void> {
    if (this.isBroken) return;
    switch (action.type) {
      case 'replies-find':
        await this.find();
        return;
      case 'replies-copy': {
        const text = exportThreads(this.store, Date.now());
        if (text === null) return;
        await clipboard.writeText(text);
        this.message = { text: 'Copied. Paste it to Claude, then copy the answer and press Paste Replies.', isError: false };
        break;
      }
      case 'replies-paste': {
        const result = importThreads(this.store, await clipboard.readText(), Date.now());
        this.message =
          result === null
            ? { text: 'The clipboard has no replies. Copy Claude’s whole code block and try again.', isError: true }
            : { text: importSummary(result), isError: false };
        break;
      }
      case 'replies-add': {
        if (typeof action.url !== 'string' || typeof action.text !== 'string') return;
        const isThread = action.url.trim() !== '';
        const isAdded = isThread
          ? addThread(this.store, action.url, action.text, Date.now())
          : addPost(this.store, action.text, Date.now());
        this.message = isAdded
          ? null
          : { text: isThread ? 'That isn’t a link to a post on 𝕏.' : 'That post is already waiting.', isError: true };
        break;
      }
      case 'replies-set-key': {
        const key = typeof action.key === 'string' ? action.key.trim() : '';
        if (key === '' || /\s/.test(key)) return;
        this.secrets.value.bearerToken = key;
        await this.saveSecrets('Key saved in the system’s credential store.');
        break;
      }
      case 'replies-remove-key':
        this.secrets.value.bearerToken = null;
        await this.saveSecrets('Key removed.');
        break;
      case 'replies-settings':
        this.store.searches = sanitizeSearches(action.searches);
        this.store.minReplies = sanitizeMinReplies(action.minReplies);
        this.store.maxAgeHours = sanitizeMaxAge(action.maxAgeHours);
        this.store.criteria = sanitizeCriteria(action.criteria);
        break;
      case 'replies-cap':
        this.store.capDollars = parseCap(action.dollars) ?? this.store.capDollars;
        break;
      case 'replies-account':
        if (this.options.accounts().some(({ key }) => key === action.account)) this.store.account = action.account;
        break;
      case 'replies-client-id':
        this.store.clientId = sanitizeClientId(action.clientId);
        break;
      case 'replies-connect':
        this.connect();
        return;
      case 'replies-disconnect': {
        const key = this.account;
        this.secrets.value.accounts = Object.fromEntries(
          Object.entries(this.secrets.value.accounts).filter(([account]) => account !== key),
        );
        await this.saveSecrets('Disconnected here. To end the permission itself, see Connected apps in 𝕏’s settings.');
        break;
      }
      case 'post-edit': {
        const post = this.openPost(action.id);
        if (post === undefined || typeof action.text !== 'string' || action.text.trim() === '') return;
        post.text = action.text.slice(0, 2000);
        break;
      }
      case 'post-publish':
        await this.publishPost(action);
        return;
      case 'post-open': {
        const post = this.openPost(action.id);
        if (post !== undefined) this.openWindow(postIntentUrl(post));
        return;
      }
      case 'post-done': {
        const post = this.store.posts.find(({ id }) => id === action.id);
        if (post === undefined || this.publishingId === post.id) return;
        post.status = action.result === 'posted' ? 'posted' : 'skipped';
        this.message = null;
        break;
      }
      case 'reply-edit': {
        const thread = this.store.threads.find(({ id }) => id === action.id);
        if (thread === undefined || typeof action.text !== 'string') return;
        const text = action.text.slice(0, 2000);
        // An empty reply would take the card away while it's being rewritten.
        if ((text.trim() === '' && !thread.isManual) || text === thread.reply) return;
        thread.reply = text;
        thread.isEdited = true;
        break;
      }
      case 'reply-open': {
        const thread = this.store.threads.find(({ id }) => id === action.id);
        if (thread === undefined) return;
        this.openWindow(action.page === 'reply' ? replyIntentUrl(thread) : postUrl(thread));
        return;
      }
      case 'reply-done': {
        const thread = this.store.threads.find(({ id }) => id === action.id);
        if (thread === undefined) return;
        thread.status = action.result === 'posted' ? 'posted' : 'skipped';
        if (action.result === 'automated') hideAutomated(this.store, thread.handle);
        this.message = null;
        break;
      }
      default:
        return;
    }
    this.saveQuietly();
    this.options.onChange();
  }

  private async find(): Promise<void> {
    const { bearerToken } = this.secrets.value;
    if (this.isSearching || bearerToken === null || this.store.searches.length === 0) return;
    this.isSearching = true;
    this.message = null;
    this.options.onChange();
    try {
      const result = await findThreads({
        store: this.store,
        bearerToken,
        fetch: (url, init) => net.fetch(url, init),
        now: Date.now,
        save: () => {
          this.save();
        },
      });
      const found = result.found === 1 ? '1 new thread' : `${result.found} new threads`;
      const capped = result.isCapped ? ` The ${dollars(capMicros(this.store))} limit stopped the search.` : '';
      this.message = { text: result.error ?? `${found} to choose from.${capped}`, isError: result.error !== null };
    } catch {
      this.message = { text: 'Couldn’t save replies.json, so the search didn’t run.', isError: true };
    }
    this.isSearching = false;
    this.options.onChange();
  }

  private openPost(id: string): OwnPost | undefined {
    return this.store.posts.find((post) => post.id === id && post.status === 'open' && this.publishingId !== id);
  }

  private async saveSecrets(done: string): Promise<void> {
    this.message = (await this.secrets.save())
      ? { text: done, isError: false }
      : { text: 'This system has no keyring, so it lasts until the app quits.', isError: true };
  }

  /** One press of Publish, for one post, at the price the button showed. */
  private async publishPost(action: Extract<XDeckIpc.HostAction, { type: 'post-publish' }>): Promise<void> {
    const post = this.openPost(action.id);
    const key = this.account;
    const tokens = this.secrets.value.accounts[key];
    if (post === undefined || tokens === undefined || this.publishingId !== null || typeof action.text !== 'string') return;
    if (action.text.trim() === '') return;
    post.text = action.text.slice(0, 2000);
    if (price(postCostMicros(post.text)) !== action.price) {
      // A link typed or taken out since the button was drawn changes the price: show it first.
      this.message = { text: `This post now costs ${price(postCostMicros(post.text))}. Press Publish again.`, isError: false };
      this.saveQuietly();
      this.options.onChange();
      return;
    }
    this.publishingId = post.id;
    this.message = null;
    this.options.onChange();
    try {
      await publish({
        store: this.store,
        post,
        tokens,
        clientId: this.store.clientId,
        fetch: (url, init) => net.fetch(url, init),
        now: Date.now,
        save: () => {
          this.save();
        },
        saveTokens: async (renewed) => {
          this.secrets.value.accounts[key] = renewed;
          await this.secrets.save();
        },
      });
      this.message = { text: `Published as @${tokens.handle}.`, isError: false };
    } catch (error) {
      this.message = {
        text: error instanceof PublishError ? error.message : 'It wasn’t published: replies.json couldn’t be saved or 𝕏 couldn’t be reached.',
        isError: true,
      };
    }
    this.publishingId = null;
    this.options.onChange();
  }

  /** 𝕏's page where the user allows this app to publish as the chosen account. */
  private connect(): void {
    const { clientId } = this.store;
    const key = this.account;
    if (clientId === '') return;
    const authorization = beginAuthorization(clientId);
    this.openWindow(authorization.url, (callbackUrl) => {
      void finishAuthorization({
        store: this.store,
        fetch: (url, init) => net.fetch(url, init),
        save: () => {
          this.save();
        },
        clientId,
        authorization,
        callbackUrl,
        now: Date.now(),
      })
        .then(async (tokens) => {
          this.secrets.value.accounts[key] = tokens;
          await this.saveSecrets(`Connected as @${tokens.handle}.`);
        })
        .catch((error: unknown) => {
          this.message = {
            text: error instanceof PublishError ? error.message : 'The account wasn’t connected. Try again.',
            isError: true,
          };
        })
        .finally(this.options.onChange);
    });
  }

  /**
   * 𝕏's own page in a window of its own, signed in as the chosen account. Nothing of the app runs in
   * it: no preload, no scripts. With onCallback, the window closes when 𝕏 sends it to CALLBACK_URL.
   */
  private openWindow(url: string, onCallback?: (url: string) => void): void {
    this.window?.close();
    const window = new BrowserWindow({
      parent: this.options.parent,
      width: 640,
      height: 760,
      title: '𝕏',
      autoHideMenuBar: true,
      ...(this.options.icon === undefined ? {} : { icon: this.options.icon }),
      webPreferences: {
        session: this.options.sessionFor(this.account),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
      },
    });
    this.window = window;
    window.on('closed', () => {
      if (this.window === window) this.window = null;
    });
    window.webContents.setWindowOpenHandler(({ url: target }) => {
      if (isWebUrl(target)) void shell.openExternal(target);
      return { action: 'deny' };
    });
    const finish = (target: string): boolean => {
      if (onCallback === undefined || !isCallback(target)) return false;
      const report = onCallback;
      onCallback = undefined;
      window.close();
      report(target);
      return true;
    };
    window.webContents.on('will-redirect', (event) => {
      if (isCallback(event.url)) event.preventDefault();
      finish(event.url);
    });
    window.webContents.on('will-navigate', (event) => {
      if (isXLink(event.url)) return;
      if (finish(event.url)) {
        event.preventDefault();
        return;
      }
      event.preventDefault();
      if (isWebUrl(event.url)) void shell.openExternal(event.url);
    });
    void window.loadURL(url).catch(() => undefined);
  }
}
