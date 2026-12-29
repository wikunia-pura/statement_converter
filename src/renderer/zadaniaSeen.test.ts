import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadSeenComments, markSeenComment, saveSeenComments } from './zadaniaSeen';

const EMAIL = 'anna@example.com';

describe('markSeenComment', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
      },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('writes nothing before the first visit to the board has set the baseline', () => {
    markSeenComment(EMAIL, 1, 10);
    expect(loadSeenComments(EMAIL)).toBeNull();
  });

  it('moves one card forward, never back, and keeps the others', () => {
    saveSeenComments(EMAIL, { 1: 10, 2: 20 });
    markSeenComment(EMAIL, 1, 15);
    markSeenComment(EMAIL, 2, 5);
    expect(loadSeenComments(EMAIL)).toEqual({ 1: 15, 2: 20 });
  });
});
