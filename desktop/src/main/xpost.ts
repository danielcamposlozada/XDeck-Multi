// Publishing the user's own posts with 𝕏's API, one press at a time, as an account the user
// connected (OAuth 2.0 with PKCE; the app holds no client secret). The macOS edition does the same
// in XDeck/Replies/XPost.swift.
//
// Only new posts. A reply never goes through here: 𝕏's API turns away replies to people who didn't
// mention the account, and its rules ask for approval before AI-written replies go out by API. Those
// open in 𝕏's own window instead (replyIntentUrl).
import { createHash, randomBytes } from 'node:crypto';
import { USER_READ_MICROS, normalizeHandle, postCostMicros, reserve, settle, type OwnPost, type ReplyStore } from './replies';

const AUTHORIZE_URL = 'https://x.com/i/oauth2/authorize';
const API = 'https://api.x.com/2';
const TOKEN_URL = `${API}/oauth2/token`;
/** The callback address to register in 𝕏's developer console. Nothing listens there: the app's window stops at it. */
export const CALLBACK_URL = 'http://127.0.0.1:8917/callback';
const SCOPES = 'tweet.read tweet.write users.read offline.access';
const TIMEOUT_MS = 20_000;

export interface AccountTokens {
  handle: string;
  accessToken: string;
  refreshToken: string;
  /** Milliseconds since 1970. */
  expiresAt: number;
}

export type PostFetch = (
  url: string,
  init: { method: 'GET' | 'POST'; headers: Record<string, string>; body?: string; signal: AbortSignal },
) => Promise<{ status: number; json(): Promise<unknown> }>;

export class PublishError extends Error {
  override name = 'PublishError';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// MARK: Connecting an account

export interface Authorization {
  url: string;
  state: string;
  verifier: string;
}

export function beginAuthorization(clientId: string): Authorization {
  const state = randomBytes(24).toString('base64url');
  const verifier = randomBytes(48).toString('base64url');
  const parameters = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: CALLBACK_URL,
    scope: SCOPES,
    state,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
  });
  return { url: `${AUTHORIZE_URL}?${parameters.toString().replaceAll('+', '%20')}`, state, verifier };
}

export function isCallback(url: string): boolean {
  return url === CALLBACK_URL || url.startsWith(`${CALLBACK_URL}?`);
}

/** The code 𝕏 sent back; throws when the user said no or the answer isn't to this request. */
export function authorizationCode(url: string, state: string): string {
  const parameters = new URL(url).searchParams;
  const code = parameters.get('code');
  if (parameters.get('state') !== state || code === null || code === '') {
    throw new PublishError('The account wasn’t connected.');
  }
  return code;
}

async function requestTokens(
  fetch: PostFetch,
  fields: Record<string, string>,
  now: number,
): Promise<Omit<AccountTokens, 'handle'>> {
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields).toString(),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const body = await response.json().catch(() => null);
  if (response.status !== 200 || !isRecord(body)) {
    throw new PublishError('𝕏 didn’t accept the connection. Connect the account again.');
  }
  const { access_token: accessToken, refresh_token: refreshToken, expires_in: lifetime } = body;
  if (typeof accessToken !== 'string' || typeof refreshToken !== 'string') {
    throw new PublishError('𝕏’s answer had no tokens. Connect the account again.');
  }
  return { accessToken, refreshToken, expiresAt: now + (typeof lifetime === 'number' ? lifetime : 0) * 1000 };
}

/** Turns the code into tokens and asks 𝕏 whose they are. */
export async function finishAuthorization(options: {
  store: ReplyStore;
  fetch: PostFetch;
  save: () => void;
  clientId: string;
  authorization: Authorization;
  callbackUrl: string;
  now: number;
}): Promise<AccountTokens> {
  const { store, fetch, save, clientId, authorization, callbackUrl, now } = options;
  const code = authorizationCode(callbackUrl, authorization.state);
  const charge = reserve(store, USER_READ_MICROS, now);
  if (charge === null) throw new PublishError('The spending limit leaves no room to check the account.');
  save();
  const tokens = await requestTokens(
    fetch,
    {
      grant_type: 'authorization_code',
      code,
      client_id: clientId,
      redirect_uri: CALLBACK_URL,
      code_verifier: authorization.verifier,
    },
    now,
  );
  const response = await fetch(`${API}/users/me`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${tokens.accessToken}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const body = await response.json().catch(() => null);
  const handle = isRecord(body) && isRecord(body.data) ? normalizeHandle(body.data.username) : '';
  if (response.status !== 200 || handle === '') throw new PublishError('Couldn’t tell which account was connected.');
  return { ...tokens, handle };
}

// MARK: Publishing

export interface PublishOptions {
  store: ReplyStore;
  post: OwnPost;
  tokens: AccountTokens;
  clientId: string;
  fetch: PostFetch;
  now: () => number;
  /** Writes replies.json. */
  save: () => void;
  /** Keeps renewed tokens: 𝕏 takes each refresh token once. */
  saveTokens: (tokens: AccountTokens) => Promise<void>;
}

/**
 * Publishes one post. It's marked as being sent, with its cost booked, before the request goes out.
 * If the answer never comes it stays 'unknown' and can't be sent again from here, so nothing is
 * posted twice.
 */
export async function publish(options: PublishOptions): Promise<void> {
  const { store, post, fetch, save } = options;
  if (post.status !== 'open' || post.clip !== '' || post.files.length > 0 || post.text.trim() === '') return;
  let { tokens } = options;
  if (tokens.expiresAt < options.now() + 60_000) {
    const renewed = await requestTokens(
      fetch,
      { grant_type: 'refresh_token', refresh_token: tokens.refreshToken, client_id: options.clientId },
      options.now(),
    );
    tokens = { ...renewed, handle: tokens.handle };
    await options.saveTokens(tokens);
  }
  const charge = reserve(store, postCostMicros(post.text), options.now());
  if (charge === null) throw new PublishError('This post would go over the spending limit. Post it from 𝕏’s window, which is free.');
  post.status = 'unknown';
  post.wasSent = true;
  save();
  let response: Awaited<ReturnType<PostFetch>>;
  try {
    response = await fetch(`${API}/tweets`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokens.accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: post.text }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new PublishError('𝕏 didn’t answer, so the post may be up. Look at your profile before posting it again.');
  }
  const body = await response.json().catch(() => null);
  if (response.status >= 400 && response.status < 500) {
    // Turned away: nothing was posted.
    post.status = 'open';
    post.wasSent = false;
    settle(store, charge, 0);
    save();
    const detail = isRecord(body) && typeof body.detail === 'string' ? ` ${body.detail.slice(0, 200)}` : '';
    throw new PublishError(
      response.status === 401
        ? '𝕏 no longer accepts this connection. Connect the account again.'
        : response.status === 402
          ? 'The developer account has no credits left, or reached its own spending limit.'
          : `𝕏 didn’t take the post (${response.status}).${detail}`,
    );
  }
  if (response.status !== 201 && response.status !== 200) {
    throw new PublishError('𝕏 had an error, so the post may be up. Look at your profile before posting it again.');
  }
  post.status = 'posted';
  save();
}
