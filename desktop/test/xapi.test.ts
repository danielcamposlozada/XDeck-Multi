import { describe, expect, it } from 'vitest';
import {
  MAX_RUN_MICROS,
  capMicros,
  chosenThreads,
  emptyStore,
  foundThreads,
  importThreads,
  reserve,
  spentMicros,
  type ReplyStore,
} from '../src/main/replies';
import { findThreads, threadQuery, type Fetch } from '../src/main/xapi';
import {
  CALLBACK_URL,
  authorizationCode,
  beginAuthorization,
  finishAuthorization,
  isCallback,
  publish,
  type AccountTokens,
  type PostFetch,
} from '../src/main/xpost';

const NOW = Date.parse('2026-12-28T23:00:00Z');
const HOUR = 60 * 60 * 1000;

function idAt(hoursAgo: number, sequence = 0): string {
  return ((BigInt(NOW - hoursAgo * HOUR - 1_288_834_974_657) << 22n) + BigInt(sequence)).toString();
}

function answer(status: number, body: unknown): { status: number; json: () => Promise<unknown> } {
  return { status, json: () => Promise.resolve(body) };
}

function post(sequence: number, replies: number, extra: object = {}): object {
  return {
    id: idAt(2, sequence),
    author_id: String(100 + sequence),
    text: `Post ${sequence}`,
    reply_settings: 'everyone',
    public_metrics: { reply_count: replies, like_count: 10, retweet_count: 1, impression_count: 500 },
    ...extra,
  };
}

function user(id: string, extra: object = {}): object {
  return { id, username: `user${id}`, name: `User ${id}`, description: 'I like tea', ...extra };
}

/** A pretend API: the posts of every search, and any user asked for. */
function api(posts: object[], users: Record<string, object> = {}): { fetch: Fetch; urls: URL[] } {
  const urls: URL[] = [];
  return {
    urls,
    fetch: (address) => {
      const url = new URL(address);
      urls.push(url);
      if (url.pathname === '/2/tweets/search/recent') return Promise.resolve(answer(200, { data: posts }));
      const ids = (url.searchParams.get('ids') ?? '').split(',');
      return Promise.resolve(answer(200, { data: ids.map((id) => user(id, users[id])) }));
    },
  };
}

function run(store: ReplyStore, fetch: Fetch, save: () => void = () => undefined): ReturnType<typeof findThreads> {
  return findThreads({ store, bearerToken: 'secret-token', fetch, now: () => NOW, save });
}

describe('finding threads', () => {
  it('asks for busy, recent threads and shows nothing until they are chosen', async () => {
    const store = { ...emptyStore(), searches: ['tea OR coffee'] };
    const { fetch, urls } = api([post(1, 30), post(2, 90), post(3, 3), post(4, 200, { reply_settings: 'following' })]);
    expect(await run(store, fetch)).toEqual({ found: 2, automated: 0, isCapped: false, error: null });
    const [search, users] = urls;
    expect(search?.searchParams.get('query')).toBe('(tea OR coffee) -is:retweet -is:reply -is:quote min_replies:20');
    expect(search?.searchParams.get('start_time')).toBe('2026-12-26T23:00:00.000Z');
    expect(search?.searchParams.get('max_results')).toBe('10');
    expect(users?.searchParams.get('ids')).toBe('102,101');
    expect(foundThreads(store, NOW).map(({ handle }) => handle)).toEqual(['user102', 'user101']);
    expect(chosenThreads(store, NOW)).toEqual([]);
    // 4 posts and 2 users.
    expect(spentMicros(store, NOW)).toBe(4 * 5000 + 2 * 10_000);
  });

  it('leaves out accounts whose profile says they are automated, and pays for each author once', async () => {
    const store = { ...emptyStore(), searches: ['tea'] };
    const { fetch, urls } = api([post(1, 30), post(2, 90)], { '102': { description: 'Automated by @someone' } });
    expect(await run(store, fetch)).toMatchObject({ found: 1, automated: 1 });
    await run(store, fetch);
    expect(urls.filter((url) => url.pathname === '/2/users')).toHaveLength(1);
  });

  it('takes turns with the searches and never goes over what a run costs', async () => {
    const store = { ...emptyStore(), searches: ['a', 'b', 'c'] };
    const posts = Array.from({ length: 10 }, (_, index) => post(index, 50 + index));
    const { fetch, urls } = api(posts);
    await run(store, fetch);
    expect(spentMicros(store, NOW)).toBe(MAX_RUN_MICROS);
    await run(store, fetch);
    const queries = urls.flatMap((url) => url.searchParams.get('query')?.slice(1, 2) ?? []);
    expect(queries).toEqual(['a', 'b', 'c', 'a']);
  });

  it('stops at the cap without asking 𝕏', async () => {
    const store = { ...emptyStore(), searches: ['tea'] };
    reserve(store, capMicros(store) - 40_000, NOW);
    const { fetch, urls } = api([]);
    expect(await run(store, fetch)).toMatchObject({ isCapped: true, error: null });
    expect(urls).toEqual([]);
  });

  it('has the cost on disk before each request, and keeps it if 𝕏 never answers', async () => {
    const store = { ...emptyStore(), searches: ['tea'] };
    const saved: number[] = [];
    const result = await run(
      store,
      () => {
        expect(saved.at(-1)).toBe(50_000);
        return Promise.reject(new Error('timeout'));
      },
      () => {
        saved.push(spentMicros(store, NOW));
      },
    );
    expect(result.error).toContain('Couldn’t reach');
    expect(spentMicros(store, NOW)).toBe(50_000);
  });

  it('does not search when the cost cannot be saved', async () => {
    const store = { ...emptyStore(), searches: ['tea'] };
    let requests = 0;
    const attempt = run(
      store,
      () => {
        requests += 1;
        return Promise.resolve(answer(200, {}));
      },
      () => {
        throw new Error('disk full');
      },
    );
    await expect(attempt).rejects.toThrow();
    expect(requests).toBe(0);
  });

  it('does not count a request 𝕏 turned away, and never repeats the key', async () => {
    const store = { ...emptyStore(), searches: ['tea'] };
    const result = await run(store, () => Promise.resolve(answer(401, { detail: 'Unauthorized secret-token' })));
    expect(result.error).toContain('didn’t accept the key');
    expect(JSON.stringify([result, store])).not.toContain('secret-token');
    expect(spentMicros(store, NOW)).toBe(0);
  });

  it('tries the other name of the fields parameter when the first is turned away', async () => {
    const store = { ...emptyStore(), searches: ['tea'] };
    const { fetch, urls } = api([post(1, 30)]);
    const picky: Fetch = (url, init) =>
      url.includes('tweet.fields')
        ? Promise.resolve(answer(400, { detail: 'The query parameter [tweet.fields] is not valid' }))
        : fetch(url, init);
    expect(await run(store, picky)).toMatchObject({ found: 1, error: null });
    expect(urls[0]?.searchParams.has('post.fields')).toBe(true);
  });

  it('keeps a minimum of replies typed in the search', () => {
    expect(threadQuery('tea min_replies:5', 20)).not.toContain('min_replies:20');
  });
});

const TOKENS: AccountTokens = { handle: 'someone', accessToken: 'access-1', refreshToken: 'refresh-1', expiresAt: NOW + HOUR };

function withPost(item: object): ReplyStore {
  const store = emptyStore();
  importThreads(store, JSON.stringify({ posts: [item] }), NOW);
  return store;
}

async function send(
  store: ReplyStore,
  fetch: PostFetch,
  tokens: AccountTokens = TOKENS,
  saveTokens: (tokens: AccountTokens) => Promise<void> = () => Promise.resolve(),
): Promise<void> {
  const [item] = store.posts;
  if (item === undefined) throw new Error('no post');
  await publish({ store, post: item, tokens, clientId: 'client', fetch, now: () => NOW, save: () => undefined, saveTokens });
}

describe('publishing a post', () => {
  it('sends the text alone, once, and books its price', async () => {
    const store = withPost({ text: 'Chapter 10 is out' });
    const requests: [string, unknown][] = [];
    const fetch: PostFetch = (url, init) => {
      expect(store.posts[0]?.status).toBe('unknown');
      expect(spentMicros(store, NOW)).toBe(15_000);
      requests.push([url, JSON.parse(init.body ?? '')]);
      return Promise.resolve(answer(201, { data: { id: '1', text: 'Chapter 10 is out' } }));
    };
    await send(store, fetch);
    await send(store, fetch);
    expect(requests).toEqual([['https://api.x.com/2/tweets', { text: 'Chapter 10 is out' }]]);
    expect(store.posts[0]?.status).toBe('posted');
  });

  it('is never sent again when 𝕏 did not answer', async () => {
    const store = withPost({ text: 'Hi' });
    let requests = 0;
    const fetch: PostFetch = () => {
      requests += 1;
      return Promise.reject(new Error('timeout'));
    };
    await expect(send(store, fetch)).rejects.toThrow('may be up');
    await send(store, fetch);
    expect(requests).toBe(1);
    expect(store.posts[0]?.status).toBe('unknown');
    expect(spentMicros(store, NOW)).toBe(15_000);
  });

  it('can be tried again, at no cost, when 𝕏 turned it away', async () => {
    const store = withPost({ text: 'Hi' });
    await expect(send(store, () => Promise.resolve(answer(403, { detail: 'Duplicate content' })))).rejects.toThrow('Duplicate content');
    expect(store.posts[0]?.status).toBe('open');
    expect(spentMicros(store, NOW)).toBe(0);
  });

  it('stays under the cap and leaves posts with a file to 𝕏’s window', async () => {
    const never: PostFetch = () => Promise.reject(new Error('should not ask'));
    const capped = withPost({ text: 'https://example.com' });
    reserve(capped, capMicros(capped) - 199_999, NOW);
    await expect(send(capped, never)).rejects.toThrow('limit');
    const withClip = withPost({ text: 'Hi', clip: 'a.mp4' });
    await send(withClip, never);
    expect(withClip.posts[0]?.status).toBe('open');
  });

  it('renews an old connection first and keeps the new tokens', async () => {
    const store = withPost({ text: 'Hi' });
    const used: string[] = [];
    let kept: AccountTokens | null = null;
    await send(
      store,
      (url, init) => {
        used.push(init.headers.Authorization ?? new URLSearchParams(init.body).get('refresh_token') ?? '');
        return Promise.resolve(
          url.endsWith('/token')
            ? answer(200, { access_token: 'access-2', refresh_token: 'refresh-2', expires_in: 7200 })
            : answer(201, { data: { id: '1' } }),
        );
      },
      { ...TOKENS, expiresAt: NOW },
      (tokens) => {
        kept = tokens;
        return Promise.resolve();
      },
    );
    expect(used).toEqual(['refresh-1', 'Bearer access-2']);
    expect(kept).toEqual({ handle: 'someone', accessToken: 'access-2', refreshToken: 'refresh-2', expiresAt: NOW + 2 * HOUR });
  });
});

describe('connecting an account', () => {
  it('asks only to read and post', () => {
    const { url, state } = beginAuthorization('client-id-1');
    const parameters = new URL(url).searchParams;
    expect(parameters.get('scope')).toBe('tweet.read tweet.write users.read offline.access');
    expect(parameters.get('state')).toBe(state);
    expect(parameters.get('code_challenge_method')).toBe('S256');
  });

  it('only takes the answer to its own request', () => {
    expect(isCallback(`${CALLBACK_URL}?state=a&code=b`)).toBe(true);
    expect(isCallback('http://127.0.0.1:8917/callback.evil')).toBe(false);
    expect(authorizationCode(`${CALLBACK_URL}?state=a&code=b`, 'a')).toBe('b');
    expect(() => authorizationCode(`${CALLBACK_URL}?state=z&code=b`, 'a')).toThrow();
    expect(() => authorizationCode(`${CALLBACK_URL}?state=a&error=access_denied`, 'a')).toThrow();
  });

  it('finds out whose tokens they are', async () => {
    const store = emptyStore();
    const authorization = beginAuthorization('client-id-1');
    const tokens = await finishAuthorization({
      store,
      save: () => undefined,
      clientId: 'client-id-1',
      authorization,
      callbackUrl: `${CALLBACK_URL}?state=${authorization.state}&code=abc`,
      now: NOW,
      fetch: (url, init) => {
        if (url.endsWith('/users/me')) return Promise.resolve(answer(200, { data: { username: 'someone' } }));
        expect(new URLSearchParams(init.body).get('code_verifier')).toBe(authorization.verifier);
        return Promise.resolve(answer(200, { access_token: 'a', refresh_token: 'r', expires_in: 7200 }));
      },
    });
    expect(tokens).toEqual({ handle: 'someone', accessToken: 'a', refreshToken: 'r', expiresAt: NOW + 2 * HOUR });
    expect(spentMicros(store, NOW)).toBe(10_000);
  });
});
