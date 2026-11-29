import { describe, expect, it } from 'vitest';
import { isLoadFailure, loadErrorText, shouldAutoRecover } from '../src/main/loading';

describe('loading', () => {
  it('only counts main-frame failures that are not cancellations', () => {
    expect(isLoadFailure(-102, true)).toBe(true);
    expect(isLoadFailure(-105, true)).toBe(true);
    expect(isLoadFailure(-3, true)).toBe(false);
    expect(isLoadFailure(0, true)).toBe(false);
    expect(isLoadFailure(-102, false)).toBe(false);
  });

  it('describes common errors in a sentence and falls back to the error name', () => {
    expect(loadErrorText(-102, 'ERR_CONNECTION_REFUSED')).toBe('Could not connect to the server.');
    expect(loadErrorText(-106, 'ERR_INTERNET_DISCONNECTED')).toBe('The Internet connection appears to be offline.');
    expect(loadErrorText(-200, ' ERR_CERT_COMMON_NAME_INVALID ')).toBe('ERR_CERT_COMMON_NAME_INVALID');
    expect(loadErrorText(-999, '')).toBe('Error -999');
  });

  it('recovers a crashed column on its own at most once a minute', () => {
    expect(shouldAutoRecover(null, 1_000)).toBe(true);
    expect(shouldAutoRecover(1_000, 1_000)).toBe(false);
    expect(shouldAutoRecover(1_000, 60_999)).toBe(false);
    expect(shouldAutoRecover(1_000, 61_000)).toBe(true);
    expect(shouldAutoRecover(1_000, 500_000)).toBe(true);
  });
});
