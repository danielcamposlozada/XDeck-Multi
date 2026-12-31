// The pictures and videos of the replies: copies in the settings folder's replies-media, so they stay
// whatever happens to the originals. (The macOS edition: XDeck/Replies/ReplyMedia.swift.)
import { randomBytes } from 'node:crypto';
import { constants, copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { WebContents } from 'electron';
import { MAX_FILE_BYTES, isStoredFile, mimeType, storedFileName } from './replies';

export class MediaError extends Error {}

export class ReplyMedia {
  constructor(private readonly directory: string) {}

  path(name: string): string {
    return join(this.directory, name);
  }

  exists(name: string): boolean {
    return isStoredFile(name) && existsSync(this.path(name));
  }

  /** Copies a file the user picked or dropped, and returns its name here. */
  add(source: string): string {
    const original = basename(source);
    if (mimeType(original) === null) throw new MediaError(`${original}: 𝕏 takes JPG, PNG, GIF, WebP, MP4 and MOV.`);
    let name: string;
    try {
      const info = statSync(source);
      if (!info.isFile()) throw new MediaError(`${original} isn’t a file.`);
      if (info.size > MAX_FILE_BYTES) {
        throw new MediaError(`${original} is too big: up to ${MAX_FILE_BYTES / 1_000_000} MB.`);
      }
      name = storedFileName(original, randomBytes(4).toString('hex'));
      mkdirSync(this.directory, { recursive: true });
      copyFileSync(source, this.path(name), constants.COPYFILE_EXCL);
    } catch (error) {
      throw error instanceof MediaError ? error : new MediaError(`${original} couldn’t be copied.`);
    }
    return name;
  }

  remove(name: string): void {
    if (!isStoredFile(name)) return;
    try {
      rmSync(this.path(name), { force: true });
    } catch {
      // In use: the next launch tries again.
    }
  }

  /** Deletes the copies no reply or post uses any more. */
  clean(keeping: ReadonlySet<string>): void {
    let found: string[];
    try {
      found = readdirSync(this.directory);
    } catch {
      return;
    }
    for (const name of found) if (!keeping.has(name)) this.remove(name);
  }
}

/** The composer's file field: the one of its last post, never the one of the timeline behind it. */
const FIELD = `[...document.querySelectorAll('[role="dialog"] form')].at(-1)?.querySelector('input[type="file"]') ?? null`;
const PATIENCE_MS = 180_000;

/**
 * Puts files in the post 𝕏's window is writing, as if they had been picked there. It only fills in the
 * file field: the user looks at the post and presses Reply or Post. It waits for the composer, which can
 * take a while when the account has to sign in first. False when it never came or didn't take them.
 */
export async function attachFiles(contents: WebContents, paths: string[], patience = PATIENCE_MS): Promise<boolean> {
  // Without files it only waits until there's a post to write in.
  const deadline = Date.now() + patience;
  try {
    contents.debugger.attach('1.3');
    while (Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 400));
      if (contents.isDestroyed()) return true; // Closed: nothing to report.
      try {
        const { result } = (await contents.debugger.sendCommand('Runtime.evaluate', { expression: FIELD })) as {
          result: { objectId?: string };
        };
        if (result.objectId === undefined) continue;
        if (paths.length > 0) {
          await contents.debugger.sendCommand('DOM.setFileInputFiles', { files: paths, objectId: result.objectId });
        }
        return true;
      } catch {
        // The page moved on meanwhile: look again.
      }
    }
    return false;
  } catch {
    return contents.isDestroyed();
  } finally {
    if (!contents.isDestroyed() && contents.debugger.isAttached()) contents.debugger.detach();
  }
}
