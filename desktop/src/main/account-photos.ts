// The profile photos of the deck's accounts, for the Replies sheet, by @name. 𝕏's pages say where each
// one is (shared/scripts/findAvatar.js); only those of the deck's own accounts are fetched, once per
// change, and a copy stays in the settings folder's avatars. (The macOS edition: AccountPhotos.swift.)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { nativeImage } from 'electron';
import { normalizeHandle, photoUrl } from './replies';

export class AccountPhotos {
  /** By @name in lowercase, as data: URLs. */
  private readonly images = new Map<string, string>();
  private readonly sources = new Map<string, string>();
  private readonly wanted = new Set<string>();
  private readonly fetched = new Map<string, string>();

  constructor(
    private readonly directory: string,
    private readonly fetchPhoto: (url: string) => Promise<Response>,
    private readonly onChange: () => void,
  ) {}

  /** The photo of one of the deck's accounts, or null until there's one. */
  get(handle: string | null): string | null {
    if (handle === null) return null;
    const key = handle.toLowerCase();
    if (!this.wanted.has(key)) {
      this.wanted.add(key);
      try {
        this.show(key, readFileSync(join(this.directory, key)));
      } catch {
        // None saved yet.
      }
      void this.load(key);
    }
    return this.images.get(key) ?? null;
  }

  receive(name: string, source: string): void {
    const key = normalizeHandle(name).toLowerCase();
    const url = photoUrl(source);
    if (key === '' || url === null || (this.sources.size >= 200 && !this.sources.has(key))) return;
    this.sources.set(key, url);
    void this.load(key);
  }

  private show(key: string, data: Buffer): boolean {
    const image = nativeImage.createFromBuffer(data);
    if (image.isEmpty()) return false;
    this.images.set(key, image.resize({ width: 96, height: 96, quality: 'best' }).toDataURL());
    return true;
  }

  private async load(key: string): Promise<void> {
    const url = this.sources.get(key);
    if (url === undefined || !this.wanted.has(key) || this.fetched.get(key) === url) return;
    this.fetched.set(key, url);
    try {
      const response = await this.fetchPhoto(url);
      const data = Buffer.from(await response.arrayBuffer());
      if (!response.ok || data.length > 2_000_000 || !this.show(key, data)) throw new Error('Not a photo.');
      this.onChange();
      mkdirSync(this.directory, { recursive: true });
      writeFileSync(join(this.directory, key), data);
    } catch {
      if (!this.images.has(key)) this.fetched.delete(key);
    }
  }
}
