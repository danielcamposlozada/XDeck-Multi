// Finding threads with 𝕏's API: recent search, then the authors of the busiest ones. Read-only: no
// endpoint here posts, likes or follows. The macOS edition does the same in XDeck/Replies/XApi.swift.
import {
  AUTHORS_PER_RUN,
  MAX_QUERY_LENGTH,
  POSTS_PER_SEARCH,
  POST_READ_MICROS,
  SEARCHES_PER_RUN,
  USER_READ_MICROS,
  engagement,
  hideAutomated,
  isPostId,
  looksAutomated,
  normalizeHandle,
  pruneStore,
  reserve,
  settle,
  type ReplyStore,
  type ReplyThread,
} from './replies';

const API = 'https://api.x.com/2';
const TIMEOUT_MS = 20_000;
const HOUR_MS = 60 * 60 * 1000;

export type Fetch = (
  url: string,
  init: { headers: Record<string, string>; signal: AbortSignal },
) => Promise<{ status: number; json(): Promise<unknown> }>;

export interface FindOptions {
  store: ReplyStore;
  bearerToken: string;
  fetch: Fetch;
  now: () => number;
  /** Writes replies.json. Called before each request, so what it may cost is on disk first. */
  save: () => void;
}

export interface FindResult {
  /** New threads to choose from. */
  found: number;
  /** Left out because the profile says it's automated. */
  automated: number;
  /** The cap stopped the run before it was done. */
  isCapped: boolean;
  error: string | null;
}

class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function metric(metrics: unknown, ...names: string[]): number | null {
  if (!isRecord(metrics)) return null;
  for (const name of names) {
    const value = metrics[name];
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return value;
  }
  return null;
}

/** The search as typed, plus what every search needs: only posts that start a busy thread. */
export function threadQuery(search: string, minReplies: number): string {
  const threshold = minReplies > 0 && !/\bmin_replies:/i.test(search) ? ` min_replies:${minReplies}` : '';
  return `(${search}) -is:retweet -is:reply -is:quote${threshold}`;
}

export function apiErrorText(status: number, body: unknown): string {
  const detail = isRecord(body) && typeof body.detail === 'string' ? body.detail.slice(0, 200) : '';
  switch (status) {
    case 401:
      return '𝕏 didn’t accept the key. Check that it’s the app’s Bearer Token.';
    case 402:
      return 'The developer account has no credits left, or reached its own spending limit.';
    case 429:
      return '𝕏 asked to wait. Try again in a few minutes.';
    default:
      return detail === '' ? `𝕏’s API answered with an error (${status}).` : `𝕏’s API: ${detail}`;
  }
}

/**
 * Sends one request whose worst case fits under the cap; null when it doesn't. What it cost is
 * settled only when 𝕏 answers: after a timeout or a server error the worst case stays booked.
 */
async function request(
  options: FindOptions,
  url: string,
  itemMicros: number,
  maxItems: number,
): Promise<Record<string, unknown>[] | null> {
  const { store } = options;
  const charge = reserve(store, itemMicros * maxItems, options.now());
  if (charge === null) return null;
  options.save();
  const response = await options.fetch(url, {
    headers: { Authorization: `Bearer ${options.bearerToken}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (response.status >= 400) {
    const body = await response.json().catch(() => null);
    if (response.status < 500) {
      // Turned away, so nothing was read.
      settle(store, charge, 0);
      options.save();
    }
    throw new ApiError(apiErrorText(response.status, body), response.status);
  }
  const body = await response.json();
  const items = isRecord(body) ? records(body.data) : [];
  settle(store, charge, itemMicros * items.length);
  options.save();
  return items;
}

/** 𝕏's guides call the parameter tweet.fields and its reference post.fields: the second is tried if the first is turned away. */
async function searchPosts(options: FindOptions, search: string): Promise<Record<string, unknown>[] | null> {
  const { store } = options;
  const url = (fieldsName: string): string => {
    const parameters = new URLSearchParams({
      query: threadQuery(search, store.minReplies),
      max_results: String(POSTS_PER_SEARCH),
      sort_order: 'relevancy',
      start_time: new Date(options.now() - store.maxAgeHours * HOUR_MS).toISOString(),
      [fieldsName]: 'author_id,public_metrics,reply_settings',
    });
    return `${API}/tweets/search/recent?${parameters.toString()}`;
  };
  try {
    return await request(options, url('tweet.fields'), POST_READ_MICROS, POSTS_PER_SEARCH);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 400 || !error.message.includes('tweet.fields')) throw error;
    return await request(options, url('post.fields'), POST_READ_MICROS, POSTS_PER_SEARCH);
  }
}

function addPost(store: ReplyStore, post: Record<string, unknown>, now: number): void {
  const { id, author_id: authorId } = post;
  if (!isPostId(id) || !isPostId(authorId)) return;
  // Only who the author chose can reply to the others.
  if (typeof post.reply_settings === 'string' && post.reply_settings !== 'everyone') return;
  const metrics = {
    replies: metric(post.public_metrics, 'reply_count'),
    reposts: metric(post.public_metrics, 'repost_count', 'retweet_count'),
    likes: metric(post.public_metrics, 'like_count'),
    views: metric(post.public_metrics, 'impression_count'),
  };
  if ((metrics.replies ?? 0) < store.minReplies) return;
  const existing = store.threads.find((thread) => thread.id === id);
  if (existing !== undefined) {
    Object.assign(existing, metrics);
    return;
  }
  store.threads.push({
    id,
    authorId,
    handle: '',
    name: '',
    text: typeof post.text === 'string' ? post.text : '',
    foundAt: new Date(now).toISOString(),
    ...metrics,
    authorCheck: 'pending',
    reply: '',
    isEdited: false,
    clip: '',
    why: '',
    priority: 0,
    isSent: false,
    isManual: false,
    files: [],
    account: null,
    postedAs: null,
    status: 'open',
  });
}

/** Fills in the authors already known; returns how many threads now show and how many are automated. */
function applyAuthors(store: ReplyStore): { found: number; automated: number } {
  let found = 0;
  let automated = 0;
  for (const thread of store.threads) {
    if (thread.authorCheck !== 'pending' || thread.status !== 'open') continue;
    const author = store.authors[thread.authorId];
    if (author === undefined) continue;
    thread.handle = author.handle;
    thread.name = author.name;
    thread.authorCheck = 'ok';
    if (author.isAutomated) hideAutomated(store, author.handle);
    if (store.hiddenHandles.includes(author.handle.toLowerCase())) {
      thread.status = 'skipped';
      automated += 1;
    } else {
      found += 1;
    }
  }
  return { found, automated };
}

async function lookUpAuthors(options: FindOptions): Promise<boolean> {
  const { store } = options;
  const pending = store.threads
    .filter((thread) => thread.authorCheck === 'pending' && thread.status === 'open')
    .sort((a: ReplyThread, b: ReplyThread) => engagement(b) - engagement(a));
  const ids = [...new Set(pending.map((thread) => thread.authorId))]
    .filter((id) => store.authors[id] === undefined)
    .slice(0, AUTHORS_PER_RUN);
  if (ids.length === 0) return true;
  const parameters = new URLSearchParams({ ids: ids.join(','), 'user.fields': 'description' });
  const users = await request(options, `${API}/users?${parameters.toString()}`, USER_READ_MICROS, ids.length);
  if (users === null) return false;
  for (const user of users) {
    const handle = normalizeHandle(user.username);
    if (!isPostId(user.id) || handle === '') continue;
    const name = typeof user.name === 'string' ? user.name : '';
    const description = typeof user.description === 'string' ? user.description : '';
    store.authors[user.id] = {
      handle,
      name,
      isAutomated: looksAutomated({ handle, name, description }),
      checkedAt: new Date(options.now()).toISOString(),
    };
  }
  return true;
}

/** Find Threads: the next searches of the list, then the authors of the busiest threads found. */
export async function findThreads(options: FindOptions): Promise<FindResult> {
  const { store } = options;
  const result: FindResult = { found: 0, automated: 0, isCapped: false, error: null };
  pruneStore(store, options.now());
  try {
    const runs = Math.min(SEARCHES_PER_RUN, store.searches.length);
    for (let index = 0; index < runs; index += 1) {
      const position = store.nextSearch % store.searches.length;
      const search = store.searches[position] ?? '';
      if (threadQuery(search, store.minReplies).length > MAX_QUERY_LENGTH) {
        store.nextSearch = position + 1;
        result.error = `This search is too long for 𝕏: ${search.slice(0, 60)}…`;
        continue;
      }
      const posts = await searchPosts(options, search);
      if (posts === null) {
        result.isCapped = true;
        break;
      }
      store.nextSearch = position + 1;
      for (const post of posts) addPost(store, post, options.now());
    }
    if (!(await lookUpAuthors(options))) result.isCapped = true;
  } catch (error) {
    result.error = error instanceof ApiError ? error.message : 'Couldn’t reach 𝕏’s API. Check the connection and try again.';
  }
  Object.assign(result, applyAuthors(store));
  options.save();
  return result;
}
