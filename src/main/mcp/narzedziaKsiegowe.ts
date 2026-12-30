/**
 * Booking from a conversation: what waits, converting it, the acceptance of
 * uncertain transactions, the accounting files, and the marks on the Pulpit.
 *
 * Unlike the app, a conversion started here never skips the acceptance, whatever
 * the settings say: "no questions asked" is a choice for somebody at the screen.
 */
import crypto from 'crypto';
import path from 'path';
import { IPC_CHANNELS } from '../../shared/types';
import type {
  Adres,
  AppUser,
  ConversionHistory,
  ConversionReviewData,
  KontoTyp,
  ScanConflict,
  ScanReport,
  TransactionForReview,
} from '../../shared/types';
import {
  conversionAccount,
  conversionAccountLabel,
  currentMonthKey,
  monthLabel,
  overlapsOfFiles,
  priorConversionsOf,
  shiftMonthKey,
  type AddressBookingGroup,
  type BookingRow,
  type PlikStatus,
} from '../../shared/bookings';
import { localizeErrorMessage } from '../../shared/app-errors';
import { opisNakladania } from '../../shared/asystent/ekran-pulpitu';
import type { KsiegowaniaKontroleStan } from '../../shared/ksiegowania-kontrole';
import { resolveOutputFilePath } from '../../shared/outputPaths';
import { joinScanPath } from '../../shared/statement-scan';
import { dzienLokalny, norm, pasuje, tylkoCyfry } from '../asystent/narzedziaWspolne';
import {
  P,
  aktywniKontrahenci,
  miesiacLubBiezacy,
  narzedzie,
  obrazPulpitu,
  ostrzez,
  poczekaj,
  sprawdzWynik,
  wspolnota,
  type Kontekst,
  type Konwersja,
  type Narzedzie,
  type ObrazPulpitu,
} from './narzedzia';
import {
  Odmowa,
  akceptujZRegul,
  cofnijAutomatyczny,
  kodDecyzji,
  niezdecydowane,
  nowaRecenzja,
  nrWiersza,
  opisNieodczytanych,
  opisWiersza,
  podsumowanie,
  propozycja,
  przefiltruj,
  przyjmijDopasowania,
  przyjmijKontrahentow,
  przyjmijReguly,
  wiersz,
  zdecyduj,
  type FiltrWierszy,
  type Recenzja,
  type WejscieDecyzji,
} from './recenzja';

const MAX_WSPOLNOT = 60;
const MAX_WIERSZY = 25;

const mies = (key: string) => monthLabel(key, 'pl-PL');
const lista = (nrs: number[]) => nrs.join(', ');
const jakAdres = (g: AddressBookingGroup) => g.nazwa.trim();

// ---------------------------------------------------------------------------
// What waits
// ---------------------------------------------------------------------------

const kontoPliku = (s: PlikStatus) =>
  `${s.plik.accountTypeName ?? 'typ konta NIEUSTAWIONY'}${s.plik.accountNumber ? ` …${s.plik.accountNumber.slice(-4)}` : ''}`;

function liniaPliku(g: AddressBookingGroup, s: PlikStatus): string {
  const nakladanie = overlapsOfFiles(g, { plikIds: [s.plik.id] });
  return [
    `  - plik_id ${s.plik.id}: ${s.plik.fileName}`,
    kontoPliku(s),
    s.plik.periodFrom && s.plik.periodTo ? `${s.plik.periodFrom}–${s.plik.periodTo}` : 'okres nieznany',
    s.pdf ? 'PDF jest' : 'bez PDF',
    nakladanie.length ? `UWAGA, nakłada się: ${opisNakladania(nakladanie)}` : null,
  ].filter(Boolean).join(' | ');
}

function liniaKonwersji(g: AddressBookingGroup, r: BookingRow, typy: KontoTyp[]): string {
  const konto = conversionAccount(r, typy);
  const okres = g.periodByConversionId.get(r.entry.id);
  const nakladanie = overlapsOfFiles(g, { conversionIds: [r.entry.id] });
  return [
    `  - konwersja_id ${r.entry.id}: ${r.manual ? 'ręczne oznaczenie' : r.entry.fileName}`,
    konto ? conversionAccountLabel(konto) : null,
    okres ? `${okres.from}–${okres.to}` : null,
    `utworzony ${dzienLokalny(r.entry.convertedAt)}`,
    r.discarded ? 'ODRZUCONY' : r.bookedInDom ? 'w DOM' : 'czeka na DOM',
    nakladanie.length ? `UWAGA, nakłada się: ${opisNakladania(nakladanie)}` : null,
  ].filter(Boolean).join(' | ');
}

const doDom = (g: AddressBookingGroup) => g.rows.filter((r) => r.isBooking && !r.manual && !r.bookedInDom && !r.discarded);
const doKonwersji = (g: AddressBookingGroup) => g.statements.filter((s) => !s.conversion);

function naglowek(g: AddressBookingGroup, kto: string[], bank: string | null): string {
  return [
    `${g.nazwa}${g.adresId != null ? ` (wspolnota_id ${g.adresId})` : ''}`,
    bank ? `bank: ${bank}` : null,
    kto.length ? `księguje: ${kto.join(', ')}` : 'nieprzypisana',
    g.priority ? `PRIORYTET ${g.priorityRank}${g.priority.notatka ? `: ${g.priority.notatka}` : ''} (priorytet_id ${g.priority.id})` : null,
    g.partial ? 'niepełny miesiąc' : null,
    g.unconfirmed ? 'okres niepotwierdzony' : null,
  ].filter(Boolean).join(' | ');
}

const uwagiGrupy = (g: AddressBookingGroup, tylkoOtwarte: boolean) =>
  g.uwagi
    .filter((u) => !tylkoOtwarte || !u.resolvedAt)
    .map((u) => `  - uwaga_id ${u.id}${u.resolvedAt ? ' (załatwiona)' : ''}: ${u.tresc}`);

async function gotowe(
  k: Kontekst,
  a: { miesiac?: string; co?: string; moje?: boolean; wspolnota?: string },
): Promise<string> {
  const obraz = await obrazPulpitu(k);
  const typy = await k.zrodla.typyKont();
  const ja = a.moje ? norm((await k.ja()) ?? '') : null;
  const co = a.co ?? 'wszystko';
  const miesiace = a.miesiac ? [a.miesiac] : [0, -1, -2].map((d) => shiftMonthKey(currentMonthKey(), d));
  const out: string[] = [];
  const razem = { pliki: 0, dom: 0, bledy: 0 };
  let pokazane = 0;
  let ukryte = 0;
  for (const m of miesiace) {
    const sekcja: string[] = [];
    const grupy = obraz
      .miesiac(m)
      .filter((g) => !g.nieksiegowalne)
      .filter((g) => !a.wspolnota || pasuje(a.wspolnota, g.nazwa))
      .filter((g) => ja === null || obraz.kto(m, g).some((e) => norm(e) === ja))
      .sort((x, y) => (x.priorityRank ?? 1e9) - (y.priorityRank ?? 1e9) || x.nazwa.localeCompare(y.nazwa, 'pl'));
    for (const g of grupy) {
      const pliki = co === 'do_dom' || co === 'bledy' ? [] : doKonwersji(g);
      const dom = co === 'do_konwersji' || co === 'bledy' ? [] : doDom(g);
      const bledy = co === 'do_konwersji' || co === 'do_dom' ? [] : g.fileErrors;
      if (!pliki.length && !dom.length && !bledy.length) continue;
      razem.pliki += pliki.length;
      razem.dom += dom.length;
      razem.bledy += bledy.length;
      if (pokazane >= MAX_WSPOLNOT) {
        ukryte++;
        continue;
      }
      pokazane++;
      const uwagi = uwagiGrupy(g, true);
      sekcja.push(
        [
          naglowek(g, obraz.kto(m, g), g.banks[0] ?? null),
          ...(pliki.length ? ['  Do konwersji:', ...pliki.map((s) => liniaPliku(g, s))] : []),
          ...(dom.length ? ['  Plik księgowy gotowy, do wgrania w DOM:', ...dom.map((r) => liniaKonwersji(g, r, typy))] : []),
          ...(bledy.length ? ['  Plik z błędem:', ...bledy.map((p) => `  - plik_id ${p.id}: ${p.fileName}: ${localizeErrorMessage(p.errorMessage ?? 'błąd odczytu', 'pl')}`)] : []),
          ...(uwagi.length ? ['  Otwarte uwagi:', ...uwagi] : []),
        ].join('\n'),
      );
    }
    if (sekcja.length) out.push(`## ${mies(m)} (${m})\n${sekcja.join('\n')}`);
  }
  const zakres = miesiace.length === 1 ? miesiace[0] : `${miesiace[miesiace.length - 1]} – ${miesiace[0]}`;
  if (!out.length) return `Nic nie czeka (${zakres}${a.moje ? ', przypisane do Ciebie' : ''}). Wyciągi pojawiają się po skanie folderu (skan_folderu).`;
  return [
    `Razem (${zakres}): do konwersji ${razem.pliki}, gotowe do wgrania w DOM ${razem.dom}, z błędem ${razem.bledy}.`,
    ...out,
    ukryte ? `Nie pokazano jeszcze ${ukryte} wspólnot — zawęź pytanie miesiącem, wspólnotą albo rodzajem.` : null,
  ].filter(Boolean).join('\n\n');
}

function grupaWspolnoty(obraz: ObrazPulpitu, monthKey: string, id: number): AddressBookingGroup {
  const g = obraz.miesiac(monthKey).find((x) => x.adresId === id);
  if (!g) throw new Odmowa(`Na Pulpicie za ${mies(monthKey)} nie ma wspólnoty o id ${id}.`);
  return g;
}

async function wspolnotaMiesiac(k: Kontekst, a: { wspolnota_id: number; miesiac?: string }): Promise<string> {
  const m = miesiacLubBiezacy(a.miesiac);
  const obraz = await obrazPulpitu(k);
  const typy = await k.zrodla.typyKont();
  const g = grupaWspolnoty(obraz, m, a.wspolnota_id);
  const bledneKonwersje = g.rows.filter((r) => r.entry.status === 'error');
  const uwagi = uwagiGrupy(g, false);
  const wPlikach = new Set(g.statements.map((s) => s.plik.id));
  const luzne = g.pdfs.filter((p) => !g.statements.some((s) => s.pdf?.id === p.id) && !wPlikach.has(p.id));
  return [
    `${mies(m)} — ${naglowek(g, obraz.kto(m, g), g.banks[0] ?? null)}`,
    g.nieksiegowalne ? 'Oznaczona jako nieksięgowalna w tym miesiącu.' : null,
    g.statements.length ? `Wyciągi:\n${g.statements.map((s) => `${liniaPliku(g, s)} | ${s.conversion ? `skonwertowany (konwersja_id ${s.conversion.entry.id})` : 'DO KONWERSJI'}`).join('\n')}` : 'Wyciągi: brak przypiętych plików.',
    luzne.length ? `Same PDF-y (bez pliku wyciągu):\n${luzne.map((p) => `  - plik_id ${p.id}: ${p.fileName}`).join('\n')}` : null,
    g.rows.some((r) => r.isBooking || r.discarded)
      ? `Pliki księgowe:\n${g.rows.filter((r) => r.isBooking || r.discarded).map((r) => liniaKonwersji(g, r, typy)).join('\n')}`
      : 'Pliki księgowe: brak.',
    g.fileErrors.length ? `Pliki z błędem:\n${g.fileErrors.map((p) => `  - plik_id ${p.id}: ${p.fileName}: ${localizeErrorMessage(p.errorMessage ?? 'błąd odczytu', 'pl')}`).join('\n')}` : null,
    bledneKonwersje.length
      ? `Nieudane konwersje:\n${bledneKonwersje.map((r) => `  - ${r.entry.fileName} (${dzienLokalny(r.entry.convertedAt)}): ${localizeErrorMessage(r.entry.errorMessage ?? 'błąd', 'pl')}`).join('\n')}`
      : null,
    uwagi.length ? `Uwagi:\n${uwagi.join('\n')}` : null,
  ].filter(Boolean).join('\n\n');
}

// ---------------------------------------------------------------------------
// Conversions
// ---------------------------------------------------------------------------

interface WynikKonwersji {
  needsReview?: boolean;
  reviewData?: ConversionReviewData;
  success?: boolean;
  outputPath?: string;
  error?: string;
  cancelled?: boolean;
  recordError?: string;
  warningMessage?: string;
  duplicateWarning?: string;
  expenseAiFailed?: boolean;
  autoRuleCount?: number;
}

interface Zlecenie {
  opis: string;
  inputPath: string;
  bankId: number;
  adresId: number;
  typKontaId: number | null;
  pdfPath: string | null;
}

const trwajace = new Set<Konwersja['stan']>(['czeka', 'trwa', 'akceptacja']);

/** Refused before the first of a batch starts: the app aborts an earlier conversion of the same file. */
function sprawdzPowtorke(k: Kontekst, z: Zlecenie): void {
  const juz = [...k.stan.konwersje.values()].find((j) => j.inputPath === z.inputPath && trwajace.has(j.stan) && (j.stan !== 'akceptacja' || j.typKontaId === z.typKontaId));
  if (juz) throw new Odmowa(`Ten wyciąg jest już w trakcie: ${juz.id} (${opisStanu(juz)}). Dokończ go albo przerwij (konwersja_przerwij).`);
}

function zlec(k: Kontekst, z: Zlecenie): Konwersja {
  const j: Konwersja = {
    id: `K${++k.stan.licznik}-${crypto.randomBytes(2).toString('hex')}`,
    opis: z.opis,
    stan: 'czeka',
    postep: '',
    inputPath: z.inputPath,
    fileName: path.basename(z.inputPath),
    bankId: z.bankId,
    adresId: z.adresId,
    typKontaId: z.typKontaId,
    pdfPath: z.pdfPath,
    recenzja: null,
    uwagi: [],
    blad: null,
    outputPath: null,
    konczy: false,
    dopasowanie: null,
    koniec: Promise.resolve(),
  };
  k.stan.konwersje.set(j.id, j);
  j.koniec = k.stan.kolejka.then(() => konwertuj(k, j)).catch((error: unknown) => {
    j.stan = 'blad';
    j.blad = localizeErrorMessage(error instanceof Error ? error.message : String(error), 'pl');
  });
  k.stan.kolejka = j.koniec;
  return j;
}

async function konwertuj(k: Kontekst, j: Konwersja): Promise<void> {
  if (j.stan !== 'czeka') return;
  j.stan = 'trwa';
  const { alwaysUseAI } = await k.wywolaj<{ alwaysUseAI?: boolean }>(IPC_CHANNELS.GET_SETTINGS);
  const wynik = await k.wywolaj<WynikKonwersji>(
    alwaysUseAI !== false ? IPC_CHANNELS.CONVERT_FILE_WITH_AI : IPC_CHANNELS.CONVERT_FILE,
    [j.inputPath, j.bankId, j.fileName, j.adresId, j.typKontaId ?? undefined],
    (kanal, tresc) => {
      const p = tresc as { label?: string; percent?: number };
      if (kanal === 'conversion:progress' && p?.label) j.postep = `${p.label}${p.percent ? ` (${p.percent}%)` : ''}`;
    },
  );
  if (wynik.warningMessage) j.uwagi.push(localizeErrorMessage(wynik.warningMessage, 'pl'));
  if (wynik.duplicateWarning) j.uwagi.push(localizeErrorMessage(wynik.duplicateWarning, 'pl'));
  if (wynik.expenseAiFailed) j.uwagi.push('AI nie dopasowało części wydatków — można ponowić narzędziem przeglad_dopasuj_wydatki_ai');
  if (wynik.needsReview && wynik.reviewData) {
    const dane = wynik.reviewData;
    if (j.pdfPath) {
      const pdf = await k.wywolaj<{ lines?: string[] } | null>(IPC_CHANNELS.EXTRACT_PDF_TEXT, [j.pdfPath]).catch(() => null);
      if (pdf?.lines?.length) {
        dane.pdfPath = j.pdfPath;
        dane.pdfLines = pdf.lines;
      } else j.uwagi.push('nie udało się odczytać PDF wyciągu, więc nie będzie porównania z PDF');
    }
    const reguly = (await k.zrodla.adresy()).find((a) => a.id === j.adresId)?.apartmentMappings ?? [];
    j.recenzja = nowaRecenzja(dane, reguly);
    j.stan = 'akceptacja';
    return;
  }
  if (wynik.success) {
    j.stan = 'gotowe';
    j.outputPath = wynik.outputPath ?? null;
    if (wynik.recordError) j.uwagi.push(`plik powstał, ale nie zapisał się na Pulpicie: ${localizeErrorMessage(wynik.recordError, 'pl')}`);
    return;
  }
  if (wynik.cancelled) {
    j.stan = 'przerwane';
    return;
  }
  j.stan = 'blad';
  j.blad = localizeErrorMessage(wynik.error ?? 'nieznany błąd', 'pl');
}

function opisStanu(j: Konwersja): string {
  switch (j.stan) {
    case 'czeka':
      return 'czeka w kolejce';
    case 'trwa':
      return `w toku${j.postep ? `: ${j.postep}` : ''}`;
    case 'akceptacja': {
      const r = j.recenzja!;
      if (j.konczy) return 'zapisuję plik księgowy';
      return `do akceptacji: bez decyzji ${niezdecydowane(r).length} z ${r.wiersze.length} wierszy${j.dopasowanie ? '; trwa ponowne dopasowanie wydatków przez AI' : ''}`;
    }
    case 'gotowe':
      return 'plik księgowy gotowy';
    case 'blad':
      return `błąd: ${j.blad ?? ''}`;
    case 'przerwane':
      return j.blad ? `przerwana: ${j.blad}` : 'przerwana';
  }
}

async function idKonwersji(k: Kontekst, outputPath: string | null): Promise<number | null> {
  if (!outputPath) return null;
  const wpisy = await k.wywolaj<ConversionHistory[]>(IPC_CHANNELS.GET_KS_KONWERSJE);
  return wpisy.find((w) => w.outputPath === outputPath)?.id ?? null;
}

async function opisKonwersji(k: Kontekst, j: Konwersja): Promise<string> {
  const linie = [`${j.id} — ${j.opis}: ${opisStanu(j)}`, ...j.uwagi.map((u) => `  UWAGA: ${u}`)];
  if (j.stan === 'akceptacja' && !j.konczy) {
    const r = j.recenzja!;
    linie.push(
      `  Wpłaty: ${przefiltruj(r, 'wplaty').length}, wydatki: ${przefiltruj(r, 'wydatki').length}; z reguł lokali: ${przefiltruj(r, 'z_regul').length}, bez propozycji: ${przefiltruj(r, 'nierozpoznane').length}, z wątpliwościami: ${przefiltruj(r, 'watpliwe').length}; zaksięgowane automatycznie przez pewne reguły: ${r.automatyczne.length}.`,
      ...(r.dane.droppedLines?.length ? [`  Nieodczytane linie wyciągu: ${r.dane.droppedLines.length} — zobaczysz je w podsumowaniu.`] : []),
      `  Dalej: przeglad_wiersze (konwersja ${j.id}). Akceptacja żyje w pamięci FileFunky: przepada po zamknięciu aplikacji albo po 6 godzinach bez ruchu.`,
    );
  }
  if (j.stan === 'gotowe') {
    const id = await idKonwersji(k, j.outputPath);
    linie.push(
      id != null
        ? `  Plik jest na Pulpicie (konwersja_id ${id}). Podgląd: plik_ksiegowy. Do DOM wgrywa go człowiek.`
        : '  Pliku nie ma jeszcze na Pulpicie — szukaj go w folderze wynikowym FileFunky.',
    );
  }
  return linie.join('\n');
}

async function poczekajNaKonwersje(k: Kontekst, zlecone: Konwersja[]): Promise<string> {
  await poczekaj(Promise.all(zlecone.map((j) => j.koniec)), k.czekajMs);
  const opisy = await Promise.all(zlecone.map((j) => opisKonwersji(k, j)));
  const trwa = zlecone.some((j) => j.stan === 'czeka' || j.stan === 'trwa');
  return [...opisy, trwa ? 'Konwersja jeszcze trwa — sprawdź za chwilę narzędziem konwersja_stan.' : null].filter(Boolean).join('\n\n');
}

const domyslnyTyp = (typy: KontoTyp[]) => typy.find((t) => t.isDefault) ?? typy[0] ?? null;

/** The account type of a community's account; the default one, with a warning, when it is not set. */
function typKonta(adres: Adres, konto: string | null, typy: KontoTyp[], podany: number | undefined): { typ: KontoTyp | null; uwaga: string | null } {
  if (podany !== undefined) {
    const typ = typy.find((t) => t.id === podany);
    if (!typ) throw new Odmowa(`Nie ma typu konta o id ${podany}. Listę da narzędzie banki.`);
    return { typ, uwaga: null };
  }
  const ustawiony = konto ? adres.accountTypes?.[konto] : undefined;
  const typ = typy.find((t) => t.id === ustawiony);
  if (typ) return { typ, uwaga: null };
  const domyslny = domyslnyTyp(typy);
  return {
    typ: domyslny,
    uwaga: `konto …${(konto ?? '').slice(-4) || '(nieznane)'} nie ma ustawionego typu w kartotece wspólnoty; plik poszedłby na typ domyślny „${domyslny?.name ?? 'brak'}”`,
  };
}

async function konwertujPrzypiete(
  k: Kontekst,
  a: { plik_ids: number[]; typ_konta_id?: number; mimo_ostrzezen?: boolean },
): Promise<string> {
  const ids = [...new Set(a.plik_ids)];
  if (a.typ_konta_id !== undefined && ids.length > 1) throw new Odmowa('typ_konta_id można podać tylko przy jednym wyciągu naraz.');
  const obraz = await obrazPulpitu(k);
  const typy = await k.zrodla.typyKont();
  const { statementsFolder } = await k.wywolaj<{ statementsFolder?: string | null }>(IPC_CHANNELS.GET_SETTINGS);
  if (!statementsFolder) throw new Odmowa('W FileFunky nie ustawiono folderu wyciągów (Ustawienia → Foldery), więc nie wiadomo, gdzie leżą pliki.');
  const uwagi: string[] = [];
  const zlecenia: Zlecenie[] = [];
  for (const id of ids) {
    const plik = (obraz.dane.pliki ?? []).find((p) => p.id === id);
    if (!plik) throw new Odmowa(`Nie ma przypiętego pliku o plik_id ${id}.`);
    if (plik.kind !== 'statement') throw new Odmowa(`${plik.fileName} to PDF, a konwertuje się plik wyciągu z banku.`);
    if (plik.status !== 'ok') throw new Odmowa(`${plik.fileName} ma błąd: ${localizeErrorMessage(plik.errorMessage ?? 'nie da się go odczytać', 'pl')}`);
    if (plik.adresId == null || plik.bankId == null) throw new Odmowa(`${plik.fileName} nie ma ustalonej wspólnoty albo banku.`);
    const adres = await wspolnota(k, plik.adresId);
    const g = grupaWspolnoty(obraz, plik.monthKey, plik.adresId);
    const s = g.statements.find((x) => x.plik.id === id);
    const { typ, uwaga } = typKonta(adres, plik.accountNumber, typy, a.typ_konta_id);
    const o = `${plik.fileName} (${g.nazwa})`;
    if (uwaga) uwagi.push(`${o}: ${uwaga}`);
    if (s?.conversion) uwagi.push(`${o}: ten wyciąg był już konwertowany ${dzienLokalny(s.conversion.entry.convertedAt)}${s.conversion.bookedInDom ? ' i JEST W DOM' : ''} (konwersja_id ${s.conversion.entry.id})`);
    const nakladanie = overlapsOfFiles(g, { plikIds: [id] });
    if (nakladanie.length) uwagi.push(`${o}: wyciągi nakładają się, możliwe podwójne księgowanie: ${opisNakladania(nakladanie)}`);
    if (g.nieksiegowalne) uwagi.push(`${o}: wspólnota jest oznaczona jako nieksięgowalna w tym miesiącu`);
    for (const u of g.uwagi) if (!u.resolvedAt) uwagi.push(`${o}: otwarta uwaga: ${u.tresc}`);
    const inputPath = k.sprawdzSciezke(joinScanPath(statementsFolder, plik.relPath));
    if (!inputPath) throw new Odmowa(`Ścieżka pliku ${plik.fileName} jest nieprawidłowa.`);
    zlecenia.push({
      opis: `${g.nazwa}, ${plik.fileName} (${typ?.name ?? 'typ domyślny'})`,
      inputPath,
      bankId: plik.bankId,
      adresId: plik.adresId,
      typKontaId: typ?.id ?? null,
      pdfPath: s?.pdf ? k.sprawdzSciezke(joinScanPath(statementsFolder, s.pdf.relPath)) : null,
    });
  }
  for (const z of zlecenia) sprawdzPowtorke(k, z);
  ostrzez(k, `konwertuj ${ids.join(',')} ${a.typ_konta_id ?? ''}`, uwagi, a.mimo_ostrzezen);
  return poczekajNaKonwersje(k, zlecenia.map((z) => zlec(k, z)));
}

interface SprawdzonyPlik {
  sciezka: string;
  adres: Adres;
  bankId: number;
  konto: string | null;
  uwagi: string[];
  opis: string[];
}

/** A statement from outside the scanned folder, checked the way dropping it on the Pulpit is. */
async function sprawdzPlik(k: Kontekst, a: { sciezka: string; wspolnota_id: number; bank_id?: number }): Promise<SprawdzonyPlik> {
  const sciezka = k.sprawdzSciezke(a.sciezka);
  if (!sciezka || !k.istnieje(sciezka)) throw new Odmowa('Nie ma takiego pliku na tym komputerze (potrzebna pełna ścieżka).');
  if (/\.pdf$/i.test(sciezka)) throw new Odmowa('To PDF, a konwertuje się plik wyciągu z banku. PDF można dołączyć polem pdf.');
  const adres = await wspolnota(k, a.wspolnota_id);
  const bankId = a.bank_id ?? adres.bankId;
  const bank = (await k.zrodla.banki()).find((b) => b.id === bankId);
  if (!bank) throw new Odmowa(a.bank_id ? `Nie ma banku o id ${a.bank_id}.` : `Wspólnota „${adres.nazwa}” nie ma ustawionego banku — podaj bank_id (lista: banki).`);
  const problem = await k.wywolaj<string | null>(IPC_CHANNELS.STATEMENT_DROP_PROBLEM, [sciezka, bank.id]);
  if (problem) throw new Odmowa(localizeErrorMessage(problem, 'pl'));
  const [numery, miesiac, hash, adresy, obraz] = await Promise.all([
    k.wywolaj<string[]>(IPC_CHANNELS.DETECT_ACCOUNT_NUMBERS, [sciezka, bank.id]),
    k.wywolaj<string | null>(IPC_CHANNELS.STATEMENT_MONTH, [sciezka, bank.id]),
    k.wywolaj<string | null>(IPC_CHANNELS.FILE_HASH, [sciezka]),
    k.zrodla.adresy(),
    obrazPulpitu(k),
  ]);
  const cyfry = numery.map(tylkoCyfry);
  const swoje = (adres.accountNumbers ?? []).find((n) => cyfry.includes(tylkoCyfry(n))) ?? null;
  const uwagi: string[] = [];
  if (!swoje) {
    const inna = adresy.find((x) => x.id !== adres.id && (x.accountNumbers ?? []).some((n) => cyfry.includes(tylkoCyfry(n))));
    if (inna) throw new Odmowa(`Konto z tego wyciągu należy do wspólnoty „${inna.nazwa}” (wspolnota_id ${inna.id}), a nie „${adres.nazwa}”.`);
    uwagi.push(
      cyfry.length
        ? `konto z wyciągu (…${cyfry[0].slice(-4)}) nie jest wpisane przy żadnej wspólnocie`
        : 'w pliku nie widać numeru konta, więc nie wiadomo, czy to wyciąg tej wspólnoty',
    );
  }
  const nazwa = path.basename(sciezka);
  for (const r of priorConversionsOf(obraz.wiersze, { fileName: nazwa, hash })) {
    uwagi.push(`ten wyciąg był już konwertowany ${dzienLokalny(r.entry.convertedAt)}${r.bookedInDom ? ' i JEST W DOM' : ''} (${r.adresNazwa ?? 'bez wspólnoty'}, konwersja_id ${r.entry.id})`);
  }
  const g = obraz.miesiac(miesiacLubBiezacy(miesiac ?? undefined)).find((x) => x.adresId === adres.id);
  if (g?.nieksiegowalne) uwagi.push('wspólnota jest oznaczona jako nieksięgowalna w tym miesiącu');
  for (const u of g?.uwagi ?? []) if (!u.resolvedAt) uwagi.push(`otwarta uwaga: ${u.tresc}`);
  return {
    sciezka,
    adres,
    bankId: bank.id,
    konto: swoje,
    uwagi,
    opis: [
      `${nazwa} → ${adres.nazwa}, ${bank.name}`,
      `Miesiąc: ${miesiac ? mies(miesiac) : 'nie udało się ustalić'}. Konto: ${swoje ? `…${tylkoCyfry(swoje).slice(-4)}` : 'nierozpoznane'}.`,
    ],
  };
}

function konwersjaPoId(k: Kontekst, id: string): Konwersja {
  const j = k.stan.konwersje.get(id);
  if (!j) throw new Odmowa(`Nie ma konwersji ${id}. Po ponownym uruchomieniu FileFunky akceptacje przepadają i wyciąg trzeba skonwertować jeszcze raz. Lista: konwersja_stan.`);
  return j;
}

/** The open acceptance, kept alive; refuses while something else works on it. */
/**
 * The review of a conversion nobody is finishing or re-matching right now. Whoever is about to claim
 * it (`konczy`, `dopasowanie`) asks in the same breath: two calls sent together both get past the
 * check inside `akceptacja`, and the accounting file would be written twice.
 */
export function wolnaRecenzja(j: Konwersja): Recenzja {
  if (j.stan !== 'akceptacja' || !j.recenzja) throw new Odmowa(`${j.id} nie jest w akceptacji (${opisStanu(j)}).`);
  if (j.konczy) throw new Odmowa(`${j.id}: właśnie powstaje plik księgowy, decyzji nie można już zmieniać.`);
  if (j.dopasowanie) throw new Odmowa(`${j.id}: trwa ponowne dopasowanie wydatków przez AI. Sprawdź konwersja_stan i wróć, gdy się skończy.`);
  return j.recenzja;
}

export async function akceptacja(k: Kontekst, id: string): Promise<{ j: Konwersja; r: Recenzja }> {
  const j = konwersjaPoId(k, id);
  if (!(await k.wywolaj<boolean>(IPC_CHANNELS.TOUCH_CONVERSION, [wolnaRecenzja(j).id]))) {
    j.stan = 'przerwane';
    j.blad = 'akceptacja wygasła po 6 godzinach bez ruchu';
    throw new Odmowa(`${j.id}: akceptacja wygasła. Skonwertuj wyciąg jeszcze raz — decyzje trzeba podjąć od nowa.`);
  }
  return { j, r: wolnaRecenzja(j) };
}

/** Contractors and rules as they are now; says which rows are asked about again. */
async function odswiez(k: Kontekst, j: Konwersja, r: Recenzja) {
  const zmienione = await k.wywolaj<TransactionForReview[] | null>(IPC_CHANNELS.REFRESH_REVIEW_CONTRACTORS, [r.id]);
  const kontrahenci = await aktywniKontrahenci(k);
  const adres = (await k.zrodla.adresy()).find((a) => a.id === j.adresId);
  const wrocily = new Set([
    ...przyjmijKontrahentow(r, zmienione ?? [], kontrahenci),
    ...(adres ? przyjmijReguly(r, adres.apartmentMappings ?? []) : []),
  ]);
  return { kontrahenci, wrocily: [...wrocily].sort((a, b) => a - b) };
}

const oWroconych = (nrs: number[]) =>
  nrs.length ? `Kontrahenci albo reguły zmieniły się w międzyczasie — te wiersze trzeba pokazać i zdecydować od nowa: ${lista(nrs)}.` : null;

export async function pokazWiersze(k: Kontekst, r: Recenzja, wybrane: TransactionForReview[], zPdf: boolean): Promise<string> {
  const kontrahenci = await aktywniKontrahenci(k);
  for (const t of wybrane) r.pokazane.add(t.index);
  return wybrane.map((t) => opisWiersza(r, t, kontrahenci, zPdf)).join('\n');
}

const KONWERSJA = { type: 'string', minLength: 2, description: 'Identyfikator konwersji, np. „K1-ab3f”, z konwertuj albo konwersja_stan.' };

const narzedziaKonwersji: Narzedzie[] = [
  narzedzie({
    nazwa: 'gotowe_do_ksiegowania',
    tytul: 'Co czeka na księgowanie',
    opis: 'Co jest gotowe do zaksięgowania: wyciągi czekające na konwersję (plik_id), gotowe pliki księgowe czekające na wgranie do DOM (konwersja_id) i pliki z błędem, po wspólnotach, z priorytetami, uwagami i osobą księgującą. Bez miesiąca: bieżący i dwa poprzednie. Od tego narzędzia zacznij każde pytanie „co mam do zrobienia”.',
    pola: {
      miesiac: P.miesiac,
      co: { type: 'string', enum: ['wszystko', 'do_konwersji', 'do_dom', 'bledy'], description: 'Domyślnie wszystko.' },
      moje: P.tak('Tylko wspólnoty przypisane do zalogowanej osoby.'),
      wspolnota: P.opcTekst('Fragment nazwy wspólnoty.'),
    },
    wykonaj: (a, k) => gotowe(k, a),
  }),
  narzedzie({
    nazwa: 'wspolnota_miesiac',
    tytul: 'Wspólnota w miesiącu',
    opis: 'Wszystko o księgowaniu jednej wspólnoty w miesiącu: wyciągi, PDF-y, pliki księgowe, błędy, uwagi (także załatwione).',
    pola: { wspolnota_id: P.wspolnota, miesiac: P.miesiac },
    wymagane: ['wspolnota_id'],
    wykonaj: (a, k) => wspolnotaMiesiac(k, a),
  }),
  narzedzie({
    nazwa: 'konwertuj',
    tytul: 'Konwertuj wyciągi',
    opis: 'Uruchamia konwersję przypiętych wyciągów (plik_id). Transakcje, których aplikacja nie jest pewna, trafiają do akceptacji — plik księgowy powstaje dopiero po przeglad_zakoncz. Gdy wszystko jest pewne, plik powstaje od razu.',
    zapis: true,
    pola: {
      plik_ids: P.ids('plik_id wyciągów z gotowe_do_ksiegowania.'),
      typ_konta_id: P.liczba('Tylko gdy użytkownik każe skonwertować wyciąg na inny typ konta niż ustawiony (lista: banki).'),
      mimo_ostrzezen: P.mimo,
    },
    wymagane: ['plik_ids'],
    wykonaj: (a, k) => konwertujPrzypiete(k, a),
  }),
  narzedzie({
    nazwa: 'sprawdz_wyciag',
    tytul: 'Sprawdź plik wyciągu',
    opis: 'Czyta plik wyciągu z dysku i mówi, czy pasuje do wspólnoty i banku, z jakiego jest miesiąca i czy był już konwertowany. Niczego nie zapisuje.',
    pola: { sciezka: P.tekst('Pełna ścieżka pliku na tym komputerze.'), wspolnota_id: P.wspolnota, bank_id: P.liczba('Domyślnie bank wspólnoty.') },
    wymagane: ['sciezka', 'wspolnota_id'],
    wykonaj: async (a, k) => {
      const s = await sprawdzPlik(k, a);
      return [...s.opis, ...(s.uwagi.length ? s.uwagi.map((u) => `UWAGA: ${u}`) : ['Bez zastrzeżeń.'])].join('\n');
    },
  }),
  narzedzie({
    nazwa: 'konwertuj_plik',
    tytul: 'Konwertuj plik z dysku',
    opis: 'Konwertuje wyciąg spoza folderu wyciągów, wskazany pełną ścieżką. Wyciągi z listy gotowe_do_ksiegowania konwertuj narzędziem konwertuj.',
    zapis: true,
    pola: {
      sciezka: P.tekst('Pełna ścieżka pliku wyciągu na tym komputerze.'),
      wspolnota_id: P.wspolnota,
      bank_id: P.liczba('Domyślnie bank wspólnoty.'),
      typ_konta_id: P.liczba('Domyślnie typ konta ustawiony w kartotece wspólnoty.'),
      pdf: P.opcTekst('Pełna ścieżka PDF tego samego wyciągu, do porównania.'),
      mimo_ostrzezen: P.mimo,
    },
    wymagane: ['sciezka', 'wspolnota_id'],
    wykonaj: async (a, k) => {
      const s = await sprawdzPlik(k, a);
      const pdf = a.pdf ? k.sprawdzSciezke(a.pdf) : null;
      if (a.pdf && (!pdf || !/\.pdf$/i.test(pdf) || !k.istnieje(pdf))) throw new Odmowa('Nie ma takiego PDF na tym komputerze.');
      const { typ, uwaga } = typKonta(s.adres, s.konto, await k.zrodla.typyKont(), a.typ_konta_id);
      const z: Zlecenie = {
        opis: `${s.adres.nazwa}, ${path.basename(s.sciezka)} (${typ?.name ?? 'typ domyślny'})`,
        inputPath: s.sciezka,
        bankId: s.bankId,
        adresId: s.adres.id,
        typKontaId: typ?.id ?? null,
        pdfPath: pdf,
      };
      sprawdzPowtorke(k, z);
      ostrzez(k, `konwertuj_plik ${s.sciezka} ${s.adres.id} ${typ?.id ?? ''}`, [...s.uwagi, ...(uwaga ? [uwaga] : [])], a.mimo_ostrzezen);
      return poczekajNaKonwersje(k, [zlec(k, z)]);
    },
  }),
  narzedzie({
    nazwa: 'konwersja_stan',
    tytul: 'Stan konwersji',
    opis: 'Stan konwersji uruchomionych z tej rozmowy (lub wcześniejszych, od włączenia FileFunky). Czeka chwilę, gdy konwersja jest w toku.',
    pola: { konwersja: { ...KONWERSJA, description: `${KONWERSJA.description} Bez niego: wszystkie.` } },
    wykonaj: async (a, k) => {
      if (!a.konwersja) {
        const wszystkie = [...k.stan.konwersje.values()];
        return wszystkie.length ? wszystkie.map((j) => `${j.id} — ${j.opis}: ${opisStanu(j)}`).join('\n') : 'Żadnej konwersji jeszcze nie uruchomiono.';
      }
      const j = konwersjaPoId(k, a.konwersja);
      if (j.dopasowanie) {
        const w = await poczekaj(j.dopasowanie, k.czekajMs);
        return w ? `${await opisKonwersji(k, j)}\n${w.wynik}` : opisKonwersji(k, j);
      }
      return poczekajNaKonwersje(k, [j]);
    },
  }),
  narzedzie({
    nazwa: 'konwersja_przerwij',
    tytul: 'Przerwij konwersję',
    opis: 'Przerywa konwersję w toku albo porzuca akceptację razem z podjętymi w niej decyzjami. Plik księgowy nie powstaje.',
    zapis: true,
    kasuje: true,
    pola: { konwersja: KONWERSJA, mimo_ostrzezen: P.mimo },
    wymagane: ['konwersja'],
    wykonaj: async (a, k) => {
      const j = konwersjaPoId(k, a.konwersja);
      if (!trwajace.has(j.stan)) throw new Odmowa(`${j.id} już się zakończyła (${opisStanu(j)}).`);
      if (j.konczy) throw new Odmowa(`${j.id}: plik księgowy właśnie powstaje, tego nie można już przerwać.`);
      const decyzje = j.recenzja?.decyzje.size ?? 0;
      ostrzez(k, `przerwij ${j.id}`, decyzje ? [`przepadnie ${decyzje} podjętych decyzji`] : [], a.mimo_ostrzezen);
      const trwala = j.stan === 'trwa';
      if (!trwala) j.stan = 'przerwane';
      else await k.wywolaj(IPC_CHANNELS.CANCEL_CONVERSION, [j.inputPath]);
      if (trwala) await poczekaj(j.koniec, k.czekajMs);
      return `${j.id}: ${opisStanu(j)}.`;
    },
  }),
];

// ---------------------------------------------------------------------------
// Acceptance
// ---------------------------------------------------------------------------

const narzedziaPrzegladu: Narzedzie[] = [
  narzedzie({
    nazwa: 'przeglad_wiersze',
    tytul: 'Transakcje do akceptacji',
    opis: `Pokazuje transakcje do akceptacji z propozycją, uzasadnieniem i wątpliwościami (najwyżej ${MAX_WIERSZY} naraz). Zanim zapiszesz decyzje, przedstaw te wiersze użytkownikowi: decyduje on, nie Ty. „UWAGA” przy wierszu zawsze przekaż.`,
    pola: {
      konwersja: KONWERSJA,
      filtr: {
        type: 'string',
        enum: ['niezdecydowane', 'watpliwe', 'z_regul', 'wplaty', 'wydatki', 'nierozpoznane', 'automatyczne', 'wszystkie'],
        description: 'Domyślnie niezdecydowane. „z_regul”: rozpoznane tylko regułą lokalu; „automatyczne”: zaksięgowane bez pytania przez pewne reguły.',
      },
      nr: { type: 'array', items: { type: 'integer' }, description: 'Konkretne numery wierszy; zastępuje filtr.' },
      od: P.liczba('Od którego wiersza listy zacząć (od 1).'),
      ile: P.liczba(`Ile wierszy (najwyżej ${MAX_WIERSZY}).`),
      z_pdf: P.tak('Dołącz fragment PDF wyciągu przy każdej transakcji.'),
    },
    wymagane: ['konwersja'],
    wykonaj: async (a, k) => {
      const { r } = await akceptacja(k, a.konwersja);
      const filtr: FiltrWierszy = a.filtr ?? 'niezdecydowane';
      const wszystkie: TransactionForReview[] = a.nr?.length
        ? [...new Set<number>(a.nr)].map((nr) => r.automatyczne.find((t) => nrWiersza(t) === nr) ?? wiersz(r, nr))
        : przefiltruj(r, filtr);
      const od = Math.max(1, a.od ?? 1);
      const ile = Math.min(MAX_WIERSZY, Math.max(1, a.ile ?? MAX_WIERSZY));
      const strona = wszystkie.slice(od - 1, od - 1 + ile);
      if (!strona.length) return wszystkie.length ? `Lista ma tylko ${wszystkie.length} wierszy.` : 'Nie ma takich wierszy.';
      const tekst = await pokazWiersze(k, r, strona, a.z_pdf === true);
      const zostalo = wszystkie.length - (od - 1 + strona.length);
      return [
        `Wiersze ${od}–${od - 1 + strona.length} z ${wszystkie.length}. Bez decyzji łącznie: ${niezdecydowane(r).length}.`,
        tekst,
        zostalo > 0 ? `Zostało ${zostalo} — następne od ${od + strona.length}.` : null,
      ].filter(Boolean).join('\n\n');
    },
  }),
  narzedzie({
    nazwa: 'przeglad_zdecyduj',
    tytul: 'Zapisz decyzje o transakcjach',
    opis: 'Zapisuje decyzje użytkownika o pokazanych transakcjach; wszystkie z listy albo żadną. Decyzje: akceptuj (propozycja aplikacji), lokal (podaj lokal), konto_lokalu (podaj pełne konto, np. dla lokalu z literą), kontrahent (podaj kontrahent_id), nierozpoznane (bez konta), do_wyjasnienia (konto „do wyjaśnienia”). Nie zgaduj: gdy użytkownik nie wskazał, zapytaj. Decyzje można zmieniać aż do utworzenia pliku.',
    zapis: true,
    pola: {
      konwersja: KONWERSJA,
      decyzje: {
        type: 'array',
        minItems: 1,
        items: {
          type: 'object',
          properties: {
            nr: P.liczba('Numer wiersza (#) z przeglad_wiersze.'),
            decyzja: { type: 'string', enum: ['akceptuj', 'lokal', 'konto_lokalu', 'kontrahent', 'nierozpoznane', 'do_wyjasnienia'] },
            lokal: P.opcTekst('Numer lokalu, tylko przy decyzji „lokal”.'),
            konto_lokalu: P.opcTekst('Pełne konto lokalu, tylko przy decyzji „konto_lokalu”.'),
            kontrahent_id: P.liczba('id z kontrahenci_lista, tylko przy decyzji „kontrahent”.'),
          },
          required: ['nr', 'decyzja'],
          additionalProperties: false,
        },
      },
      mimo_ostrzezen: P.mimo,
    },
    wymagane: ['konwersja', 'decyzje'],
    wykonaj: async (a, k) => {
      const kontrahenci = await aktywniKontrahenci(k);
      const { r } = await akceptacja(k, a.konwersja);
      const wejscia = (a.decyzje as Record<string, unknown>[]).map(
        (d) => Object.fromEntries(Object.entries(d).filter(([, v]) => v !== null && v !== undefined)) as unknown as WejscieDecyzji,
      );
      const zapisane = zdecyduj(r, wejscia, kontrahenci, a.mimo_ostrzezen === true);
      return [
        `Zapisano ${zapisane.length} decyzji:`,
        ...zapisane.map((z) => `- #${z.nr}: ${z.cel}`),
        `Bez decyzji zostało ${niezdecydowane(r).length}. Plik księgowy jeszcze nie powstał.`,
      ].join('\n');
    },
  }),
  narzedzie({
    nazwa: 'przeglad_akceptuj_z_regul',
    tytul: 'Akceptuj wszystkie z reguł',
    opis: 'Akceptuje naraz wszystkie niezdecydowane wiersze rozpoznane tylko regułą lokalu („Akceptuj z reguł”). Najpierw pokaż je użytkownikowi (przeglad_wiersze, filtr z_regul).',
    zapis: true,
    pola: { konwersja: KONWERSJA },
    wymagane: ['konwersja'],
    wykonaj: async (a, k) => {
      const { r } = await akceptacja(k, a.konwersja);
      const nrs = akceptujZRegul(r);
      return nrs.length ? `Zaakceptowano z reguł: ${lista(nrs)}. Bez decyzji zostało ${niezdecydowane(r).length}.` : 'Nie ma niezdecydowanych wierszy z reguł.';
    },
  }),
  narzedzie({
    nazwa: 'przeglad_cofnij_decyzje',
    tytul: 'Cofnij decyzje',
    opis: 'Cofa podjęte decyzje, żeby wiersze znów czekały na decyzję.',
    zapis: true,
    pola: { konwersja: KONWERSJA, nr: P.ids('Numery wierszy.') },
    wymagane: ['konwersja', 'nr'],
    wykonaj: async (a, k) => {
      const { r } = await akceptacja(k, a.konwersja);
      const wiersze = (a.nr as number[]).map((nr) => wiersz(r, nr));
      for (const t of wiersze) r.decyzje.delete(t.index);
      return `Cofnięto decyzje: ${lista(wiersze.map(nrWiersza))}. Bez decyzji: ${niezdecydowane(r).length}.`;
    },
  }),
  narzedzie({
    nazwa: 'przeglad_cofnij_automatyczny',
    tytul: 'Cofnij wiersz pewnej reguły',
    opis: 'Cofa do akceptacji wiersz, który pewna reguła zaksięgowała bez pytania.',
    zapis: true,
    pola: { konwersja: KONWERSJA, nr: P.liczba('Numer wiersza z filtra „automatyczne”.') },
    wymagane: ['konwersja', 'nr'],
    wykonaj: async (a, k) => {
      const { r } = await akceptacja(k, a.konwersja);
      cofnijAutomatyczny(r, a.nr);
      return `Wiersz ${a.nr} czeka teraz na decyzję:\n${await pokazWiersze(k, r, [wiersz(r, a.nr)], false)}`;
    },
  }),
  narzedzie({
    nazwa: 'przeglad_wydatki_nierozpoznane',
    tytul: 'Wydatki jako nierozpoznane',
    opis: 'Oznacza naraz niezdecydowane wydatki jako nierozpoznane (bez konta w pliku). Domyślnie tylko te, dla których aplikacja nie znalazła kontrahenta.',
    zapis: true,
    pola: {
      konwersja: KONWERSJA,
      zakres: { type: 'string', enum: ['bez_kontrahenta', 'wszystkie'], description: 'Domyślnie bez_kontrahenta.' },
    },
    wymagane: ['konwersja'],
    wykonaj: async (a, k) => {
      const { r } = await akceptacja(k, a.konwersja);
      const wybrane = niezdecydowane(r).filter((t) => t.transactionType === 'expense' && (a.zakres === 'wszystkie' || !propozycja(r, t)));
      const niepokazane = wybrane.filter((t) => !r.pokazane.has(t.index));
      if (niepokazane.length) throw new Odmowa(`Najpierw pokaż użytkownikowi te wydatki (przeglad_wiersze, filtr „wydatki”): ${lista(niepokazane.map(nrWiersza))}.`);
      for (const t of wybrane) r.decyzje.set(t.index, { index: t.index, action: 'reject' });
      return wybrane.length ? `Oznaczono jako nierozpoznane: ${lista(wybrane.map(nrWiersza))}. Bez decyzji: ${niezdecydowane(r).length}.` : 'Nie ma takich wydatków.';
    },
  }),
  narzedzie({
    nazwa: 'przeglad_dopasuj_wydatki_ai',
    tytul: 'Dopasuj wydatki ponownie (AI)',
    opis: 'Prosi AI w FileFunky o ponowne dopasowanie kontrahentów do niezdecydowanych wydatków bez kontrahenta. Kosztuje wywołania AI. Wynik to propozycje do akceptacji.',
    zapis: true,
    pola: { konwersja: KONWERSJA },
    wymagane: ['konwersja'],
    wykonaj: async (a, k) => {
      const { j, r } = await akceptacja(k, a.konwersja);
      const wydatki = niezdecydowane(r).filter((t) => t.transactionType === 'expense' && !t.matchedContractor?.contractorName);
      if (!wydatki.length) return 'Nie ma niezdecydowanych wydatków bez kontrahenta.';
      wolnaRecenzja(j);
      const praca = (async () => {
        const w = await k.wywolaj<{ success: boolean; error?: string; updated?: TransactionForReview[]; matchedCount?: number; processedCount?: number; warningMessage?: string }>(
          IPC_CHANNELS.RERUN_EXPENSE_AI,
          [r.id, wydatki.map((t) => t.index), r.dane.fileName],
        );
        sprawdzWynik(w);
        const nrs = przyjmijDopasowania(r, w.updated ?? []);
        return [
          `AI dopasowało ${w.matchedCount ?? 0} z ${w.processedCount ?? wydatki.length} wydatków.`,
          nrs.length ? `Wiersze do pokazania użytkownikowi: ${lista(nrs)}.` : null,
          w.warningMessage ? `UWAGA: ${localizeErrorMessage(w.warningMessage, 'pl')}` : null,
        ].filter(Boolean).join(' ');
      })()
        .catch((error: unknown) => `Ponowne dopasowanie nie udało się: ${localizeErrorMessage(error instanceof Error ? error.message : String(error), 'pl')}`)
        .finally(() => {
          j.dopasowanie = null;
        });
      j.dopasowanie = praca;
      const w = await poczekaj(praca, k.czekajMs);
      return w ? w.wynik : `Dopasowanie trwa (${wydatki.length} wydatków). Sprawdź za chwilę: konwersja_stan.`;
    },
  }),
  narzedzie({
    nazwa: 'przeglad_podsumowanie',
    tytul: 'Podsumowanie decyzji',
    opis: 'Podsumowanie wszystkich decyzji przed utworzeniem pliku księgowego, z nieodczytanymi liniami wyciągu i kodem potwierdzenia dla przeglad_zakoncz. Pokaż je użytkownikowi w całości.',
    pola: { konwersja: KONWERSJA },
    wymagane: ['konwersja'],
    wykonaj: async (a, k) => {
      const { j, r } = await akceptacja(k, a.konwersja);
      const { kontrahenci, wrocily } = await odswiez(k, j, r);
      r.pokazanoNieodczytane = true;
      return [oWroconych(wrocily), podsumowanie(r, kontrahenci)].filter(Boolean).join('\n\n');
    },
  }),
  narzedzie({
    nazwa: 'przeglad_zakoncz',
    tytul: 'Utwórz plik księgowy',
    opis: 'Kończy akceptację i tworzy plik księgowy oraz podgląd. Wywołaj dopiero, gdy użytkownik zobaczył podsumowanie (przeglad_podsumowanie) i kazał utworzyć plik. Wymaga decyzji o każdym wierszu i kodu z podsumowania.',
    zapis: true,
    pola: {
      konwersja: KONWERSJA,
      kod: P.tekst('Kod potwierdzenia z ostatniego podsumowania.'),
      potwierdzam_nieodczytane: P.tak('true, gdy użytkownik wie, że wypisane w podsumowaniu nieodczytane linie musi zaksięgować ręcznie.'),
    },
    wymagane: ['konwersja', 'kod'],
    wykonaj: async (a, k) => {
      const { j, r } = await akceptacja(k, a.konwersja);
      wolnaRecenzja(j);
      j.konczy = true;
      const praca = (async (): Promise<string> => {
        const { kontrahenci, wrocily } = await odswiez(k, j, r);
        if (wrocily.length) throw new Odmowa(`Plik nie powstał. ${oWroconych(wrocily)}`);
        const brak = niezdecydowane(r);
        if (brak.length) throw new Odmowa(`Plik nie powstał: bez decyzji są wiersze ${lista(brak.map(nrWiersza))}.`);
        if (a.kod.trim().toLowerCase() !== kodDecyzji(r, kontrahenci)) {
          throw new Odmowa('Plik nie powstał: kod nie zgadza się z obecnymi decyzjami. Pokaż użytkownikowi świeże podsumowanie (przeglad_podsumowanie).');
        }
        const nieodczytane = opisNieodczytanych(r);
        if (nieodczytane && !(r.pokazanoNieodczytane && a.potwierdzam_nieodczytane === true)) {
          throw new Odmowa(`Plik nie powstał. ${nieodczytane}\nGdy użytkownik to potwierdzi, powtórz z potwierdzam_nieodczytane: true.`);
        }
        const w = await k.wywolaj<WynikKonwersji>(IPC_CHANNELS.FINALIZE_CONVERSION, [r.id, [...r.decyzje.values()]]);
        sprawdzWynik(w);
        j.stan = 'gotowe';
        j.outputPath = w.outputPath ?? null;
        if (w.recordError) j.uwagi.push(`plik powstał, ale nie zapisał się na Pulpicie: ${localizeErrorMessage(w.recordError, 'pl')}`);
        return opisKonwersji(k, j);
      })().finally(() => {
        j.konczy = false;
      });
      const w = await poczekaj(praca, k.czekajMs);
      if (w) return w.wynik;
      // Its failure is told by konwersja_stan: the acceptance is simply open again.
      praca.catch((error: unknown) => j.uwagi.push(`utworzenie pliku nie udało się: ${localizeErrorMessage(error instanceof Error ? error.message : String(error), 'pl')}`));
      return `${j.id}: plik jeszcze się zapisuje. Sprawdź za chwilę: konwersja_stan.`;
    },
  }),
  narzedzie({
    nazwa: 'plik_ksiegowy',
    tytul: 'Treść pliku księgowego',
    opis: 'Czyta gotowy plik: podgląd (co na jakie konto poszło) albo sam plik księgowy dla DOM.',
    pola: {
      konwersja_id: P.liczba('konwersja_id z gotowe_do_ksiegowania, wspolnota_miesiac albo konwersja_stan.'),
      ktory: { type: 'string', enum: ['podglad', 'ksiegowy'], description: 'Domyślnie podglad.' },
      od_linii: P.liczba('Domyślnie 1.'),
      ile: P.liczba('Ile linii, domyślnie 200, najwyżej 400.'),
    },
    wymagane: ['konwersja_id'],
    wykonaj: async (a, k) => {
      const wpis = (await k.wywolaj<ConversionHistory[]>(IPC_CHANNELS.GET_KS_KONWERSJE)).find((w) => w.id === a.konwersja_id);
      if (!wpis) throw new Odmowa(`Nie ma konwersji o konwersja_id ${a.konwersja_id}.`);
      if (!wpis.outputPath) throw new Odmowa('Ta pozycja nie ma pliku (oznaczenie ręczne albo błąd konwersji).');
      const sciezka = k.sprawdzSciezke(resolveOutputFilePath(wpis.outputPath, a.ktory === 'ksiegowy' ? 'accounting' : 'preview'));
      if (!sciezka || !k.istnieje(sciezka)) {
        throw new Odmowa('Tego pliku nie ma na tym komputerze. W FileFunky można go otworzyć z Pulpitu — aplikacja pobierze kopię z chmury.');
      }
      const linie = k.czytajPlik(sciezka, a.ktory === 'ksiegowy' ? 'win1250' : 'utf8').split(/\r?\n/);
      const od = Math.max(1, a.od_linii ?? 1);
      const ile = Math.min(400, Math.max(1, a.ile ?? 200));
      const strona = linie.slice(od - 1, od - 1 + ile);
      return `${path.basename(sciezka)} — linie ${od}–${od - 1 + strona.length} z ${linie.length}\nŚcieżka: ${sciezka}\n\n${strona.join('\n')}`;
    },
  }),
];

// ---------------------------------------------------------------------------
// The statements folder
// ---------------------------------------------------------------------------

const PROBLEMY_SKANU: Record<string, string> = {
  'unknown-account': 'konta nie ma przy żadnej wspólnocie',
  'no-account': 'w pliku nie widać numeru konta',
  'ambiguous-account': 'w pliku jest kilka znanych kont',
  'no-period': 'nie widać okresu',
  'unknown-bank': 'nieznany bank',
  'no-bank-row': 'nie ma takiego banku w Bankach',
  'unsupported-format': 'nieobsługiwany format',
  'parse-failed': 'nie udało się odczytać',
  'pdf-no-text': 'PDF bez tekstu (skan)',
  'read-failed': 'nie udało się otworzyć pliku',
};

function opisKonfliktu(c: ScanConflict): string {
  return [
    `- konflikt_id ${c.id}: ${c.kind === 'version' ? 'nowa wersja przypiętego wyciągu' : 'okres nakłada się na przypięty wyciąg'} — przypięty „${c.existing.fileName}” (${c.existing.periodFrom ?? '?'}–${c.existing.periodTo ?? '?'}${c.existingConverted ? ', JUŻ SKONWERTOWANY' : ''}), znaleziony „${c.found.fileName}” (${c.found.periodFrom ?? '?'}–${c.found.periodTo ?? '?'})`,
    c.narrower ? 'znaleziony obejmuje mniej dni, więc nie może zastąpić przypiętego' : null,
  ].filter(Boolean).join('; ');
}

function opisSkanu(r: ScanReport): string {
  const max = 40;
  const uciete = <T,>(xs: T[], f: (x: T) => string) => [...xs.slice(0, max).map(f), ...(xs.length > max ? [`- i jeszcze ${xs.length - max}`] : [])];
  return [
    `Skan folderu za ${mies(r.monthKey)}: przejrzano ${r.examined}, dodano ${r.added.length}.`,
    r.added.length ? `Dodane:\n${uciete(r.added, (f) => `- ${f.adresNazwa}: ${f.fileName}${f.kind === 'pdf' ? ' (PDF)' : ''}`).join('\n')}` : null,
    r.conflicts.length ? `DO ROZSTRZYGNIĘCIA (skan_rozstrzygnij):\n${r.conflicts.map(opisKonfliktu).join('\n')}` : null,
    r.errors.length ? `Z błędem:\n${uciete(r.errors, (f) => `- ${f.fileName}: ${localizeErrorMessage(f.errorMessage ?? 'błąd odczytu', 'pl')}`).join('\n')}` : null,
    r.unrecognized.length ? `Nierozpoznane:\n${uciete(r.unrecognized, (f) => `- ${f.fileName}: ${PROBLEMY_SKANU[f.problem] ?? f.problem}${f.detail ? ` (${f.detail})` : ''}`).join('\n')}` : null,
    r.renameFailures.length ? `Nie udało się zmienić nazwy:\n${uciete(r.renameFailures, (f) => `- ${f.relPath}: ${localizeErrorMessage(f.message, 'pl')}`).join('\n')}` : null,
  ].filter(Boolean).join('\n\n');
}

const BLEDY_SKANU: Record<string, string> = {
  'invalid-month': 'Nieprawidłowy miesiąc.',
  'no-folder': 'W FileFunky nie ustawiono folderu wyciągów (Ustawienia → Foldery).',
  'folder-missing': 'Folder wyciągów jest teraz niedostępny.',
  busy: 'Skan folderu już trwa w aplikacji. Spróbuj za chwilę.',
};

const narzedziaSkanu: Narzedzie[] = [
  narzedzie({
    nazwa: 'skan_folderu',
    tytul: 'Skanuj folder wyciągów',
    opis: 'Przegląda folder wyciągów i przypina nowe pliki do wspólnot w wybranym miesiącu; może nadać plikom porządne nazwy, jak przycisk „Skanuj folder”.',
    zapis: true,
    pola: { miesiac: P.miesiac },
    wykonaj: async (a, k) => {
      const m = miesiacLubBiezacy(a.miesiac);
      const juz = k.stan.skan;
      if (juz && !juz.gotowe && juz.miesiac !== m) throw new Odmowa(`Trwa jeszcze skan za ${mies(juz.miesiac)}. Poczekaj na jego koniec.`);
      if (!juz || juz.gotowe) {
        const skan = { miesiac: m, gotowe: false, wynik: Promise.resolve('') };
        skan.wynik = k
          .wywolaj<{ success: boolean; error?: string; report?: ScanReport }>(IPC_CHANNELS.SCAN_KS_PLIKI, [m])
          .then((w) => {
            if (!w.success || !w.report) throw new Odmowa(BLEDY_SKANU[w.error ?? ''] ?? localizeErrorMessage(w.error ?? 'Skan się nie udał.', 'pl'));
            return opisSkanu(w.report);
          });
        k.stan.skan = skan;
        // The report of a scan that outlived its call waits for the next one.
        skan.wynik.catch(() => {
          if (k.stan.skan === skan) k.stan.skan = null;
        });
      }
      const skan = k.stan.skan!;
      const w = await poczekaj(skan.wynik, k.czekajMs);
      if (!w) return `Skan za ${mies(m)} jeszcze trwa. Wywołaj skan_folderu dla tego samego miesiąca jeszcze raz, żeby zobaczyć wynik.`;
      skan.gotowe = true;
      return w.wynik;
    },
  }),
  narzedzie({
    nazwa: 'skan_rozstrzygnij',
    tytul: 'Rozstrzygnij konflikty skanu',
    opis: 'Rozstrzyga konflikty ze skanu folderu: zastap (nowy plik zamiast przypiętego), zostaw (przypięty zostaje), dodaj (oba).',
    zapis: true,
    kasuje: true,
    pola: {
      rozstrzygniecia: {
        type: 'array',
        minItems: 1,
        items: {
          type: 'object',
          properties: { konflikt_id: { type: 'string', minLength: 1 }, decyzja: { type: 'string', enum: ['zastap', 'zostaw', 'dodaj'] } },
          required: ['konflikt_id', 'decyzja'],
          additionalProperties: false,
        },
      },
    },
    wymagane: ['rozstrzygniecia'],
    wykonaj: async (a, k) => {
      const NA = { zastap: 'replace', zostaw: 'keep', dodaj: 'add' } as const;
      const w = await k.wywolaj<{ applied: number; failed: { relPath: string; message: string }[] }>(IPC_CHANNELS.RESOLVE_KS_SCAN, [
        (a.rozstrzygniecia as { konflikt_id: string; decyzja: keyof typeof NA }[]).map((x) => ({ id: x.konflikt_id, decision: NA[x.decyzja] })),
      ]);
      return [`Rozstrzygnięto: ${w.applied}.`, ...w.failed.map((f) => `Nie udało się: ${f.relPath}: ${localizeErrorMessage(f.message, 'pl')}`)].join('\n');
    },
  }),
  narzedzie({
    nazwa: 'odepnij_plik',
    tytul: 'Odepnij plik',
    opis: 'Odpina plik (wyciąg albo PDF) od miesiąca na Pulpicie. Plik na dysku zostaje, następny skan może go znów przypiąć.',
    zapis: true,
    kasuje: true,
    pola: { plik_id: P.liczba('plik_id z gotowe_do_ksiegowania albo wspolnota_miesiac.') },
    wymagane: ['plik_id'],
    wykonaj: async (a, k) => {
      const plik = ((await k.zrodla.pulpit()).pliki ?? []).find((p) => p.id === a.plik_id);
      if (!plik) throw new Odmowa(`Nie ma pliku o plik_id ${a.plik_id}.`);
      await k.wywolaj(IPC_CHANNELS.DELETE_KS_PLIK, [plik.id]);
      return `Odpięto ${plik.fileName} (${plik.adresNazwa}, ${mies(plik.monthKey)}).`;
    },
  }),
];

// ---------------------------------------------------------------------------
// Marks on the Pulpit
// ---------------------------------------------------------------------------

/** The community's group in a month, for tools that write by its name. */
async function grupa(k: Kontekst, a: { wspolnota_id: number; miesiac?: string }) {
  const m = miesiacLubBiezacy(a.miesiac);
  const obraz = await obrazPulpitu(k);
  return { m, obraz, g: grupaWspolnoty(obraz, m, a.wspolnota_id) };
}

async function uzytkownik(k: Kontekst, email: string): Promise<AppUser> {
  const osoba = (await k.zrodla.uzytkownicy()).find((u) => norm(u.email) === norm(email));
  if (!osoba) throw new Odmowa(`Nie ma użytkownika FileFunky „${email}”.`);
  return osoba;
}

function wierszPulpitu(obraz: ObrazPulpitu, id: number): BookingRow {
  const r = obraz.wiersze.find((x) => x.entry.id === id);
  if (!r) throw new Odmowa(`Nie ma pliku księgowego o konwersja_id ${id}.`);
  return r;
}

const nazwaWiersza = (r: BookingRow) => `${r.adresNazwa ?? 'bez wspólnoty'}, ${r.entry.fileName}`;

const narzedziaPulpitu: Narzedzie[] = [
  narzedzie({
    nazwa: 'oznacz_w_dom',
    tytul: 'Oznacz jako zaksięgowane w DOM',
    opis: 'Zaznacza (lub odznacza) pliki księgowe jako wgrane do DOM. To tylko znacznik na Pulpicie: do DOM wgrywa plik człowiek. Zaznaczaj, gdy użytkownik mówi, że to zrobił.',
    zapis: true,
    pola: {
      konwersja_ids: P.ids('konwersja_id plików.'),
      zaksiegowane: P.tak('true: jest w DOM; false: zdejmij oznaczenie.'),
      mimo_ostrzezen: P.mimo,
    },
    wymagane: ['konwersja_ids', 'zaksiegowane'],
    wykonaj: async (a, k) => {
      const ids = [...new Set<number>(a.konwersja_ids)];
      const obraz = await obrazPulpitu(k);
      const typy = await k.zrodla.typyKont();
      const wiersze = ids.map((id) => wierszPulpitu(obraz, id));
      const uwagi: string[] = [];
      for (const r of wiersze) {
        if (r.manual) throw new Odmowa(`${nazwaWiersza(r)}: to ręczne oznaczenie — zdejmuje je cofnij_reczne.`);
        if (r.discarded) throw new Odmowa(`${nazwaWiersza(r)}: ten plik jest odrzucony, najpierw trzeba go przywrócić (odrzuc_konwersje).`);
        if (!r.isBooking) throw new Odmowa(`${nazwaWiersza(r)}: ta konwersja się nie udała, nie ma pliku.`);
        if (!a.zaksiegowane || !r.monthKey) continue;
        const g = obraz.miesiac(r.monthKey).find((x) => x.rows.some((y) => y.entry.id === r.entry.id));
        if (!g) continue;
        const konto = conversionAccount(r, typy);
        const s = g.statements.find((x) => x.conversions.some((y) => y.entry.id === r.entry.id));
        const drugi = s?.conversions.find((y) => {
          if (y.entry.id === r.entry.id || y.discarded || !(y.bookedInDom || ids.includes(y.entry.id))) return false;
          const inne = conversionAccount(y, typy);
          return !konto || !inne || conversionAccountLabel(konto) === conversionAccountLabel(inne);
        });
        if (drugi) uwagi.push(`${nazwaWiersza(r)}: ten sam wyciąg jest już w DOM z innego pliku (konwersja_id ${drugi.entry.id}) — możliwe podwójne księgowanie`);
        const wDom = overlapsOfFiles(g, { conversionIds: [r.entry.id] }).filter((o) => o.first.inDom || o.second.inDom);
        if (wDom.length) uwagi.push(`${nazwaWiersza(r)}: nakłada się na wyciąg będący w DOM: ${opisNakladania(wDom)}`);
      }
      ostrzez(k, `dom ${ids.join(',')}`, uwagi, a.mimo_ostrzezen);
      const w = await k.wywolaj<{ success: boolean; error?: string; updated?: number }>(IPC_CHANNELS.SET_KS_BOOKED_IN_DOM, [ids, a.zaksiegowane]);
      sprawdzWynik(w);
      return `${a.zaksiegowane ? 'Oznaczono jako wgrane do DOM' : 'Zdjęto oznaczenie DOM'}:\n${wiersze.map((r) => `- ${nazwaWiersza(r)}`).join('\n')}`;
    },
  }),
  narzedzie({
    nazwa: 'oznacz_plik_zaksiegowany',
    tytul: 'Wyciąg zaksięgowany poza aplikacją',
    opis: 'Oznacza przypięty wyciąg jako zaksięgowany w DOM bez konwersji w FileFunky (ręcznie).',
    zapis: true,
    pola: { plik_id: P.liczba('plik_id wyciągu.'), mimo_ostrzezen: P.mimo },
    wymagane: ['plik_id'],
    wykonaj: async (a, k) => {
      const obraz = await obrazPulpitu(k);
      const plik = (obraz.dane.pliki ?? []).find((p) => p.id === a.plik_id);
      if (!plik || plik.kind !== 'statement') throw new Odmowa(`Nie ma wyciągu o plik_id ${a.plik_id}.`);
      const g = plik.adresId != null ? grupaWspolnoty(obraz, plik.monthKey, plik.adresId) : null;
      const s = g?.statements.find((x) => x.plik.id === plik.id);
      if (s?.conversion) throw new Odmowa(`${plik.fileName} ma już plik księgowy (konwersja_id ${s.conversion.entry.id}) — użyj oznacz_w_dom.`);
      const wDom = g ? overlapsOfFiles(g, { plikIds: [plik.id] }).filter((o) => o.first.inDom || o.second.inDom) : [];
      ostrzez(k, `plik ${plik.id}`, wDom.length ? [`nakłada się na wyciąg będący w DOM: ${opisNakladania(wDom)}`] : [], a.mimo_ostrzezen);
      sprawdzWynik(await k.wywolaj(IPC_CHANNELS.MARK_KS_PLIK_BOOKED, [plik.id]));
      return `Oznaczono ręcznie jako zaksięgowany: ${plik.adresNazwa}, ${plik.fileName}.`;
    },
  }),
  narzedzie({
    nazwa: 'cofnij_reczne',
    tytul: 'Cofnij ręczne oznaczenie',
    opis: 'Zdejmuje ręczne oznaczenie „zaksięgowany” z wyciągu (konwersja_id pozycji „ręczne oznaczenie”).',
    zapis: true,
    pola: { konwersja_id: P.liczba('konwersja_id ręcznego oznaczenia.') },
    wymagane: ['konwersja_id'],
    wykonaj: async (a, k) => {
      const r = wierszPulpitu(await obrazPulpitu(k), a.konwersja_id);
      if (!r.manual) throw new Odmowa(`${nazwaWiersza(r)}: to nie jest ręczne oznaczenie.`);
      sprawdzWynik(await k.wywolaj(IPC_CHANNELS.UNDO_KS_MANUAL, [r.entry.id]));
      return `Cofnięto ręczne oznaczenie: ${nazwaWiersza(r)}.`;
    },
  }),
  narzedzie({
    nazwa: 'odrzuc_konwersje',
    tytul: 'Odrzuć albo przywróć plik księgowy',
    opis: 'Odrzuca plik księgowy (nie będzie wgrywany; wyciąg można skonwertować ponownie) albo przywraca odrzucony.',
    zapis: true,
    pola: { konwersja_id: P.liczba('konwersja_id pliku.'), odrzucony: P.tak('true: odrzuć; false: przywróć.') },
    wymagane: ['konwersja_id', 'odrzucony'],
    wykonaj: async (a, k) => {
      const r = wierszPulpitu(await obrazPulpitu(k), a.konwersja_id);
      if (r.manual) throw new Odmowa('To ręczne oznaczenie — zdejmuje je cofnij_reczne.');
      if (a.odrzucony && r.bookedInDom) throw new Odmowa(`${nazwaWiersza(r)} jest oznaczony jako wgrany do DOM. Najpierw trzeba zdjąć to oznaczenie.`);
      sprawdzWynik(await k.wywolaj(IPC_CHANNELS.SET_KS_DISCARDED, [r.entry.id, a.odrzucony]));
      return `${a.odrzucony ? 'Odrzucono' : 'Przywrócono'}: ${nazwaWiersza(r)}.`;
    },
  }),
  narzedzie({
    nazwa: 'nieksiegowalna',
    tytul: 'Nieksięgowalna w miesiącu',
    opis: 'Oznacza wspólnotę jako nieksięgowalną w jednym miesiącu (nie ma czego księgować) albo zdejmuje to oznaczenie.',
    zapis: true,
    pola: { wspolnota_id: P.wspolnota, miesiac: P.miesiac, nieksiegowalna: P.tak('true: oznacz; false: zdejmij.') },
    wymagane: ['wspolnota_id', 'miesiac', 'nieksiegowalna'],
    wykonaj: async (a, k) => {
      const { m, g } = await grupa(k, a);
      sprawdzWynik(
        a.nieksiegowalna
          ? await k.wywolaj(IPC_CHANNELS.ADD_KS_NIEKSIEGOWALNE, [m, g.adresId, jakAdres(g)])
          : await k.wywolaj(IPC_CHANNELS.REMOVE_KS_NIEKSIEGOWALNE, [m, jakAdres(g)]),
      );
      return `${g.nazwa}, ${mies(m)}: ${a.nieksiegowalna ? 'oznaczona jako nieksięgowalna' : 'znów do księgowania'}.`;
    },
  }),
  narzedzie({
    nazwa: 'przypisz',
    tytul: 'Przypisz księgowanie',
    opis: 'Ustala, kto księguje wspólnotę w miesiącu. Pusty e-mail zdejmuje przypisanie.',
    zapis: true,
    pola: { wspolnota_id: P.wspolnota, miesiac: P.miesiac, email: P.opcTekst('E-mail użytkownika FileFunky (lista: osoby); pusty zdejmuje przypisanie.') },
    wymagane: ['wspolnota_id', 'miesiac', 'email'],
    wykonaj: async (a, k) => {
      const { m, g } = await grupa(k, a);
      const osoba = a.email.trim() ? await uzytkownik(k, a.email) : null;
      sprawdzWynik(await k.wywolaj(IPC_CHANNELS.SET_KS_PRZYPISANIE, [m, g.adresId, jakAdres(g), osoba?.email ?? null]));
      return `${g.nazwa}, ${mies(m)}: ${osoba ? `księguje ${osoba.displayName || osoba.email}` : 'bez przypisania'}.`;
    },
  }),
  narzedzie({
    nazwa: 'osoby',
    tytul: 'Osoby w FileFunky',
    opis: 'Użytkownicy FileFunky z e-mailami, do przypisywania.',
    wykonaj: async (_a, k) => (await k.zrodla.uzytkownicy()).map((u) => `- ${u.displayName || u.email} — ${u.email}`).join('\n') || 'Brak.',
  }),
  narzedzie({
    nazwa: 'priorytet_ustaw',
    tytul: 'Ustaw priorytet',
    opis: 'Dodaje wspólnotę do kolejki priorytetów miesiąca albo zmienia notatkę priorytetu.',
    zapis: true,
    pola: { wspolnota_id: P.wspolnota, miesiac: P.miesiac, notatka: P.opcTekst('Dlaczego pilne.') },
    wymagane: ['wspolnota_id'],
    wykonaj: async (a, k) => {
      const { m, g } = await grupa(k, a);
      if (g.priority) {
        if (a.notatka === undefined) return `${g.nazwa} jest już w priorytetach (nr ${g.priorityRank}).`;
        sprawdzWynik(await k.wywolaj(IPC_CHANNELS.SET_KS_PRIORYTET_NOTATKA, [g.priority.id, a.notatka, g.priority.mentions ?? []]));
        return `${g.nazwa}: zmieniono notatkę priorytetu.`;
      }
      sprawdzWynik(await k.wywolaj(IPC_CHANNELS.ADD_KS_PRIORYTET, [m, g.adresId, jakAdres(g), a.notatka ?? '']));
      return `${g.nazwa}: dodano do priorytetów za ${mies(m)}.`;
    },
  }),
  narzedzie({
    nazwa: 'priorytet_usun',
    tytul: 'Zdejmij priorytet',
    opis: 'Zdejmuje wspólnotę z kolejki priorytetów miesiąca.',
    zapis: true,
    pola: { wspolnota_id: P.wspolnota, miesiac: P.miesiac },
    wymagane: ['wspolnota_id'],
    wykonaj: async (a, k) => {
      const { m, g } = await grupa(k, a);
      if (!g.priority) throw new Odmowa(`${g.nazwa} nie jest w priorytetach za ${mies(m)}.`);
      sprawdzWynik(await k.wywolaj(IPC_CHANNELS.REMOVE_KS_PRIORYTET, [g.priority.id]));
      return `${g.nazwa}: zdjęto z priorytetów za ${mies(m)}.`;
    },
  }),
  narzedzie({
    nazwa: 'priorytety_kolejnosc',
    tytul: 'Kolejność priorytetów',
    opis: 'Ustawia kolejność priorytetów miesiąca. Podaj wszystkie wspólnoty z priorytetem, od najpilniejszej.',
    zapis: true,
    pola: { miesiac: P.miesiac, wspolnota_ids: P.ids('Wszystkie wspólnoty z priorytetem w nowej kolejności.') },
    wymagane: ['miesiac', 'wspolnota_ids'],
    wykonaj: async (a, k) => {
      const grupy = (await obrazPulpitu(k)).miesiac(a.miesiac).filter((g) => g.priority);
      const nowe = (a.wspolnota_ids as number[]).map((id) => {
        const g = grupy.find((x) => x.adresId === id);
        if (!g) throw new Odmowa(`Wspólnota ${id} nie ma priorytetu za ${mies(a.miesiac)}.`);
        return g;
      });
      if (new Set(nowe).size !== grupy.length || nowe.length !== grupy.length) {
        throw new Odmowa(`Podaj wszystkie wspólnoty z priorytetem, każdą raz: ${grupy.map((g) => `${g.nazwa} (${g.adresId})`).join(', ')}.`);
      }
      sprawdzWynik(await k.wywolaj(IPC_CHANNELS.REORDER_KS_PRIORYTETY, [a.miesiac, nowe.map((g) => g.priority!.id)]));
      return `Kolejność za ${mies(a.miesiac)}:\n${nowe.map((g, i) => `${i + 1}. ${g.nazwa}`).join('\n')}`;
    },
  }),
  narzedzie({
    nazwa: 'uwaga_dodaj',
    tytul: 'Dodaj uwagę do wspólnoty',
    opis: 'Dodaje uwagę księgową do wspólnoty; widać ją na Pulpicie i przy konwersji, dopóki ktoś jej nie załatwi.',
    zapis: true,
    pola: { wspolnota_id: P.wspolnota, tresc: P.tekst('Treść uwagi.') },
    wymagane: ['wspolnota_id', 'tresc'],
    wykonaj: async (a, k) => {
      const adres = await wspolnota(k, a.wspolnota_id);
      sprawdzWynik(await k.wywolaj(IPC_CHANNELS.ADD_KS_UWAGA, [adres.id, adres.nazwa.trim(), a.tresc, []]));
      return `Dodano uwagę do ${adres.nazwa}.`;
    },
  }),
  narzedzie({
    nazwa: 'uwaga_zmien',
    tytul: 'Zmień treść uwagi',
    opis: 'Zmienia treść uwagi księgowej.',
    zapis: true,
    pola: { uwaga_id: P.liczba('uwaga_id z wspolnota_miesiac.'), tresc: P.tekst('Nowa treść.') },
    wymagane: ['uwaga_id', 'tresc'],
    wykonaj: async (a, k) => {
      const u = await uwaga(k, a.uwaga_id);
      sprawdzWynik(await k.wywolaj(IPC_CHANNELS.UPDATE_KS_UWAGA, [u.id, a.tresc, u.mentions ?? []]));
      return `Zmieniono uwagę (${u.adresNazwa}).`;
    },
  }),
  narzedzie({
    nazwa: 'uwaga_zalatw',
    tytul: 'Załatw uwagę',
    opis: 'Oznacza uwagę księgową jako załatwioną albo otwiera ją z powrotem.',
    zapis: true,
    pola: { uwaga_id: P.liczba('uwaga_id.'), zalatwiona: P.tak('true: załatwiona; false: znów otwarta.') },
    wymagane: ['uwaga_id', 'zalatwiona'],
    wykonaj: async (a, k) => {
      const u = await uwaga(k, a.uwaga_id);
      sprawdzWynik(await k.wywolaj(IPC_CHANNELS.SET_KS_UWAGA_RESOLVED, [u.id, a.zalatwiona]));
      return `Uwaga (${u.adresNazwa}): ${a.zalatwiona ? 'załatwiona' : 'znów otwarta'}.`;
    },
  }),
  narzedzie({
    nazwa: 'uwaga_usun',
    tytul: 'Usuń uwagę',
    opis: 'Usuwa uwagę księgową na stałe. Zwykle lepiej ją załatwić (uwaga_zalatw).',
    zapis: true,
    kasuje: true,
    pola: { uwaga_id: P.liczba('uwaga_id.') },
    wymagane: ['uwaga_id'],
    wykonaj: async (a, k) => {
      const u = await uwaga(k, a.uwaga_id);
      sprawdzWynik(await k.wywolaj(IPC_CHANNELS.DELETE_KS_UWAGA, [u.id]));
      return `Usunięto uwagę (${u.adresNazwa}): ${u.tresc}`;
    },
  }),
  narzedzie({
    nazwa: 'kontrole_ksiegowan',
    tytul: 'Kontrola księgowań',
    opis: 'PDF-y z paska „Kontrola księgowań”: czyje, za jaki okres, kto się nimi zajmuje i czy zrobione. Samych PDF-ów nie czyta.',
    pola: { tylko_otwarte: P.tak('Tylko niezrobione.') },
    wykonaj: async (a, k) => {
      const stan = await k.wywolaj<KsiegowaniaKontroleStan>(IPC_CHANNELS.GET_KS_KONTROLE);
      const wybrane = stan.kontrole.filter((x) => !a.tylko_otwarte || !x.zrobioneAt).slice(0, 60);
      return wybrane.length
        ? wybrane.map((x) => `- kontrola_id ${x.id}: ${x.nazwa} | ${x.okres} | księgowania: ${x.email} | ${x.przypisanyEmail ? `zajmuje się: ${x.przypisanyEmail}` : 'nikt nie wziął'} | ${x.zrobioneAt ? `zrobione ${dzienLokalny(x.zrobioneAt)}` : 'do zrobienia'}`).join('\n')
        : 'Brak kontroli księgowań.';
    },
  }),
  narzedzie({
    nazwa: 'kontrola_ustaw',
    tytul: 'Kontrola: zrobione, osoba',
    opis: 'Oznacza kontrolę księgowań jako zrobioną (lub nie) albo przypisuje ją osobie; pusty e-mail zdejmuje osobę.',
    zapis: true,
    pola: { kontrola_id: P.liczba('kontrola_id z kontrole_ksiegowan.'), zrobione: P.tak('Czy zrobiona.'), email: P.opcTekst('Kto się nią zajmuje.') },
    wymagane: ['kontrola_id'],
    wykonaj: async (a, k) => {
      if (a.zrobione === undefined && a.email === undefined) throw new Odmowa('Podaj, co zmienić: zrobione albo email.');
      const kontrola = (await k.wywolaj<KsiegowaniaKontroleStan>(IPC_CHANNELS.GET_KS_KONTROLE)).kontrole.find((x) => x.id === a.kontrola_id);
      if (!kontrola) throw new Odmowa(`Nie ma kontroli o kontrola_id ${a.kontrola_id}.`);
      const osoba = a.email?.trim() ? await uzytkownik(k, a.email) : null;
      const zmiany: string[] = [];
      if (a.email !== undefined) {
        sprawdzWynik(await k.wywolaj(IPC_CHANNELS.SET_KS_KONTROLA_OSOBA, [kontrola.id, osoba?.email ?? null]));
        zmiany.push(osoba ? `zajmuje się ${osoba.displayName || osoba.email}` : 'bez osoby');
      }
      if (a.zrobione !== undefined) {
        sprawdzWynik(await k.wywolaj(IPC_CHANNELS.SET_KS_KONTROLA_DONE, [kontrola.id, a.zrobione]));
        zmiany.push(a.zrobione ? 'zrobiona' : 'do zrobienia');
      }
      return `${kontrola.nazwa}: ${zmiany.join(', ')}.`;
    },
  }),
];

async function uwaga(k: Kontekst, id: number) {
  const u = ((await k.zrodla.pulpit()).uwagi ?? []).find((x) => x.id === id);
  if (!u) throw new Odmowa(`Nie ma uwagi o uwaga_id ${id}.`);
  return u;
}

export const narzedziaKsiegowe: Narzedzie[] = [...narzedziaKonwersji, ...narzedziaPrzegladu, ...narzedziaSkanu, ...narzedziaPulpitu];
