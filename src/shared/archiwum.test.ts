import { describe, expect, it } from 'vitest';
import {
  ARCHIWUM_OBIEKT,
  ArchiwumZadanie,
  dodajDoKolejki,
  kandydaciNadrabiania,
  kluczSciezki,
  kluczSkanu,
  kompresowac,
  nazwaObiektu,
  planujPorzadki,
  progiZ,
  WierszPorzadkow,
  wzglednaWFolderze,
} from './archiwum';
import { accountingOutputPath, podgladOutputPath, resolveOutputFilePath } from './outputPaths';
import { joinScanPath } from './statement-scan';

describe('kluczSciezki', () => {
  it('reads a Windows path and the renderer\'s version of it as one key', () => {
    expect(kluczSciezki('C:\\Users\\Testowy\\Documents\\accounting\\A_20261009_110634-accounting.txt')).toBe(
      kluczSciezki('c:/Users/Testowy/Documents/accounting/A_20261009_110634-accounting.txt'),
    );
  });
  it('keeps a network share\'s leading slashes and drops doubled and trailing ones', () => {
    expect(kluczSciezki('\\\\nas\\wyciagi\\\\PKO\\')).toBe('//nas/wyciagi/pko');
    expect(kluczSciezki('/Users/x//y/')).toBe('/users/x/y');
    expect(kluczSciezki('/')).toBe('/');
  });
});

describe('kluczSkanu / wzglednaWFolderze', () => {
  it('keys a scanned file by its place inside the statements folder', () => {
    expect(kluczSkanu('PKO BP/Lipiec/Lipowa_1.xml')).toBe('skan:pko bp/lipiec/lipowa_1.xml');
    expect(kluczSkanu('/a/b.pdf')).toBe('skan:a/b.pdf');
  });
  it('finds the relative path whatever the separators and case', () => {
    expect(wzglednaWFolderze('W:\\Wyciągi Biuro', 'w:/wyciągi biuro/ING/x.sta')).toBe('ing/x.sta');
    expect(wzglednaWFolderze('/Users/a/ERSTE/', '/Users/a/ERSTE/ALIOR/b.pdf')).toBe('alior/b.pdf');
  });
  it('says no for a file outside, the folder itself, a sibling with the same prefix, or a climb out', () => {
    expect(wzglednaWFolderze('/w/root', '/w/other/x.pdf')).toBeNull();
    expect(wzglednaWFolderze('/w/root', '/w/root')).toBeNull();
    expect(wzglednaWFolderze('/w/root', '/w/rootless/x.pdf')).toBeNull();
    expect(wzglednaWFolderze('/w/root', '/w/root/../x.pdf')).toBeNull();
    expect(wzglednaWFolderze('', '/w/root/x.pdf')).toBeNull();
  });
});

describe('kompresowac / nazwaObiektu', () => {
  it('compresses text and the old xls, not PDFs, archives or zipped Office files', () => {
    expect(['a.txt', 'b.XML', 'c.sta', 'd.mt940', 'e.exp', 'f.xls'].map(kompresowac)).toEqual([
      true, true, true, true, true, true,
    ]);
    expect(['a.pdf', 'b.zip', 'c.xlsx', 'd.docx', 'noext'].map(kompresowac)).toEqual([false, false, false, false, false]);
  });
  it('names the object after the bytes and keeps it a valid key', () => {
    const sha = 'A'.repeat(64);
    expect(nazwaObiektu(sha, 'Wyciąg.XML', true)).toBe(`${'a'.repeat(64)}.xml.gz`);
    expect(nazwaObiektu(sha, 'bez rozszerzenia', false)).toBe('a'.repeat(64));
    expect(nazwaObiektu(sha, 'zly.ex%e', false)).toBe('a'.repeat(64));
    for (const n of [nazwaObiektu(sha, 'x.pdf', false), nazwaObiektu(sha, 'x.txt', true)]) {
      expect(ARCHIWUM_OBIEKT.test(n)).toBe(true);
    }
  });
});

describe('progiZ', () => {
  it('takes the defaults: 1000 MB, a clean-up from 85 % down to 70 %', () => {
    const p = progiZ();
    expect(p.limit).toBe(1000 * 1024 * 1024);
    expect(p.porzadki).toBe(Math.floor(p.limit * 0.85));
    expect(p.docelowy).toBe(Math.floor(p.limit * 0.7));
  });
  it('takes app_config overrides, with a comma too', () => {
    const p = progiZ('2000', '90', '75,5');
    expect(p.limit).toBe(2000 * 1024 * 1024);
    expect(p.docelowy).toBe(Math.floor((p.limit * 75.5) / 100));
  });
  it('falls back on nonsense instead of deleting everything', () => {
    expect(progiZ('-5').limit).toBe(1000 * 1024 * 1024);
    const odwrotnie = progiZ('1000', '60', '80');
    expect(odwrotnie.porzadki).toBe(Math.floor(odwrotnie.limit * 0.85));
    expect(odwrotnie.docelowy).toBe(Math.floor(odwrotnie.limit * 0.7));
  });
});

describe('planujPorzadki', () => {
  const w = (id: number, wpis: string, wpisAt: string, obiekt: string, rozmiar: number): WierszPorzadkow => ({
    id, wpis, wpisAt, obiekt, rozmiar,
  });

  it('takes whole entries, oldest first, until enough is freed', () => {
    const plan = planujPorzadki(
      [
        w(1, 'B', '2026-08-01T10:00:00Z', 'b1', 100),
        w(2, 'A', '2026-07-01T10:00:00Z', 'a1', 50),
        w(3, 'A', '2026-07-01T10:00:00Z', 'a2', 60),
        w(4, 'C', '2026-09-01T10:00:00Z', 'c1', 500),
      ],
      120,
    );
    // A (110) is not enough on its own, so B goes too; C stays.
    expect(plan.wiersze).toEqual([2, 3, 1]);
    expect(plan.obiekty).toEqual(['a1', 'a2', 'b1']);
    expect(plan.zwolnione).toBe(210);
    expect(plan.wpisy).toBe(2);
  });

  it('frees a shared object only with its last row, and counts it once', () => {
    const plan = planujPorzadki(
      [
        w(1, 'old', '2026-07-01T00:00:00Z', 'same', 300),
        w(2, 'new', '2026-11-01T00:00:00Z', 'same', 300),
        w(3, 'new', '2026-11-01T00:00:00Z', 'own', 10),
      ],
      1,
    );
    // Dropping the old entry frees nothing — its file is still the new entry's —
    // so the new entry goes too, and only then is the shared object freed.
    expect(plan.wiersze).toEqual([1, 2, 3]);
    expect(plan.obiekty.sort()).toEqual(['own', 'same']);
    expect(plan.zwolnione).toBe(310);
  });

  it('does nothing when nothing is needed', () => {
    expect(planujPorzadki([w(1, 'A', '2026-01-01T00:00:00Z', 'x', 5)], 0).wiersze).toEqual([]);
    expect(planujPorzadki([], 100).wiersze).toEqual([]);
  });

  it('dates an entry by its newest row and breaks ties by key', () => {
    const plan = planujPorzadki(
      [
        w(1, 'X', '2026-01-01T00:00:00Z', 'x1', 1),
        w(2, 'X', '2026-12-01T00:00:00Z', 'x2', 1),
        w(3, 'Z', '2026-06-01T00:00:00Z', 'z1', 1),
        w(4, 'Y', '2026-06-01T00:00:00Z', 'y1', 1),
      ],
      1,
    );
    expect(plan.wiersze).toEqual([4]);
  });
});

describe('dodajDoKolejki', () => {
  const z = (wpis: string, klucz: string): ArchiwumZadanie => ({
    zrodlo: 'konwersja', wpis, wpisAt: '2026-12-01T00:00:00Z', adresNazwa: null, rola: 'wyciag',
    sciezka: `/x/${klucz}`, klucz, proby: 0, dodano: '2026-12-01T00:00:00Z',
  });

  it('adds a file once per entry and key, and drops empty ones', () => {
    const q = dodajDoKolejki([z('a', 'k1')], [z('a', 'k1'), z('b', 'k1'), { ...z('c', ''), klucz: '' }]);
    expect(q.map((x) => `${x.wpis}|${x.klucz}`)).toEqual(['a|k1', 'b|k1']);
  });

  it('keeps the newest when the queue is full', () => {
    const q = dodajDoKolejki([z('a', '1'), z('a', '2')], [z('a', '3')], 2);
    expect(q.map((x) => x.klucz)).toEqual(['2', '3']);
  });
});

describe('kandydaciNadrabiania', () => {
  const z = (wpis: string, klucz: string, wpisAt: string): ArchiwumZadanie => ({
    zrodlo: 'mailing', wpis, wpisAt, adresNazwa: null, rola: 'zalacznik',
    sciezka: `/x/${klucz}`, klucz, proby: 0, dodano: wpisAt,
  });

  it('keeps one file per place, from its newest entry, newest first', () => {
    const out = kandydaciNadrabiania([
      z('a', 'zalacznik.pdf', '2026-01-01T00:00:00Z'),
      z('b', 'zalacznik.pdf', '2026-03-01T00:00:00Z'),
      z('c', 'inny.pdf', '2026-02-01T00:00:00Z'),
    ]);
    expect(out.map((x) => `${x.wpis}|${x.klucz}`)).toEqual(['b|zalacznik.pdf', 'c|inny.pdf']);
  });
});

/**
 * "Otwórz" finds a cloud copy by the key of the path the history view asks
 * for — the same key the upload was recorded under, or the copy is never found.
 */
describe('the key a history view opens by is the key a file was sent under', () => {
  it('conversions: the renderer\'s resolved path and the uploaded one', () => {
    for (const out of ['C:\\Users\\Testowy\\Wyniki\\Lipowa_1_20261009_110634.txt', '/Users/testowy/Wyniki/Lipowa_1_20261009_110634.txt']) {
      expect(kluczSciezki(resolveOutputFilePath(out, 'accounting'))).toBe(kluczSciezki(accountingOutputPath(out)));
      expect(kluczSciezki(resolveOutputFilePath(out, 'preview'))).toBe(kluczSciezki(podgladOutputPath(out)));
    }
  });

  it('scanned files: the Pulpit\'s joined path, on any computer\'s mount of the folder', () => {
    const rel = '2026/PKO BP/Wyciag 12.PDF';
    for (const root of ['W:\\', 'W:\\Wyciagi\\', '\\\\nas\\wyciagi', '/Volumes/wyciagi/', '/Volumes/wyciagi']) {
      const opened = joinScanPath(root, rel);
      const relative = wzglednaWFolderze(root, opened);
      expect(relative).not.toBeNull();
      expect(kluczSkanu(relative!)).toBe(kluczSkanu(rel));
    }
  });
});
