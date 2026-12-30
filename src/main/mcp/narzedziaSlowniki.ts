/**
 * The dictionaries booking depends on: communities, contractors with their
 * alternative names, and the apartment rules. A rule goes through the same checks
 * as in the app's form, in the same order.
 */
import crypto from 'crypto';
import { IPC_CHANNELS, KONTRAHENT_TYPY } from '../../shared/types';
import type { Adres, ApartmentMapping, ApartmentMappingTarget, Kontrahent, KontrahentTyp, TransactionForReview } from '../../shared/types';
import { isAccountSymbol, isLetteredApartment } from '../../shared/apartment-account';
import {
  buildApartmentMapping,
  canBeCertain,
  conflictingRule,
  formatApartmentMappingLine,
  isRuleCertain,
  losesRuleTrust,
  mappingPhrases,
  mappingTargets,
  normalizeRecognizedApartment,
  phraseOccursIn,
  ruleTrustStats,
} from '../../shared/apartment-mapping';
import { bookedElsewhere, type PastBooking } from '../../shared/payer-history';
import { refusedPayer } from '../../shared/rule-phrase';
import { ruleWarnings, type RuleContext, type RuleWarning } from '../../shared/rule-quality';
import { norm, pasuje } from '../asystent/narzedziaWspolne';
import { P, aktywniKontrahenci, narzedzie, ostrzez, wspolnota, type Kontekst, type Narzedzie } from './narzedzia';
import { Odmowa, cel, nrWiersza, przyjmijZapisanaRegule, wiersz, zdecyduj, type Recenzja } from './recenzja';
import { akceptacja, wolnaRecenzja } from './narzedziaKsiegowe';

const MAX = 60;

const strona = <T,>(xs: T[], linia: (x: T) => string, co: string): string =>
  xs.length === 0
    ? `Nie znaleziono: ${co}.`
    : [...xs.slice(0, MAX).map(linia), ...(xs.length > MAX ? [`…i jeszcze ${xs.length - MAX} — zawęź frazę.`] : [])].join('\n');

// ---------------------------------------------------------------------------
// Contractors
// ---------------------------------------------------------------------------

const liniaKontrahenta = (x: Kontrahent) =>
  [
    `- id ${x.id}: ${x.nazwa} → ${x.kontoKontrahenta || 'BRAK KONTA'}`,
    x.typy?.length ? x.typy.join(', ') : 'Kontrahent',
    x.nip ? `NIP ${x.nip}` : null,
    x.alternativeNames?.length ? `inne nazwy: ${x.alternativeNames.join('; ')}` : null,
    x.nieaktywny ? 'NIEAKTYWNY' : null,
  ].filter(Boolean).join(' | ');

const wszyscy = (k: Kontekst) => k.wywolaj<Kontrahent[]>(IPC_CHANNELS.GET_KONTRAHENCI);

async function kontrahent(k: Kontekst, id: number): Promise<Kontrahent> {
  const x = (await wszyscy(k)).find((y) => y.id === id);
  if (!x) throw new Odmowa(`Nie ma kontrahenta o id ${id}. Znajdź go narzędziem kontrahenci_lista.`);
  return x;
}

function sprawdzKonto(konto: string): string {
  const k = konto.trim();
  if (!isAccountSymbol(k)) throw new Odmowa(`„${konto}” nie jest poprawnym symbolem konta.`);
  return k;
}

function bezPowtorki(lista: Kontrahent[], nazwa: string, pomin?: number): void {
  const n = nazwa.trim().toLowerCase();
  const juz = lista.find(
    (x) => x.id !== pomin && (x.nazwa.trim().toLowerCase() === n || x.alternativeNames?.some((a) => a.trim().toLowerCase() === n)),
  );
  if (juz) throw new Odmowa(`„${nazwa.trim()}” to już kontrahent „${juz.nazwa}” (id ${juz.id}, ${juz.kontoKontrahenta})${juz.nieaktywny ? ', nieaktywny' : ''}.`);
}

const TYPY = {
  type: 'array',
  minItems: 1,
  items: { type: 'string', enum: [...KONTRAHENT_TYPY] },
  description: 'Typ decyduje o kierunku księgowania: „Kontrahent” i „Pozostałe koszty” to wydatki, „Pozostałe przychody” to wpłaty.',
};

const narzedziaKontrahentow: Narzedzie[] = [
  narzedzie({
    nazwa: 'kontrahenci_lista',
    tytul: 'Kontrahenci',
    opis: 'Szuka kontrahentów po nazwie, innej nazwie, NIP albo koncie; podaje kontrahent_id do decyzji i zmian.',
    pola: { fraza: P.opcTekst('Fragment nazwy, NIP albo konta.'), nieaktywni: P.tak('Pokaż też nieaktywnych.') },
    wykonaj: async (a, k) => {
      const lista = (await wszyscy(k)).filter(
        (x) => (a.nieaktywni || !x.nieaktywny) && (!a.fraza || pasuje(a.fraza, x.nazwa, x.kontoKontrahenta, x.nip, ...(x.alternativeNames ?? []))),
      );
      return strona(lista, liniaKontrahenta, 'kontrahentów');
    },
  }),
  narzedzie({
    nazwa: 'kontrahent_dodaj',
    tytul: 'Dodaj kontrahenta',
    opis: 'Dodaje kontrahenta do wspólnej kartoteki. Konto podaje użytkownik — nie wymyślaj go. Gdy kontrahent jest w DOM, zwykle lepszy jest „Import z DOM” w aplikacji.',
    zapis: true,
    pola: {
      nazwa: P.tekst('Nazwa.'),
      konto: P.tekst('Symbol konta, podany przez użytkownika.'),
      nip: P.opcTekst('NIP.'),
      inne_nazwy: { type: 'array', items: { type: 'string', minLength: 1 }, description: 'Inne nazwy z wyciągów.' },
      typy: TYPY,
    },
    wymagane: ['nazwa', 'konto'],
    wykonaj: async (a, k) => {
      const konto = sprawdzKonto(a.konto);
      const lista = await wszyscy(k);
      const inne = [...new Set<string>((a.inne_nazwy ?? []).map((x: string) => x.trim()).filter(Boolean))];
      for (const n of [a.nazwa, ...inne]) bezPowtorki(lista, n);
      const x = await k.wywolaj<Kontrahent>(IPC_CHANNELS.ADD_KONTRAHENT, [a.nazwa.trim(), konto, a.nip?.trim() || undefined, inne, a.typy ?? ['Kontrahent']]);
      return `Dodano kontrahenta:\n${liniaKontrahenta(x)}`;
    },
  }),
  narzedzie({
    nazwa: 'kontrahent_zmien',
    tytul: 'Zmień kontrahenta',
    opis: 'Zmienia podane pola kontrahenta, resztę zostawia. inne_nazwy zastępuje całą listę; żeby tylko dopisać nazwę, użyj kontrahent_dodaj_nazwe.',
    zapis: true,
    pola: {
      kontrahent_id: P.liczba('id z kontrahenci_lista.'),
      nazwa: P.tekst('Nowa nazwa.'),
      konto: P.tekst('Nowy symbol konta.'),
      nip: P.opcTekst('Nowy NIP; pusty usuwa.'),
      inne_nazwy: { type: 'array', items: { type: 'string', minLength: 1 }, description: 'Cała nowa lista innych nazw.' },
      typy: TYPY,
      mimo_ostrzezen: P.mimo,
    },
    wymagane: ['kontrahent_id'],
    wykonaj: async (a, k) => {
      const lista = await wszyscy(k);
      const x = await kontrahent(k, a.kontrahent_id);
      const nazwa = a.nazwa?.trim() ?? x.nazwa;
      const konto = a.konto !== undefined && a.konto.trim() !== x.kontoKontrahenta ? sprawdzKonto(a.konto) : x.kontoKontrahenta;
      const inne: string[] = a.inne_nazwy ? [...new Set<string>(a.inne_nazwy.map((n: string) => n.trim()).filter(Boolean))] : x.alternativeNames ?? [];
      const typy: KontrahentTyp[] = a.typy ?? x.typy;
      if (a.nazwa !== undefined) bezPowtorki(lista, nazwa, x.id);
      for (const n of a.inne_nazwy ? inne : []) bezPowtorki(lista, n, x.id);
      const zmiany = [
        nazwa !== x.nazwa ? `nazwa: „${x.nazwa}” → „${nazwa}”` : null,
        konto !== x.kontoKontrahenta ? `konto: ${x.kontoKontrahenta || 'brak'} → ${konto}` : null,
        a.nip !== undefined && a.nip.trim() !== (x.nip ?? '') ? `NIP: ${x.nip || 'brak'} → ${a.nip.trim() || 'brak'}` : null,
        a.inne_nazwy && inne.join('|') !== (x.alternativeNames ?? []).join('|') ? `inne nazwy: ${(x.alternativeNames ?? []).join('; ') || 'brak'} → ${inne.join('; ') || 'brak'}` : null,
        a.typy && [...typy].sort().join() !== [...(x.typy ?? [])].sort().join() ? `typy: ${x.typy?.join(', ') || 'Kontrahent'} → ${typy.join(', ')}` : null,
      ].filter((z): z is string => !!z);
      if (!zmiany.length) return 'Nic się nie zmienia.';
      // The account and the type decide where everyone's next statements are booked.
      const wazne = zmiany.filter((z) => z.startsWith('konto') || z.startsWith('typy'));
      ostrzez(k, `kontrahent ${x.id}`, wazne.map((z) => `${x.nazwa}, ${z} — od tej pory tak będą księgowane wszystkie wspólnoty`), a.mimo_ostrzezen);
      await k.wywolaj(IPC_CHANNELS.UPDATE_KONTRAHENT, [x.id, nazwa, konto, a.nip === undefined ? undefined : a.nip.trim(), inne, typy]);
      return `Zmieniono kontrahenta „${nazwa}”: ${zmiany.join('; ')}.`;
    },
  }),
  narzedzie({
    nazwa: 'kontrahent_dodaj_nazwe',
    tytul: 'Dopisz inną nazwę kontrahenta',
    opis: 'Dopisuje kontrahentowi inną nazwę, pod którą występuje na wyciągach, żeby następnym razem aplikacja sama go rozpoznała. Z numerem wiersza akceptacji: od razu przypisuje też ten wiersz do kontrahenta.',
    zapis: true,
    pola: {
      kontrahent_id: P.liczba('id z kontrahenci_lista.'),
      nazwa: { type: 'string', minLength: 3, description: 'Nazwa dokładnie tak, jak stoi w przelewie.' },
      konwersja: P.opcTekst('Konwersja w akceptacji, z której pochodzi wiersz.'),
      nr: P.liczba('Numer wiersza w tej akceptacji.'),
      mimo_ostrzezen: P.mimo,
    },
    wymagane: ['kontrahent_id', 'nazwa'],
    wykonaj: async (a, k) => {
      const nazwa = a.nazwa.trim();
      const lista = await aktywniKontrahenci(k);
      const x = lista.find((y) => y.id === a.kontrahent_id);
      if (!x) throw new Odmowa(`Nie ma aktywnego kontrahenta o id ${a.kontrahent_id}.`);
      bezPowtorki(await wszyscy(k), nazwa);
      if ((a.konwersja === undefined) !== (a.nr === undefined)) throw new Odmowa('Podaj razem konwersja i nr albo żadne z nich.');
      let r: Recenzja | null = null;
      if (a.konwersja !== undefined) {
        r = (await akceptacja(k, a.konwersja)).r;
        const trn = wiersz(r, a.nr);
        if (!norm(`${trn.original.counterparty} ${trn.original.description}`).includes(norm(nazwa))) {
          throw new Odmowa(`W wierszu ${a.nr} nie ma tekstu „${nazwa}”, więc ta nazwa by go nie rozpoznała.`);
        }
        // The decision first: it checks the direction and that the row was shown.
        zdecyduj(r, [{ nr: a.nr, decyzja: 'kontrahent', kontrahent_id: x.id }], lista, a.mimo_ostrzezen === true);
      }
      await k.wywolaj(IPC_CHANNELS.UPDATE_KONTRAHENT, [x.id, x.nazwa, x.kontoKontrahenta, x.nip, [...(x.alternativeNames ?? []), nazwa], x.typy]);
      return `Dopisano „${nazwa}” do kontrahenta „${x.nazwa}” (${x.kontoKontrahenta}).${r ? ` Wiersz ${a.nr} zaksięguje się na niego.` : ''}`;
    },
  }),
  narzedzie({
    nazwa: 'kontrahent_aktywny',
    tytul: 'Włącz albo wyłącz kontrahenta',
    opis: 'Oznacza kontrahenta jako nieaktywnego (nie bierze udziału w księgowaniu) albo znów aktywnego.',
    zapis: true,
    pola: { kontrahent_id: P.liczba('id z kontrahenci_lista (z nieaktywni: true).'), aktywny: P.tak('true: aktywny; false: nieaktywny.') },
    wymagane: ['kontrahent_id', 'aktywny'],
    wykonaj: async (a, k) => {
      const x = await kontrahent(k, a.kontrahent_id);
      await k.wywolaj(IPC_CHANNELS.SET_KONTRAHENT_NIEAKTYWNY, [x.id, !a.aktywny]);
      return `${x.nazwa}: ${a.aktywny ? 'aktywny' : 'nieaktywny, nie będzie dopasowywany'}.`;
    },
  }),
];

// ---------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------

/** The app's wording (ruleWarn… in translations.ts), without what refers to its buttons. */
function tekstOstrzezenia(w: RuleWarning): string {
  const na = (m: ApartmentMapping) => mappingTargets(m).map((t) => t.apartmentNumber).join(', ');
  switch (w.kind) {
    case 'short-phrase':
      return `fraza „${w.phrase}” jest bardzo krótka — może trafić też w przelewy innych osób`;
    case 'overlap':
      return `fraza „${w.phrase}” i „${w.otherPhrase}” innej reguły zawierają się w sobie, a tamta księguje na lokal ${na(w.other)}; która zadziała, zależy od kolejności`;
    case 'near-duplicate':
      return w.sameTargets
        ? `fraza „${w.phrase}” różni się jednym znakiem od „${w.otherPhrase}” z reguły na te same lokale — lepiej dopisać ją do tamtej (regula_id ${w.other.id})`
        : `fraza „${w.phrase}” różni się jednym znakiem od „${w.otherPhrase}” z reguły na lokal ${na(w.other)} — to pewnie ten sam płatnik`;
    case 'dated':
      return `fraza „${w.phrase}” zawiera datę, więc zadziała tylko raz${w.cleaned ? `; bez daty: „${w.cleaned}”` : ''}`;
    case 'month':
      return `fraza „${w.phrase}” zawiera nazwę miesiąca, więc w innych miesiącach nie zadziała`;
    case 'no-payer':
      return `fraza „${w.phrase}” mówi o lokalu, a nie o tym, kto płaci — lepsze jest imię i nazwisko płatnika`;
    case 'catches-others':
      return `fraza „${w.phrase}” złapie też inne wpłaty z tego wyciągu: ${w.others.map((o) => `${o.payer} (lokal ${o.apartment})`).join(', ')}`;
    case 'pays-for-many':
      return `„${w.name}” zwykle płaci za wiele lokali, a reguła „${w.phrase}” zaksięguje każdą taką wpłatę na wskazany lokal`;
    case 'booked-elsewhere':
      return `wpłaty z frazą „${w.phrase}” były już księgowane na inny lokal: ${w.apartments.map((x) => `lokal ${x.apartment} (${x.account}) ${x.count}×, ostatnio ${x.lastMonth}`).join(', ')}`;
    case 'account-width':
      return `konto ${w.account} ma ${w.width} znaków po prefiksie, a konta tej wspólnoty mają ${w.expected.join(' albo ')}`;
    case 'fixed-account':
      return w.derivable
        ? `wpisane jest całe konto ${w.account}, więc trafi na nie i czynsz, i fundusz remontowy; bez konta aplikacja sama ułoży je z numeru lokalu ${w.apartment}, osobno dla 204 i 205`
        : `konto ${w.account} to fundusz remontowy (205), a czynsz tej osoby za lokal ${w.apartment} też na nie trafi`;
  }
}

function odmowaPlatnika(frazy: string[]): void {
  for (const f of frazy) {
    const p = refusedPayer(f);
    if (p) {
      throw new Odmowa(
        p.kind === 'operator'
          ? `${p.name} to pośrednik płatności: płacą przez niego różne osoby. Użyj nazwiska płatnika z tytułu przelewu.`
          : `${p.name} płaci za różne osoby, więc taka reguła księgowałaby cudze wpłaty na jeden lokal. Użyj nazwiska lokatora albo numeru sprawy z tytułu.`,
      );
    }
  }
}

const rozpoznany = (surowy: string | undefined): string | null => {
  if (!surowy?.trim()) return null;
  const n = normalizeRecognizedApartment(surowy);
  if (!n) throw new Odmowa(`„${surowy}” nie jest numerem lokalu.`);
  return n;
};

function celeReguly(lokale: { lokal: string; konto_lokalu?: string | null }[]): ApartmentMappingTarget[] {
  const cele = lokale.map((l) => {
    const apartmentNumber = normalizeRecognizedApartment(l.lokal);
    if (!apartmentNumber) throw new Odmowa(`„${l.lokal}” nie jest numerem lokalu.`);
    const konto = l.konto_lokalu?.trim();
    if (konto && !isAccountSymbol(konto)) throw new Odmowa(`„${konto}” nie jest poprawnym kontem (potrzebny pełny symbol, np. 204-000012).`);
    if (!konto && isLetteredApartment(apartmentNumber)) throw new Odmowa(`Lokal ${apartmentNumber} ma literę, więc reguła musi podać jego pełne konto.`);
    return konto ? { apartmentNumber, kontoLokalu: konto } : { apartmentNumber };
  });
  const powtorka = cele.find((c, i) => cele.findIndex((x) => x.apartmentNumber === c.apartmentNumber) !== i);
  if (powtorka) throw new Odmowa(`Lokal ${powtorka.apartmentNumber} jest na liście dwa razy.`);
  return cele;
}

function odmowaKonfliktu(reguly: ApartmentMapping[], frazy: string[], odczyt: string | null, pomin?: string): void {
  const c = conflictingRule(reguly, { matchText: frazy[0], additionalMatchTexts: frazy.slice(1), recognizedApartment: odczyt ?? undefined }, pomin);
  if (c) throw new Odmowa(`Fraza „${c.phrase}” jest już w regule „${mappingPhrases(c.rule)[0]}” (regula_id ${c.rule.id}) z tym samym rozpoznanym lokalem.`);
}

/** The address as it is now, only its rules replaced. */
async function zapiszReguly(k: Kontekst, adres: Adres, reguly: ApartmentMapping[]): Promise<ApartmentMapping[]> {
  await k.wywolaj(IPC_CHANNELS.UPDATE_ADRES, [adres.id, adres.nazwa, adres.alternativeNames, adres.swrkIdentifiers, adres.bankId, adres.accountNumbers, reguly]);
  return (await wspolnota(k, adres.id)).apartmentMappings ?? [];
}

const regulaPoId = (adres: Adres, id: string): ApartmentMapping => {
  const m = (adres.apartmentMappings ?? []).find((x) => x.id === id);
  if (!m) throw new Odmowa(`Wspólnota „${adres.nazwa}” nie ma reguły o regula_id ${id}. Lista: reguly_lista.`);
  return m;
};

function liniaReguly(m: ApartmentMapping): string {
  const { confirmed, deviated } = ruleTrustStats(m);
  return [
    `- regula_id ${m.id}: ${formatApartmentMappingLine(m)}`,
    isRuleCertain(m) ? 'PEWNA (księguje bez pytania)' : null,
    confirmed ? `potwierdzona w ${confirmed} mies.` : null,
    deviated ? `odrzucona ${deviated}×` : null,
    m.note ? `notatka: ${m.note}` : null,
  ].filter(Boolean).join(' | ');
}

const uwagiReguly = (
  adres: Adres,
  frazy: string[],
  odczyt: string | null,
  cele: ApartmentMappingTarget[],
  pomin: string | undefined,
  kontekst: RuleContext,
) =>
  ruleWarnings(adres.apartmentMappings ?? [], { phrases: frazy, recognizedApartment: odczyt, targets: cele }, pomin, {
    communityName: adres.nazwa,
    ...kontekst,
  }).map(tekstOstrzezenia);

const LOKALE = {
  type: 'array',
  minItems: 1,
  items: {
    type: 'object',
    properties: {
      lokal: P.tekst('Numer lokalu.'),
      konto_lokalu: P.opcTekst('Pełne konto, tylko gdy aplikacja nie ułoży go sama z numeru (np. lokal z literą).'),
    },
    required: ['lokal'],
    additionalProperties: false,
  },
  description: 'Lokale, na które idą wpłaty tego płatnika. Przy kilku aplikacja pyta przy każdej wpłacie, na który.',
};
const FRAZY = {
  type: 'array',
  minItems: 1,
  items: { type: 'string', minLength: 1 },
  description: 'Fragmenty przelewu wskazujące płatnika, zwykle imię i nazwisko. Bez dat, miesięcy i numeru lokalu.',
};

/** What the review screen compares a new rule with: other incomes of the statement, read by the app. */
function innePlatnosci(r: Recenzja, trn: TransactionForReview): RuleContext['payments'] {
  const swoj = trn.extracted.apartmentNumber;
  return r.wiersze
    .filter(
      (t) =>
        t.transactionType === 'income' &&
        t.index !== trn.index &&
        !t.extracted.matchedByManualMapping &&
        !!t.extracted.apartmentNumber &&
        !(t.original.counterparty === trn.original.counterparty && t.extracted.apartmentNumber === swoj),
    )
    .map((t) => ({
      payer: t.original.counterparty,
      apartment: t.extracted.apartmentNumber as string,
      text: `${t.original.counterparty} ${t.original.description}`,
    }));
}

const historiaWplat = async (k: Kontekst, adres: Adres) =>
  (await k.wywolaj<PastBooking[] | null>(IPC_CHANNELS.RULE_PAST_BOOKINGS, [adres.nazwa])) ?? undefined;

const narzedziaRegul: Narzedzie[] = [
  narzedzie({
    nazwa: 'reguly_lista',
    tytul: 'Reguły lokali',
    opis: 'Reguły lokali wspólnoty: która fraza z przelewu na który lokal, które są pewne.',
    pola: { wspolnota_id: P.wspolnota, fraza: P.opcTekst('Fragment frazy, lokalu albo notatki.') },
    wymagane: ['wspolnota_id'],
    wykonaj: async (a, k) => {
      const adres = await wspolnota(k, a.wspolnota_id);
      const lista = (adres.apartmentMappings ?? []).filter((m) => !a.fraza || pasuje(a.fraza, formatApartmentMappingLine(m), m.note));
      return `${adres.nazwa}\n${strona(lista, liniaReguly, 'reguł')}`;
    },
  }),
  narzedzie({
    nazwa: 'wplaty_z_przeszlosci',
    tytul: 'Gdzie księgowano te wpłaty',
    opis: 'Na jakie lokale księgowano wcześniej wpłaty z daną frazą (np. nazwiskiem) w tej wspólnocie. Przydatne przy wątpliwej wpłacie i przed zapisaniem reguły.',
    pola: { wspolnota_id: P.wspolnota, fraza: { type: 'string', minLength: 3, description: 'Fragment nazwy płatnika albo tytułu.' } },
    wymagane: ['wspolnota_id', 'fraza'],
    wykonaj: async (a, k) => {
      const adres = await wspolnota(k, a.wspolnota_id);
      const historia = await historiaWplat(k, adres);
      if (!historia) return 'Nie udało się odczytać wcześniejszych plików tej wspólnoty.';
      const lokale = bookedElsewhere(a.fraza, [], historia);
      return lokale.length
        ? lokale.map((x) => `- lokal ${x.apartment} (${x.account}): ${x.count}×, ostatnio ${x.lastMonth}`).join('\n')
        : `Nie znaleziono wcześniejszych wpłat z „${a.fraza}” zaksięgowanych na lokal.`;
    },
  }),
  narzedzie({
    nazwa: 'regula_zapisz',
    tytul: 'Dodaj albo zmień regułę lokalu',
    opis: 'Dodaje regułę lokalu albo zmienia istniejącą (regula_id; podaj wtedy pełną treść, nie samą zmianę).',
    zapis: true,
    pola: {
      wspolnota_id: P.wspolnota,
      regula_id: P.opcTekst('Tylko przy zmianie.'),
      frazy: FRAZY,
      lokale: LOKALE,
      rozpoznany_lokal: P.opcTekst('Tylko gdy reguła ma działać wyłącznie przy tym numerze lokalu odczytanym z przelewu.'),
      notatka: P.opcTekst('Notatka; przy zmianie bez niej zostaje dotychczasowa.'),
      mimo_ostrzezen: P.mimo,
    },
    wymagane: ['wspolnota_id', 'frazy', 'lokale'],
    wykonaj: async (a, k) => {
      const adres = await wspolnota(k, a.wspolnota_id);
      const reguly = adres.apartmentMappings ?? [];
      const przed = a.regula_id ? regulaPoId(adres, a.regula_id) : null;
      const frazy = (a.frazy as string[]).map((f) => f.trim()).filter(Boolean);
      if (!frazy.length) throw new Odmowa('Podaj frazę.');
      odmowaPlatnika(frazy);
      const odczyt = rozpoznany(a.rozpoznany_lokal);
      odmowaKonfliktu(reguly, frazy, odczyt, przed?.id);
      const cele = celeReguly(a.lokale);
      const nowa = buildApartmentMapping(
        {
          id: przed?.id ?? crypto.randomUUID(),
          phrases: frazy,
          note: a.notatka !== undefined ? a.notatka.trim() || undefined : przed?.note,
          recognizedApartment: odczyt,
          certain: przed?.certain,
          stats: przed?.stats,
        },
        cele,
      );
      if (!nowa) throw new Odmowa('Tej reguły nie da się zapisać — sprawdź frazy i lokale.');
      const uwagi = uwagiReguly(adres, frazy, odczyt, cele, przed?.id, { pastBookings: await historiaWplat(k, adres) });
      if (przed && losesRuleTrust(przed, nowa)) uwagi.push('po tej zmianie reguła straci dotychczasowe potwierdzenia (i oznaczenie „pewna”)');
      if (przed) uwagi.push(`zmieniasz: ${formatApartmentMappingLine(przed)} → ${formatApartmentMappingLine(nowa)}`);
      ostrzez(k, `regula ${adres.id} ${przed?.id ?? 'nowa'} ${formatApartmentMappingLine(nowa)}`, uwagi, a.mimo_ostrzezen);
      // Read again: saving replaces the whole list, and a colleague may have added a rule meanwhile.
      const teraz = await wspolnota(k, adres.id);
      const lista = teraz.apartmentMappings ?? [];
      if (przed && !lista.some((m) => m.id === przed.id)) throw new Odmowa('Ktoś w międzyczasie usunął tę regułę.');
      odmowaKonfliktu(lista, frazy, odczyt, przed?.id);
      await zapiszReguly(k, teraz, przed ? lista.map((m) => (m.id === przed.id ? nowa : m)) : [...lista, nowa]);
      return `Zapisano regułę (${adres.nazwa}):\n${liniaReguly(nowa)}`;
    },
  }),
  narzedzie({
    nazwa: 'regula_z_wiersza',
    tytul: 'Zapamiętaj wpłatę jako regułę',
    opis: 'Zapisuje regułę lokalu z wpłaty w akceptacji i od razu księguje według niej ten wiersz. Z regula_id: dopisuje frazę i lokale do istniejącej reguły.',
    zapis: true,
    pola: {
      konwersja: P.tekst('Identyfikator konwersji.'),
      nr: P.liczba('Numer wiersza wpłaty.'),
      fraza: P.tekst('Fragment tego przelewu, zwykle imię i nazwisko płatnika.'),
      lokale: LOKALE,
      rozpoznany_lokal: P.opcTekst('Tylko gdy reguła ma działać wyłącznie przy numerze lokalu odczytanym z tego przelewu.'),
      notatka: P.opcTekst('Notatka.'),
      regula_id: P.opcTekst('Dopisz do tej reguły zamiast tworzyć nową.'),
      mimo_ostrzezen: P.mimo,
    },
    wymagane: ['konwersja', 'nr', 'fraza', 'lokale'],
    wykonaj: async (a, k) => {
      const { j } = await akceptacja(k, a.konwersja);
      const adres = await wspolnota(k, j.adresId);
      const historia = await historiaWplat(k, adres);
      const { r } = await akceptacja(k, a.konwersja);
      const trn = wiersz(r, a.nr);
      if (!r.pokazane.has(trn.index)) throw new Odmowa(`Wiersz ${a.nr} nie był jeszcze pokazany. Najpierw odczytaj go (przeglad_wiersze) i przedstaw użytkownikowi.`);
      if (trn.transactionType !== 'income') throw new Odmowa(`Wiersz ${a.nr} to wydatek, a reguły lokali są dla wpłat. Dla wydatku użyj kontrahent_dodaj_nazwe.`);
      const reguly = adres.apartmentMappings ?? [];
      const przed = a.regula_id ? regulaPoId(adres, a.regula_id) : null;
      const fraza = a.fraza.trim();
      odmowaPlatnika([fraza]);
      const odczyt = rozpoznany(a.rozpoznany_lokal) ?? (przed ? normalizeRecognizedApartment(przed.recognizedApartment) : null);
      if (!phraseOccursIn(trn, [fraza])) throw new Odmowa(`W tym przelewie nie ma tekstu „${fraza}”, więc reguła by go nie rozpoznała.`);
      const zPrzelewu = normalizeRecognizedApartment(
        trn.extracted.recognizedApartment ?? (trn.extracted.matchedByManualMapping ? undefined : trn.extracted.apartmentNumber),
      );
      if (odczyt && odczyt !== zPrzelewu) {
        throw new Odmowa(`Z tego przelewu odczytano ${zPrzelewu ? `lokal ${zPrzelewu}` : 'brak numeru lokalu'}, a reguła wymagałaby ${odczyt} — nie zadziałałaby.`);
      }
      const podane = celeReguly(a.lokale);
      const tresc = przed
        ? {
            phrases: [...mappingPhrases(przed), ...(mappingPhrases(przed).some((f) => norm(f) === norm(fraza)) ? [] : [fraza])],
            targets: [...mappingTargets(przed), ...podane.filter((c) => !mappingTargets(przed).some((x) => x.apartmentNumber === c.apartmentNumber))],
          }
        : { phrases: [fraza], targets: podane };
      const zmieniaKonto = przed && podane.find((c) => mappingTargets(przed).some((x) => x.apartmentNumber === c.apartmentNumber && (x.kontoLokalu ?? '') !== (c.kontoLokalu ?? '')));
      if (zmieniaKonto) throw new Odmowa(`Reguła ma już lokal ${zmieniaKonto.apartmentNumber} z innym kontem — zmień ją narzędziem regula_zapisz.`);
      odmowaKonfliktu(reguly, tresc.phrases, odczyt, przed?.id);
      const nowa = buildApartmentMapping(
        {
          id: przed?.id ?? crypto.randomUUID(),
          phrases: tresc.phrases,
          note: a.notatka?.trim() || przed?.note,
          recognizedApartment: odczyt,
          certain: przed?.certain,
          stats: przed?.stats,
        },
        tresc.targets,
      );
      if (!nowa) throw new Odmowa('Tej reguły nie da się zapisać — sprawdź frazę i lokale.');
      const uwagi = uwagiReguly(adres, tresc.phrases, odczyt, tresc.targets, przed?.id, { pastBookings: historia, payments: innePlatnosci(r, trn) });
      if (przed && losesRuleTrust(przed, nowa)) uwagi.push('po tej zmianie reguła straci dotychczasowe potwierdzenia (i oznaczenie „pewna”)');
      // Storno, a batch booking, a returned payment: about the row itself, which no rule settles.
      const cel1 = tresc.targets.length === 1 ? tresc.targets[0] : null;
      if (cel1 && ['reversal', 'batch-booking', 'virtual-account-debit'].includes(trn.extracted.holdReason ?? '')) {
        uwagi.push(`wiersz ${a.nr} jest wstrzymany (storno, księgowanie zbiorcze albo zwrot), a zapisanie reguły od razu go zaksięguje na lokal ${cel1.apartmentNumber}`);
      }
      ostrzez(k, `regula z wiersza ${j.id} ${a.nr} ${formatApartmentMappingLine(nowa)}`, uwagi, a.mimo_ostrzezen);
      const teraz = await wspolnota(k, adres.id);
      const lista = teraz.apartmentMappings ?? [];
      if (przed && !lista.some((m) => m.id === przed.id)) throw new Odmowa('Ktoś w międzyczasie usunął tę regułę.');
      odmowaKonfliktu(lista, tresc.phrases, odczyt, przed?.id);
      wolnaRecenzja(j);
      const zapisane = await zapiszReguly(k, teraz, przed ? lista.map((m) => (m.id === przed.id ? nowa : m)) : [...lista, nowa]);
      // Another edited rule must still be noticed by the next summary, so only this one is taken over.
      const doRecenzji = [...r.reguly.filter((m) => m.id !== nowa.id), zapisane.find((m) => m.id === nowa.id) ?? nowa];
      przyjmijZapisanaRegule(r, trn, nowa, doRecenzji);
      const d = r.decyzje.get(trn.index);
      return [
        `Zapisano regułę (${adres.nazwa}):\n${liniaReguly(nowa)}`,
        d
          ? `Wiersz ${nrWiersza(trn)}: ${cel(r, wiersz(r, a.nr), d, [])}.`
          : `Reguła ma kilka lokali, więc wiersz ${nrWiersza(trn)} nadal czeka na decyzję, na który z nich.`,
      ].join('\n');
    },
  }),
  narzedzie({
    nazwa: 'regula_usun',
    tytul: 'Usuń regułę lokalu',
    opis: 'Usuwa regułę lokalu ze wspólnoty na stałe.',
    zapis: true,
    kasuje: true,
    pola: { wspolnota_id: P.wspolnota, regula_id: P.tekst('regula_id z reguly_lista.') },
    wymagane: ['wspolnota_id', 'regula_id'],
    wykonaj: async (a, k) => {
      const adres = await wspolnota(k, a.wspolnota_id);
      const m = regulaPoId(adres, a.regula_id);
      await zapiszReguly(k, adres, (adres.apartmentMappings ?? []).filter((x) => x.id !== m.id));
      return `Usunięto regułę (${adres.nazwa}): ${formatApartmentMappingLine(m)}`;
    },
  }),
  narzedzie({
    nazwa: 'regula_pewna',
    tytul: 'Oznacz regułę jako pewną',
    opis: 'Oznacza regułę jako pewną (jej wpłaty księgują się bez akceptacji) albo zdejmuje to oznaczenie.',
    zapis: true,
    pola: { wspolnota_id: P.wspolnota, regula_id: P.tekst('regula_id z reguly_lista.'), pewna: P.tak('true: pewna; false: znów do akceptacji.'), mimo_ostrzezen: P.mimo },
    wymagane: ['wspolnota_id', 'regula_id', 'pewna'],
    wykonaj: async (a, k) => {
      const adres = await wspolnota(k, a.wspolnota_id);
      const m = regulaPoId(adres, a.regula_id);
      if (a.pewna && !canBeCertain(m)) throw new Odmowa('Ta reguła nie może być pewna: prowadzi na kilka lokali, na lokal bez ustalonego konta albo dotyczy kogoś, kto płaci za wiele osób.');
      if (a.pewna) ostrzez(k, `pewna ${m.id}`, [`wpłaty pasujące do „${mappingPhrases(m)[0]}” będą od teraz księgowane bez pytania, u wszystkich (${formatApartmentMappingLine(m)})`], a.mimo_ostrzezen);
      if (!(await k.wywolaj(IPC_CHANNELS.SET_RULE_CERTAIN, [adres.id, m.id, a.pewna]))) throw new Odmowa('Nie udało się zmienić oznaczenia — reguły już nie ma albo nie może być pewna.');
      return `${formatApartmentMappingLine(m)}: ${a.pewna ? 'pewna' : 'znów do akceptacji'}.`;
    },
  }),
];

const narzedziaWspolnot: Narzedzie[] = [
  narzedzie({
    nazwa: 'wspolnoty_lista',
    tytul: 'Wspólnoty',
    opis: 'Szuka wspólnot po nazwie, innej nazwie albo numerze konta; podaje wspolnota_id, bank, konta z typami i liczbę reguł.',
    pola: { fraza: P.opcTekst('Fragment nazwy, adresu albo numeru konta.') },
    wykonaj: async (a, k) => {
      const [adresy, banki, typy] = await Promise.all([k.zrodla.adresy(), k.zrodla.banki(), k.zrodla.typyKont()]);
      const lista = adresy.filter((x) => !a.fraza || pasuje(a.fraza, x.nazwa, ...(x.alternativeNames ?? []), ...(x.accountNumbers ?? [])));
      return strona(
        lista,
        (x) =>
          [
            `- wspolnota_id ${x.id}: ${x.nazwa}`,
            banki.find((b) => b.id === x.bankId)?.name ?? 'bank nieustawiony',
            (x.accountNumbers ?? []).map((n) => `${n} (${typy.find((t) => t.id === x.accountTypes?.[n])?.name ?? 'typ nieustawiony'})`).join(', ') || 'bez kont',
            `reguł: ${x.apartmentMappings?.length ?? 0}`,
          ].join(' | '),
        'wspólnot',
      );
    },
  }),
  narzedzie({
    nazwa: 'banki',
    tytul: 'Banki i typy kont',
    opis: 'Banki (bank_id) i typy kont (typ_konta_id) z FileFunky.',
    wykonaj: async (_a, k) => {
      const [banki, typy] = await Promise.all([k.zrodla.banki(), k.zrodla.typyKont()]);
      return `Banki:\n${banki.map((b) => `- bank_id ${b.id}: ${b.name}`).join('\n')}\n\nTypy kont:\n${typy.map((t) => `- typ_konta_id ${t.id}: ${t.name} (konto banku ${t.bankAccountSymbol}, konta lokali ${t.apartmentPrefix}-…)${t.isDefault ? ', domyślny' : ''}`).join('\n')}`;
    },
  }),
];

export const narzedziaSlowniki: Narzedzie[] = [...narzedziaWspolnot, ...narzedziaKontrahentow, ...narzedziaRegul];
