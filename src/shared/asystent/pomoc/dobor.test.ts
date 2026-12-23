import { describe, expect, it } from 'vitest';
import { POMOC } from './index';
import { blokFragmentow, dobierzKomunikaty, dobierzSekcje } from './dobor';

const ids = (fraza: string, pomin: string[] = []) => dobierzSekcje(fraza, { pomin: new Set(pomin) }).map((s) => s.id);

describe('dobierzSekcje', () => {
  it('picks the section a question is about, best first', () => {
    expect(ids('Jak oznaczyć wspólnotę jako nieksięgowalną?')[0]).toBe('pulpit#nieksiegowalne');
    expect(ids('Jak dodać uchwałę do zebrania?')[0]).toBe('zebrania#uchwaly');
  });

  it('leaves out the modules the prompt already holds and the error catalogue', () => {
    expect(ids('Jak oznaczyć wspólnotę jako nieksięgowalną?', ['pulpit']).some((i) => i.startsWith('pulpit#'))).toBe(false);
    for (const i of ids('nie znaleziono pliku błąd konwersja wyciąg')) expect(i.startsWith('bledy#')).toBe(false);
  });

  it('stays within the section count and the character budget', () => {
    const wybrane = dobierzSekcje('wyciąg bank konwersja lokal wspólnota', { maxSekcji: 3, maxZnakow: 6000 });
    expect(wybrane.length).toBeLessThanOrEqual(3);
    // The first section always goes in; the rest only while they fit.
    const reszta = wybrane.slice(1).reduce((n, s) => n + s.tresc.length, wybrane[0]?.tresc.length ?? 0);
    expect(reszta).toBeLessThanOrEqual(Math.max(6000, wybrane[0]?.tresc.length ?? 0));
  });

  it('picks nothing for a question that is not about the app', () => {
    expect(dobierzSekcje('jak gdzie czy')).toEqual([]);
    expect(dobierzSekcje('')).toEqual([]);
  });
});

describe('dobierzKomunikaty', () => {
  const linie = POMOC.filter((m) => m.katalog).flatMap((m) => m.sekcje.flatMap((s) => s.tresc.split('\n').filter((l) => l.startsWith('- '))));

  it('has a catalogue to look in', () => {
    expect(linie.length).toBeGreaterThan(50);
  });

  it('finds the entry a pasted message repeats, whatever the placeholders were filled with', () => {
    const dluga = linie.find((l) => l.replace(/\{[^}]*\}/g, '').split(/\s+/).length > 8);
    expect(dluga).toBeDefined();
    const wklejony = dluga!.slice(2).replace(/\{[^}]*\}/g, 'Plik_12.pdf');
    expect(dobierzKomunikaty(`Wyskoczył mi komunikat: ${wklejony}`).join('\n')).toContain(dluga!.slice(2, 40));
  });

  it('does not match on a few common words', () => {
    expect(dobierzKomunikaty('nie mogę otworzyć pliku')).toEqual([]);
    expect(dobierzKomunikaty('')).toEqual([]);
  });
});

describe('blokFragmentow', () => {
  it('is empty when nothing was picked, and names every section by its address otherwise', () => {
    expect(blokFragmentow([], [])).toBe('');
    const blok = blokFragmentow([{ id: 'a#b', modulTytul: 'A', tytul: 'Tytuł', tresc: 'Treść' }], ['komunikat']);
    expect(blok).toContain('## Tytuł [a#b]\nTreść');
    expect(blok).toContain('- komunikat');
  });
});
