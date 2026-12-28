import { describe, expect, it } from 'vitest';
import { POMOC, POMOC_WERSJA, modulDlaWidoku, modulPomocy, spisTresci, szukajWPomocy, tekstModulu } from './index';
import { WIDOKI_LINKOW } from '../markdown';
import { RELEASES } from '../../release-notes';

describe('the knowledge base', () => {
  it('has been checked against the newest release', () => {
    // A new release in release-notes.ts: update the modules its changes touch,
    // then set POMOC_WERSJA (pomoc/index.ts) to that release.
    expect(POMOC_WERSJA).toBe(RELEASES[0].version);
  });

  it('names every module and section once', () => {
    const moduly = POMOC.map((m) => m.id);
    expect(new Set(moduly).size).toBe(moduly.length);
    for (const m of POMOC) {
      const sekcje = m.sekcje.map((s) => s.id);
      expect(new Set(sekcje).size, m.id).toBe(sekcje.length);
      expect(m.sekcje.length, m.id).toBeGreaterThan(0);
      for (const s of m.sekcje) expect(s.tresc.trim().length, `${m.id}#${s.id}`).toBeGreaterThan(40);
    }
  });

  it('has a module for every view a link can open, and claims only known views', () => {
    for (const widok of Object.keys(WIDOKI_LINKOW)) expect(modulDlaWidoku(widok), widok).not.toBeNull();
    const zgloszone = POMOC.flatMap((m) => m.widoki);
    for (const w of zgloszone) expect(Object.keys(WIDOKI_LINKOW)).toContain(w);
    expect(new Set(zgloszone).size).toBe(zgloszone.length);
  });

  it('keeps what goes with every question small — the base as a whole has no limit', () => {
    // The table of contents rides in every prompt, and a module is read whole by the
    // view or the tool: those stay bounded. The total does not — the prompt never holds it
    // (see dobor.ts and the prompt tests), so a question costs the same whatever it grows to.
    expect(spisTresci().length).toBeLessThan(12_000);
    for (const m of POMOC) expect(tekstModulu(m).length, m.id).toBeLessThan(45_000);
  });

  it('keeps a section to one matter, and the everyday guide short — it rides in every prompt', () => {
    // A long section buries its answer and costs the question the room for another one: split it.
    for (const m of POMOC.filter((x) => !x.katalog)) {
      for (const s of m.sekcje) expect(s.tresc.length, `${m.id}#${s.id}`).toBeLessThan(3_600);
    }
    expect(tekstModulu(modulPomocy('poradnik')!).length).toBeLessThan(10_000);
  });

  it('says nothing about the code: no file names, tables or ticket keys', () => {
    const tekst = POMOC.map(tekstModulu).join('\n');
    expect(tekst).not.toMatch(/\.sql\b|\bsrc\/|\.tsx?\b|GTSP-\d/);
  });
});

describe('szukajWPomocy', () => {
  const pierwszy = (fraza: string) => {
    const [w] = szukajWPomocy(fraza, 1);
    return w ? `${w.modulId}#${w.sekcjaId}` : null;
  };

  it('finds the section a question is about', () => {
    expect(pierwszy('jak oznaczyć wspólnotę jako nieksięgowalną')).toBe('pulpit#nieksiegowalne');
    expect(pierwszy('wpłata na lokal 17A')).toBe('adresy#reguly-lokali');
    expect(pierwszy('CIT do urzędu')).toBe('podatki#cit');
    expect(pierwszy('Jak dodać uchwałę do zebrania?')).toBe('zebrania#uchwaly');
    expect(pierwszy('Jak ustawić kolejność menu?')).toBe('ogolne#menu');
  });

  it('ignores case, Polish letters and filler words', () => {
    expect(pierwszy('NIEKSIEGOWALNA wspolnota')).toBe(pierwszy('nieksięgowalna wspólnota'));
    expect(szukajWPomocy('jak gdzie czy')).toEqual([]);
    expect(szukajWPomocy('')).toEqual([]);
  });

  it('returns at most the limit, best first, with a short fragment', () => {
    const wyniki = szukajWPomocy('wyciąg bank konwersja', 4);
    expect(wyniki.length).toBeLessThanOrEqual(4);
    for (let i = 1; i < wyniki.length; i++) expect(wyniki[i - 1].wynik).toBeGreaterThanOrEqual(wyniki[i].wynik);
    for (const w of wyniki) expect(w.fragment.length).toBeLessThanOrEqual(221);
  });
});
