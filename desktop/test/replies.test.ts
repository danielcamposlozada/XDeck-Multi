import { describe, expect, it } from 'vitest';
import {
  addPart,
  addPost,
  allFiles,
  canPublish,
  addThread,
  MAX_RUN_MICROS,
  DEFAULT_CAP_DOLLARS,
  SPEND_WINDOW_DAYS,
  agedCount,
  ComposerWatch,
  capMicros,
  chosenThreads,
  draftAccount,
  dollars,
  emptyStore,
  exportThreads,
  foundThreads,
  finishedThreads,
  hasLink,
  hideAutomated,
  isStoredFile,
  importSummary,
  importThreads,
  looksAutomated,
  mainAccount,
  parseCap,
  parsePostUrl,
  photoUrl,
  parseStore,
  postCostMicros,
  postIntentUrl,
  postLength,
  postTime,
  price,
  pruneStore,
  putBack,
  remainingMicros,
  replyIntentUrl,
  reserve,
  sanitizeSearches,
  serializeStore,
  settle,
  shortCount,
  spentMicros,
  threadDetail,
  takeBack,
  waitingPosts,
  type ReplyStore,
  storedFileName,
} from '../src/main/replies';

const NOW = Date.parse('2026-12-28T23:00:00Z');
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** A post id from `hoursAgo` hours before NOW; `sequence` keeps ids apart. */
function idAt(hoursAgo: number, sequence = 0): string {
  return ((BigInt(NOW - hoursAgo * HOUR - 1_288_834_974_657) << 22n) + BigInt(sequence)).toString();
}

function batch(...threads: object[]): string {
  return JSON.stringify({ threads });
}

function filled(...threads: object[]): ReplyStore {
  const store = emptyStore();
  importThreads(store, batch(...threads), NOW);
  return store;
}

describe('spending', () => {
  it('never books more than the cap', () => {
    const store = emptyStore();
    const cap = capMicros(store);
    expect(cap).toBe(5_000_000);
    let booked = 0;
    while (reserve(store, MAX_RUN_MICROS, NOW) !== null) booked += MAX_RUN_MICROS;
    expect(booked).toBeLessThanOrEqual(cap);
    expect(cap - booked).toBeLessThan(MAX_RUN_MICROS);
    expect(reserve(store, remainingMicros(store, NOW) + 1, NOW)).toBeNull();
  });

  it('lets one run a day through, every day', () => {
    const store = emptyStore();
    for (let day = 0; day < 100; day += 1) {
      expect(reserve(store, MAX_RUN_MICROS, NOW + day * DAY)).not.toBeNull();
      expect(spentMicros(store, NOW + day * DAY)).toBeLessThanOrEqual(capMicros(store));
      pruneStore(store, NOW + day * DAY);
    }
  });

  it('takes the limit each person sets, and only from them', () => {
    const store = { ...emptyStore(), capDollars: 0.5 };
    expect(reserve(store, 500_001, NOW)).toBeNull();
    expect(reserve(store, 400_000, NOW)).not.toBeNull();
    store.capDollars = 0.1;
    expect(remainingMicros(store, NOW)).toBe(0);
    importThreads(store, JSON.stringify({ criteria: 'x', capDollars: 900 }), NOW);
    expect(parseStore(serializeStore(store)).capDollars).toBe(0.1);
    expect(reserve({ ...emptyStore(), capDollars: 0 }, 1, NOW)).toBeNull();
    expect([5, 0, 2.499, 0.29, 1e9].map(parseCap)).toEqual([5, 0, 2.49, 0.29, 1000]);
    expect([Number.NaN, -1, Infinity, '5', null].map(parseCap)).toEqual([null, null, null, null, null]);
    const old = JSON.stringify({ ...emptyStore(), capDollars: undefined });
    expect(parseStore(old).capDollars).toBe(DEFAULT_CAP_DOLLARS);
  });

  it('forgets a charge after 31 days, and counts one from the future', () => {
    const store = emptyStore();
    reserve(store, 1000, NOW);
    expect(spentMicros(store, NOW + SPEND_WINDOW_DAYS * DAY - 1)).toBe(1000);
    expect(spentMicros(store, NOW + SPEND_WINDOW_DAYS * DAY)).toBe(0);
    expect(spentMicros(store, NOW - 90 * DAY)).toBe(1000);
  });

  it('settles a charge to what the answer brought', () => {
    const store = emptyStore();
    const charge = reserve(store, 50_000, NOW);
    if (charge === null) throw new Error('not booked');
    settle(store, charge, 15_000);
    expect(spentMicros(store, NOW)).toBe(15_000);
    settle(store, charge, 0);
    expect(store.charges).toEqual([]);
  });

  it('writes amounts without hiding a fraction', () => {
    expect(dollars(155_000)).toBe('$0.16');
    expect(dollars(5_000_000)).toBe('$5.00');
    expect(price(15_000)).toBe('$0.015');
    expect(price(200_000)).toBe('$0.20');
  });

  it('charges a post with anything 𝕏 would link as one with a link', () => {
    for (const text of ['see https://example.com', 'Read it: example.com', '(blog.example.com/x)']) {
      expect(hasLink(text), text).toBe(true);
      expect(postCostMicros(text)).toBe(200_000);
    }
    for (const text of ['Chapter 10 is out. New hero!', 'v1.1 with @someone', 'Wait... what?', '$0.99, no ads']) {
      expect(hasLink(text), text).toBe(false);
      expect(postCostMicros(text)).toBe(15_000);
    }
  });
});

describe('replies.json', () => {
  it('comes back the same', () => {
    const store = filled({ url: `https://x.com/ana/status/${idAt(3)}`, author: 'Ana', reply: 'Hi', replies: 4 });
    importThreads(store, JSON.stringify({ posts: [{ text: 'A post' }], criteria: 'Few', searches: ['tea'] }), NOW);
    reserve(store, 5000, NOW);
    expect(parseStore(serializeStore(store))).toEqual(store);
  });

  it('starts empty without a file, but not from a broken one, which has the spending', () => {
    expect(parseStore(null)).toEqual(emptyStore());
    for (const text of ['', '{', '[]', '{"version":2,"charges":[],"threads":[]}', '{"version":1,"threads":[]}']) {
      expect(() => parseStore(text), text).toThrow();
    }
    const charge = { ...emptyStore(), charges: [{ at: 'yesterday', micros: 5 }] };
    expect(() => parseStore(JSON.stringify(charge))).toThrow();
  });
});

describe('pasting a batch', () => {
  it('reads the code block of a message and keeps its order', () => {
    const store = emptyStore();
    const text = `Here are two.\n\n\`\`\`json\n${batch(
      { url: `https://x.com/quiet/status/${idAt(1, 1)}`, reply: 'First', replies: 2, why: 'He asked' },
      { url: `https://twitter.com/busy/status/${idAt(1, 2)}?s=20`, reply: 'Second', replies: 900 },
    )}\n\`\`\`\nTell me how it goes.`;
    expect(importThreads(store, text, NOW)).toMatchObject({ added: 2, ignored: 0 });
    expect(chosenThreads(store, NOW).map(({ handle, reply }) => [handle, reply])).toEqual([
      ['quiet', 'First'],
      ['busy', 'Second'],
    ]);
  });

  it('only takes posts on 𝕏, with a reply', () => {
    const store = emptyStore();
    const result = importThreads(
      store,
      batch(
        { url: 'https://evil.example/ana/status/1', reply: 'x' },
        { url: 'javascript:alert(1)', reply: 'x' },
        { url: `https://x.com.evil.example/a/status/${idAt(1)}`, reply: 'x' },
        { url: `https://x.com/ana/status/${idAt(1)}` },
        ['nothing'],
      ),
      NOW,
    );
    expect(result).toMatchObject({ added: 0, ignored: 5 });
    expect(importThreads(store, 'hello', NOW)).toBeNull();
  });

  it('keeps a reply the user edited, and threads already done', () => {
    const url = `https://x.com/ana/status/${idAt(1)}`;
    const store = filled({ url, reply: 'Old' });
    const [thread] = store.threads;
    if (thread === undefined) throw new Error('missing');
    thread.reply = 'Mine';
    thread.isEdited = true;
    expect(importThreads(store, batch({ url, reply: 'New' }), NOW)).toMatchObject({ ignored: 1 });
    expect(thread.reply).toBe('Mine');
    thread.isEdited = false;
    thread.status = 'posted';
    importThreads(store, batch({ url, reply: 'New' }), NOW);
    expect(chosenThreads(store, NOW)).toEqual([]);
  });

  it('leaves automated accounts out for good', () => {
    const store = filled({ url: `https://x.com/Robo/status/${idAt(1, 1)}`, automated: true, reply: 'x' });
    expect(importThreads(store, batch({ url: `https://x.com/robo/status/${idAt(1, 2)}`, reply: 'x' }), NOW)).toMatchObject({
      added: 0,
      automated: 1,
    });
    expect(chosenThreads(store, NOW)).toEqual([]);
  });

  it('takes posts, searches, limits and criteria', () => {
    const store = emptyStore();
    const text = JSON.stringify({
      posts: [{ text: 'One', clip: 'cover.png' }, { text: 'Two' }, { text: 'One' }],
      searches: ['tea', ' tea ', 'green  tea'],
      minReplies: 40,
      maxAgeHours: 24,
      criteria: 'Busy threads',
    });
    const result = importThreads(store, text, NOW);
    expect(result === null ? '' : importSummary(result)).toBe('2 added, 1 ignored, searches and criteria updated.');
    expect(waitingPosts(store).map((post) => post.text)).toEqual(['One', 'Two']);
    expect(store).toMatchObject({ searches: ['tea', 'green tea'], minReplies: 40, maxAgeHours: 24, criteria: 'Busy threads' });
  });
});

describe('what the sheet lists', () => {
  it('sets a thread aside once it is older than the limit', () => {
    const store = filled(
      { url: `https://x.com/new/status/${idAt(3)}`, reply: 'a' },
      { url: `https://x.com/old/status/${idAt(47)}`, reply: 'b' },
    );
    expect(chosenThreads(store, NOW)).toHaveLength(2);
    expect(chosenThreads(store, NOW + 2 * HOUR).map(({ handle }) => handle)).toEqual(['new']);
    expect(agedCount(store, NOW + 2 * HOUR)).toBe(1);
    store.maxAgeHours = 72;
    expect(agedCount(store, NOW + 2 * HOUR)).toBe(0);
  });

  it('hands over what it found once, and drops what was not chosen', () => {
    const store = filled(
      { url: `https://x.com/a/status/${idAt(1, 1)}`, reply: 'x', replies: 5 },
      { url: `https://x.com/b/status/${idAt(1, 2)}`, reply: 'x', replies: 50 },
    );
    for (const thread of store.threads) thread.reply = '';
    store.criteria = 'Only gardeners';
    const text = exportThreads(store, NOW) ?? '';
    expect(text).toContain('Only gardeners');
    expect(text.indexOf('x.com/b/')).toBeLessThan(text.indexOf('x.com/a/'));
    // Pasting the copied text itself changes nothing.
    importThreads(store, text, NOW);
    expect(foundThreads(store, NOW)).toHaveLength(2);
    importThreads(store, batch({ url: `https://x.com/b/status/${idAt(1, 2)}`, reply: 'Chosen' }), NOW);
    expect(chosenThreads(store, NOW).map(({ handle }) => handle)).toEqual(['b']);
    expect(foundThreads(store, NOW)).toEqual([]);
    expect(exportThreads(store, NOW)).toBeNull();
  });

  it('hides an account marked as automated', () => {
    const store = filled({ url: `https://x.com/Robo/status/${idAt(1)}`, reply: 'x' });
    hideAutomated(store, '@ROBO');
    expect(chosenThreads(store, NOW)).toEqual([]);
  });

  it('describes a thread with its age and numbers', () => {
    const store = filled({ url: `https://x.com/a/status/${idAt(3)}`, reply: 'x', replies: 223, likes: 1200, views: 77_400, reposts: 1 });
    const [thread] = store.threads;
    if (thread === undefined) throw new Error('missing');
    expect(threadDetail(thread, NOW)).toBe('3h ago · 223 replies · 1 repost · 1.2K likes · 77K views');
    expect([999, 1000, 9_960, 999_600, 3_400_000].map(shortCount)).toEqual(['999', '1K', '10K', '1M', '3.4M']);
  });

  it('reads the date in the post id', () => {
    expect(new Date(postTime('1346889436626259968')).toISOString().slice(0, 10)).toBe('2021-01-06');
  });
});

describe('adding by hand', () => {
  it('keeps a thread by its link alone, whatever its age or account, above the others', () => {
    const store = filled({ url: `https://x.com/a/status/${idAt(1)}`, reply: 'x', replies: 900 });
    hideAutomated(store, 'mine');
    expect(addThread(store, `https://x.com/mine/status/${idAt(24 * 200)}`, '', NOW)).toBe(true);
    pruneStore(store, NOW + 90 * DAY);
    expect(chosenThreads(store, NOW).map(({ handle, reply }) => [handle, reply])).toEqual([['mine', '']]);
    expect(agedCount(store, NOW)).toBe(0);
    expect(addThread(store, 'https://example.com/mine/status/1', 'x', NOW)).toBe(false);
  });

  it('comes back from replies.json, and a batch does not replace what was typed', () => {
    const url = `https://x.com/mine/status/${idAt(100)}`;
    const store = emptyStore();
    addThread(store, url, 'Typed here', NOW);
    addPost(store, 'My own post', NOW);
    const again = parseStore(serializeStore(store));
    expect(again).toEqual(store);
    importThreads(again, batch({ url, reply: 'From Claude' }), NOW);
    expect(chosenThreads(again, NOW)[0]?.reply).toBe('Typed here');
    expect(waitingPosts(again)[0]?.text).toBe('My own post');
    expect(addPost(again, ' My own post ', NOW)).toBe(false);
  });

  it('lets a batch write the reply it is missing', () => {
    const url = `https://x.com/mine/status/${idAt(100)}`;
    const store = emptyStore();
    addThread(store, url, '', NOW);
    importThreads(store, batch({ url, reply: 'From Claude' }), NOW);
    expect(chosenThreads(store, NOW)[0]?.reply).toBe('From Claude');
  });

  it('goes to Claude while it has no reply, and stays if it comes back without one', () => {
    const store = emptyStore();
    expect(exportThreads(store, NOW)).toBeNull();
    addThread(store, `https://x.com/mine/status/${idAt(100, 1)}`, '', NOW);
    addThread(store, `https://x.com/done/status/${idAt(100, 2)}`, 'Typed here', NOW);
    const text = exportThreads(store, NOW) ?? '';
    expect(text).toContain('"picked": true');
    expect(text).toContain('x.com/mine/');
    expect(text).not.toContain('x.com/done/');
    importThreads(store, batch({ url: `https://x.com/other/status/${idAt(1)}`, reply: 'x' }), NOW);
    expect(chosenThreads(store, NOW)).toHaveLength(3);
  });

  it('brings back a thread already posted or skipped', () => {
    const url = `https://x.com/a/status/${idAt(1)}`;
    const store = filled({ url, reply: 'x' });
    for (const thread of store.threads) thread.status = 'skipped';
    addThread(store, url, '', NOW);
    expect(chosenThreads(store, NOW)[0]?.reply).toBe('x');
  });
});

describe('automated accounts', () => {
  const profile = { handle: 'maker', name: 'Maker', description: '' };
  it.each([
    { ...profile, handle: 'news_bot' },
    { ...profile, handle: 'WeatherBot' },
    { ...profile, name: 'Daily Weather 🤖' },
    { ...profile, description: 'Automated by @maker' },
    { ...profile, description: 'I am a friendly bot' },
    { ...profile, description: 'An autonomous agent posting news' },
    { ...profile, description: 'Cuenta automatizada' },
  ])('sees $handle / $name / $description', (item) => {
    expect(looksAutomated(item)).toBe(true);
  });
  it.each([
    { ...profile, handle: 'annabotha', name: 'Anna Botha' },
    { ...profile, handle: 'abbot', name: 'Abbot' },
    { ...profile, description: 'Not a bot. I write about automated tests.' },
    { ...profile, description: 'Building a robot arm at home' },
  ])('lets $handle / $description through', (item) => {
    expect(looksAutomated(item)).toBe(false);
  });
});

describe('𝕏 addresses', () => {
  it('reads a post address', () => {
    expect(parsePostUrl('https://x.com/i/status/123')).toEqual({ handle: '', id: '123' });
    expect(parsePostUrl('https://mobile.twitter.com/Ana/status/123/photo/1')).toEqual({ handle: 'Ana', id: '123' });
    expect(parsePostUrl('http://x.com/ana/status/123')).toBeNull();
  });

  it('opens 𝕏’s own window with the text, whatever is in it', () => {
    const url = new URL(replyIntentUrl({ id: '123', reply: 'Hi & bye?\n#tea +1 🍵' }));
    expect(url.origin + url.pathname).toBe('https://x.com/intent/tweet');
    expect(url.searchParams.get('in_reply_to')).toBe('123');
    expect(url.searchParams.get('text')).toBe('Hi & bye?\n#tea +1 🍵');
    expect(new URL(postIntentUrl({ text: 'a&in_reply_to=9' })).searchParams.has('in_reply_to')).toBe(false);
  });

  it('counts like 𝕏', () => {
    expect(postLength('hola')).toBe(4);
    expect(postLength('👾')).toBe(2);
    expect(postLength('👩‍👩‍👧')).toBe(2);
    expect(postLength('日本')).toBe(4);
    expect(postLength('ver https://example.com/una/pagina/larga')).toBe(27);
  });

  it('keeps one search per line', () => {
    expect(sanitizeSearches('a\n\n b  c \na')).toEqual(['a', 'b c']);
  });
});

describe('files and Finished', () => {
  it('names the copies safely', () => {
    expect(storedFileName('Jefe: épico/2.MP4', '1a2b3c4d')).toBe('1a2b3c4d-Jefe- épico-2.mp4');
    expect(isStoredFile('1a2b3c4d-Jefe- épico-2.mp4')).toBe(true);
    for (const bad of ['boss.mp4', '1a2b3c4d-../boss.mp4', '1a2b3c4d-a\\b.png', '1a2b3c4d-notes.txt', '../1a2b3c4d-a.png']) {
      expect(isStoredFile(bad)).toBe(false);
    }
  });

  it('keeps up to four files, and no paths', () => {
    const store = filled({ url: `https://x.com/ana/status/${idAt(1)}`, reply: 'a' });
    const thread = store.threads[0];
    if (thread === undefined) throw new Error('No thread.');
    expect(thread.files).toEqual([]);
    const good = [1, 2, 3, 4, 5].map((digit) => `0000000${digit}-a.png`);
    thread.files = ['/etc/passwd', '../a.png', ...good];
    expect(parseStore(serializeStore(store)).threads[0]?.files).toEqual(good.slice(0, 4));
  });

  it('puts back what was taken off the list, whatever its age', () => {
    const store = filled({ url: `https://x.com/Ana/status/${idAt(1)}`, reply: 'a' });
    const thread = store.threads[0];
    if (thread === undefined) throw new Error('No thread.');
    thread.status = 'posted';
    hideAutomated(store, 'Ana');
    expect(finishedThreads(store)).toEqual([thread]);
    putBack(store, thread.id);
    expect(store.hiddenHandles).toEqual([]);
    expect(finishedThreads(store)).toEqual([]);
    expect(chosenThreads(store, NOW + 100 * HOUR)).toEqual([thread]);
  });

  it('never lets a published post go out again', () => {
    const store = emptyStore();
    addPost(store, 'One', NOW);
    const post = store.posts[0];
    if (post === undefined) throw new Error('No post.');
    post.status = 'posted';
    post.wasSent = true;
    putBack(store, post.id);
    expect(post.status).toBe('unknown');
  });
});

describe('accounts', () => {
  const accounts = [
    { key: 'game', name: '@AsteroidPong' },
    { key: '', name: '@noamxdan' },
  ];

  it('asks for the main account instead of guessing it', () => {
    expect(mainAccount(null, accounts)).toBeNull();
    expect(draftAccount(null, null, accounts)).toBeNull();
    expect(mainAccount('gone', accounts)).toBeNull();
    expect(mainAccount(null, accounts.slice(0, 1))?.key).toBe('game');
    expect(mainAccount('', accounts)?.name).toBe('@noamxdan');
  });

  it('lets one draft go out from another account', () => {
    expect(draftAccount(null, '', accounts)?.key).toBe('');
    expect(draftAccount('game', '', accounts)?.key).toBe('game');
    expect(draftAccount('gone', '', accounts)?.key).toBe('');
  });

  it('forgets the last account used before 1.18, and keeps the chosen one', () => {
    const old = { ...emptyStore(), account: 'game' };
    expect(parseStore(JSON.stringify(old)).mainAccount).toBeNull();
    const store = filled({ url: `https://x.com/Ana/status/${idAt(1)}`, reply: 'a' });
    store.mainAccount = '';
    const thread = store.threads[0];
    if (thread === undefined) throw new Error('No thread.');
    thread.account = 'game';
    expect(parseStore(serializeStore(store))).toEqual(store);
  });

  it('only takes profile photos from 𝕏', () => {
    expect(photoUrl('https://pbs.twimg.com/profile_images/1/a_normal.jpg')).toBe('https://pbs.twimg.com/profile_images/1/a_200x200.jpg');
    expect(photoUrl('https://pbs.twimg.com/media/a.jpg')).toBeNull();
    expect(photoUrl('https://pbs.twimg.com.example.com/profile_images/a.jpg')).toBeNull();
    expect(photoUrl('http://pbs.twimg.com/profile_images/a.jpg')).toBeNull();
    expect(photoUrl('')).toBeNull();
  });
});

describe('ComposerWatch', () => {
  const link = (handle: string, hoursAgo: number): string => `https://x.com/${handle}/status/${idAt(hoursAgo)}`;
  const reading = (isWriting: boolean, ...posts: string[]) => ({ isWriting, account: '@noamxdan', photo: '', texts: [], posts });

  it('says it was posted only with a new post by that account', () => {
    const watch = new ComposerWatch('NoamXDan', NOW - HOUR);
    watch.read(reading(false, link('noamxdan', 0.5)), NOW);
    expect(watch.phase).toBe('writing');
    watch.read(reading(true, link('noamxdan', 0.4)), NOW);
    expect(watch.hasLeft).toBe(false);
    // One it had before, one that was there while writing, someone else's.
    watch.read(reading(false, link('noamxdan', 2), link('noamxdan', 0.4), link('ana', 0)), NOW);
    expect(watch.phase).toBe('writing');
    expect(watch.hasLeft).toBe(true);
    expect(watch.read(reading(false, link('noamxdan', 0)), NOW + 1000)).toBe(true);
    expect(watch.phase).toBe('posted');
    expect(watch.postedUrl).toBe(link('noamxdan', 0));
  });

  it('asks when there’s no sign of it, and not while it’s being written', () => {
    const watch = new ComposerWatch('noamxdan', NOW);
    watch.read(reading(true), NOW);
    watch.read(reading(false), NOW + 1000);
    watch.read(reading(false), NOW + 5000);
    expect(watch.phase).toBe('writing');
    watch.read(reading(false), NOW + 10_000);
    expect(watch.phase).toBe('unsure');
    watch.read(reading(true), NOW + 11_000);
    expect(watch.phase).toBe('writing');
    expect(watch.hasLeft).toBe(false);
  });

  it('warns when 𝕏 is signed in as someone else', () => {
    const watch = new ComposerWatch('AsteroidPong', NOW);
    watch.read(reading(true), NOW);
    expect(watch.otherName).toBe('@noamxdan');
  });
});

describe('a thread of the user’s own', () => {
  const first = <T>(items: T[]): T => {
    const [item] = items;
    if (item === undefined) throw new Error('It’s empty.');
    return item;
  };
  const thread = () => {
    const store = emptyStore();
    addPost(store, 'One', NOW);
    const post = first(store.posts);
    addPart(post, 'Two');
    addPart(post, 'Three');
    return { store, post, ids: [post.id, ...post.more.map(({ id }) => id)] };
  };

  it('is saved with its files, and keeps no paths', () => {
    const { store, post } = thread();
    post.files = ['0a1b2c3d-a.png'];
    first(post.more).files = ['/etc/passwd', '1a1b2c3d-b.png'];
    const saved = first(parseStore(serializeStore(store)).posts);
    expect(saved.more.map(({ text }) => text)).toEqual(['Two', 'Three']);
    expect(allFiles(saved)).toEqual(['0a1b2c3d-a.png', '1a1b2c3d-b.png']);
  });

  it('reads the posts saved before there were threads', () => {
    const { store } = thread();
    const data = JSON.parse(serializeStore(store)) as { posts: { more?: unknown }[] };
    delete first(data.posts).more;
    expect(first(parseStore(JSON.stringify(data)).posts).more).toEqual([]);
  });

  it('only goes out from 𝕏’s page', () => {
    const { post } = thread();
    expect(canPublish(post)).toBe(false);
    post.more = [];
    expect(canPublish(post)).toBe(true);
  });

  it('takes back what was written on 𝕏’s page', () => {
    const { store, post, ids } = thread();
    takeBack(store, ['One ', 'Two, better', 'Three', 'Four'], ids);
    expect([post.text, ...post.more.map(({ text }) => text)]).toEqual(['One', 'Two, better', 'Three', 'Four']);
  });

  it('stays as it was when a post is missing there, or the page wasn’t read', () => {
    const { store, post, ids } = thread();
    takeBack(store, ['One', 'Three'], ids);
    takeBack(store, [], ids);
    takeBack(store, ['', '', ''], ids);
    expect([post.text, ...post.more.map(({ text }) => text)]).toEqual(['One', 'Two', 'Three']);
  });

  it('takes a reply back too', () => {
    const store = emptyStore();
    addThread(store, `https://x.com/Ana/status/${idAt(1)}`, 'Hi', NOW);
    takeBack(store, ['Hi there'], [first(store.threads).id]);
    expect(store.threads[0]).toMatchObject({ reply: 'Hi there', isEdited: true });
  });
});

describe('Reply Later', () => {
  it('keeps what the post says, and never over what was there', () => {
    const store = emptyStore();
    const url = `https://x.com/Ana/status/${idAt(1)}`;
    addThread(store, url, '', NOW);
    addThread(store, url, '', NOW, 'Show me your game');
    addThread(store, url, '', NOW, 'Something else');
    expect(store.threads.map(({ handle, text }) => [handle, text])).toEqual([['Ana', 'Show me your game']]);
  });
});
