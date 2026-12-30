import { describe, expect, it } from 'vitest';
import { bezOgonkow, czyMianownikImienia, czyToImie, czyToNazwisko, czyWolaczImienia, inneFormyImienia } from './imiona';

describe('inneFormyImienia', () => {
  it('knows the short and the full forms, both ways', () => {
    expect(inneFormyImienia('Kasia')).toContain('Katarzyna');
    expect(inneFormyImienia('katarzyna')).toContain('Kasia');
    expect(inneFormyImienia('Bartek')).toEqual(expect.arrayContaining(['Bartłomiej', 'Bartosz']));
    expect(inneFormyImienia('Xyz')).toEqual([]);
    expect(inneFormyImienia('')).toEqual([]);
  });
});

describe('czyToImie', () => {
  it('matches any form in any case', () => {
    for (const s of ['Katarzyno', 'Katarzynę', 'Kasiu', 'KASIA', 'Katarzyny']) expect(czyToImie(s, 'Kasia')).toBe(true);
    for (const s of ['Pawle', 'Pawłowi', 'Pawła']) expect(czyToImie(s, 'Paweł')).toBe(true);
    for (const s of ['Marku', 'Markiem']) expect(czyToImie(s, 'Marek')).toBe(true);
    expect(czyToImie('Robercie', 'Robert')).toBe(true);
  });
  it('knows the forms where the stem changes', () => {
    const formy: [string, string][] = [
      ['Ewie', 'Ewa'], ['Magdzie', 'Magda'], ['Annie', 'Ania'], ['Agnieszce', 'Aga'], ['Jadwidze', 'Jadwiga'], ['Marcie', 'Marta'],
      ['Kasi', 'Kasia'], ['Hanno', 'Hania'], ['Grzesiu', 'Grzegorz'], ['Grześku', 'Grzegorz'], ['Maćku', 'Maciej'], ['Aleksandrze', 'Olek'],
    ];
    for (const [s, imie] of formy) expect(czyToImie(s, imie), `${s} – ${imie}`).toBe(true);
  });
  it('tells addressing somebody from talking about them and from signing', () => {
    for (const s of ['Kasiu', 'Katarzyno']) expect(czyWolaczImienia(s, 'Kasia')).toBe(true);
    for (const s of ['Kasia', 'Kasi', 'Kasię']) expect(czyWolaczImienia(s, 'Kasia')).toBe(false);
    expect(czyMianownikImienia('Katarzyna', 'Kasia')).toBe(true);
    expect(czyMianownikImienia('Katarzyno', 'Kasia')).toBe(false);
  });
  it('keeps different names apart', () => {
    expect(czyToImie('Aleksandrze', 'Kasia')).toBe(false);
    expect(czyToImie('Joanno', 'Anna')).toBe(false);
    expect(czyToImie('', 'Anna')).toBe(false);
    expect(czyToImie('Anna', '')).toBe(false);
  });
});

describe('czyToNazwisko', () => {
  it('matches a surname in any case, not one that only starts the same', () => {
    expect(czyToNazwisko('Testowej', 'Testowa')).toBe(true);
    expect(czyToNazwisko('Próbnym', 'Próbny')).toBe(true);
    expect(czyToNazwisko('Obca', 'Testowa')).toBe(false);
    expect(czyToNazwisko('Mazurek', 'Mazur')).toBe(false);
    expect(czyToNazwisko('Mazurka', 'Mazurek')).toBe(true);
    expect(czyToNazwisko('Lisem', 'Lis')).toBe(true);
    expect(czyToNazwisko('Lista', 'Lis')).toBe(false);
  });
});

describe('bezOgonkow', () => {
  it('lowers and drops diacritics, ł included', () => {
    expect(bezOgonkow('Żółw ŁÓDŹ, 5/7')).toBe('zolw lodz, 5/7');
  });
});
