// The Replies sheet's side in the main process: replies.json, the API key, the searches, publishing
// the user's own posts and 𝕏's windows. deck.ts opens the sheet and hands over its actions.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BrowserWindow, clipboard, dialog, nativeImage, net, shell, type BaseWindow, type Session } from 'electron';
import { isWebUrl, isXLink } from './navigation';
import { AccountPhotos } from './account-photos';
import { ReplyComposer } from './reply-composer';
import { MediaError, ReplyMedia } from './reply-media';
import {
  FILE_EXTENSIONS,
  MAX_FILES,
  MAX_PARTS,
  MAX_RUN_MICROS,
  POSTS_PER_SEARCH,
  POST_READ_MICROS,
  SPEND_WINDOW_DAYS,
  addPart,
  addPost,
  addThread,
  agedCount,
  allFiles,
  canPublish,
  capMicros,
  chosenThreads,
  dollars,
  draftAccount,
  emptyStore,
  exportThreads,
  fileTitle,
  finishedPosts,
  finishedThreads,
  foundThreads,
  hideAutomated,
  isEmptyPart,
  importSummary,
  importThreads,
  isVideo,
  mainAccount,
  parseCap,
  parseStore,
  postCostMicros,
  postIntentUrl,
  postLength,
  postUrl,
  price,
  putBack,
  remainingMicros,
  replyIntentUrl,
  sanitizeClientId,
  sanitizeCriteria,
  sanitizeMaxAge,
  sanitizeMinReplies,
  sanitizeSearches,
  serializeStore,
  spentMicros,
  takeBack,
  threadDetail,
  unansweredThreads,
  waitingPosts,
  type OwnPost,
  type ReplyAccount,
  type ReplyStore,
  type ReplyThread,
  type ThreadPart,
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
  accounts: () => ReplyAccount[];
  readComposerScript: string;
  addThreadPostScript: string;
  /** The account's signed-in session. */
  sessionFor: (accountKey: string) => Session;
  onChange: () => void;
}

type Message = XDeckIpc.RepliesSheet['message'];

function handleOf(name: string): string | null {
  return name.startsWith('@') ? name.slice(1) : null;
}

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
  private readonly media: ReplyMedia;
  private readonly thumbnails = new Map<string, string | null>();
  /** 𝕏's page for the draft being posted, over the list. */
  private composer: ReplyComposer | null = null;
  private composerAccount: ReplyAccount | null = null;
  readonly photos: AccountPhotos;
  /** The name each draft was last opened with. */
  private readonly openedAs = new Map<string, string>();
  /** Left 𝕏's page without a sign of the post: their cards ask whether they were posted. */
  private readonly openedIds = new Set<string>();
  /** The last card taken off the list, for Undo. */
  private undoId: string | null = null;

  constructor(private readonly options: ReplyTrayOptions) {
    this.path = join(options.configDirectory, 'replies.json');
    this.media = new ReplyMedia(join(options.configDirectory, 'replies-media'));
    // No cookies: a photo's address is public.
    this.photos = new AccountPhotos(
      join(options.configDirectory, 'avatars'),
      (url) => net.fetch(url, { credentials: 'omit' }),
      options.onChange,
    );
    this.secrets = new SecretStore(options.secretsPath);
    void this.secrets.load().then(options.onChange);
    try {
      this.store = parseStore(this.read());
      this.media.clean(new Set([...this.store.threads.flatMap(({ files }) => files), ...this.store.posts.flatMap(allFiles)]));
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

  /** The main account, which Connect Account is about. */
  private get account(): string {
    const accounts = this.options.accounts();
    return (mainAccount(this.store.mainAccount, accounts) ?? accounts[0])?.key ?? '';
  }

  /** The account a draft goes out with; null until the user says which. */
  private accountOf(draft: ReplyThread | OwnPost): ReplyAccount | null {
    return draftAccount(draft.account, this.store.mainAccount, this.options.accounts());
  }

  /** The permission to publish as a post's account, if the user connected it. */
  private connectionOf(post: OwnPost) {
    const account = this.accountOf(post);
    return account === null ? undefined : this.secrets.value.accounts[account.key];
  }

  private accountCard({ key, name }: ReplyAccount): XDeckIpc.ReplyAccount {
    return { key, name, photo: this.photos.get(handleOf(name)) };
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
            files: this.fileCards(thread.files),
            account: this.accountOf(thread)?.key ?? null,
            isOpened: this.openedIds.has(thread.id),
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
            files: this.fileCards(post.files),
            parts: post.more.map((part) => ({
              id: part.id,
              text: part.text,
              length: postLength(part.text),
              files: this.fileCards(part.files),
            })),
            canAddPart: post.more.length < MAX_PARTS,
            account: this.accountOf(post)?.key ?? null,
            isOpened: this.openedIds.has(post.id),
            price: this.connectionOf(post) !== undefined && canPublish(post) ? price(postCostMicros(post.text)) : null,
            isUnknown: post.status === 'unknown' && this.publishingId !== post.id,
            isPublishing: this.publishingId === post.id,
          })),
      finished: this.isBroken
        ? []
        : [
            ...finishedThreads(store).map(({ id, handle, reply, postedAs }) => ({
              id,
              title: handle === '' ? 'Reply' : `To @${handle}`,
              text: reply,
              postedAs,
            })),
            ...finishedPosts(store).map(({ id, text, postedAs, more }) => ({
              id,
              title: more.length === 0 ? 'Post' : 'Thread',
              text,
              postedAs,
            })),
          ],
      maxFiles: MAX_FILES,
      undoId: this.undoId,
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
      accounts: this.options.accounts().map((account) => this.accountCard(account)),
      mainAccount: mainAccount(store.mainAccount, this.options.accounts())?.key ?? null,
      composer: this.composerCard(),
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

  /** Reply Later, on the menu of a post or of a link to one. */
  addThread(url: string, said: string): void {
    if (this.isBroken || !addThread(this.store, url, '', Date.now(), said)) return;
    this.message = null;
    this.saveQuietly();
    this.options.onChange();
  }

  async handle(action: XDeckIpc.HostAction): Promise<void> {
    if (this.isBroken) return;
    this.undoId = null;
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
        if (!this.options.accounts().some(({ key }) => key === action.account)) return;
        if (action.id === null) {
          // The account the user usually replies from. Nothing else changes it.
          this.store.mainAccount = action.account;
        } else {
          const draft = this.store.threads.find(({ id }) => id === action.id) ?? this.openPost(action.id);
          if (draft === undefined) return;
          draft.account = action.account === this.store.mainAccount ? null : action.account;
        }
        break;
      case 'composer-bounds': {
        const { x, y, width, height } = action;
        if (![x, y, width, height].every(Number.isFinite)) return;
        this.composer?.setBounds({
          x: Math.round(x),
          y: Math.round(y),
          width: Math.round(width),
          height: Math.round(height),
        });
        return;
      }
      case 'composer-back':
        this.closeComposer();
        this.options.onChange();
        return;
      case 'composer-posted': {
        const { composer } = this;
        if (composer === null) return;
        this.finish(composer.options.draftId, 'posted');
        composer.close();
        this.composer = null;
        break;
      }
      case 'composer-view':
        if (this.composer?.watch.postedUrl != null) this.composer.show(this.composer.watch.postedUrl);
        return;
      case 'composer-retry':
        this.composer?.retry();
        this.options.onChange();
        return;
      case 'composer-show-files': {
        const path = this.composer?.options.paths[0] ?? this.composer?.options.parts.flatMap(({ paths }) => paths)[0];
        if (path !== undefined) shell.showItemInFolder(path);
        return;
      }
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
      case 'post-add-part': {
        const post = this.openPost(action.id);
        if (post === undefined) return;
        addPart(post);
        break;
      }
      case 'post-edit-part': {
        const part = this.part(action.id);
        if (part === undefined || typeof action.text !== 'string') return;
        part.text = action.text.slice(0, 2000);
        break;
      }
      case 'post-remove-part': {
        const post = this.store.posts.find(({ more }) => more.some(({ id }) => id === action.id));
        const part = this.part(action.id);
        if (post === undefined || part === undefined) return;
        for (const name of part.files) this.media.remove(name);
        post.more = post.more.filter((item) => item !== part);
        break;
      }
      case 'post-publish':
        await this.publishPost(action);
        return;
      case 'post-open': {
        const post = this.openPost(action.id);
        if (post !== undefined) this.openComposer(post, postIntentUrl(post));
        return;
      }
      case 'post-done': {
        if (this.publishingId === action.id) return;
        this.finish(action.id, action.result);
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
        if (action.page === 'reply') this.openComposer(thread, replyIntentUrl(thread));
        else this.openWindow(postUrl(thread), this.accountOf(thread)?.key ?? this.account);
        return;
      }
      case 'reply-done': {
        const thread = this.store.threads.find(({ id }) => id === action.id);
        if (thread === undefined) return;
        if (action.result === 'automated') hideAutomated(this.store, thread.handle);
        this.finish(thread.id, action.result === 'posted' ? 'posted' : 'skipped');
        break;
      }
      case 'reply-put-back':
        if (typeof action.id !== 'string') return;
        putBack(this.store, action.id);
        this.message = null;
        break;
      case 'reply-add-files': {
        if (this.draft(action.id) === undefined) return;
        const options: Electron.OpenDialogOptions = {
          properties: ['openFile', 'multiSelections'],
          filters: [{ name: 'Images and videos', extensions: FILE_EXTENSIONS }],
        };
        const { filePaths } = await dialog.showOpenDialog(this.options.parent, options);
        if (filePaths.length === 0) return;
        this.addFiles(action.id, filePaths);
        break;
      }
      case 'reply-drop-files':
        if (!Array.isArray(action.paths)) return;
        this.addFiles(
          action.id,
          action.paths.filter((path) => typeof path === 'string' && path !== ''),
        );
        break;
      case 'reply-remove-file': {
        const draft = this.draft(action.id);
        if (draft === undefined || !draft.files.includes(action.name)) return;
        draft.files = draft.files.filter((name) => name !== action.name);
        this.media.remove(action.name);
        this.thumbnails.delete(action.name);
        break;
      }
      default:
        return;
    }
    this.saveQuietly();
    this.options.onChange();
  }

  private finish(id: string, status: 'posted' | 'skipped'): void {
    const draft =
      this.store.threads.find((thread) => thread.id === id) ?? this.store.posts.find((post) => post.id === id);
    if (draft === undefined) return;
    draft.status = status;
    draft.postedAs = status === 'posted' ? (this.openedAs.get(id) ?? null) : null;
    this.openedIds.delete(id);
    this.undoId = id;
    this.message = { text: 'Moved to Finished. Nothing changed on 𝕏.', isError: false };
  }

  // MARK: Files

  private draft(id: string): ReplyThread | OwnPost | ThreadPart | undefined {
    return this.store.threads.find((thread) => thread.id === id) ?? this.openPost(id) ?? this.part(id);
  }

  /** A post after the first one, in a thread of the user's own. */
  private part(id: string): ThreadPart | undefined {
    return this.store.posts.flatMap(({ more }) => more).find((part) => part.id === id);
  }

  private addFiles(id: string, paths: string[]): void {
    const draft = this.draft(id);
    if (draft === undefined) return;
    this.message = null;
    for (const path of paths) {
      if (draft.files.length >= MAX_FILES) {
        this.message = { text: `𝕏 takes up to ${MAX_FILES} files in a post.`, isError: true };
        return;
      }
      try {
        draft.files.push(this.media.add(path));
      } catch (error) {
        this.message = { text: error instanceof MediaError ? error.message : 'The file couldn’t be added.', isError: true };
      }
    }
  }

  private fileCards(names: string[]): XDeckIpc.ReplyFile[] {
    return names.map((name) => {
      if (!this.thumbnails.has(name)) {
        this.thumbnails.set(name, null);
        void this.makeThumbnail(name);
      }
      return { name, title: fileTitle(name), isVideo: isVideo(name), thumbnail: this.thumbnails.get(name) ?? null };
    });
  }

  private async makeThumbnail(name: string): Promise<void> {
    if (!this.media.exists(name)) return;
    const path = this.media.path(name);
    let image = nativeImage.createEmpty();
    try {
      // Not on Linux, where only pictures get one.
      image = await nativeImage.createThumbnailFromPath(path, { width: 160, height: 160 });
    } catch {
      if (!isVideo(name)) image = nativeImage.createFromPath(path);
    }
    if (image.isEmpty()) return;
    const { width, height } = image.getSize();
    if (Math.max(width, height) > 160) image = image.resize(width > height ? { width: 160 } : { height: 160 });
    this.thumbnails.set(name, image.toDataURL());
    this.options.onChange();
  }

  private paths(names: string[]): string[] {
    return names.filter((name) => this.media.exists(name)).map((name) => this.media.path(name));
  }

  /** 𝕏's page with the text in it, and then the files. The user posts it there. */
  private openComposer(draft: ReplyThread | OwnPost, url: string): void {
    const account = this.accountOf(draft);
    if (account === null) return;
    this.closeComposer();
    this.message = null;
    this.openedAs.set(draft.id, account.name);
    this.composer = new ReplyComposer({
      draftId: draft.id,
      isReply: 'reply' in draft,
      url,
      paths: this.paths(draft.files),
      parts:
        'more' in draft
          ? draft.more
              .filter((part) => !isEmptyPart(part))
              .map(({ id, text, files }) => ({ id, text, paths: this.paths(files) }))
          : [],
      accountName: account.name,
      handle: handleOf(account.name),
      session: this.options.sessionFor(account.key),
      parent: this.options.parent,
      script: this.options.readComposerScript,
      addPostScript: this.options.addThreadPostScript,
      onPhoto: (name, source) => {
        this.photos.receive(name, source);
      },
      // 𝕏 shows the new post: the draft is done. Its page stays until the user goes back.
      onPosted: () => {
        this.finish(draft.id, 'posted');
        this.message = { text: `Posted as ${account.name}.`, isError: false };
        this.saveQuietly();
      },
      onChange: this.options.onChange,
    });
    this.composerAccount = account;
    this.options.onChange();
  }

  private composerCard(): XDeckIpc.ReplyComposer | null {
    if (this.composer === null || this.composerAccount === null) return null;
    const { watch, filesState, options } = this.composer;
    return {
      account: this.accountCard(this.composerAccount),
      isReply: options.isReply,
      phase: watch.phase,
      files: filesState,
      postCount: options.parts.length + 1,
      otherName: watch.otherName,
    };
  }

  /** Back to the drafts, with what was written on 𝕏's page. Without a sign of the post, its card asks. */
  closeComposer(): void {
    const { composer } = this;
    if (composer === null) return;
    if (composer.watch.phase !== 'posted') {
      const { draftId, parts } = composer.options;
      if (composer.watch.hasLeft) this.openedIds.add(draftId);
      takeBack(this.store, composer.texts, [draftId, ...parts.map(({ id }) => id)]);
      this.saveQuietly();
    }
    composer.close();
    this.composer = null;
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
    const key = post === undefined ? undefined : this.accountOf(post)?.key;
    const tokens = post === undefined ? undefined : this.connectionOf(post);
    if (post === undefined || key === undefined || tokens === undefined || this.publishingId !== null || typeof action.text !== 'string') return;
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
    this.openWindow(authorization.url, key, (callbackUrl) => {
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
   * 𝕏's own page in a window of its own, to look at a thread or connect an account. No preload and no
   * scripts. With onCallback, the window closes when 𝕏 sends it to CALLBACK_URL.
   */
  private openWindow(url: string, accountKey: string, onCallback?: (url: string) => void): void {
    this.window?.close();
    const window = new BrowserWindow({
      parent: this.options.parent,
      width: 640,
      height: 760,
      title: '𝕏',
      autoHideMenuBar: true,
      ...(this.options.icon === undefined ? {} : { icon: this.options.icon }),
      webPreferences: {
        session: this.options.sessionFor(accountKey),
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
