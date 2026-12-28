/**
 * Whether a question asked the way people ask it reaches the section that
 * answers it — from any screen, without the model having to go looking. This
 * is what failed in the office: the answers were in the base, but the question
 * used other words than the section, or was asked from another view.
 *
 * A section that fails here needs a better title or plainer `pytania`
 * (pomoc/index.ts, "HOW TO WRITE IT"), not a softer test.
 */
import { describe, expect, it } from 'vitest';
import { POMOC } from '../../shared/asystent/pomoc';
import { dobierzSekcje } from '../../shared/asystent/pomoc/dobor';
import { MODULY_STALE } from './prompt';

/**
 * What the model has read when it starts answering, asked from the least
 * helpful screen: only the modules every prompt holds plus the sections picked
 * for the question. Any real view adds its own modules on top, so what is
 * reached here is reached from everywhere.
 */
function przeczytane(pytanie: string): (sekcja: string) => boolean {
  const dobrane = new Set(dobierzSekcje(pytanie, { pomin: new Set(MODULY_STALE) }).map((s) => s.id));
  return (sekcja) => MODULY_STALE.includes(sekcja.split('#')[0]) || dobrane.has(sekcja);
}

describe('the questions a section says it answers', () => {
  const sekcje = POMOC.filter((m) => !m.katalog).flatMap((m) => m.sekcje.map((s) => ({ id: `${m.id}#${s.id}`, pytania: s.pytania })));

  it('are at least two per section, each asked once in the whole base', () => {
    for (const s of sekcje) expect(s.pytania.length, s.id).toBeGreaterThanOrEqual(2);
    const wszystkie = sekcje.flatMap((s) => s.pytania.map((p) => p.toLowerCase()));
    expect(wszystkie.filter((p, i) => wszystkie.indexOf(p) !== i)).toEqual([]);
  });

  it('bring that section to the model from every view', () => {
    const gubione = sekcje.flatMap((s) => s.pytania.filter((p) => !przeczytane(p)(s.id)).map((p) => `${s.id} | ${p}`));
    expect(gubione).toEqual([]);
  });
});

describe('simple questions in words the base does not use', () => {
  // Made-up wordings, never the office's own. Add one whenever Pan Funky misses a question:
  // the section(s) any of which holds the answer.
  const PYTANIA: [string, string[]][] = [
    ['jak wrzucić plik z banku', ['poradnik#wyciag-do-dom']],
    ['nie umiem zaksięgować miesiąca, co po kolei', ['poradnik#wyciag-do-dom']],
    ['co to za szara kropka', ['poradnik#kolory-i-znaki']],
    ['gdzie zaznaczyć że mam wolne w piątek', ['poradnik#nieobecnosc']],
    ['kliknęłam nie to co trzeba, da się cofnąć?', ['poradnik#cofanie']],
    ['czy to się samo wyśle do DOM', ['poradnik#czego-nie-robi']],
    ['nie widzi mi pliku a jest w folderze', ['pulpit#wspolnota-bez-pliku', 'pulpit#znajdz-pliki']],
    ['lokator ma nowe nazwisko i nie rozpoznaje wpłaty', ['adresy#reguly-lokali', 'przeglad#wplaty']],
    ['jak dodać nową firmę która nam wystawia faktury', ['kontrahenci#wpis']],
    ['gdzie jest plik który zrobił program', ['konwerter#pliki-wynikowe', 'pulpit#otwieranie-plikow']],
    ['jak dodać nową wspólnotę', ['adresy#dodawanie-usuwanie']],
    ['jedna pani płaci za dwa mieszkania', ['przeglad#wybierz-lokal', 'adresy#reguly-lokali']],
    ['skąd wziąć hasło do ustawień', ['ustawienia#administracja']],
    ['ile kosztują te pytania do ciebie', ['asystent#limit']],
    ['jak wgrać zdjęcie z przeglądu kominiarskiego', ['przeglady#przeglad']],
    ['zmieniłam zdanie, ten miesiąc jednak nie ma czego księgować', ['pulpit#nieksiegowalne']],
    ['jak zrobić plan na przyszły rok', ['plany#nowy']],
    ['nie działa podpis, nie widzi karty', ['podpis#problemy']],
    ['jak wysłać maila do kilku wspólnot naraz', ['mailing#wysylka']],
  ];

  it.each(PYTANIA)('%s', (pytanie, sekcje) => {
    const znane = new Set(POMOC.flatMap((m) => m.sekcje.map((s) => `${m.id}#${s.id}`)));
    expect(sekcje.filter((s) => !znane.has(s))).toEqual([]);
    expect(sekcje.some(przeczytane(pytanie)), dobierzSekcje(pytanie, { pomin: new Set(MODULY_STALE) }).map((x) => x.id).join(', ')).toBe(true);
  });
});
