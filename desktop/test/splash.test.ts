import { describe, expect, it } from 'vitest';
import { splashFact } from '../src/main/splash';

describe('splashFact', () => {
  it('names the columns, and the accounts when there are several', () => {
    expect(splashFact(1, 1)).toBe('1 column');
    expect(splashFact(4, 1)).toBe('4 columns');
    expect(splashFact(6, 2)).toBe('6 columns · 2 accounts');
  });
});
