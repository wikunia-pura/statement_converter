/**
 * Polish first names in the forms people really write them: the office keeps
 * "Kasia" on its list, a resident writes "Dzień dobry, Pani Katarzyno". Nothing in
 * a list of people says these are one person, so a name is compared by its group
 * here and in any case ("Kasiu", "Katarzynę").
 */

/** One name per line: the full form first, then the short ones in everyday use. */
const GRUPY: readonly (readonly string[])[] = [
  ['Adam', 'Adaś'],
  ['Agata', 'Agatka'],
  ['Agnieszka', 'Aga'],
  ['Aleksander', 'Olek', 'Alek'],
  ['Aleksandra', 'Ola', 'Olka', 'Oleńka'],
  ['Alicja', 'Ala', 'Alka'],
  ['Andrzej', 'Jędrek', 'Andrzejek'],
  ['Anna', 'Ania', 'Anka', 'Hania'],
  ['Antoni', 'Antek'],
  ['Barbara', 'Basia', 'Baśka'],
  ['Bartłomiej', 'Bartek'],
  ['Bartosz', 'Bartek'],
  ['Beata', 'Beatka'],
  ['Bogusława', 'Bogusia'],
  ['Bogusław', 'Boguś'],
  ['Bożena', 'Bożenka'],
  ['Cezary', 'Czarek'],
  ['Danuta', 'Danusia', 'Danka'],
  ['Dariusz', 'Darek'],
  ['Dorota', 'Dorotka'],
  ['Edyta', 'Edytka'],
  ['Elżbieta', 'Ela', 'Elka'],
  ['Ewa', 'Ewka', 'Ewunia'],
  ['Ewelina', 'Ewelinka'],
  ['Filip', 'Filipek'],
  ['Franciszek', 'Franek'],
  ['Grażyna', 'Grażynka'],
  ['Grzegorz', 'Grzesiek', 'Grześ'],
  ['Halina', 'Halinka', 'Hala'],
  ['Hanna', 'Hania', 'Hanka'],
  ['Henryk', 'Heniek'],
  ['Ireneusz', 'Irek'],
  ['Irena', 'Irenka'],
  ['Iwona', 'Iwonka'],
  ['Izabela', 'Iza', 'Izabella'],
  ['Jacek', 'Jacuś'],
  ['Jadwiga', 'Jadzia'],
  ['Jakub', 'Kuba'],
  ['Jan', 'Janek', 'Jasiek'],
  ['Janusz', 'Januszek'],
  ['Jarosław', 'Jarek'],
  ['Jerzy', 'Jurek'],
  ['Joanna', 'Asia', 'Aśka', 'Joasia'],
  ['Jolanta', 'Jola', 'Jolka'],
  ['Józef', 'Józek'],
  ['Julia', 'Julka'],
  ['Justyna', 'Justynka'],
  ['Kamila', 'Kama'],
  ['Karolina', 'Karolinka', 'Karola'],
  ['Katarzyna', 'Kasia', 'Kaśka'],
  ['Kazimierz', 'Kazik'],
  ['Kinga', 'Kinia'],
  ['Krystyna', 'Krysia'],
  ['Krzysztof', 'Krzysiek', 'Krzyś'],
  ['Łukasz', 'Łukaszek'],
  ['Maciej', 'Maciek'],
  ['Magdalena', 'Magda', 'Madzia'],
  ['Małgorzata', 'Gosia', 'Małgosia', 'Gośka'],
  ['Marcin', 'Marcinek'],
  ['Marek', 'Mareczek'],
  ['Maria', 'Marysia', 'Maryla'],
  ['Mariusz', 'Mariuszek'],
  ['Marta', 'Martusia'],
  ['Mateusz', 'Mati'],
  ['Michał', 'Michałek'],
  ['Mieczysław', 'Mietek'],
  ['Mikołaj', 'Mikołajek'],
  ['Mirosława', 'Mirka'],
  ['Mirosław', 'Mirek'],
  ['Monika', 'Monia'],
  ['Natalia', 'Natalka'],
  ['Patrycja', 'Patka'],
  ['Paweł', 'Pawełek'],
  ['Piotr', 'Piotrek'],
  ['Przemysław', 'Przemek'],
  ['Radosław', 'Radek'],
  ['Rafał', 'Rafałek'],
  ['Renata', 'Renia', 'Renatka'],
  ['Robert', 'Robercik'],
  ['Roman', 'Romek'],
  ['Ryszard', 'Rysiek'],
  ['Sebastian', 'Seba'],
  ['Sławomir', 'Sławek'],
  ['Stanisława', 'Stasia'],
  ['Stanisław', 'Staszek', 'Stasiek'],
  ['Stefan', 'Stefek'],
  ['Sylwia', 'Sylwka'],
  ['Szymon', 'Szymek'],
  ['Tadeusz', 'Tadek'],
  ['Teresa', 'Tereska'],
  ['Tomasz', 'Tomek'],
  ['Urszula', 'Ula'],
  ['Wacław', 'Wacek'],
  ['Waldemar', 'Waldek'],
  ['Weronika', 'Wera'],
  ['Wiesława', 'Wiesia'],
  ['Wiesław', 'Wiesiek'],
  ['Wiktoria', 'Wika'],
  ['Wiktor', 'Wiktorek'],
  ['Władysław', 'Władek'],
  ['Włodzimierz', 'Włodek'],
  ['Wojciech', 'Wojtek'],
  ['Zbigniew', 'Zbyszek'],
  ['Zdzisław', 'Zdzisiek'],
  ['Zofia', 'Zosia'],
  ['Zuzanna', 'Zuza', 'Zuzia'],
];

/** Lower case without diacritics; spaces and punctuation stay. */
export function bezOgonkow(tekst: string): string {
  return bezDiakrytykow(tekst).toLowerCase();
}

/** Without diacritics, the case of the letters kept. */
export function bezDiakrytykow(tekst: string): string {
  return tekst.normalize('NFD').replace(/\p{M}/gu, '').replace(/ł/g, 'l').replace(/Ł/g, 'L');
}

/** The other forms of a first name ("Kasia" → Katarzyna, Kaśka); empty for a name not known here. */
export function inneFormyImienia(imie: string): string[] {
  const k = bezOgonkow(imie.trim());
  if (!k) return [];
  const wynik = new Set<string>();
  for (const g of GRUPY) if (g.some((f) => bezOgonkow(f) === k)) for (const f of g) if (bezOgonkow(f) !== k) wynik.add(f);
  return [...wynik];
}

const zKoncami = (rdzen: string, ...konce: string[]): string[] => konce.map((e) => rdzen + e);
const bezKonca = (k: string, n: number): string => k.slice(0, k.length - n);

/** The stems of a name in "-ek" without its moving "e": Marek → mar(ku), Grzesiek → grzes(ku). */
const rdzenieEk = (k: string): string[] => (k.endsWith('iek') ? [bezKonca(k, 2), bezKonca(k, 3)] : [bezKonca(k, 2)]);

/** The forms used to address somebody ("Kasiu", "Marku", "Pawle"), on text without diacritics; none for "Jerzy". */
function wolacz(k: string): string[] {
  if (k.endsWith('a')) return zKoncami(bezKonca(k, 1), 'o', 'u');
  if (k.endsWith('ek')) return rdzenieEk(k).map((r) => `${r}ku`);
  if (k.endsWith('el')) return [`${bezKonca(k, 2)}le`];
  if (k.endsWith('er')) return [`${bezKonca(k, 2)}rze`, `${k}ze`];
  if (k.endsWith('y') || k.endsWith('i')) return [];
  if (k.endsWith('t')) return [`${bezKonca(k, 1)}cie`];
  if (k.endsWith('s')) return zKoncami(k, 'iu', 'ie');
  return zKoncami(k, 'ie', 'ze', 'e', 'u');
}

/** The dative of a name in "-a", where the consonant softens: Ewie, Magdzie, Marcie, Agnieszce. */
function celownikA(rdzen: string): string {
  const zmiana: Record<string, string> = { t: 'cie', d: 'dzie', k: 'ce', g: 'dze', r: 'rze' };
  const ostatnia = rdzen.slice(-1);
  return zmiana[ostatnia] ? rdzen.slice(0, -1) + zmiana[ostatnia] : `${rdzen}ie`;
}

/** Every form one written name takes in the Polish cases, on text without diacritics. */
function odmiana(k: string): string[] {
  const zawolanie = [k, ...wolacz(k)];
  if (k.endsWith('a')) {
    const rdzen = bezKonca(k, 1);
    return [...zawolanie, ...zKoncami(rdzen, 'y', 'i', 'e'), ...(rdzen.endsWith('i') ? [rdzen] : [celownikA(rdzen)])];
  }
  if (k.endsWith('ek')) return [...zawolanie, ...rdzenieEk(k).flatMap((r) => zKoncami(r, 'ka', 'kowi', 'kiem'))];
  if (k.endsWith('el')) return [...zawolanie, ...zKoncami(k, 'u', 'a', 'owi', 'em'), ...zKoncami(bezKonca(k, 2), 'la', 'lowi', 'lem')];
  if (k.endsWith('er')) return [...zawolanie, ...zKoncami(bezKonca(k, 2), 'rowi', 'rem')];
  if (k.endsWith('y') || k.endsWith('i')) return [...zawolanie, ...zKoncami(k, 'ego', 'emu', 'm')];
  if (k.endsWith('s')) return [...zawolanie, ...zKoncami(k, 'ia', 'iowi', 'iem')];
  return [...zawolanie, ...zKoncami(k, 'ie', 'e', 'u', 'a', 'owi', 'em')];
}

const pasujeForma = (slowo: string, imie: string, formy: (k: string) => string[]): boolean => {
  const s = bezOgonkow(slowo.trim());
  return s !== '' && imie.trim() !== '' && [imie, ...inneFormyImienia(imie)].some((f) => formy(bezOgonkow(f.trim())).includes(s));
};

/** Whether a word of a text is this first name: full or short form, in any case. */
export function czyToImie(slowo: string, imie: string): boolean {
  return pasujeForma(slowo, imie, odmiana);
}

/** Whether a word ADDRESSES a person of this first name ("Kasiu", "Marku") — a sentence about them would not. */
export function czyWolaczImienia(slowo: string, imie: string): boolean {
  return pasujeForma(slowo, imie, wolacz);
}

/** Whether a word is this first name as one signs with it: "Kasia", "Katarzyna". */
export function czyMianownikImienia(slowo: string, imie: string): boolean {
  return pasujeForma(slowo, imie, (k) => [k]);
}

const KONCE_NAZWISK = new Set(
  ['', ...'a o u y i e ie ej iej ego iego emu iemu em iem ym im owi ze'.split(' ')],
);

/** Whether a word is this surname, in any case ("Nowakiem", "Kowalskiej"); "Mazurek" is not "Mazur". */
export function czyToNazwisko(slowo: string, nazwisko: string): boolean {
  const s = bezOgonkow(slowo.trim());
  const n = bezOgonkow(nazwisko.trim());
  if (n.length < 3 || !s) return false;
  if (s === n) return true;
  const rdzenie = /[aeiouy]$/.test(n) ? [n.slice(0, -1)] : n.endsWith('ek') ? [`${n.slice(0, -2)}k`] : [n];
  return rdzenie.some((r) => r.length >= 3 && s.startsWith(r) && KONCE_NAZWISK.has(s.slice(r.length)));
}
