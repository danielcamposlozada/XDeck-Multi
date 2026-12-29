// What the Replies sheet keeps secret: 𝕏's Bearer Token, for searches, and each connected account's
// tokens, for publishing. Encrypted with the system's own store: DPAPI on Windows, GNOME Keyring or
// KWallet on Linux. The macOS edition uses the Keychain. None of it goes to replies.json,
// settings.json, the log or the host page.
import { readFile, writeFile } from 'node:fs/promises';
import { safeStorage } from 'electron';
import type { AccountTokens } from './xpost';

export interface Secrets {
  bearerToken: string | null;
  /** By account key. */
  accounts: Record<string, AccountTokens>;
}

/** Linux without a keyring would only scramble them, so there they aren't written to disk. */
async function hasSystemStore(): Promise<boolean> {
  if (!(await safeStorage.isAsyncEncryptionAvailable())) return false;
  return process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text';
}

function parseSecrets(json: string): Secrets {
  const data = JSON.parse(json) as Partial<Secrets> | null;
  return {
    bearerToken: typeof data?.bearerToken === 'string' ? data.bearerToken : null,
    accounts: typeof data?.accounts === 'object' ? data.accounts : {},
  };
}

export class SecretStore {
  readonly value: Secrets = { bearerToken: null, accounts: {} };

  constructor(private readonly path: string) {}

  /** Without a file, or if this user can't decrypt it, there are none. */
  async load(): Promise<void> {
    try {
      const encrypted = await readFile(this.path);
      if (!(await hasSystemStore())) return;
      Object.assign(this.value, parseSecrets((await safeStorage.decryptStringAsync(encrypted)).result));
    } catch {
      // Nothing saved.
    }
  }

  /** False when they couldn't be stored and last only until the app quits. */
  async save(): Promise<boolean> {
    try {
      if (!(await hasSystemStore())) return false;
      await writeFile(this.path, await safeStorage.encryptStringAsync(JSON.stringify(this.value)), { mode: 0o600 });
      return true;
    } catch {
      return false;
    }
  }
}
