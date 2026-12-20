import { describe, expect, it } from 'vitest';
import { celLinku, parsujMarkdown, parsujWstawki } from './markdown';

describe('celLinku', () => {
  it('opens a known view, with a known tab', () => {
    expect(celLinku('ff:widok/adresy')).toEqual({ widok: 'adresy' });
    expect(celLinku('ff:widok/mailing/templates')).toEqual({ widok: 'mailing', zakladka: 'templates' });
  });

  it('drops an unknown tab but keeps the view', () => {
    expect(celLinku('ff:widok/adresy/zgn')).toEqual({ widok: 'adresy' });
  });

  it('refuses anything that is not a place in the app', () => {
    expect(celLinku('https://example.com')).toBeNull();
    expect(celLinku('ff:widok/nieistnieje')).toBeNull();
    expect(celLinku('ff:widok/constructor')).toBeNull();
    expect(celLinku('ff:widok/constructor/x')).toBeNull();
    expect(celLinku('javascript:alert(1)')).toBeNull();
    expect(celLinku('ff:widok/adresy?x=1')).toBeNull();
  });
});

describe('parsujWstawki', () => {
  it('reads bold, italic, code and links', () => {
    expect(parsujWstawki('Kliknij **„Zapisz”**, potem *Dalej* i `F5`.')).toEqual([
      { typ: 'tekst', tekst: 'Kliknij ' },
      { typ: 'pogrubienie', dzieci: [{ typ: 'tekst', tekst: '„Zapisz”' }] },
      { typ: 'tekst', tekst: ', potem ' },
      { typ: 'kursywa', dzieci: [{ typ: 'tekst', tekst: 'Dalej' }] },
      { typ: 'tekst', tekst: ' i ' },
      { typ: 'kod', tekst: 'F5' },
      { typ: 'tekst', tekst: '.' },
    ]);
  });

  it('turns an app link into a link and any other link into its text', () => {
    expect(parsujWstawki('[Przejdź do Adresów](ff:widok/adresy) albo [strona](https://x.pl)')).toEqual([
      { typ: 'link', tekst: 'Przejdź do Adresów', cel: { widok: 'adresy' } },
      { typ: 'tekst', tekst: ' albo ' },
      { typ: 'tekst', tekst: 'strona' },
    ]);
  });

  it('leaves unclosed markers and underscores inside words alone', () => {
    expect(parsujWstawki('2 * 3 = 6 i **bez końca')).toEqual([{ typ: 'tekst', tekst: '2 * 3 = 6 i **bez końca' }]);
    expect(parsujWstawki('plik konto_lokalu_17.txt')).toEqual([{ typ: 'tekst', tekst: 'plik konto_lokalu_17.txt' }]);
  });
});

describe('parsujMarkdown', () => {
  it('splits paragraphs and lists', () => {
    const bloki = parsujMarkdown('Najpierw tak.\n\n1. Otwórz Adresy\n2. Kliknij wspólnotę\n\n- punkt a\n- punkt b\nKoniec.');
    expect(bloki.map((b) => b.typ)).toEqual(['akapit', 'lista', 'lista', 'akapit']);
    const [, numerowana, punkty] = bloki;
    expect(numerowana).toMatchObject({ typ: 'lista', numerowana: true, start: 1 });
    expect(numerowana.typ === 'lista' && numerowana.punkty).toHaveLength(2);
    expect(punkty).toMatchObject({ typ: 'lista', numerowana: false });
  });

  it('joins an indented continuation into the list item, and a heading into a bold paragraph', () => {
    const bloki = parsujMarkdown('## Krok\n- pierwszy\n  ciąg dalszy');
    expect(bloki[0]).toEqual({ typ: 'akapit', wstawki: [{ typ: 'pogrubienie', dzieci: [{ typ: 'tekst', tekst: 'Krok' }] }] });
    expect(bloki[1]).toEqual({
      typ: 'lista',
      numerowana: false,
      start: 1,
      punkty: [[{ typ: 'tekst', tekst: 'pierwszy ciąg dalszy' }]],
    });
  });

  it('never yields markup: an HTML tag stays text', () => {
    expect(parsujMarkdown('<img src=x onerror=alert(1)>')).toEqual([
      { typ: 'akapit', wstawki: [{ typ: 'tekst', tekst: '<img src=x onerror=alert(1)>' }] },
    ]);
  });
});
