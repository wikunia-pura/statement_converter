/**
 * The debt card of Pozwy sądowe as content — every heading, row and figure the
 * document carries, in Polish (it goes to a Polish court). The in-app preview and
 * the DOCX both draw this one model, so what the user checks on screen is what
 * the file says.
 */
import {
  MiesiacKey,
  PozewDane,
  PozewPozycja,
  PozewStawkiZrodlo,
  PozewTryb,
  PozewWynik,
  celLabel,
  dataLabel,
  formatGr,
  miesiacLabel,
  miesiacParts,
  peseleWpisane,
} from './pozwy';
import { toDayKey } from './calendar';

export type KartaKomorka = string;

export interface KartaTabela {
  naglowki: string[];
  /** Column alignment: 'l' text, 'r' numbers. */
  wyrownanie: ('l' | 'r')[];
  /** Relative widths (summing to anything; scaled to the page). */
  szerokosci: number[];
  wiersze: KartaKomorka[][];
  /** A totals row, when the table has one. */
  suma?: KartaKomorka[];
  /** Rows (by index) that open a new group — drawn with a rule above. */
  grupy?: number[];
}

export interface KartaModel {
  wspolnota: string;
  tytul: string;
  podtytul: string;
  wierzyciel: [string, string][];
  dluznik: [string, string][];
  /** The three headline figures. */
  kwoty: { etykieta: string; wartosc: string; wyroznienie?: boolean }[];
  fakty: [string, string][];
  czynsz: KartaTabela | null;
  inne: KartaTabela | null;
  postepowanie: [string, string][];
  notatki: string;
  /** The appendix. */
  wyliczenie: KartaTabela | null;
  wplaty: KartaTabela | null;
  stawki: KartaTabela | null;
  zrodloStawek: string;
  uwagi: string[];
  stopka: string;
}

/** Every heading and empty-state line the card prints — one source for the in-app preview and the DOCX. */
export const KARTA_NAGLOWKI = {
  wierzyciel: 'Wierzyciel',
  dluznik: 'Dłużnik',
  czynsz: 'Czynsz',
  czynszBrak: 'Brak zaległości czynszowych.',
  inne: 'Inne zobowiązania',
  inneBrak: 'Brak.',
  postepowanie: 'Postępowanie',
  notatki: 'Notatki / korespondencja',
  zalacznik: 'Załącznik — wyliczenie odsetek',
  zalacznikBrak: 'Brak zaległości.',
  wplaty: 'Rozliczenie wpłat',
  stawki: 'Stawki odsetek ustawowych za opóźnienie',
  sposob: 'Sposób wyliczenia',
} as const;

export const TRYB_ETYKIETA: Record<Exclude<PozewTryb, ''>, string> = {
  epu: 'EPU — elektroniczne postępowanie upominawcze',
  nakazowe: 'Postępowanie nakazowe',
  upominawcze: 'Postępowanie upominawcze',
};

const zl = (gr: number) => `${formatGr(gr)} zł`;
const pusty = (v: string) => (v.trim() ? v.trim() : '—');
const stawkaLabel = (s: number) => `${s.toFixed(2).replace('.', ',')}%`;

/** How the card names a debt. */
export function nazwaPozycji(p: PozewPozycja): string {
  switch (p.rodzaj) {
    case 'saldo':
      return `Zaległość z ${miesiacParts(p.miesiac).rok} r. (saldo otwarcia)`;
    case 'czynsz':
      return `Czynsz ${miesiacLabel(p.miesiac)}`;
    case 'media':
      return `Rozliczenie mediów ${miesiacLabel(p.miesiac)}`;
    default:
      return p.nazwa?.trim() ? `${p.nazwa.trim()} (${miesiacLabel(p.miesiac)})` : `Inna należność ${miesiacLabel(p.miesiac)}`;
  }
}

function zakres(od: MiesiacKey, doM: MiesiacKey): [string, string] {
  return [miesiacLabel(od), miesiacLabel(doM)];
}

export interface KartaWejscie {
  adresNazwa: string;
  dane: PozewDane;
  wynik: PozewWynik;
  stawkiZrodlo: PozewStawkiZrodlo | null;
  /** When the card is drawn, ISO. */
  teraz: string;
}

export function kartaPozwu({ adresNazwa, dane, wynik, stawkiZrodlo, teraz }: KartaWejscie): KartaModel {
  const dl = dane.dluznik;
  const wz = dane.wierzyciel;
  const naDzien = dataLabel(wynik.odsetkiNaDzien);
  const pozycja = new Map(wynik.pozycje.map((p) => [p.id, p] as const));

  const czynsz: KartaTabela | null =
    wynik.grupy.length > 0
      ? {
          naglowki: ['Od', 'Do', 'Czynsz mies.', 'Zaległość (podstawa odsetek)', 'Odsetki', 'Uchwała'],
          wyrownanie: ['l', 'l', 'r', 'r', 'r', 'l'],
          szerokosci: [11, 11, 15, 17, 14, 32],
          wiersze: wynik.grupy.map((g) => [
            ...zakres(g.od, g.do),
            g.czynsz === null ? 'saldo otwarcia' : formatGr(g.czynsz),
            formatGr(g.zaleglosc),
            formatGr(g.odsetki),
            g.uchwalaKlucz ? pusty(dane.uchwaly[g.uchwalaKlucz] ?? '') : '—',
          ]),
          suma: [
            'Razem',
            '',
            '',
            formatGr(wynik.grupy.reduce((s, g) => s + g.zaleglosc, 0)),
            formatGr(wynik.grupy.reduce((s, g) => s + g.odsetki, 0)),
            '',
          ],
        }
      : null;

  const inne: KartaTabela | null =
    wynik.inne.length > 0
      ? {
          naglowki: ['Rodzaj', 'Za miesiąc', 'Wymagalne od', 'Zaległość', 'Odsetki'],
          wyrownanie: ['l', 'l', 'l', 'r', 'r'],
          szerokosci: [34, 14, 16, 18, 18],
          wiersze: wynik.inne.map((p) => [
            p.rodzaj === 'media' ? 'Rozliczenie mediów' : pusty(p.nazwa ?? '') === '—' ? 'Inna należność' : (p.nazwa ?? '').trim(),
            miesiacLabel(p.miesiac),
            dataLabel(p.termin),
            formatGr(p.pozostalo),
            formatGr(p.odsetki),
          ]),
          suma: [
            'Razem',
            '',
            '',
            formatGr(wynik.inne.reduce((s, p) => s + p.pozostalo, 0)),
            formatGr(wynik.inne.reduce((s, p) => s + p.odsetki, 0)),
          ],
        }
      : null;

  // The appendix: every unpaid debt, period by period.
  const wiersze: string[][] = [];
  const grupy: number[] = [];
  const niezaplacone = wynik.pozycje
    .filter((p) => p.pozostalo > 0)
    .sort((a, b) => a.termin.localeCompare(b.termin) || a.miesiac.localeCompare(b.miesiac));
  for (const p of niezaplacone) {
    grupy.push(wiersze.length);
    if (p.okresy.length === 0) {
      wiersze.push([nazwaPozycji(p), formatGr(p.pozostalo), dataLabel(p.termin), p.wymagalna ? '—' : `niewymagalne na ${naDzien}`, '', '', '0,00']);
      continue;
    }
    p.okresy.forEach((o, i) => {
      wiersze.push([
        i === 0 ? nazwaPozycji(p) : '',
        i === 0 ? formatGr(p.pozostalo) : '',
        i === 0 ? dataLabel(p.termin) : '',
        `${dataLabel(o.od)} – ${dataLabel(o.do)}`,
        String(o.dni),
        stawkaLabel(o.stawka),
        formatGr(o.kwota),
      ]);
    });
  }
  const wyliczenie: KartaTabela | null =
    wiersze.length > 0
      ? {
          naglowki: ['Pozycja', 'Kwota', 'Termin', 'Okres', 'Dni', 'Stawka', 'Odsetki'],
          wyrownanie: ['l', 'r', 'l', 'l', 'r', 'r', 'r'],
          szerokosci: [27, 13, 12, 23, 6, 9, 10],
          wiersze,
          grupy,
          suma: ['Razem', formatGr(wynik.naleznoscGlowna), '', '', '', '', formatGr(wynik.odsetki)],
        }
      : null;

  const miesiacWyniku = new Map(wynik.miesiace.map((m) => [m.klucz, m] as const));
  const wplatyWiersze = wynik.wplaty.map((w) => {
    const m = miesiacWyniku.get(w.miesiac);
    const calosc = !m?.dopisane
      ? 'wpłaty miesiąca (wydruk konta)'
      : m.ma > 0
        ? 'wpłaty miesiąca (wydruk konta i wpłata spoza wydruku)'
        : 'wpłata spoza wydruku konta';
    const zrodlo = w.przelew ? `${dataLabel(w.przelew.data)} — ${w.przelew.tytul || 'bez tytułu'}` : calosc;
    const cel =
      w.cel === 'najstarsze'
        ? 'najstarsze zaległości'
        : `${w.celZ === 'tytul' ? 'wskazany w tytule' : 'wybrany'}: ${celLabel(w.cel)}${w.celNiedostepny ? ' (brak zaległości — na najstarsze)' : ''}`;
    const naCo = w.zaliczono
      .map((z) => {
        const p = pozycja.get(z.pozycjaId);
        return `${p ? nazwaPozycji(p) : z.pozycjaId} ${formatGr(z.kwota)}`;
      })
      .join('; ');
    return [miesiacLabel(w.miesiac), formatGr(w.kwota), zrodlo, cel, naCo || '—'];
  });
  const wplaty: KartaTabela | null =
    wplatyWiersze.length > 0
      ? {
          naglowki: ['Miesiąc', 'Kwota', 'Przelew', 'Zaliczenie', 'Zaliczono na'],
          wyrownanie: ['l', 'r', 'l', 'l', 'l'],
          szerokosci: [10, 11, 29, 20, 30],
          wiersze: wplatyWiersze,
        }
      : null;

  const stawki: KartaTabela | null =
    wynik.stawkiUzyte.length > 0
      ? {
          naglowki: ['Obowiązuje od', 'Stopa referencyjna NBP', 'Odsetki ustawowe za opóźnienie'],
          wyrownanie: ['l', 'r', 'r'],
          szerokosci: [30, 35, 35],
          wiersze: wynik.stawkiUzyte.map((s) => [dataLabel(s.obowiazujeOd), stawkaLabel(s.stopaReferencyjna), stawkaLabel(s.stawka)]),
        }
      : null;

  const zrodloStawek = !stawkiZrodlo
    ? 'Stawki: tabela NBP zapisana w programie.'
    : stawkiZrodlo.rodzaj === 'nbp'
      ? `Stawki potwierdzone w serwisie NBP (static.nbp.pl) ${dataLabel(toDayKey(stawkiZrodlo.at))}.`
      : `Serwis NBP nie odpowiadał — użyto tabeli NBP zapisanej w programie${
          stawkiZrodlo.sprawdzono ? ` (ostatnio potwierdzonej ${dataLabel(toDayKey(stawkiZrodlo.sprawdzono))})` : ''
        }${stawkiZrodlo.zatwierdzil ? `, decyzja: ${stawkiZrodlo.zatwierdzil}` : ''}.`;

  const uwagi = [
    'Odsetki ustawowe za opóźnienie (art. 481 § 2 KC: stopa referencyjna NBP + 5,5 p.p.) liczone od dnia następującego po terminie płatności do dnia ' +
      `${naDzien} włącznie, od kwoty pozostającej do zapłaty; rok = 365 dni, zaokrąglenie do grosza w każdym okresie stawki.`,
    `Termin płatności czynszu: ${wynik.dzienPlatnosci}. dzień miesiąca.`,
    'Wpłaty i nadpłaty z rozliczenia mediów zaliczono na najdawniej wymagalne zaległości (art. 451 § 2 KC), a wpłaty, w których tytule wskazano miesiąc — na czynsz tego miesiąca.',
  ];
  if (wynik.odsetkiZaksiegowane !== 0) {
    uwagi.push(
      `Odsetki naliczone wcześniej w systemie księgowym (${zl(wynik.odsetkiZaksiegowane)}) nie wchodzą do należności głównej — zastępuje je powyższe wyliczenie.`,
    );
  }
  if (wynik.nadplata > 0) uwagi.push(`Nadpłata niezaliczona na żadną zaległość: ${zl(wynik.nadplata)}.`);
  // Payments the account export does not show: the claim is lower than the export's balance by them, and says why.
  const dopisane = wynik.miesiace.filter((m) => (m.dopisane ?? 0) > 0);
  if (dopisane.length > 0) {
    uwagi.push(
      `Uwzględniono wpłaty, których nie ma na wydruku konta lokalu: ${dopisane
        .map((m) => `${miesiacLabel(m.klucz)} — ${zl(m.dopisane ?? 0)}`)
        .join(', ')}.`,
    );
  }

  const tryb = dane.tryb ? TRYB_ETYKIETA[dane.tryb] : '—';
  // From the oldest unpaid month to the last one the files charge — a later claim for the arrears that follow
  // starts the month after; one month when the two are the same.
  const okres = !wynik.odKiedy
    ? '—'
    : !wynik.doKiedy || wynik.doKiedy === wynik.odKiedy
      ? `${miesiacLabel(wynik.odKiedy)} r.`
      : `${miesiacLabel(wynik.odKiedy)} – ${miesiacLabel(wynik.doKiedy)} r.`;
  return {
    wspolnota: pusty(wz.nazwa) === '—' ? adresNazwa : wz.nazwa.trim(),
    tytul: 'Karta zadłużenia lokalu',
    podtytul: `Stan na ${naDzien}${dl.lokal.trim() ? ` · lokal ${dl.lokal.trim()}` : ''}`,
    wierzyciel: [
      ['Nazwa', pusty(wz.nazwa) === '—' ? adresNazwa : wz.nazwa.trim()],
      ['Adres', pusty(wz.adres)],
      ['NIP', pusty(wz.nip)],
      ['REGON', pusty(wz.regon)],
    ],
    dluznik: [
      ['Imię i nazwisko', pusty(dl.imieNazwisko)],
      ['PESEL', pusty(peseleWpisane(dl).join(', '))],
      ['Adres', pusty(dl.adres)],
      ['Lokal', pusty(dl.lokal)],
    ],
    kwoty: [
      { etykieta: 'Należność główna', wartosc: zl(wynik.naleznoscGlowna) },
      { etykieta: `Odsetki na ${naDzien}`, wartosc: zl(wynik.odsetki) },
      { etykieta: 'Razem', wartosc: zl(wynik.razem), wyroznienie: true },
    ],
    fakty: [
      ['Zaległość za okres', okres],
      ...(wynik.odMiesiaca && wynik.pominieto
        ? [[`Zaległość sprzed ${miesiacLabel(wynik.odMiesiaca)} r. (poza tym pozwem)`, formatGr(wynik.pominieto)] as [string, string]]
        : []),
      ['Wezwanie do zapłaty z dnia', dane.wezwanieData ? dataLabel(dane.wezwanieData) : '—'],
      ['Tryb postępowania', tryb],
    ],
    czynsz,
    inne,
    postepowanie: [
      ['Sąd / sygnatura', pusty(dane.postepowanie.sadSygnatura)],
      ['Data złożenia pozwu', dane.postepowanie.dataPozwu ? dataLabel(dane.postepowanie.dataPozwu) : '—'],
      ['Wystawienie noty', pusty(dataLabelJesliData(dane.postepowanie.wystawienieNoty))],
      ['Nakaz zapłaty', pusty(dataLabelJesliData(dane.postepowanie.nakazZaplaty))],
      ['WOWE', pusty(dataLabelJesliData(dane.postepowanie.wowe))],
    ],
    notatki: dane.postepowanie.notatki.trim(),
    wyliczenie,
    wplaty,
    stawki,
    zrodloStawek,
    uwagi,
    stopka: `${pusty(dl.imieNazwisko) === '—' ? 'Karta zadłużenia' : dl.imieNazwisko.trim()} · wygenerowano ${dataLabel(toDayKey(teraz))}`,
  };
}

/** A field that may hold a date ("2026-11-02") or free text ("wysłano 02.11"). */
function dataLabelJesliData(v: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(v.trim()) ? dataLabel(v.trim()) : v;
}
