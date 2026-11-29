import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Script } from 'node:vm';
import { describe, expect, it } from 'vitest';
import type { Column } from '../src/main/config';
import { skeletonCallScript, skeletonDelay, skeletonKind } from '../src/main/skeleton';

const skeleton = readFileSync(join(__dirname, '..', '..', 'shared', 'scripts', 'skeleton.js'), 'utf8');
const custom = (url: string): Column => ({ type: 'custom', url });

describe('skeleton', () => {
  it('picks the outline from the column', () => {
    expect(skeletonKind({ type: 'forYou' })).toBe('timeline');
    expect(skeletonKind({ type: 'following' })).toBe('timeline');
    expect(skeletonKind({ type: 'notifications' })).toBe('notifications');
    expect(skeletonKind({ type: 'search' })).toBe('explore');
    expect(skeletonKind({ type: 'profile' })).toBe('profile');
    expect(skeletonKind(custom('https://x.com/search?q=swift&f=live'))).toBe('search');
    expect(skeletonKind(custom('https://x.com/NASA'))).toBe('profile');
    expect(skeletonKind(custom('https://twitter.com/NASA/'))).toBe('profile');
    expect(skeletonKind(custom('https://x.com/home'))).toBe('timeline');
    expect(skeletonKind(custom('https://x.com/notifications'))).toBe('notifications');
    expect(skeletonKind(custom('https://x.com/explore'))).toBe('explore');
    expect(skeletonKind(custom('https://x.com/i/lists/123'))).toBe('timeline');
    expect(skeletonKind(custom('https://x.com/NASA/status/1'))).toBe('timeline');
    expect(skeletonKind(custom('https://example.com/NASA'))).toBe('page');
  });

  it('ripples across the columns, 1 s at most', () => {
    expect([0, 1, 2, 5, 8, 9, 20].map(skeletonDelay)).toEqual([0, 0.12, 0.24, 0.6, 0.96, 1, 1]);
    expect(skeletonDelay(-1)).toBe(0);
  });

  it('builds a call with checked values only', () => {
    const call = skeletonCallScript('profile', '#FFFFFF', '#0f1419', 0.24);
    expect(call).toBe("window.__xdeckSkeleton && window.__xdeckSkeleton('profile', '#ffffff', '#0f1419', 0.24);");
    expect(() => new Script(skeleton + (call ?? ''))).not.toThrow();
    expect(skeletonCallScript('timeline', '#000000', '#e7e9ea', 5)).toContain(', 1);');
    expect(skeletonCallScript("timeline'); alert(1); ('", '#000000', '#e7e9ea', 0)).toBeNull();
    expect(skeletonCallScript('login', '#000000', '#e7e9ea', 0)).toBeNull();
    expect(skeletonCallScript('page', 'red', '#e7e9ea', 0)).toBeNull();
    expect(skeletonCallScript('page', '#000000', "#fff'); x('", 0)).toBeNull();
    expect(skeletonCallScript('page', '#000000', '#e7e9ea', Number.NaN)).toBeNull();
    expect(skeletonCallScript('page', '#000000', '#e7e9ea', -1)).toBeNull();
  });
});
