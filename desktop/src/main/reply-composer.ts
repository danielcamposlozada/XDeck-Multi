// 𝕏's own reply (or post) page, open inside the Replies sheet, signed in as one account. The app puts
// the draft's files in it (attachFiles) and reads whether it was posted; the user presses Reply.
// (The macOS edition: XDeck/Replies/ReplyComposer.swift.)
import { WebContentsView, shell, type BaseWindow, type Session } from 'electron';
import { isWebUrl, isXLink } from './navigation';
import { attachFiles } from './reply-media';
import { ComposerWatch, type ComposerReading } from './replies';

export interface ReplyComposerOptions {
  draftId: string;
  isReply: boolean;
  url: string;
  paths: string[];
  /** "@name", or the account's name in the deck until it signs in. */
  accountName: string;
  handle: string | null;
  session: Session;
  parent: BaseWindow;
  /** shared/scripts/readComposer.js */
  script: string;
  onPhoto: (name: string, source: string) => void;
  onPosted: () => void;
  onChange: () => void;
}

/** 𝕏's page can't see or change what runs in this world. */
const WORLD = 1001;
const LOOK_MS = 500;

export class ReplyComposer {
  readonly view: WebContentsView;
  filesState: 'ready' | 'adding' | 'failed' = 'ready';
  readonly watch: ComposerWatch;
  private isClosed = false;

  constructor(readonly options: ReplyComposerOptions) {
    this.watch = new ComposerWatch(options.handle, Date.now());
    this.view = new WebContentsView({
      webPreferences: { session: options.session, contextIsolation: true, sandbox: true, nodeIntegration: false },
    });
    const { webContents } = this.view;
    webContents.setWindowOpenHandler(({ url }) => {
      if (isWebUrl(url)) void shell.openExternal(url);
      return { action: 'deny' };
    });
    webContents.on('will-navigate', (event) => {
      if (isXLink(event.url)) return;
      event.preventDefault();
      if (isWebUrl(event.url)) void shell.openExternal(event.url);
    });
    // Placed once the sheet says where it goes.
    this.view.setVisible(false);
    options.parent.contentView.addChildView(this.view);
    this.show(options.url);
    this.attach();
    void this.look();
  }

  show(url: string): void {
    void this.view.webContents.loadURL(url).catch(() => undefined);
  }

  setBounds(bounds: Electron.Rectangle): void {
    if (this.isClosed) return;
    const isFirst = !this.view.getVisible();
    this.view.setBounds(bounds);
    this.view.setVisible(bounds.width > 0 && bounds.height > 0);
    if (isFirst) this.view.webContents.focus();
  }

  attach(): void {
    if (this.options.paths.length === 0 || this.filesState === 'adding') return;
    this.filesState = 'adding';
    void attachFiles(this.view.webContents, this.options.paths).then((isAttached) => {
      if (this.isClosed) return;
      this.filesState = isAttached ? 'ready' : 'failed';
      this.options.onChange();
    });
  }

  close(): void {
    if (this.isClosed) return;
    this.isClosed = true;
    this.options.parent.contentView.removeChildView(this.view);
    this.view.webContents.close();
  }

  private async look(): Promise<void> {
    const { webContents } = this.view;
    for (;;) {
      await new Promise((resolve) => setTimeout(resolve, LOOK_MS));
      if (webContents.isDestroyed()) return;
      let reading: ComposerReading;
      try {
        const text: unknown = await webContents.executeJavaScriptInIsolatedWorld(WORLD, [
          { code: this.options.script },
        ]);
        reading = JSON.parse(String(text)) as ComposerReading;
      } catch {
        continue; // The page is loading.
      }
      // Closed while it was reading: there's nobody to tell.
      if (webContents.isDestroyed()) return;
      if (reading.isWriting) this.options.onPhoto(reading.account, reading.photo);
      if (!this.watch.read(reading, Date.now())) continue;
      if (this.watch.phase === 'posted') this.options.onPosted();
      this.options.onChange();
      if (this.watch.phase === 'posted') return;
    }
  }
}
