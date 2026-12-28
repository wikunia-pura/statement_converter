import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { contractorFingerprint, MatchCache } from './match-cache';

const supplier = { id: 1, nazwa: 'Ogrodnik Testowy', typy: ['Kontrahent'] };

describe('MatchCache — answers given under older instructions', () => {
  let dir: string;
  beforeAll(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'match-cache-'));
  });
  afterAll(() => {
    vi.restoreAllMocks();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const stored = (name: string, fp?: string) => {
    const file = path.join(dir, name);
    const entry = { key: 'fv 1|', contractorId: 1, confidence: 90, matchedIn: 'desc-base', timestamp: new Date().toISOString(), fp };
    fs.writeFileSync(file, JSON.stringify({ fingerprint: '1:1', entries: [entry] }));
    return new MatchCache(file, [supplier]).get('FV 1', '');
  };

  it('are asked again; the current ones are served', () => {
    expect(stored('current.json', contractorFingerprint(supplier))?.contractorId).toBe(1);
    expect(stored('older.json', 'written-by-an-older-version')).toBeNull();
    // The oldest files have no per-entry fingerprint, only one for the whole set.
    expect(stored('oldest.json')).toBeNull();
  });
});
