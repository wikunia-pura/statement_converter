/**
 * The assistant's read-only tools for the modules beyond the Pulpit: Kalendarz,
 * Zebrania, Sprawozdania and Plany, Pozwy, Podatki, Mailing, Odczyty, Podpis,
 * the dictionaries, the release notes and the assistant's own cost.
 *
 * Same rules as `narzedzia.ts`: read only, compact text, capped rows, and a
 * `sprawdzenie` line under the answer. Tax data (PIT, ZUS) is sensitive — those
 * tools say WHICH returns exist and who touched them last, never an amount or an
 * employee.
 */

import type Anthropic from '@anthropic-ai/sdk';
import type {
  KontoTyp,
  MailingHistoryEntry,
  OdczytyHistoryEntry,
  PlanWlasny,
  PodpisHistoriaEntry,
  Spotkanie,
  SpotkanieLokalizacja,
  SpotkanieTyp,
  SprawozdanieZapisane,
  Zebranie,
  ZgnJednostka,
} from '../../shared/types';
import type { PozewSkrot } from '../../shared/pozwy';
import type { AsystentLimitStan } from '../../shared/asystent/typy';
import { RELEASES, loc } from '../../shared/release-notes';
import { dzienIGodzinaLokalna, dzienLokalny, pasuje, s } from './narzedziaWspolne';

/** Which tax returns exist — never their amounts. */
export interface PodatkiSpis {
  nieruchomosci: { nip: string; rok: number; updatedAt: string; updatedBy: string }[];
  cit: { adresNazwa: string; rok: number; updatedAt: string; updatedBy: string }[];
  pit: { nip: string; rok: number; updatedAt: string; updatedBy: string }[];
  zus: { nip: string; updatedAt: string; updatedBy: string }[];
}

/** The reads these tools need, injected like `ZrodlaDanych` (and merged into it). */
export interface ZrodlaModulow {
  wersjaAplikacji(): string;
  limitAsystenta(): Promise<AsystentLimitStan>;
  spotkania(): Promise<Spotkanie[]>;
  typySpotkan(): Promise<SpotkanieTyp[]>;
  lokalizacjeSpotkan(): Promise<SpotkanieLokalizacja[]>;
  zebrania(): Promise<Zebranie[]>;
  sprawozdania(): Promise<SprawozdanieZapisane[]>;
  plany(): Promise<PlanWlasny[]>;
  pozwy(): Promise<PozewSkrot[]>;
  podatki(): Promise<PodatkiSpis>;
  mailingHistoria(): Promise<MailingHistoryEntry[]>;
  odczytyHistoria(): Promise<OdczytyHistoryEntry[]>;
  podpisHistoria(): Promise<PodpisHistoriaEntry[]>;
  typyKont(): Promise<KontoTyp[]>;
  zgn(): Promise<ZgnJednostka[]>;
}

export interface WynikModulu {
  tresc: string;
  sprawdzenie: { narzedzie: string; opis: string } | null;
}

const WIERSZE = 15;

const nadmiar = (ile: number, limit: number) => (ile > limit ? `\n…i ${ile - limit} więcej — zawęź frazę.` : '');

// ---------------------------------------------------------------------------
// Definitions
// ---------------------------------------------------------------------------

export const NARZEDZIA_MODULOW: Anthropic.Tool[] = [
  {
    name: 'co_nowego',
    description:
      'Wersja zainstalowanej aplikacji i opis zmian w najnowszych wydaniach (z okna „Co nowego”). Tylko odczyt. Użyj przy pytaniach „co nowego”, „co się zmieniło”, „w której wersji dodano…”, „jaką mam wersję”.',
    input_schema: {
      type: 'object',
      properties: {
        fraza: { type: 'string', description: 'Opcjonalnie słowo kluczowe — zwraca tylko zmiany, które go dotyczą (ze wszystkich wydań).' },
        ile: { type: 'number', description: 'Ile ostatnich wydań opisać (domyślnie 1, najwyżej 5).' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'limit_asystenta',
    description:
      'Ile Pan Funky kosztował w tym miesiącu i ile zostało z firmowego limitu. Tylko odczyt. Użyj przy pytaniach o koszt asystenta albo o to, czemu przestał odpowiadać.',
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'spotkania',
    description:
      'Spotkania z Kalendarza (data, typ, wspólnota, miejsce, uczestnicy, status terminu i materiałów). Tylko odczyt. Użyj, gdy pytanie dotyczy konkretnego spotkania, najbliższych terminów, zebrań wspólnoty albo tego, co ktoś ma zaplanowane.',
    input_schema: {
      type: 'object',
      properties: {
        fraza: { type: 'string', description: 'Opcjonalnie fragment nazwy spotkania, wspólnoty, typu, miejsca albo uczestnika.' },
        od: { type: 'string', description: 'Opcjonalnie data początkowa RRRR-MM-DD; domyślnie dziś.' },
        dni: { type: 'number', description: 'Na ile dni do przodu patrzeć (domyślnie 60, najwyżej 365).' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'zebrania',
    description:
      'Zebrania z modułu Zebrania: wspólnota, termin, wersje i ich status (w przygotowaniu / przygotowane), liczba materiałów, powiązane sprawozdanie i plan. Tylko odczyt. Użyj przy pytaniach o stan przygotowania zebrania.',
    input_schema: {
      type: 'object',
      properties: { fraza: { type: 'string', description: 'Opcjonalnie fragment nazwy zebrania albo wspólnoty.' } },
      additionalProperties: false,
    },
  },
  {
    name: 'sprawozdania_i_plany',
    description:
      'Biblioteka Sprawozdań (zaimportowane z vDom) i Plany gospodarcze: dla jakich wspólnot i okresów są. Tylko odczyt. Użyj, gdy pytanie brzmi „czy jest sprawozdanie / plan dla wspólnoty X za rok Y”.',
    input_schema: {
      type: 'object',
      properties: {
        fraza: { type: 'string', description: 'Opcjonalnie fragment nazwy wspólnoty.' },
        rok: { type: 'number', description: 'Opcjonalnie rok.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'pozwy',
    description:
      'Pozwy sądowe: wspólnota, dłużnik (imię, nazwisko, lokal), status sprawy, tryb, sygnatura, należność i odsetki z ostatniego wyliczenia. Tylko odczyt. Użyj przy pytaniach o konkretną sprawę albo o to, w jakim stadium są sprawy.',
    input_schema: {
      type: 'object',
      properties: {
        fraza: { type: 'string', description: 'Opcjonalnie fragment wspólnoty, nazwiska dłużnika, lokalu albo sygnatury.' },
        status: {
          type: 'string',
          enum: ['przygotowanie', 'wyslane', 'uzupelnienie', 'nakaz', 'splacone'],
          description: 'Opcjonalnie status sprawy.',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'podatki',
    description:
      'Które deklaracje podatkowe są w module Podatki (DN-1 nieruchomości, CIT-8, PIT, ZUS) — dla kogo, za jaki rok, kto je ostatnio zmieniał. Bez kwot i danych pracowników. Tylko odczyt. Użyj przy pytaniach „czy jest już deklaracja…”.',
    input_schema: {
      type: 'object',
      properties: {
        rodzaj: { type: 'string', enum: ['nieruchomosci', 'cit', 'pit', 'zus'], description: 'Opcjonalnie jeden rodzaj.' },
        fraza: { type: 'string', description: 'Opcjonalnie fragment nazwy wspólnoty albo NIP.' },
        rok: { type: 'number', description: 'Opcjonalnie rok.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'mailing_historia',
    description:
      'Historia wysłanych maili z modułu Mailing (kiedy, szablon, wspólnota, adresat, temat, wynik, komunikat błędu). Tylko odczyt. Użyj przy pytaniach „czy poszedł mail do…”, „czemu mail się nie wysłał”.',
    input_schema: {
      type: 'object',
      properties: {
        fraza: { type: 'string', description: 'Opcjonalnie fragment szablonu, wspólnoty, adresata albo tematu.' },
        dni: { type: 'number', description: 'Z ilu ostatnich dni; domyślnie 30.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'odczyty_i_podpisy',
    description:
      'Historia modułu Odczyty (konwersje odczytów liczników) i modułu Podpis (podpisywanie PDF kartą). Tylko odczyt. Użyj, gdy pytanie dotyczy tego, co ostatnio odczytano albo podpisano, albo dlaczego się nie udało.',
    input_schema: {
      type: 'object',
      properties: {
        modul: { type: 'string', enum: ['odczyty', 'podpis'], description: 'Który moduł.' },
        dni: { type: 'number', description: 'Z ilu ostatnich dni; domyślnie 30.' },
      },
      required: ['modul'],
      additionalProperties: false,
    },
  },
  {
    name: 'slowniki',
    description:
      'Słowniki z Ustawień: typy kont (symbol konta bankowego i prefiks lokali), jednostki ZGN z adresami e-mail, typy spotkań z terminem na dokumenty, lokalizacje spotkań. Tylko odczyt. Użyj przy pytaniach „jakie mamy typy kont”, „jaki mail ma ZGN …”.',
    input_schema: {
      type: 'object',
      properties: {
        slownik: { type: 'string', enum: ['typy_kont', 'zgn', 'typy_spotkan', 'lokalizacje'], description: 'Który słownik.' },
      },
      required: ['slownik'],
      additionalProperties: false,
    },
  },
];

export const NAZWY_NARZEDZI_MODULOW = NARZEDZIA_MODULOW.map((n) => n.name);

// ---------------------------------------------------------------------------
// Implementations
// ---------------------------------------------------------------------------

function dniDoPrzodu(input: Record<string, unknown>, domyslnie: number): number {
  return Math.min(Math.max(Number(input.dni) || domyslnie, 1), 365);
}

function coNowego(input: Record<string, unknown>, z: ZrodlaModulow): WynikModulu {
  const wersja = z.wersjaAplikacji();
  const fraza = s(input.fraza);
  const sprawdzenie = { narzedzie: 'co_nowego', opis: fraza ? `Co nowego: „${fraza}”` : 'Co nowego w aplikacji' };
  const naglowek = `Zainstalowana wersja aplikacji: ${wersja}.`;
  const opisZmiany = (r: (typeof RELEASES)[number], h: (typeof RELEASES)[number]['highlights'][number]) => {
    const gdzie = (h.where ?? []).map((w) => loc(w, 'pl')).join(' → ');
    return `  - [${h.kind === 'new' ? 'nowe' : h.kind === 'fixed' ? 'poprawka' : 'usprawnienie'}] ${loc(h.title, 'pl')}: ${loc(h.summary, 'pl')}${gdzie ? ` (gdzie: ${gdzie})` : ''} — wersja ${r.version}`;
  };
  if (fraza) {
    const trafienia: string[] = [];
    for (const r of RELEASES) {
      for (const h of r.highlights) {
        const tekst = [loc(h.title, 'pl'), loc(h.summary, 'pl'), ...(h.details ?? []).map((d) => loc(d, 'pl')), ...(h.where ?? []).map((w) => loc(w, 'pl'))];
        if (pasuje(fraza, ...tekst)) trafienia.push(opisZmiany(r, h));
      }
    }
    if (trafienia.length === 0) return { tresc: `${naglowek}\nŻadna zmiana w opisach wydań nie dotyczy „${fraza}”.`, sprawdzenie };
    return { tresc: `${naglowek}\n${trafienia.slice(0, 12).join('\n')}${nadmiar(trafienia.length, 12)}`, sprawdzenie };
  }
  const ile = Math.min(Math.max(Math.round(Number(input.ile) || 1), 1), 5);
  const bloki = RELEASES.slice(0, ile).map((r) => {
    const zmiany = r.highlights.map((h) => opisZmiany(r, h)).join('\n');
    return `Wydanie ${r.version} (${r.date}): ${loc(r.tagline, 'pl')}\n${zmiany}`;
  });
  return { tresc: `${naglowek}\n${bloki.join('\n\n')}`, sprawdzenie };
}

async function limitAsystenta(z: ZrodlaModulow): Promise<WynikModulu> {
  const l = await z.limitAsystenta();
  const zostalo = Math.max(l.limitUsd - l.wydanoUsd, 0);
  return {
    tresc: [
      `Miesiąc ${l.miesiac}: wydano ${l.wydanoUsd.toFixed(2)} USD z firmowego limitu ${l.limitUsd.toFixed(2)} USD (zostało ${zostalo.toFixed(2)} USD).`,
      'Limit jest wspólny dla całego biura i odnawia się z początkiem miesiąca.',
      l.wyczerpany ? 'Limit jest wyczerpany — Pan Funky nie odpowiada do początku miesiąca albo do podniesienia limitu w Administracji.' : null,
    ]
      .filter(Boolean)
      .join('\n'),
    sprawdzenie: { narzedzie: 'limit_asystenta', opis: 'Koszt Pana Funky w tym miesiącu' },
  };
}

const TERMIN: Record<string, string> = { potwierdzony: 'termin potwierdzony', wstepny: 'termin wstępny' };
const MATERIALY: Record<string, string> = {
  brak: 'bez materiałów',
  potrzebne: 'materiały potrzebne',
  do_przygotowania: 'materiały do przygotowania',
  przygotowane: 'materiały przygotowane',
  wyslane: 'materiały wysłane',
};

async function spotkania(input: Record<string, unknown>, z: ZrodlaModulow): Promise<WynikModulu> {
  const fraza = s(input.fraza);
  const od = /^\d{4}-\d{2}-\d{2}$/.test(s(input.od)) ? s(input.od) : dzienLokalny(new Date().toISOString());
  const dni = dniDoPrzodu(input, 60);
  const doDnia = new Date(Date.parse(`${od}T00:00:00`) + dni * 86_400_000);
  const sprawdzenie = { narzedzie: 'spotkania', opis: `Kalendarz: od ${od}, ${dni} dni${fraza ? `, „${fraza}”` : ''}` };
  const [lista, typy] = await Promise.all([z.spotkania(), z.typySpotkan()]);
  const typNazwa = (id: number | null) => (id != null ? typy.find((t) => t.id === id)?.nazwa : undefined) ?? 'bez typu';
  const wybrane = lista
    .filter((m) => dzienLokalny(m.startsAt) >= od && Date.parse(m.startsAt) <= doDnia.getTime())
    .filter((m) => !fraza || pasuje(fraza, m.nazwa, m.adresNazwa, m.lokalizacjaNazwa, typNazwa(m.typId), m.zgnNazwa, m.uczestnicy.map((u) => u.email).join(' ')))
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  if (wybrane.length === 0) return { tresc: `Brak spotkań w Kalendarzu w tym okresie${fraza ? ` dla „${fraza}”` : ''}.`, sprawdzenie };
  const wiersze = wybrane.slice(0, WIERSZE).map((m) => {
    const czesci = [
      `- ${dzienIGodzinaLokalna(m.startsAt)}`,
      m.nazwa,
      typNazwa(m.typId),
      m.adresNazwa || null,
      m.lokalizacjaNazwa ? `miejsce: ${m.lokalizacjaNazwa}` : null,
      m.zgnNazwa ? `ZGN: ${m.zgnNazwa}` : null,
      TERMIN[m.terminStatus] ?? m.terminStatus,
      m.terminZmienionyAt && !m.terminZmianaOdczytanaAt ? `termin przesunięty z ${dzienIGodzinaLokalna(m.terminZmienionyZ ?? m.terminZmienionyAt)} (nieodczytane)` : null,
      MATERIALY[m.materialyStatus] ?? m.materialyStatus,
      m.terminWysylki ? `materiały do ${m.terminWysylki}` : null,
      m.uczestnicy.length ? `uczestnicy: ${m.uczestnicy.map((u) => u.email).join(', ')}` : null,
    ];
    return czesci.filter(Boolean).join(' | ');
  });
  return { tresc: wiersze.join('\n') + nadmiar(wybrane.length, WIERSZE), sprawdzenie };
}

const STATUS_WERSJI: Record<string, string> = { w_przygotowaniu: 'w przygotowaniu', przygotowane: 'przygotowane' };

async function zebrania(input: Record<string, unknown>, z: ZrodlaModulow): Promise<WynikModulu> {
  const fraza = s(input.fraza);
  const sprawdzenie = { narzedzie: 'zebrania', opis: `Zebrania${fraza ? `: „${fraza}”` : ''}` };
  const lista = (await z.zebrania())
    .filter((b) => !fraza || pasuje(fraza, b.nazwa, b.adresNazwa, b.lokalizacjaNazwa))
    .sort((a, b) => (b.startsAt ?? b.createdAt).localeCompare(a.startsAt ?? a.createdAt));
  if (lista.length === 0) return { tresc: `Brak zebrań${fraza ? ` pasujących do „${fraza}”` : ''}.`, sprawdzenie };
  const wiersze = lista.slice(0, WIERSZE).map((b) => {
    const w = b.wersje[b.wersje.length - 1];
    const czesci = [
      `- ${b.nazwa}`,
      b.adresNazwa || null,
      b.startsAt ? `termin: ${dzienIGodzinaLokalna(b.startsAt)}` : 'bez terminu',
      b.lokalizacjaNazwa ? `miejsce: ${b.lokalizacjaNazwa}` : null,
      b.spotkanieId != null ? 'powiązane ze spotkaniem w Kalendarzu' : 'samodzielne (bez Kalendarza)',
      w
        ? `wersja ${w.major}.${w.minor}${w.nazwa ? ` „${w.nazwa}”` : ''}: ${STATUS_WERSJI[w.status] ?? w.status}, materiałów: ${w.materialy.length}${w.sprawozdanie ? ', ze sprawozdaniem' : ''}${w.plan ? ', z planem gospodarczym' : ''}`
        : null,
      `wersji łącznie: ${b.wersje.length}`,
    ];
    return czesci.filter(Boolean).join(' | ');
  });
  return { tresc: wiersze.join('\n') + nadmiar(lista.length, WIERSZE), sprawdzenie };
}

async function sprawozdaniaIPlany(input: Record<string, unknown>, z: ZrodlaModulow): Promise<WynikModulu> {
  const fraza = s(input.fraza);
  const rok = Number(input.rok) || null;
  const sprawdzenie = { narzedzie: 'sprawozdania_i_plany', opis: `Sprawozdania i plany${fraza ? `: „${fraza}”` : ''}${rok ? `, ${rok}` : ''}` };
  const [sprawozdania, plany] = await Promise.all([z.sprawozdania(), z.plany()]);
  const spr = sprawozdania.filter((x) => (!fraza || pasuje(fraza, x.nazwa)) && (!rok || x.okresOd.startsWith(String(rok)) || x.okresDo.startsWith(String(rok))));
  const pl = plany.filter((x) => (!fraza || pasuje(fraza, x.nazwa)) && (!rok || x.rok === rok));
  const sekcje: string[] = [];
  sekcje.push(
    spr.length
      ? `Sprawozdania (${spr.length}):\n${spr
          .slice(0, WIERSZE)
          .map((x) => `- ${x.nazwa}${x.nrWsp != null ? ` (nr ${x.nrWsp})` : ''} | okres ${x.okresOd} – ${x.okresDo} | zaimportowano ${dzienLokalny(x.importedAt)} przez ${x.importedBy}`)
          .join('\n')}${nadmiar(spr.length, WIERSZE)}`
      : 'Sprawozdania: brak pasujących w bibliotece.',
  );
  sekcje.push(
    pl.length
      ? `Plany gospodarcze (${pl.length}):\n${pl
          .slice(0, WIERSZE)
          .map((x) => `- ${x.nazwa} (nr ${x.nrWsp}) | plan na ${x.rok} | utworzył ${x.createdBy}, ${dzienLokalny(x.createdAt)}`)
          .join('\n')}${nadmiar(pl.length, WIERSZE)}`
      : 'Plany gospodarcze: brak pasujących.',
  );
  return { tresc: sekcje.join('\n'), sprawdzenie };
}

const STATUS_POZWU: Record<string, string> = {
  przygotowanie: 'w przygotowaniu',
  wyslane: 'wysłany',
  uzupelnienie: 'do uzupełnienia',
  nakaz: 'nakaz zapłaty',
  splacone: 'spłacony',
};
const TRYB_POZWU: Record<string, string> = { epu: 'EPU', nakazowe: 'nakazowe', upominawcze: 'upominawcze' };

async function pozwy(input: Record<string, unknown>, z: ZrodlaModulow): Promise<WynikModulu> {
  const fraza = s(input.fraza);
  const status = s(input.status);
  const sprawdzenie = { narzedzie: 'pozwy', opis: `Pozwy${fraza ? `: „${fraza}”` : ''}${status ? `, status ${status}` : ''}` };
  const lista = (await z.pozwy())
    .filter((p) => !status || p.status === status)
    .filter((p) => !fraza || pasuje(fraza, p.adresNazwa, p.dluznik.imieNazwisko, p.dluznik.lokal, p.sadSygnatura))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  if (lista.length === 0) return { tresc: 'Brak pozwów pasujących do zapytania.', sprawdzenie };
  const kwota = (n: number | null) => (n == null ? 'brak' : `${n.toFixed(2)} zł`);
  const wiersze = lista.slice(0, WIERSZE).map((p) =>
    [
      `- ${p.adresNazwa}, lokal ${p.dluznik.lokal || '?'}, ${p.dluznik.imieNazwisko || 'bez nazwiska'}`,
      `status: ${STATUS_POZWU[p.status] ?? p.status}`,
      p.tryb ? `tryb: ${TRYB_POZWU[p.tryb] ?? p.tryb}` : null,
      p.sadSygnatura ? `sygnatura: ${p.sadSygnatura}` : null,
      p.obliczono ? `należność główna: ${kwota(p.naleznoscGlowna)}, odsetki: ${kwota(p.odsetki)}${p.odsetkiNaDzien ? ` na dzień ${p.odsetkiNaDzien}` : ''}` : 'jeszcze nie wyliczono zadłużenia',
      p.wezwanieData ? `wezwanie do zapłaty: ${p.wezwanieData}` : null,
      `zmieniał: ${p.updatedBy}, ${dzienLokalny(p.updatedAt)}`,
    ]
      .filter(Boolean)
      .join(' | '),
  );
  return { tresc: wiersze.join('\n') + nadmiar(lista.length, WIERSZE), sprawdzenie };
}

async function podatki(input: Record<string, unknown>, z: ZrodlaModulow): Promise<WynikModulu> {
  const rodzaj = s(input.rodzaj);
  const fraza = s(input.fraza);
  const rok = Number(input.rok) || null;
  const sprawdzenie = { narzedzie: 'podatki', opis: `Podatki${rodzaj ? `: ${rodzaj}` : ''}${fraza ? `, „${fraza}”` : ''}${rok ? `, ${rok}` : ''}` };
  const d = await z.podatki();
  const kto = (x: { updatedAt: string; updatedBy: string }) => `ostatnio zmieniał ${x.updatedBy}, ${dzienLokalny(x.updatedAt)}`;
  const bloki: string[] = [];
  const dodaj = (klucz: string, tytul: string, wiersze: string[]) => {
    if (rodzaj && rodzaj !== klucz) return;
    bloki.push(wiersze.length ? `${tytul} (${wiersze.length}):\n${wiersze.slice(0, WIERSZE).join('\n')}${nadmiar(wiersze.length, WIERSZE)}` : `${tytul}: brak pasujących.`);
  };
  dodaj(
    'nieruchomosci',
    'DN-1 (podatek od nieruchomości)',
    d.nieruchomosci.filter((x) => (!rok || x.rok === rok) && (!fraza || pasuje(fraza, x.nip))).map((x) => `- NIP ${x.nip}, rok ${x.rok} | ${kto(x)}`),
  );
  dodaj(
    'cit',
    'CIT-8',
    d.cit.filter((x) => (!rok || x.rok === rok) && (!fraza || pasuje(fraza, x.adresNazwa))).map((x) => `- ${x.adresNazwa}, rok ${x.rok} | ${kto(x)}`),
  );
  dodaj(
    'pit',
    'PIT (PIT-11 / PIT-4R)',
    d.pit.filter((x) => (!rok || x.rok === rok) && (!fraza || pasuje(fraza, x.nip))).map((x) => `- płatnik NIP ${x.nip}, rok ${x.rok} | ${kto(x)}`),
  );
  dodaj(
    'zus',
    'ZUS (płatnicy)',
    d.zus.filter((x) => !fraza || pasuje(fraza, x.nip)).map((x) => `- płatnik NIP ${x.nip} | ${kto(x)}`),
  );
  return { tresc: `${bloki.join('\n')}\n(Kwot i danych osób to narzędzie nie pokazuje — to dane wrażliwe; użytkownik widzi je w module Podatki.)`, sprawdzenie };
}

async function mailingHistoria(input: Record<string, unknown>, z: ZrodlaModulow): Promise<WynikModulu> {
  const fraza = s(input.fraza);
  const dni = dniDoPrzodu(input, 30);
  const sprawdzenie = { narzedzie: 'mailing_historia', opis: `Mailing: ${dni} dni${fraza ? `, „${fraza}”` : ''}` };
  const od = Date.now() - dni * 86_400_000;
  const lista = (await z.mailingHistoria())
    .filter((m) => Date.parse(m.sentAt) >= od)
    .filter((m) => !fraza || pasuje(fraza, m.templateName, m.adresNazwa, m.jednostkaNazwa, m.jednostkaEmail, m.subject))
    .sort((a, b) => b.sentAt.localeCompare(a.sentAt));
  if (lista.length === 0) return { tresc: 'Brak wysyłek w tym okresie.', sprawdzenie };
  const wiersze = lista.slice(0, 20).map((m) =>
    [
      `- ${dzienIGodzinaLokalna(m.sentAt)}`,
      m.templateName,
      m.adresNazwa || 'bez wspólnoty',
      `do: ${m.jednostkaNazwa || m.jednostkaEmail}`,
      `temat: ${m.subject}`,
      m.status === 'success' ? 'WYSŁANO' : `BŁĄD: ${m.errorMessage ?? 'bez opisu'}`,
    ].join(' | '),
  );
  return { tresc: wiersze.join('\n') + nadmiar(lista.length, 20), sprawdzenie };
}

async function odczytyIPodpisy(input: Record<string, unknown>, z: ZrodlaModulow): Promise<WynikModulu> {
  const modul = s(input.modul) === 'podpis' ? 'podpis' : 'odczyty';
  const dni = dniDoPrzodu(input, 30);
  const sprawdzenie = { narzedzie: 'odczyty_i_podpisy', opis: `${modul === 'podpis' ? 'Podpis' : 'Odczyty'}: ${dni} dni` };
  const od = Date.now() - dni * 86_400_000;
  if (modul === 'odczyty') {
    const lista = (await z.odczytyHistoria()).filter((h) => Date.parse(h.convertedAt) >= od).sort((a, b) => b.convertedAt.localeCompare(a.convertedAt));
    if (lista.length === 0) return { tresc: 'Brak konwersji odczytów w tym okresie.', sprawdzenie };
    const wiersze = lista.slice(0, 20).map((h) =>
      [`- ${dzienIGodzinaLokalna(h.convertedAt)}`, h.supplier, h.status === 'success' ? `OK, odczytów: ${h.readingCount}${h.skippedCount ? `, pominiętych: ${h.skippedCount}` : ''}` : `BŁĄD: ${h.errorMessage ?? 'bez opisu'}`].join(' | '),
    );
    return { tresc: wiersze.join('\n') + nadmiar(lista.length, 20), sprawdzenie };
  }
  const lista = (await z.podpisHistoria()).filter((h) => Date.parse(h.signedAt) >= od).sort((a, b) => b.signedAt.localeCompare(a.signedAt));
  if (lista.length === 0) return { tresc: 'Brak podpisywania w tym okresie.', sprawdzenie };
  const wiersze = lista.slice(0, 20).map((h) =>
    [`- ${dzienIGodzinaLokalna(h.signedAt)}`, `podpisał: ${h.signedBy}`, `podpisanych plików: ${h.podpisanych} z ${h.pliki.length}`, h.przerwano ? `PRZERWANO: ${h.przerwano}` : 'bez przerwania'].join(' | '),
  );
  return { tresc: wiersze.join('\n') + nadmiar(lista.length, 20), sprawdzenie };
}

async function slowniki(input: Record<string, unknown>, z: ZrodlaModulow): Promise<WynikModulu> {
  const slownik = s(input.slownik);
  const sprawdzenie = { narzedzie: 'slowniki', opis: `Słownik: ${slownik}` };
  switch (slownik) {
    case 'typy_kont': {
      const lista = await z.typyKont();
      if (!lista.length) return { tresc: 'Brak typów kont — aplikacja używa symboli domyślnych.', sprawdzenie };
      return {
        tresc: lista.map((t) => `- ${t.name}${t.isDefault ? ' (domyślny)' : ''} | symbol konta bankowego: ${t.bankAccountSymbol} | prefiks lokali: ${t.apartmentPrefix}`).join('\n'),
        sprawdzenie,
      };
    }
    case 'zgn': {
      const lista = await z.zgn();
      if (!lista.length) return { tresc: 'Brak jednostek ZGN.', sprawdzenie };
      return { tresc: lista.map((j) => `- ${j.nazwa} | e-mail: ${j.email || 'brak'}`).join('\n'), sprawdzenie };
    }
    case 'typy_spotkan': {
      const lista = await z.typySpotkan();
      if (!lista.length) return { tresc: 'Brak typów spotkań.', sprawdzenie };
      return {
        tresc: lista
          .map((t) => `- ${t.nazwa} | ${t.dniNaDokumenty != null ? `dokumenty na ${t.dniNaDokumenty} dni przed spotkaniem` : 'bez terminu na dokumenty'}${t.opis ? ` | ${t.opis}` : ''}`)
          .join('\n'),
        sprawdzenie,
      };
    }
    case 'lokalizacje': {
      const lista = await z.lokalizacjeSpotkan();
      if (!lista.length) return { tresc: 'Brak lokalizacji spotkań.', sprawdzenie };
      return { tresc: lista.map((l) => `- ${l.nazwa}${l.adres ? ` | ${l.adres}` : ''}${l.opis ? ` | ${l.opis}` : ''}`).join('\n'), sprawdzenie };
    }
    default:
      return { tresc: 'Podaj słownik: typy_kont, zgn, typy_spotkan albo lokalizacje.', sprawdzenie: null };
  }
}

/** Runs one of these tools; null when the name is not one of them. */
export async function wykonajNarzedzieModulu(nazwa: string, input: Record<string, unknown>, z: ZrodlaModulow): Promise<WynikModulu | null> {
  switch (nazwa) {
    case 'co_nowego':
      return coNowego(input, z);
    case 'limit_asystenta':
      return limitAsystenta(z);
    case 'spotkania':
      return spotkania(input, z);
    case 'zebrania':
      return zebrania(input, z);
    case 'sprawozdania_i_plany':
      return sprawozdaniaIPlany(input, z);
    case 'pozwy':
      return pozwy(input, z);
    case 'podatki':
      return podatki(input, z);
    case 'mailing_historia':
      return mailingHistoria(input, z);
    case 'odczyty_i_podpisy':
      return odczytyIPodpisy(input, z);
    case 'slowniki':
      return slowniki(input, z);
    default:
      return null;
  }
}
