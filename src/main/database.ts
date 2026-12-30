import Store from 'electron-store';
import log from 'electron-log';
import path from 'path';
import { app } from 'electron';
import { openSecret, sealSecret } from './secretStorage';
import { legacyTyp, OWN_TRANSFER_TYP, ownTransferTakenBy } from '../shared/own-transfer';
import {
  Bank,
  ConversionHistory,
  AppSettings,
  Kontrahent,
  Adres,
  KontrahentTyp,
  ApartmentMapping,
  KontoTyp,
  BackupData,
  BackupSectionKey,
  PORTABLE_SETTINGS,
  PortableSettings,
  OdczytyHistoryEntry,
  PodpisHistoriaEntry,
  PodpisHistoriaPlik,
  ZgnJednostka,
  ZgnPelnomocnik,
  ZarzadOsoba,
  SpotkanieZarzadOsoba,
  MailingPole,
  MailingPoleTyp,
  MailingSzablon,
  MailingHistoryEntry,
  MailingSmtpConfig,
  AppUser,
  AppUserName,
  NotificationPrefsRow,
  SpotkanieTyp,
  SpotkanieLokalizacja,
  Spotkanie,
  SpotkanieInput,
  SpotkanieMailing,
  SpotkanieTerminStatus,
  SpotkanieMaterialyStatus,
  SPOTKANIE_MATERIALY_STATUSES,
  SpotkanieUczestnik,
  Zadanie,
  ZadanieInput,
  ZadaniePatch,
  ZadanieStatus,
  ZadanieZalacznik,
  ZadanieKomentarz,
  ZadanieKomentarzInput,
  PocztaKomentarz,
  PocztaKomentarzInput,
  CzatGrupaInput,
  CzatNowa,
  CzatObecnosc,
  CzatOdczyt,
  CzatRozmowa,
  CzatWiadomosc,
  CzatZalacznik,
  CzatPlik,
  CzatZakres,
  ZadanieNotatka,
  ZADANIE_NOTATKA_MAX_LENGTH,
  ZadanieKomentarzPodsumowanie,
  ZADANIE_STATUSES,
  ZADANIE_PRIORYTETY,
  DEFAULT_ZADANIE_PRIORYTET,
  ZadaniePriorytet,
  ZADANIE_KOMENTARZ_MAX_LENGTH,
  KsiegowaniePriorytet,
  KsiegowaniePrzypisanie,
  KsiegowanieNieksiegowalne,
  KsiegowanieUwaga,
  KsiegowaniePlik,
  MailingAdresaci,
  MailingOdbiorca,
  MailingTypDef,
  MAILING_TYP_ZAWIADOMIENIE,
  MAILING_TYP_ZAWIADOMIENIE_NAZWA,
  MAILING_TYP_UCHWALA,
  MAILING_TYP_UCHWALA_NAZWA,
  Zebranie,
  ZebranieInput,
  ZebranieStatus,
  ZEBRANIE_DOKUMENTY,
  ZebranieDokumentKlucz,
  ZebranieGotowe,
  ZebranieWersja,
  ZebranieWersjaInput,
  ZebranieMaterial,
  ZEBRANIE_STATUSES,
  PlanGospodarczy,
  PlanSprawozdanieMeta,
  PlanWlasny,
  PodatekNieruchomosci,
  PodatekNieruchomosciDane,
  PodatekPobranie,
  PodatkiStawki,
  PodatkiStawkiDane,
  AdresyZasilenieResult,
  PodatekCit,
  PodatekCitDane,
  PodatkiCitUstawienia,
  PodpisSlad,
  Sprawozdanie,
  SprawozdanieWstepTekst,
  SprawozdanieLaczenie,
  SprawozdanieGrupowanie,
  SprawozdanieZapisane,
  ZebraniaUstawienia,
  ZebraniaWspolnota,
  ZebranieDokument,
  ZebranieSprawozdanie,
} from '../shared/types';
import type { ArchiwumPlik, ArchiwumZrodlo, PlanExpected, ZebranieStatusRow } from '../shared/types';
import { ARCHIWUM_OBIEKT, type WierszPorzadkow } from '../shared/archiwum';
import { normalizePlan, normalizePobrania, normalizeUstawienia } from '../shared/plan-gospodarczy';
import { normalizujUstawieniaPulpitu, type PulpitUstawienia } from '../shared/pulpit';
import { daneNaKolejnyRok, normalizeDane, normalizeStawki, tylkoCyfry } from '../shared/podatki';
import { daneCitNaKolejnyRok, normalizeCitUstawienia, normalizeDaneCit, oznaczAutorowRegul } from '../shared/podatki-cit';
import { normalizeIdentyfikacja, zasilZDn1 } from '../shared/adres-identyfikacja';
import { normalizePowierzchnie } from '../shared/adres-powierzchnie';
import { normalizeStatementFacts, type StatementFacts } from '../shared/statement-facts';
import {
  ADRES_DOKUMENT_OBIEKT,
  ADRES_DOKUMENT_RODZAJE,
  normalizeDokumentOpis,
  type AdresDokument,
  type AdresDokumentyStan,
} from '../shared/adres-dokumenty';
import { KONTROLA_OBIEKT, type KsiegowaniaKontroleStan, type KsiegowanieKontrola } from '../shared/ksiegowania-kontrole';
import { normalizePozewDane } from '../shared/pozwy';
import {
  PRZEGLAD_ZALACZNIK_OBIEKT,
  dzienPrzegladu,
  normalizePrzeglad,
  normalizePrzegladTyp,
  normalizePrzegladWspolnota,
  type Przeglad,
  type PrzegladTyp,
  type PrzegladWspolnota,
  type PrzegladZalacznik,
  type PrzegladyStan,
} from '../shared/przeglady';
import type { Pozew, PozewDane, PozewSkrot, PozewStatus, PozwyStawka, PozwyStawkaZapis, PozwyStawkiStan } from '../shared/pozwy';
import {
  PitDane,
  PitOsoba,
  PitZlozone,
  PodatekPit,
  daneNaKolejnyRok as daneNaKolejnyRokPit,
  normalizeDanePit,
} from '../shared/podatki-pit';
import {
  PodatekZusPlatnik,
  PodatekZusRozliczenie,
  ZusPlatnikDane,
  ZusRozliczenieDane,
  ZusZnak,
  normalizeDaneRozliczenia,
  normalizeDaneZusPlatnika,
} from '../shared/podatki-zus';
import {
  SPRAWOZDANIE_ODLACZONE,
  isSprawozdanieOdlaczone,
  normalizeSprawozdanieDane,
  normalizeSprawozdanieMeta,
  normalizePlanSprawozdanieMeta,
  normalizeWstepTekst,
  sprawozdanieZKopii,
  normalizeLaczenia,
  zebranieSprawozdanie,
  ZebranieSprawozdanieMeta,
} from '../shared/sprawozdanie';
import {
  copyMaterialyForRevision,
  gotoweForStatus,
  latestWersja,
  materialyTargetForWersja,
  nextWersjaNumber,
  normalizeGotowe,
  normalizeMaterialy,
  sortWersje,
  wersjaStatusFromGotowe,
  ZEBRANIE_WERSJA_NAZWA_MAX,
  zebranieStatusFromMaterialy,
  materialyZeSzablonu,
  materialySzablonu,
  zrodloSzablonu,
} from '../shared/zebrania';
import { randomUUID } from 'crypto';
import { AppError, type AppErrorCode } from '../shared/app-errors';
import { isServerUnreachable } from './adminPassword';
import {
  CZAT_MAX_LENGTH,
  CZAT_OGOLNY_ID,
  CZAT_STORAGE_KEY,
  CZAT_STRONA,
  CZAT_ZALACZNIKI_MAX,
  toSamoNadanie,
  type CzatNadanie,
} from '../shared/czat';
import {
  POCZTA_MAX_PROB_AI,
  POCZTA_STATUSY,
  POCZTA_WSPOLNA,
  granicaKosza,
  granicaRetencji,
  type PocztaAiKarta,
  type PocztaHistoriaNadawcy,
  type PocztaLicznik,
  type PocztaNowaWiadomosc,
  type PocztaSkrzynkaStan,
  type PocztaSkanStan,
  type PocztaStatus,
  type PocztaWiadomosc,
  type PocztaWiadomoscSzczegoly,
} from '../shared/poczta';
import { getSupabase, onTableWrite } from './supabaseClient';
import * as asystentBaza from './asystent/baza';
import { normalizujLimit as normalizujLimitAsystenta, resolveAsystentModel } from '../shared/asystent/modele';
import { removeAttachments, uploadChatFile } from './zadaniaStorage';
import { ZADANIE_ATTACHMENT_MAX_BYTES, ZADANIE_STORAGE_KEY, isValidDayKey } from '../shared/zadania';
import { NOTIFICATION_DEFS } from '../shared/notifications';
import type { NotificationId, NotificationPrefs } from '../shared/notifications';
import { normalizeAccount } from '../shared/account-extractor';
import {
  applyAutoCertainty,
  canBeCertain,
  certaintyFor,
  RuleCertaintyChange,
  sanitizeApartmentMappings,
  takeCertaintyBack,
  withStoredTrust,
} from '../shared/apartment-mapping';
import type { RuleEvent } from '../shared/rule-trust';
import { DEFAULT_AI_MODEL, resolveAiModel } from '../shared/ai-models';
import { EDeklaracjeSrodowisko, EDeklaracjeWysylka, normalizeSrodowisko } from '../shared/e-deklaracje';
import { WysylkaRozstrzygniecie, czekaNaUpo, niepewnaOtwarta } from '../shared/e-deklaracje';
import { ZusSrodowisko, ZusWysylka, blokujeDokument, kluczWysylki, normalizeDaneWysylki, normalizeZusSrodowisko } from '../shared/zus-ewd';

// Settings remain machine-local: dark mode, folder paths, language, etc. are
// per-user-machine UI prefs that shouldn't sync across installs.
interface SettingsStoreSchema {
  settings: {
    outputFolder: string;
    impexFolder: string;
    swrkFolder: string;
    statementsFolder: string;
    darkMode: boolean;
    language: 'pl' | 'en';
    aiConfidenceThreshold: number;
    alwaysUseAI: boolean;
    /** Claude model for every AI call; see `getAiModel`. */
    aiModel: string;
    skipUserApproval: boolean;
    contractorSortOrder: 'name-asc' | 'name-desc' | 'account-asc' | 'account-desc';
    sidebarCollapsed: boolean;
    bookingsMonth: string;
    /** Kalendarz: instant hover card over a meeting in the month grid. */
    calendarHoverCard: boolean;
    /** Release-notes version already shown on this machine ('' = never). */
    lastSeenVersion: string;
    /** Mailing: SMTP of the mailbox we send from. Never leaves this machine. */
    smtpHost: string;
    smtpPort: number;
    smtpSecure: boolean;
    smtpUser: string;
    smtpPass: string;
    smtpFromName: string;
    smtpBccSelf: boolean;
    /** Podatki → Nieruchomości: where DN-1 files go ('' = Downloads). */
    podatkiFolder: string;
    /** Podpis kwalifikowany: the card's PKCS#11 library picked by hand ('' = next to Szafir). */
    podpisBiblioteka: string;
    /** The e-Deklaracje gateway signed returns go to ('test' unless switched in Administracja). */
    eDeklaracjeSrodowisko: EDeklaracjeSrodowisko;
    /** ZUS's EWD service documents go to ('test' unless switched in Administracja). */
    zusSrodowisko: ZusSrodowisko;
  };
}

const BANK_COLS = 'id, name, converterId:converter_id, accountPrefixes:account_prefixes, createdAt:created_at';
const KONTRAHENT_COLS =
  'id, nazwa, kontoKontrahenta:konto_kontrahenta, nip, typ, typy, alternativeNames:alternative_names, nieaktywny, createdAt:created_at';

// Coerce a raw Supabase row's type info into the non-empty `typy` array the app
// model guarantees. Prefers the multi-value `typy` column; falls back to the
// legacy scalar `typ` for rows written before the multi-type migration.
function normalizeTypy(row: { typy?: unknown; typ?: unknown }): KontrahentTyp[] {
  if (Array.isArray(row.typy) && row.typy.length > 0) return row.typy as KontrahentTyp[];
  return [((row.typ as KontrahentTyp) || 'Kontrahent')];
}
const ADRES_COLS =
  'id, nazwa, alternativeNames:alternative_names, swrkIdentifiers:swrk_identifiers, accountNumbers:account_numbers, accountTypes:account_types, bankId:bank_id, apartmentMappings:apartment_mappings, zgnJednostkaId:zgn_jednostka_id, bezZgn:bez_zgn, zarzad, identyfikacja, powierzchnie, createdAt:created_at';
const ZGN_COLS = 'id, nazwa, email, createdAt:created_at';
const ADRES_DOKUMENT_COLS =
  'id, adresId:adres_id, adresNazwa:adres_nazwa, rodzaj, nazwa, numer, dataDokumentu:data_dokumentu, ' +
  'obiekt, rozmiar, dodanyBy:dodany_by, dodanyAt:dodany_at';
const PRZEGLAD_TYP_COLS =
  'id, nazwa, okresMiesiace:okres_miesiace, dniOstrzezenia:dni_ostrzezenia, opis, kolejnosc, ' +
  'createdBy:created_by, createdAt:created_at';
const PRZEGLAD_COLS =
  'id, typId:typ_id, adresId:adres_id, adresNazwa:adres_nazwa, dataPrzegladu:data_przegladu, ' +
  'terminNastepnego:termin_nastepnego, wykonawca, opis, dodanyBy:dodany_by, dodanyAt:dodany_at, ' +
  'zmienionyBy:zmieniony_by, zmienionyAt:zmieniony_at';
const PRZEGLAD_ZALACZNIK_COLS =
  'id, przegladId:przeglad_id, nazwa, obiekt, rozmiar, dodanyBy:dodany_by, dodanyAt:dodany_at';
const PRZEGLAD_WSPOLNOTA_COLS =
  'id, typId:typ_id, adresId:adres_id, adresNazwa:adres_nazwa, nieDotyczy:nie_dotyczy, ' +
  'terminReczny:termin_reczny, zmienionyBy:zmieniony_by, zmienionyAt:zmieniony_at';
const ZGN_PELNOMOCNIK_COLS =
  'id, jednostkaId:jednostka_id, imieNazwisko:imie_nazwisko, email, createdAt:created_at';
const MAILING_POLE_COLS =
  'id, nazwa, tekst, jednostka, typWartosci:typ_wartosci, typ, createdAt:created_at';
const MAILING_SZABLON_COLS =
  'id, nazwa, typ, temat, tresc, attachPdf:attach_pdf, tableFields:table_fields, createdAt:created_at';
const MAILING_HISTORY_COLS =
  'id, typ, templateName:template_name, status, errorMessage:error_message, adresId:adres_id, adresNazwa:adres_nazwa, jednostkaNazwa:jednostka_nazwa, jednostkaEmail:jednostka_email, subject, bodyHtml:body_html, bodyText:body_text, fieldValues:field_values, attachments, sentFrom:sent_from, sentAt:sent_at, spotkanieId:spotkanie_id, odbiorcy';
const MAILING_TYP_COLS = 'id, klucz, nazwa, opis, systemowy, adresaci, createdAt:created_at';
const ZEBRANIE_COLS =
  'id, spotkanieId:spotkanie_id, nazwa, adresId:adres_id, adresNazwa:adres_nazwa, ' +
  'lokalizacjaId:lokalizacja_id, lokalizacjaNazwa:lokalizacja_nazwa, ' +
  'lokalizacjaAdres:lokalizacja_adres, startsAt:starts_at, ' +
  'createdBy:created_by, createdAt:created_at, updatedAt:updated_at';
const ZEBRANIE_WERSJA_COLS =
  'id, zebranieId:zebranie_id, major, minor, nazwa, status, opis, materialy, gotowe, sprawozdanie, sprawozdanie_id, plan, ' +
  'createdBy:created_by, createdAt:created_at, updatedAt:updated_at, updatedBy:updated_by';
const SPRAWOZDANIE_LISTA_COLS =
  'id, nr_wsp, nazwa, okres_od, okres_do, plik_nazwa, imported_at, imported_by';
const KONTO_TYP_COLS =
  'id, name, bankAccountSymbol:bank_account_symbol, apartmentPrefix:apartment_prefix, isDefault:is_default, createdAt:created_at';
const HISTORY_COLS =
  'id, fileName:file_name, bankName:bank_name, converterName:converter_name, status, errorMessage:error_message, inputPath:input_path, outputPath:output_path, convertedAt:converted_at, adresId:adres_id, adresNazwa:adres_nazwa, bookedInDom:booked_in_dom, bookedInDomAt:booked_in_dom_at, bookedInDomBy:booked_in_dom_by';
const APP_USER_COLS_BASE =
  'id, email, displayName:display_name, firstName:first_name, lastName:last_name, createdAt:created_at';
const APP_USER_COLS_KOLOR = `${APP_USER_COLS_BASE}, color`;
const APP_USER_COLS_ZAKRES = `${APP_USER_COLS_KOLOR}, zakres`;
const APP_USER_COLS = `${APP_USER_COLS_ZAKRES}, pocztaWylaczona:poczta_wylaczona`;
const SPOTKANIE_TYP_COLS =
  'id, nazwa, kolor, opis, dniNaDokumenty:dni_na_dokumenty, createdAt:created_at';
const SPOTKANIE_LOKALIZACJA_COLS = 'id, nazwa, adres, opis, createdAt:created_at';
const SPOTKANIE_COLS =
  'id, nazwa, typId:typ_id, adresId:adres_id, adresNazwa:adres_nazwa, ' +
  'lokalizacjaId:lokalizacja_id, lokalizacjaNazwa:lokalizacja_nazwa, ' +
  'startsAt:starts_at, endsAt:ends_at, opis, uczestnicy, terminStatus:termin_status, ' +
  'terminWysylki:termin_wysylki, ' +
  'terminZmienionyAt:termin_zmieniony_at, terminZmienionyZ:termin_zmieniony_z, ' +
  'terminZmienionyBy:termin_zmieniony_by, ' +
  'terminZmianaOdczytanaAt:termin_zmiana_odczytana_at, ' +
  'terminZmianaOdczytanaBy:termin_zmiana_odczytana_by, ' +
  'materialyStatus:materialy_status, materialyZmienioneAt:materialy_zmienione_at, ' +
  'materialyZmienioneBy:materialy_zmienione_by, ' +
  'zgnJednostkaId:zgn_jednostka_id, zgnPelnomocnikId:zgn_pelnomocnik_id, zgnNazwa:zgn_nazwa, ' +
  'zarzad, ' +
  'createdBy:created_by, createdAt:created_at, updatedAt:updated_at';
/** Slim projection of a mailing send, as a meeting shows it. */
const SPOTKANIE_MAILING_COLS =
  'id, spotkanieId:spotkanie_id, templateName:template_name, status, ' +
  'errorMessage:error_message, adresNazwa:adres_nazwa, jednostkaNazwa:jednostka_nazwa, ' +
  'jednostkaEmail:jednostka_email, subject, attachments, sentFrom:sent_from, sentAt:sent_at';
const KS_PRIORYTET_COLS =
  'id, monthKey:month_key, adresId:adres_id, adresNazwa:adres_nazwa, position, notatka, notatkaBy:notatka_by, mentions, createdBy:created_by, createdAt:created_at';
const KS_PRZYPISANIE_COLS =
  'id, monthKey:month_key, adresId:adres_id, adresNazwa:adres_nazwa, email, assignedBy:assigned_by, assignedAt:assigned_at';
const KS_NIEKSIEGOWALNE_COLS =
  'id, monthKey:month_key, adresId:adres_id, adresNazwa:adres_nazwa, createdBy:created_by, createdAt:created_at';
const KS_PLIK_COLS =
  'id, monthKey:month_key, kind, status, errorMessage:error_message, adresId:adres_id, adresNazwa:adres_nazwa, ' +
  'accountNumber:account_number, accountTypeName:account_type_name, bankId:bank_id, bankName:bank_name, ' +
  'converterId:converter_id, relPath:rel_path, fileName:file_name, originalName:original_name, fileSize:file_size, ' +
  'fileMtime:file_mtime, fileHash:file_hash, ignoredHashes:ignored_hashes, periodFrom:period_from, periodTo:period_to, scannedAt:scanned_at, ' +
  'scannedBy:scanned_by';
/**
 * `ksiegowania_pliki.statement_facts` comes with ksiegowania-salda.sql. Until it
 * is run, a query naming it fails as a whole — so it is left out after the
 * first such failure and the pinned files load without their header facts.
 */
let ksPlikFactsColumn = true;
const ksPlikCols = (): string => (ksPlikFactsColumn ? `${KS_PLIK_COLS}, statementFacts:statement_facts` : KS_PLIK_COLS);
/** Run a `ksiegowania_pliki` query once more without the facts column when the database does not have it yet. */
async function withKsPlikFacts<T extends { error: { message: string } | null }>(run: () => PromiseLike<T>): Promise<T> {
  const asked = ksPlikFactsColumn;
  const result = await run();
  // `asked`, not the flag now: another query may have cleared it while this one ran.
  if (result.error && asked && missingColumn(result.error.message, ['statement_facts'])) {
    log.warn('[KSIEGOWANIA] column ksiegowania_pliki.statement_facts is missing — run ksiegowania-salda.sql');
    ksPlikFactsColumn = false;
    return run();
  }
  return result;
}
const KS_UWAGA_COLS =
  'id, adresId:adres_id, adresNazwa:adres_nazwa, tresc, mentions, createdBy:created_by, createdAt:created_at, resolvedAt:resolved_at, resolvedBy:resolved_by';
const ZADANIE_COLS =
  'id, tytul, opis, status, priorytet, pozycja, przypisanyEmail:przypisany_email, termin, zalaczniki, zarchiwizowane, ' +
  'spotkanieId:spotkanie_id, statusOd:status_od, ' +
  'createdBy:created_by, createdAt:created_at, updatedAt:updated_at, updatedBy:updated_by';
/** What the notifier needs of a card: no description, no files. */
const ZADANIE_NOTIFIER_COLS =
  'id, tytul, status, termin, zarchiwizowane, przypisanyEmail:przypisany_email, ' +
  'createdBy:created_by, createdAt:created_at, updatedAt:updated_at, updatedBy:updated_by';
const ZADANIE_KOMENTARZ_COLS =
  'id, zadanieId:zadanie_id, autorEmail:autor_email, tresc, mentions, createdAt:created_at';
const ZADANIE_NOTATKA_COLS = 'id, tresc, autorEmail:autor_email, createdAt:created_at';
const CZAT_COLS = 'id, autorEmail:autor_email, tresc, mentions, zalaczniki, createdAt:created_at';
const POCZTA_KOMENTARZ_COLS =
  'id, wiadomoscId:wiadomosc_id, autorEmail:autor_email, tresc, mentions, createdAt:created_at';
const POCZTA_COLS =
  'id, messageId:message_id, uid, uidvalidity, watekId:watek_id, odEmail:od_email, odNazwa:od_nazwa, doAdresy:do_adresy, temat, ' +
  'dataWiadomosci:data_wiadomosci, zalaczniki, rodzaj, status, przypisanyEmail:przypisany_email, przypisanaPrzez:przypisana_przez, ' +
  'przypisanaAt:przypisana_at, zadanieId:zadanie_id, adresId:adres_id, adresNazwa:adres_nazwa, zamknietaPrzez:zamknieta_przez, ' +
  'zamknietaAt:zamknieta_at, skrzynkaKlucz:skrzynka_klucz, skrzynkaNazwa:skrzynka_nazwa, wlascicielEmail:wlasciciel_email, ' +
  'przeniesionaPrzez:przeniesiona_przez, przeniesionaAt:przeniesiona_at, aiStatus:ai_status, aiProby:ai_proby, aiBlad:ai_blad, aiModel:ai_model, aiAt:ai_at, ai, ' +
  'maTresc:ma_tresc, createdAt:created_at, updatedAt:updated_at';
const POCZTA_SKRZYNKA_COLS =
  'klucz, wlascicielEmail:wlasciciel_email, adres, nazwa, uidvalidity, ostatniUid:ostatni_uid, postepZrobione:postep_zrobione, ' +
  'postepRazem:postep_razem, ostatniSkanAt:ostatni_skan_at, ostatniSkanKomputer:ostatni_skan_komputer, ' +
  'ostatniBlad:ostatni_blad, ostatniBladAt:ostatni_blad_at, dzierzawaKlucz:dzierzawa_klucz, ' +
  'dzierzawaKomputer:dzierzawa_komputer, dzierzawaDo:dzierzawa_do';
const POCZTA_SKAN_COLS =
  'skrzynka, dzierzawaKlucz:dzierzawa_klucz, dzierzawaOsoba:dzierzawa_osoba, dzierzawaKomputer:dzierzawa_komputer, ' +
  'dzierzawaDo:dzierzawa_do, uidvalidity, ostatniUid:ostatni_uid, postepZrobione:postep_zrobione, postepRazem:postep_razem, ' +
  'ostatniSkanAt:ostatni_skan_at, ostatniSkanOsoba:ostatni_skan_osoba, ostatniSkanKomputer:ostatni_skan_komputer, ' +
  'ostatniBlad:ostatni_blad, ostatniBladAt:ostatni_blad_at, porzadkiAt:porzadki_at';
const PODPIS_HISTORIA_COLS =
  'id, signedAt:signed_at, signedBy:signed_by, podmiot, wystawca, numerSeryjny:numer_seryjny, pliki, podpisanych, przerwano';
const ARCHIWUM_PLIK_COLS =
  'id, zrodlo, wpis, wpisAt:wpis_at, rola, nazwa, sciezka, klucz, sha256, obiekt, rozmiar, ' +
  'rozmiarOryginalu:rozmiar_oryginalu, gzip, adresNazwa:adres_nazwa, dodanyBy:dodany_by, dodanyAt:dodany_at';
const ODCZYTY_HISTORY_COLS =
  'id, supplier, status, errorMessage:error_message, outputDir:output_dir, sources:source_files, outputs:output_files, readingCount:reading_count, skippedCount:skipped_count, convertedAt:converted_at';

function unwrap<T>(data: T | null, error: { message: string } | null, context: string): T {
  if (error) throw new Error(`${context}: ${error.message}`);
  if (data === null) throw new Error(`${context}: no data returned`);
  return data;
}

// Fetches every row from a Supabase query in fixed-size pages. PostgREST's
// server-side `db-max-rows` (1000 on Supabase by default) caps a single
// `.range()` response, so we loop until we get a short page.
async function fetchAllPaged<T>(
  context: string,
  buildQuery: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const PAGE = 1000;
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await buildQuery(from, from + PAGE - 1);
    if (error) throw new Error(`${context}: ${error.message}`);
    const rows = data ?? [];
    out.push(...rows);
    if (rows.length < PAGE) break;
  }
  return out;
}

/**
 * Columns of `ksiegowania_konwersje` added by later migrations. Until the SQL is
 * run they do not exist, and a query naming one fails as a whole — the reads
 * and writes below drop the missing one and retry, so the dashboard keeps its
 * own records instead of failing over to the history log.
 */
const KS_KONWERSJE_OPTIONAL: Record<string, string> = {
  month_key: 'monthKey:month_key',
  period_from: 'periodFrom:period_from',
  period_to: 'periodTo:period_to',
  input_hash: 'inputHash:input_hash',
  statement_facts: 'statementFacts:statement_facts',
  recznie: 'manual:recznie',
  odrzucone_at: 'discardedAt:odrzucone_at',
  odrzucone_by: 'discardedBy:odrzucone_by',
};

/** Which of `names` a PostgREST "no such column" error is about, if any. */
function missingColumn(message: string, names: string[]): string | null {
  if (!/does not exist|Could not find the/.test(message)) return null;
  return names.find((name) => new RegExp(`\\b${name}\\b`).test(message)) ?? null;
}

/**
 * Whether an error is about a table or column the database does not have yet —
 * a migration not run — and nothing else. Narrower than "does not exist" on
 * purpose: an expired session can also report something that "does not exist",
 * and that must fail a backup, not quietly thin it.
 */
function isMissingRelationOrColumn(message: string): boolean {
  return /relation "?[\w.]+"? does not exist|column "?[\w.]+"? does not exist|Could not find the table|Could not find the '?\w+'? column/i.test(
    message,
  );
}

/** A value for `ilike` that matches itself only: `_`, `%` and `\\` in an address are not wildcards. */
function likeLiteral(value: string): string {
  return value.trim().replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** Two timestamps naming the same instant — Supabase writes `+00:00` where the app writes `Z`. */
function sameInstant(a: string, b: string): boolean {
  return a === b || Date.parse(a) === Date.parse(b);
}

/** Two optional version stamps naming the same version: both absent, or the same instant. */
function sameStamp(a: string | null, b: string | null): boolean {
  return a == null || b == null ? a == null && b == null : sameInstant(a, b);
}

/** A plan's own version: when it was last saved; null for no plan. Downloads do not move it. */
function planStamp(raw: unknown): string | null {
  return raw ? (normalizePlan(raw)?.zmieniono ?? null) : null;
}

/** How far past the version a form loaded a payer's stored version may sit before it counts as someone else's edit (notes add 1 ms each). */
const ZUS_NOTE_TOLERANCE_MS = 2000;

/** How many times a write that lost a race re-reads and applies itself again (see `casUpdate`). */
const CAS_ATTEMPTS = 5;

/**
 * The `updated_at` of a write that only NOTES something — a download, a DOM
 * tick, a filing mark: one millisecond after the stored one. It still moves the
 * row's version (which is what makes two such writes unable to both land on the
 * same read), while the time the row shows as "last changed" stays its edit's.
 */
function notedStamp(stored: string): string {
  const t = Date.parse(stored);
  return new Date((Number.isFinite(t) ? t : Date.now()) + 1).toISOString();
}

/** The `updated_at` of an edit: now — but always later than the stored one, or the version would not move. */
function editedStamp(stored: string): string {
  const t = Date.parse(stored);
  return new Date(Math.max(Date.now(), (Number.isFinite(t) ? t : 0) + 1)).toISOString();
}

/**
 * `clean` — what this version's normalizer made of a stored jsonb object — laid
 * over the stored object itself: the keys this version knows come from
 * `clean`, and any other key (one a NEWER version of the app added) is kept as
 * stored, so saving from an older install never strips it. Only for
 * normalizers that always emit every key they know; one that omits a cleared
 * key would see the stored value come back.
 */
function keepUnknownKeys<T extends object>(raw: unknown, clean: T): T {
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? ({ ...(raw as object), ...clean } as T) : clean;
}

/** `keepUnknownKeys` item by item for a stored jsonb list, matching items by `key`. */
function keepUnknownItems<T extends object>(raw: unknown, clean: T[], key: keyof T & string): T[] {
  const stored = new Map<string, Record<string, unknown>>();
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const k = item && typeof item === 'object' ? (item as Record<string, unknown>)[key] : undefined;
      if (typeof k === 'string' && k) stored.set(k, item as Record<string, unknown>);
    }
  }
  return clean.map((item) => {
    const s = stored.get(String(item[key]));
    return s ? ({ ...s, ...item } as T) : item;
  });
}

/** What a restore writes: each table's rows (see `DatabaseService.planRestore`). */
export interface RestorePlan {
  tables: { tabela: string; wiersze: Record<string, unknown>[] }[];
  /** Tables the backup adds to without owning them: their rows it lacks stay. */
  bezUsuwania: string[];
}

/** The live facts a restore plan needs besides the backup. */
export interface RestoreLookups {
  /** Now, for a timestamp a backup row lacks. */
  now: string;
  /** The live statement library by `nr|od|do`, and its highest id — read only for a backup with Zebrania but no library of its own. */
  sprawozdania: { idByKey: Map<string, number>; maxId: number } | null;
  /** The live templates by folded name — read only for a backup with Zebrania but no templates. */
  szablonIdByNazwa: Map<string, number> | null;
}

interface CacheEntry<T> {
  data: T;
  expires: number;
}

class DatabaseService {
  private settingsStore: Store<SettingsStoreSchema>;
  /** `ksiegowania_konwersje.statement_facts` was there at the last read (see `statementFactsStored`). */
  private konwersjeFactsColumn = false;

  // In-memory cache for the reference tables that the conversion pipeline reads
  // repeatedly (multiple times per file, per batch). A short TTL keeps data fresh
  // enough when another instance edits the shared Supabase DB, while local writes
  // invalidate immediately so the user always sees their own edits. This removes
  // the dominant "full-table re-download on every operation" cost.
  //
  // The same holds for the lists the Kalendarz, Zebrania and Zadania screens
  // read whole on every visit and after every write (`spotkania`, `zebrania`,
  // `zadania`, `appUsers`). Those are invalidated by table rather than by
  // method: every REST write reports its table (`onTableWrite`), and
  // `CACHE_TABLES` says which entries a table feeds — `getZebrania` reads three
  // of them, and a statement edited in Sprawozdania must reach it too. Only the
  // whole-list reads are cached; a read of one row (`getSpotkanie`,
  // `getZebranie`) always goes to the database — it is what a screen asks for
  // when it wants the row as it is now.
  private static readonly CACHE_TTL_MS = 60_000;
  private cache: {
    banks?: CacheEntry<Bank[]>;
    kontrahenci?: CacheEntry<Kontrahent[]>;
    adresy?: CacheEntry<Adres[]>;
    kontoTypy?: CacheEntry<KontoTyp[]>;
    spotkania?: CacheEntry<Spotkanie[]>;
    zadania?: CacheEntry<Zadanie[]>;
    appUsers?: CacheEntry<AppUser[]>;
    zebrania?: CacheEntry<Zebranie[]>;
    zebraniaStatus?: CacheEntry<ZebranieStatusRow[]>;
  } = {};

  /**
   * Bumped on every invalidation. A read that started before a write and
   * answers after it carries the data from before the write; it is only kept
   * when its key was not invalidated in between (see `cacheRead`).
   */
  private cacheGeneration: Partial<Record<keyof DatabaseService['cache'], number>> = {};

  /** Which cache entries a write to a table makes stale. */
  private static readonly CACHE_TABLES: Record<string, (keyof DatabaseService['cache'])[]> = {
    banks: ['banks'],
    kontrahenci: ['kontrahenci'],
    adresy: ['adresy'],
    konto_typy: ['kontoTypy'],
    spotkania: ['spotkania'],
    zadania: ['zadania'],
    app_users: ['appUsers'],
    zebrania: ['zebrania', 'zebraniaStatus'],
    zebrania_wersje: ['zebrania', 'zebraniaStatus'],
    // A version shows its linked statement's figures (`zebranieWersjeRows`).
    zebrania_sprawozdania: ['zebrania'],
  };

  private cacheGet<T>(entry: CacheEntry<T> | undefined): T | undefined {
    if (entry && entry.expires > Date.now()) return entry.data;
    return undefined;
  }

  private cacheSet<T>(data: T): CacheEntry<T> {
    return { data, expires: Date.now() + DatabaseService.CACHE_TTL_MS };
  }

  /**
   * A whole-list read through the cache: served from memory while fresh,
   * otherwise loaded and kept — unless a write invalidated the key while the
   * load was out. Callers get their own copy of the array, so sorting it cannot
   * reorder the cache for everyone after them.
   */
  private async cacheRead<K extends 'spotkania' | 'zadania' | 'appUsers' | 'zebrania' | 'zebraniaStatus'>(
    key: K,
    load: () => Promise<NonNullable<DatabaseService['cache'][K]>['data']>,
  ): Promise<NonNullable<DatabaseService['cache'][K]>['data']> {
    type Rows = NonNullable<DatabaseService['cache'][K]>['data'];
    const cached = this.cacheGet(this.cache[key] as CacheEntry<Rows> | undefined);
    if (cached) return [...cached] as Rows;
    const generation = this.cacheGeneration[key] ?? 0;
    const data = await load();
    if ((this.cacheGeneration[key] ?? 0) === generation) {
      (this.cache as Record<K, CacheEntry<Rows> | undefined>)[key] = this.cacheSet(data);
    }
    return [...data] as Rows;
  }

  /** Drop cached reference data. Called after every local write so reads re-fetch. */
  private invalidateCache(key: keyof DatabaseService['cache']): void {
    this.cache[key] = undefined;
    this.cacheGeneration[key] = (this.cacheGeneration[key] ?? 0) + 1;
  }

  /** Drop what a write to `table` made stale. */
  private invalidateTable(table: string): void {
    for (const key of DatabaseService.CACHE_TABLES[table] ?? []) this.invalidateCache(key);
  }

  /**
   * Drop every cached list. For reads whose point is to see what other people
   * changed — a manual refresh, a notification opened — and for a restore,
   * which rewrites the tables underneath.
   */
  invalidateAllCaches(): void {
    // Every key, not only the filled ones: a load still out must not land either.
    for (const key of new Set(Object.values(DatabaseService.CACHE_TABLES).flat())) this.invalidateCache(key);
  }

  /**
   * Read-modify-write of one row under optimistic concurrency — for every write
   * that builds on what is stored: a download noted on a list, one mark flipped
   * among several, a form saved over fields the server keeps (downloads, ticks).
   *
   * `apply` gets the row as read (`columns` plus `updated_at`) and returns the
   * columns to write, or null for nothing to do. The write lands only while
   * `updated_at` is still the one read, and it always moves `updated_at` (an
   * edit to now, a note by a millisecond — `stamp`), so of two writers that read
   * the same version only one lands; the other re-reads and applies its change
   * again on top. With `expectedUpdatedAt` (what a form loaded) a newer row is
   * not merged into but refused with the `concurrentEdit` AppError.
   * `expectedVersion` does the same for one part of the row with a stamp of
   * its own (a plan's `zmieniono`), so a download noted on the row or another
   * document marked ready is no conflict for an editor of that part.
   *
   * Returns the row the landed write was built on and, with `returning`, the
   * written row; null when the row does not exist.
   */
  private async casUpdate<R extends { updated_at: string }>(
    table: string,
    id: number,
    columns: string,
    op: string,
    apply: (row: R) => Record<string, unknown> | null,
    options: {
      stamp?: 'edit' | 'note';
      expectedUpdatedAt?: string | null;
      expectedVersion?: { value: string | null; of: (row: R) => string | null };
      /** The row already read (bulk), used for the first attempt. */
      initial?: R;
      /** Columns of the written row to return. */
      returning?: string;
      mapError?: (error: { code?: string; message: string }) => Error;
    } = {},
  ): Promise<{ row: R; written: any | null } | null> {
    let row: R | null = options.initial ?? null;
    for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt++) {
      if (!row) {
        const { data, error } = await getSupabase()
          .from(table)
          .select(columns === '*' ? '*' : `${columns}, updated_at`)
          .eq('id', id)
          .maybeSingle();
        if (error) throw new Error(`${op} (odczyt): ${error.message}`);
        if (!data) {
          // Gone — deleted elsewhere; a cached list still has it.
          this.invalidateTable(table);
          return null;
        }
        row = data as unknown as R;
      }
      if (
        (options.expectedUpdatedAt && !sameInstant(options.expectedUpdatedAt, row.updated_at)) ||
        (options.expectedVersion && !sameStamp(options.expectedVersion.of(row), options.expectedVersion.value))
      ) {
        // Refused before any write, so nothing reported the table: somebody
        // else's save is exactly what the cached list is missing.
        this.invalidateTable(table);
        throw new AppError('concurrentEdit');
      }
      const patch = apply(row);
      if (!patch) return { row, written: null };
      const updatedAt = options.stamp === 'note' ? notedStamp(row.updated_at) : editedStamp(row.updated_at);
      const { data: written, error } = await getSupabase()
        .from(table)
        .update({ ...patch, updated_at: updatedAt })
        .eq('id', id)
        .eq('updated_at', row.updated_at)
        .select(options.returning ?? 'id');
      if (error) throw options.mapError ? options.mapError(error) : new Error(`${op}: ${error.message}`);
      if (written && written.length > 0) return { row, written: written[0] };
      // Written by somebody else since the read: read again, apply again on top.
      row = null;
    }
    log.warn(`[DB] ${op}: gave up after ${CAS_ATTEMPTS} writes lost to other writers`);
    throw new AppError('concurrentRetriesExhausted');
  }

  constructor() {
    onTableWrite((table) => this.invalidateTable(table));
    // Keep the default store file ('config.json' in userData) so existing
    // settings (dark mode, folder paths, language) are preserved across the migration.
    // Legacy keys (banks, kontrahenci, adresy, history, nextBankId, …) are left in
    // place — the importer reads them later, then they can be cleared.
    this.settingsStore = new Store<SettingsStoreSchema>({
      defaults: {
        settings: {
          outputFolder: path.join(app.getPath('documents'), 'StatementConverter'),
          impexFolder: '',
          swrkFolder: '',
          statementsFolder: '',
          darkMode: true,
          language: 'pl',
          aiConfidenceThreshold: 95,
          alwaysUseAI: true,
          aiModel: DEFAULT_AI_MODEL,
          skipUserApproval: false,
          contractorSortOrder: 'name-asc',
          sidebarCollapsed: true,
          bookingsMonth: '',
          calendarHoverCard: false,
          lastSeenVersion: '',
          // home.pl defaults — the mailbox this is built for. Overridable in Settings.
          smtpHost: 'poczta.home.pl',
          smtpPort: 465,
          smtpSecure: true,
          smtpUser: '',
          smtpPass: '',
          smtpFromName: '',
          smtpBccSelf: false,
          podatkiFolder: '',
          podpisBiblioteka: '',
          eDeklaracjeSrodowisko: 'test',
          zusSrodowisko: 'test',
        },
      },
    });
  }

  // ------------------------------ Banks ------------------------------

  async getAllBanks(): Promise<Bank[]> {
    const cached = this.cacheGet(this.cache.banks);
    if (cached) return cached;
    const rows = await fetchAllPaged<any>('getAllBanks', (from, to) =>
      getSupabase()
        .from('banks')
        .select(BANK_COLS)
        .order('name', { ascending: true })
        // A name is not unique (yet): the id keeps the pages from overlapping.
        .order('id', { ascending: true })
        .range(from, to),
    );
    const data = rows.map(b => ({ ...b, accountPrefixes: b.accountPrefixes ?? [] })) as Bank[];
    this.cache.banks = this.cacheSet(data);
    return data;
  }

  async addBank(name: string, converterId: string, accountPrefixes?: string[]): Promise<Bank> {
    const { data, error } = await getSupabase()
      .from('banks')
      .insert({
        name,
        converter_id: converterId,
        account_prefixes: accountPrefixes ?? [],
      })
      .select(BANK_COLS)
      .single();
    if ((error as { code?: string } | null)?.code === '23505') throw new AppError('bankTaken');
    const bank = unwrap(data, error, 'addBank') as Bank;
    this.invalidateCache('banks');
    return bank;
  }

  async updateBank(
    id: number,
    name: string,
    converterId: string,
    accountPrefixes?: string[],
  ): Promise<void> {
    const { error } = await getSupabase()
      .from('banks')
      .update({
        name,
        converter_id: converterId,
        account_prefixes: accountPrefixes ?? [],
      })
      .eq('id', id);
    if ((error as { code?: string } | null)?.code === '23505') throw new AppError('bankTaken');
    if (error) throw new Error(`updateBank: ${error.message}`);
    this.invalidateCache('banks');
  }

  async deleteBank(id: number): Promise<void> {
    const { error } = await getSupabase().from('banks').delete().eq('id', id);
    if (error) throw new Error(`deleteBank: ${error.message}`);
    this.invalidateCache('banks');
    // The communities that used it lost their bank (ON DELETE SET NULL).
    this.invalidateCache('adresy');
  }

  async deleteAllBanks(): Promise<void> {
    const { error } = await getSupabase().from('banks').delete().gt('id', 0);
    if (error) throw new Error(`deleteAllBanks: ${error.message}`);
    this.invalidateCache('banks');
  }

  async getBankById(id: number): Promise<Bank | undefined> {
    const { data, error } = await getSupabase()
      .from('banks')
      .select(BANK_COLS)
      .eq('id', id)
      .maybeSingle();
    if (error) throw new Error(`getBankById: ${error.message}`);
    return (data ?? undefined) as Bank | undefined;
  }

  /**
   * Upsert by bank name (case-insensitive): re-importing the same file updates
   * rows in place instead of piling up duplicates. New rows keep the file's
   * createdAt; ids are always assigned by Postgres.
   */
  async importBanks(banks: Bank[]): Promise<{ added: number; updated: number }> {
    let added = 0;
    let updated = 0;
    if (banks.length === 0) return { added, updated };
    this.invalidateCache('banks');
    const byName = new Map((await this.getAllBanks()).map(b => [b.name.trim().toLowerCase(), b]));
    for (const b of banks) {
      const existing = byName.get(b.name.trim().toLowerCase());
      if (existing) {
        await this.updateBank(existing.id, b.name.trim(), b.converterId, b.accountPrefixes ?? []);
        updated++;
      } else {
        const { error } = await getSupabase().from('banks').insert({
          name: b.name.trim(),
          converter_id: b.converterId,
          account_prefixes: b.accountPrefixes ?? [],
          ...(b.createdAt ? { created_at: b.createdAt } : {}),
        });
        if (error) throw new Error(`importBanks: ${error.message}`);
        added++;
      }
    }
    this.invalidateCache('banks');
    return { added, updated };
  }

  // ---------------------------- Kontrahenci ----------------------------

  async getAllKontrahenci(): Promise<Kontrahent[]> {
    const cached = this.cacheGet(this.cache.kontrahenci);
    if (cached) return cached;
    const rows = await fetchAllPaged<any>('getAllKontrahenci', (from, to) =>
      getSupabase()
        .from('kontrahenci')
        .select(KONTRAHENT_COLS)
        .order('nazwa', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to),
    );
    const data = rows.map(k => ({
      ...k,
      typy: normalizeTypy(k),
      alternativeNames: k.alternativeNames ?? [],
      nip: k.nip ?? undefined,
    })) as Kontrahent[];
    this.cache.kontrahenci = this.cacheSet(data);
    return data;
  }

  /** One entry at most takes transfers between a community's own accounts; checked on fresh data. */
  private async assertOwnTransferRoleFree(typy: KontrahentTyp[], excludeId?: number, reactivating = false): Promise<void> {
    if (!typy.includes(OWN_TRANSFER_TYP)) return;
    this.invalidateCache('kontrahenci');
    const entries = await this.getAllKontrahenci();
    // An inactive entry holds no role, so it may keep one another entry has taken since.
    if (!reactivating && entries.some((k) => k.id === excludeId && k.nieaktywny)) return;
    const holder = ownTransferTakenBy(entries, typy, excludeId);
    if (holder) {
      throw new AppError('ownTransferRoleTaken', { nazwa: holder.nazwa, konto: holder.kontoKontrahenta });
    }
  }

  async addKontrahent(
    nazwa: string,
    kontoKontrahenta: string,
    nip?: string,
    alternativeNames?: string[],
    typy?: KontrahentTyp[],
  ): Promise<Kontrahent> {
    const finalTypy: KontrahentTyp[] = typy && typy.length > 0 ? typy : ['Kontrahent'];
    await this.assertOwnTransferRoleFree(finalTypy);
    const { data, error } = await getSupabase()
      .from('kontrahenci')
      .insert({
        nazwa,
        konto_kontrahenta: kontoKontrahenta,
        nip: nip || null,
        // `typ` (scalar, legacy) mirrors the primary role; `typy` is the full set.
        typ: legacyTyp(finalTypy),
        typy: finalTypy,
        alternative_names: alternativeNames ?? [],
      })
      .select(KONTRAHENT_COLS)
      .single();
    const row = unwrap(data, error, 'addKontrahent') as any;
    this.invalidateCache('kontrahenci');
    return { ...row, typy: normalizeTypy(row), nip: row.nip ?? undefined } as Kontrahent;
  }

  async updateKontrahent(
    id: number,
    nazwa: string,
    kontoKontrahenta: string,
    nip?: string,
    alternativeNames?: string[],
    typy?: KontrahentTyp[],
    nieaktywny?: boolean,
  ): Promise<void> {
    const patch: Record<string, unknown> = {
      nazwa,
      konto_kontrahenta: kontoKontrahenta,
    };
    // Written together with the rest: a save that fails must not leave the entry switched off.
    if (nieaktywny !== undefined) patch.nieaktywny = nieaktywny;
    if (nip !== undefined) patch.nip = nip || null;
    if (typy !== undefined) {
      const finalTypy: KontrahentTyp[] = typy.length > 0 ? typy : ['Kontrahent'];
      // An entry being switched off gives its roles up, one coming back takes them.
      if (nieaktywny !== true) await this.assertOwnTransferRoleFree(finalTypy, id, nieaktywny === false);
      patch.typy = finalTypy;
      patch.typ = legacyTyp(finalTypy); // keep legacy scalar in sync with the primary role
    }
    if (alternativeNames !== undefined) patch.alternative_names = alternativeNames;
    const { error } = await getSupabase().from('kontrahenci').update(patch).eq('id', id);
    if (error) throw new Error(`updateKontrahent: ${error.message}`);
    this.invalidateCache('kontrahenci');
  }

  /** Switched only by hand in "Kontrahenci"; no import touches it. */
  async setKontrahentNieaktywny(id: number, nieaktywny: boolean): Promise<void> {
    if (!nieaktywny) {
      // Coming back, an entry takes its roles back: the own-transfer one may be taken by now.
      const entry = (await this.getAllKontrahenci()).find((k) => k.id === id);
      if (entry) await this.assertOwnTransferRoleFree(entry.typy, id, true);
    }
    const { error } = await getSupabase().from('kontrahenci').update({ nieaktywny }).eq('id', id);
    if (error) throw new Error(`setKontrahentNieaktywny: ${error.message}`);
    this.invalidateCache('kontrahenci');
  }

  async deleteKontrahent(id: number): Promise<void> {
    const { error } = await getSupabase().from('kontrahenci').delete().eq('id', id);
    if (error) throw new Error(`deleteKontrahent: ${error.message}`);
    this.invalidateCache('kontrahenci');
  }

  async deleteAllKontrahenci(): Promise<void> {
    const { error } = await getSupabase().from('kontrahenci').delete().gt('id', 0);
    if (error) throw new Error(`deleteAllKontrahenci: ${error.message}`);
    this.invalidateCache('kontrahenci');
  }

  async getKontrahentById(id: number): Promise<Kontrahent | undefined> {
    const { data, error } = await getSupabase()
      .from('kontrahenci')
      .select(KONTRAHENT_COLS)
      .eq('id', id)
      .maybeSingle();
    if (error) throw new Error(`getKontrahentById: ${error.message}`);
    if (!data) return undefined;
    return { ...(data as any), typy: normalizeTypy(data as any), nip: (data as Kontrahent).nip ?? undefined } as Kontrahent;
  }

  // ------------------------------ Adresy ------------------------------

  /** `fresh` skips the cached list: for a caller about to write a changed copy of it back. */
  async getAllAdresy(fresh = false): Promise<Adres[]> {
    if (fresh) this.invalidateCache('adresy');
    const cached = this.cacheGet(this.cache.adresy);
    if (cached) return cached;
    const rows = await fetchAllPaged<any>('getAllAdresy', (from, to) =>
      getSupabase()
        .from('adresy')
        .select(ADRES_COLS)
        .order('nazwa', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to),
    );
    const data = rows.map(a => ({
      ...a,
      alternativeNames: a.alternativeNames ?? [],
      swrkIdentifiers: a.swrkIdentifiers ?? [],
      accountNumbers: a.accountNumbers ?? [],
      accountTypes: a.accountTypes ?? {},
      bankId: a.bankId ?? null,
      apartmentMappings: a.apartmentMappings ?? [],
      zgnJednostkaId: a.zgnJednostkaId ?? null,
      bezZgn: a.bezZgn === true,
      zarzad: DatabaseService.zarzadList(a.zarzad),
      identyfikacja: normalizeIdentyfikacja(a.identyfikacja),
      powierzchnie: normalizePowierzchnie(a.powierzchnie),
    })) as Adres[];
    this.cache.adresy = this.cacheSet(data);
    return data;
  }

  /**
   * Canonicalize an account-numbers input list and assert that none of them
   * is already attached to a different Adres. Throws a user-readable error on
   * conflict — caller (IPC handler) propagates it back to the renderer.
   */
  private async sanitizeAccountNumbers(
    raw: string[] | undefined,
    excludeAdresId?: number,
  ): Promise<string[]> {
    if (!raw || raw.length === 0) return [];
    const canonical: string[] = [];
    for (const value of raw) {
      const norm = normalizeAccount(value);
      if (!norm) throw new AppError('accountNumberInvalid', { value: String(value) });
      if (!canonical.includes(norm)) canonical.push(norm);
    }

    const existing = await this.getAllAdresy();
    for (const acc of canonical) {
      const owner = existing.find(
        a => a.id !== excludeAdresId && (a.accountNumbers ?? []).some(x => normalizeAccount(x) === acc),
      );
      if (owner) {
        throw new AppError('accountNumberTaken', { account: acc, adres: owner.nazwa });
      }
    }
    return canonical;
  }

  /** See sanitizeApartmentMappings (shared/apartment-mapping.ts). */
  private sanitizeApartmentMappings(raw: ApartmentMapping[] | undefined): ApartmentMapping[] {
    return sanitizeApartmentMappings(raw);
  }

  /**
   * Keep only account→type entries whose key is one of the (canonicalized)
   * account numbers and whose value is an existing KontoTyp id. Guards against
   * stale mappings after an account is removed or a type is deleted.
   */
  private async sanitizeAccountTypes(
    raw: Record<string, number> | undefined,
    accountNumbers: string[],
  ): Promise<Record<string, number>> {
    if (!raw) return {};
    const allowedAccounts = new Set(
      accountNumbers.map(normalizeAccount).filter((x): x is string => !!x),
    );
    const validTypeIds = new Set((await this.getKontoTypy()).map(t => t.id));
    const out: Record<string, number> = {};
    for (const [account, typeId] of Object.entries(raw)) {
      const norm = normalizeAccount(account);
      if (norm && allowedAccounts.has(norm) && validTypeIds.has(typeId)) {
        out[norm] = typeId;
      }
    }
    return out;
  }

  async addAdres(
    nazwa: string,
    alternativeNames?: string[],
    swrkIdentifiers?: string[],
    bankId?: number | null,
    accountNumbers?: string[],
    apartmentMappings?: ApartmentMapping[],
    accountTypes?: Record<string, number>,
    zgnJednostkaId?: number | null,
    bezZgn?: boolean,
  ): Promise<Adres> {
    const accounts = await this.sanitizeAccountNumbers(accountNumbers);
    const { data, error } = await getSupabase()
      .from('adresy')
      .insert({
        nazwa,
        alternative_names: alternativeNames ?? [],
        swrk_identifiers: swrkIdentifiers ?? [],
        account_numbers: accounts,
        account_types: await this.sanitizeAccountTypes(accountTypes, accounts),
        bank_id: bankId ?? null,
        apartment_mappings: this.sanitizeApartmentMappings(apartmentMappings),
        zgn_jednostka_id: zgnJednostkaId ?? null,
        bez_zgn: zgnJednostkaId == null && bezZgn === true,
      })
      .select(ADRES_COLS)
      .single();
    if ((error as { code?: string } | null)?.code === '23505') throw new AppError('adresTaken');
    const adres = unwrap(data, error, 'addAdres') as Adres;
    this.invalidateCache('adresy');
    return adres;
  }

  /**
   * A board as stored: people with a name, mailboxes trimmed, an id each. Reads
   * the same from a row, a backup or the renderer, so a hand-edited value never
   * reaches the table half-formed.
   */
  private static zarzadList(value: unknown): ZarzadOsoba[] {
    if (!Array.isArray(value)) return [];
    return value.flatMap((raw, i): ZarzadOsoba[] => {
      const p = (raw ?? {}) as Partial<ZarzadOsoba>;
      const imieNazwisko = String(p.imieNazwisko ?? '').trim();
      if (!imieNazwisko) return [];
      return [
        {
          id: String(p.id ?? '').trim() || `z${Date.now().toString(36)}${i}`,
          imieNazwisko,
          email: String(p.email ?? '').trim(),
        },
      ];
    });
  }

  /** A meeting's board members: the same people, without the list's ids. */
  private static spotkanieZarzad(value: unknown): SpotkanieZarzadOsoba[] {
    return DatabaseService.zarzadList(value).map(({ imieNazwisko, email }) => ({
      imieNazwisko,
      email,
    }));
  }

  async setAdresZarzad(id: number, zarzad: unknown): Promise<void> {
    const { error } = await getSupabase()
      .from('adresy')
      .update({ zarzad: DatabaseService.zarzadList(zarzad) })
      .eq('id', id);
    if (error) throw new Error(`setAdresZarzad: ${error.message}`);
    this.invalidateCache('adresy');
  }

  /** Replace a community's tax identification (NIP, full name, seat…) — the whole record, as the form holds it. */
  async setAdresIdentyfikacja(id: number, identyfikacja: unknown): Promise<void> {
    const { error } = await getSupabase()
      .from('adresy')
      .update({ identyfikacja: normalizeIdentyfikacja(identyfikacja) })
      .eq('id', id);
    if (error) throw new Error(`setAdresIdentyfikacja: ${error.message}`);
    this.invalidateCache('adresy');
  }

  /** Replace a community's areas (total, the city's, the leased) — the whole record, as the form holds it. */
  async setAdresPowierzchnie(id: number, powierzchnie: unknown): Promise<void> {
    const { error } = await getSupabase()
      .from('adresy')
      .update({ powierzchnie: normalizePowierzchnie(powierzchnie) })
      .eq('id', id);
    if (error) throw new Error(`setAdresPowierzchnie: ${error.message}`);
    this.invalidateCache('adresy');
  }

  // ------------------------- Adresy — dokumenty -------------------------
  // The rows of `adresy_dokumenty` (supabase/adresy-dokumenty.sql); the bytes
  // are main/adresDokumenty.ts's. Read apart from `getAllAdresy` and never
  // cached: a database without the table only loses this list, not Adresy.

  private static adresDokumentRow(row: unknown): AdresDokument {
    const r = (row ?? {}) as Partial<Record<keyof AdresDokument, unknown>>;
    return {
      id: Number(r.id),
      adresId: Number(r.adresId),
      adresNazwa: String(r.adresNazwa ?? ''),
      rodzaj: r.rodzaj as AdresDokument['rodzaj'],
      nazwa: String(r.nazwa ?? ''),
      numer: String(r.numer ?? ''),
      dataDokumentu: r.dataDokumentu == null ? null : String(r.dataDokumentu),
      obiekt: String(r.obiekt ?? ''),
      rozmiar: Number(r.rozmiar) || 0,
      dodanyBy: String(r.dodanyBy ?? ''),
      dodanyAt: String(r.dodanyAt ?? ''),
    };
  }

  /** Every community's documents. Throws when the table is missing — the backup names that section as skipped. */
  async getAdresyDokumenty(): Promise<AdresDokument[]> {
    const rows = await fetchAllPaged<unknown>('getAdresyDokumenty', (from, to) =>
      getSupabase()
        .from('adresy_dokumenty')
        .select(ADRES_DOKUMENT_COLS)
        .order('id', { ascending: true })
        .range(from, to),
    );
    return rows.map(DatabaseService.adresDokumentRow);
  }

  /** For the view: the documents, or "not there" while the SQL has not been run. */
  async getAdresyDokumentyStan(): Promise<AdresDokumentyStan> {
    try {
      return { dostepne: true, dokumenty: await this.getAdresyDokumenty() };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      if (!isMissingRelationOrColumn(message)) throw error;
      return { dostepne: false, dokumenty: [] };
    }
  }

  async getAdresDokument(id: number): Promise<AdresDokument | null> {
    const { data, error } = await getSupabase()
      .from('adresy_dokumenty')
      .select(ADRES_DOKUMENT_COLS)
      .eq('id', id)
      .maybeSingle();
    if (error) throw new Error(`getAdresDokument: ${error.message}`);
    return data ? DatabaseService.adresDokumentRow(data) : null;
  }

  /** Record a document whose file is already in the bucket. */
  async addAdresDokument(d: Omit<AdresDokument, 'id' | 'dodanyAt' | 'adresNazwa'>): Promise<AdresDokument> {
    const adres = await this.getAdresById(d.adresId);
    if (!adres) throw new AppError('adresDokumentBrakAdresu');
    const opis = normalizeDokumentOpis(d);
    const { data, error } = await getSupabase()
      .from('adresy_dokumenty')
      .insert({
        adres_id: d.adresId,
        adres_nazwa: adres.nazwa,
        rodzaj: d.rodzaj,
        nazwa: d.nazwa,
        numer: opis.numer,
        data_dokumentu: opis.dataDokumentu,
        obiekt: d.obiekt,
        rozmiar: d.rozmiar,
        dodany_by: d.dodanyBy,
      })
      .select(ADRES_DOKUMENT_COLS)
      .single();
    return DatabaseService.adresDokumentRow(unwrap(data, error, 'addAdresDokument'));
  }

  /** Change a document's number and date; the file stays as it is. */
  async updateAdresDokumentOpis(id: number, opis: unknown): Promise<AdresDokument> {
    const o = normalizeDokumentOpis(opis);
    const { data, error } = await getSupabase()
      .from('adresy_dokumenty')
      .update({ numer: o.numer, data_dokumentu: o.dataDokumentu })
      .eq('id', id)
      .select(ADRES_DOKUMENT_COLS)
      .maybeSingle();
    if (error) throw new Error(`updateAdresDokumentOpis: ${error.message}`);
    if (!data) throw new AppError('adresDokumentNieMa');
    return DatabaseService.adresDokumentRow(data);
  }

  /** Delete a document's row; its object, for the caller to remove (null when there was no such row). */
  async deleteAdresDokument(id: number): Promise<string | null> {
    const { data, error } = await getSupabase()
      .from('adresy_dokumenty')
      .delete()
      .eq('id', id)
      .select('obiekt');
    if (error) throw new Error(`deleteAdresDokument: ${error.message}`);
    return (data as { obiekt: string }[] | null)?.[0]?.obiekt ?? null;
  }

  /**
   * The objects of one community's documents, or of all of them — read before
   * the community is deleted (its rows go with it, by the foreign key), so the
   * files can follow. Never throws: a missing table or a failed read only
   * leaves a few files behind in the bucket.
   */
  async adresDokumentyObiekty(adresId?: number): Promise<string[]> {
    try {
      // Paged: past PostgREST's 1000 rows a delete-all would leave the rest of the scans in the bucket for good.
      const rows = await fetchAllPaged<{ obiekt: string }>('adresDokumentyObiekty', (from, to) => {
        let q = getSupabase().from('adresy_dokumenty').select('obiekt');
        if (adresId !== undefined) q = q.eq('adres_id', adresId);
        return q.order('id', { ascending: true }).range(from, to);
      });
      return rows.map((r) => r.obiekt);
    } catch (error: unknown) {
      log.warn(`[ADRESY] documents of the address not read: ${error instanceof Error ? error.message : String(error)}`);
      return [];
    }
  }

  // ------------------------------ Przeglądy ------------------------------
  // The inspections of the communities (supabase/przeglady.sql); the bytes of
  // their attachments are main/przeglady/storage.ts's. Never cached: a database
  // without the tables only loses this module.

  private static przegladTypRow(row: unknown): PrzegladTyp {
    const r = (row ?? {}) as Partial<Record<keyof PrzegladTyp, unknown>>;
    return {
      id: Number(r.id),
      nazwa: String(r.nazwa ?? ''),
      okresMiesiace: r.okresMiesiace == null ? null : Number(r.okresMiesiace),
      dniOstrzezenia: Number(r.dniOstrzezenia ?? 30),
      opis: String(r.opis ?? ''),
      kolejnosc: Number(r.kolejnosc) || 0,
      createdBy: String(r.createdBy ?? ''),
      createdAt: String(r.createdAt ?? ''),
    };
  }

  private static przegladRow(row: unknown): Przeglad {
    const r = (row ?? {}) as Partial<Record<keyof Przeglad, unknown>>;
    return {
      id: Number(r.id),
      typId: Number(r.typId),
      adresId: Number(r.adresId),
      adresNazwa: String(r.adresNazwa ?? ''),
      dataPrzegladu: String(r.dataPrzegladu ?? ''),
      terminNastepnego: r.terminNastepnego == null ? null : String(r.terminNastepnego),
      wykonawca: String(r.wykonawca ?? ''),
      opis: String(r.opis ?? ''),
      dodanyBy: String(r.dodanyBy ?? ''),
      dodanyAt: String(r.dodanyAt ?? ''),
      zmienionyBy: String(r.zmienionyBy ?? ''),
      zmienionyAt: String(r.zmienionyAt ?? ''),
    };
  }

  private static przegladZalacznikRow(row: unknown): PrzegladZalacznik {
    const r = (row ?? {}) as Partial<Record<keyof PrzegladZalacznik, unknown>>;
    return {
      id: Number(r.id),
      przegladId: Number(r.przegladId),
      nazwa: String(r.nazwa ?? ''),
      obiekt: String(r.obiekt ?? ''),
      rozmiar: Number(r.rozmiar) || 0,
      dodanyBy: String(r.dodanyBy ?? ''),
      dodanyAt: String(r.dodanyAt ?? ''),
    };
  }

  private static przegladWspolnotaRow(row: unknown): PrzegladWspolnota {
    const r = (row ?? {}) as Partial<Record<keyof PrzegladWspolnota, unknown>>;
    return {
      id: Number(r.id),
      typId: Number(r.typId),
      adresId: Number(r.adresId),
      adresNazwa: String(r.adresNazwa ?? ''),
      nieDotyczy: r.nieDotyczy === true,
      terminReczny: r.terminReczny == null ? null : String(r.terminReczny),
      zmienionyBy: String(r.zmienionyBy ?? ''),
      zmienionyAt: String(r.zmienionyAt ?? ''),
    };
  }

  /** Every row of one of the module's tables. Throws when the table is missing — the backup names that section as skipped. */
  private async przegladyTabela<T>(tabela: string, cols: string, map: (row: unknown) => T): Promise<T[]> {
    const rows = await fetchAllPaged<unknown>(`przeglady:${tabela}`, (from, to) =>
      getSupabase().from(tabela).select(cols).order('id', { ascending: true }).range(from, to),
    );
    return rows.map(map);
  }

  async getPrzegladyTypy(): Promise<PrzegladTyp[]> {
    return this.przegladyTabela('przeglady_typy', PRZEGLAD_TYP_COLS, DatabaseService.przegladTypRow);
  }

  async getPrzeglady(): Promise<Przeglad[]> {
    return this.przegladyTabela('przeglady', PRZEGLAD_COLS, DatabaseService.przegladRow);
  }

  async getPrzegladyZalaczniki(): Promise<PrzegladZalacznik[]> {
    return this.przegladyTabela('przeglady_zalaczniki', PRZEGLAD_ZALACZNIK_COLS, DatabaseService.przegladZalacznikRow);
  }

  async getPrzegladyWspolnoty(): Promise<PrzegladWspolnota[]> {
    return this.przegladyTabela('przeglady_wspolnoty', PRZEGLAD_WSPOLNOTA_COLS, DatabaseService.przegladWspolnotaRow);
  }

  /** For the view: everything the module shows, or "not there" while the SQL has not been run. */
  async getPrzegladyStan(): Promise<PrzegladyStan> {
    try {
      const [typy, przeglady, zalaczniki, wspolnoty] = await Promise.all([
        this.getPrzegladyTypy(),
        this.getPrzeglady(),
        this.getPrzegladyZalaczniki(),
        this.getPrzegladyWspolnoty(),
      ]);
      return { dostepne: true, typy, przeglady, zalaczniki, wspolnoty };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      if (!isMissingRelationOrColumn(message)) throw error;
      return { dostepne: false, typy: [], przeglady: [], zalaczniki: [], wspolnoty: [] };
    }
  }

  /** A new kind, at the end of the dictionary. */
  async addPrzegladTyp(dane: unknown, kto: string): Promise<PrzegladTyp> {
    const d = normalizePrzegladTyp(dane);
    if (!d.nazwa) throw new AppError('przegladTypNazwa');
    const { data: last } = await getSupabase()
      .from('przeglady_typy')
      .select('kolejnosc')
      .order('kolejnosc', { ascending: false })
      .limit(1);
    const kolejnosc = (((last ?? []) as { kolejnosc: number }[])[0]?.kolejnosc ?? -1) + 1;
    const { data, error } = await getSupabase()
      .from('przeglady_typy')
      .insert({
        nazwa: d.nazwa,
        okres_miesiace: d.okresMiesiace,
        dni_ostrzezenia: d.dniOstrzezenia,
        opis: d.opis,
        kolejnosc,
        created_by: kto,
      })
      .select(PRZEGLAD_TYP_COLS)
      .single();
    if ((error as { code?: string } | null)?.code === '23505') throw new AppError('przegladTypTaken');
    return DatabaseService.przegladTypRow(unwrap(data, error, 'addPrzegladTyp'));
  }

  async updatePrzegladTyp(id: number, dane: unknown): Promise<PrzegladTyp> {
    const d = normalizePrzegladTyp(dane);
    if (!d.nazwa) throw new AppError('przegladTypNazwa');
    const { data, error } = await getSupabase()
      .from('przeglady_typy')
      .update({ nazwa: d.nazwa, okres_miesiace: d.okresMiesiace, dni_ostrzezenia: d.dniOstrzezenia, opis: d.opis })
      .eq('id', id)
      .select(PRZEGLAD_TYP_COLS)
      .maybeSingle();
    if ((error as { code?: string } | null)?.code === '23505') throw new AppError('przegladTypTaken');
    if (error) throw new Error(`updatePrzegladTyp: ${error.message}`);
    if (!data) throw new AppError('przegladNieMa');
    return DatabaseService.przegladTypRow(data);
  }

  /** The dictionary's order: the kinds' ids as they should follow each other. */
  async reorderPrzegladyTypy(ids: number[]): Promise<void> {
    const list = ids.filter((id) => Number.isInteger(id) && id > 0);
    await Promise.all(
      list.map(async (id, kolejnosc) => {
        const { error } = await getSupabase().from('przeglady_typy').update({ kolejnosc }).eq('id', id);
        if (error) throw new Error(`reorderPrzegladyTypy: ${error.message}`);
      }),
    );
  }

  /**
   * The attachment objects under some inspections — of one kind, one
   * community or one inspection — read before their rows go (by the foreign
   * key), so the files can follow. Never throws: a missing table or a failed
   * read only leaves a few files behind in the bucket.
   */
  async przegladyZalacznikiObiekty(gdzie: { typId?: number; adresId?: number; przegladId?: number } = {}): Promise<string[]> {
    try {
      let ids: number[] | null = null;
      if (gdzie.przegladId !== undefined) ids = [gdzie.przegladId];
      else if (gdzie.typId !== undefined || gdzie.adresId !== undefined) {
        let q = getSupabase().from('przeglady').select('id');
        if (gdzie.typId !== undefined) q = q.eq('typ_id', gdzie.typId);
        if (gdzie.adresId !== undefined) q = q.eq('adres_id', gdzie.adresId);
        const { data, error } = await q;
        if (error) throw new Error(error.message);
        ids = ((data ?? []) as { id: number }[]).map((r) => r.id);
        if (ids.length === 0) return [];
      }
      const out: string[] = [];
      const chunks = ids ? Array.from({ length: Math.ceil(ids.length / 200) }, (_, i) => ids!.slice(i * 200, i * 200 + 200)) : [null];
      for (const chunk of chunks) {
        let q = getSupabase().from('przeglady_zalaczniki').select('obiekt');
        if (chunk) q = q.in('przeglad_id', chunk);
        const { data, error } = await q;
        if (error) throw new Error(error.message);
        out.push(...((data ?? []) as { obiekt: string }[]).map((r) => r.obiekt));
      }
      return out;
    } catch (error: unknown) {
      log.warn(`[PRZEGLADY] attachments not read: ${error instanceof Error ? error.message : String(error)}`);
      return [];
    }
  }

  /** Delete a kind with its inspections and settings; the attachment objects, for the caller to remove. */
  async deletePrzegladTyp(id: number): Promise<string[]> {
    const obiekty = await this.przegladyZalacznikiObiekty({ typId: id });
    const { error } = await getSupabase().from('przeglady_typy').delete().eq('id', id);
    if (error) throw new Error(`deletePrzegladTyp: ${error.message}`);
    return obiekty;
  }

  async getPrzeglad(id: number): Promise<Przeglad | null> {
    const { data, error } = await getSupabase().from('przeglady').select(PRZEGLAD_COLS).eq('id', id).maybeSingle();
    if (error) throw new Error(`getPrzeglad: ${error.message}`);
    return data ? DatabaseService.przegladRow(data) : null;
  }

  /**
   * Record an inspection. A deadline set by hand for this community and kind
   * is spent once the inspection it waited for is in: it is cleared, so the
   * new inspection's next date takes over.
   */
  async addPrzeglad(typId: number, adresId: number, dane: unknown, kto: string): Promise<Przeglad> {
    const d = normalizePrzeglad(dane);
    if (!d) throw new AppError('przegladData');
    const adres = await this.getAdresById(adresId);
    if (!adres) throw new AppError('adresDokumentBrakAdresu');
    const { data, error } = await getSupabase()
      .from('przeglady')
      .insert({
        typ_id: typId,
        adres_id: adresId,
        adres_nazwa: adres.nazwa,
        data_przegladu: d.dataPrzegladu,
        termin_nastepnego: d.terminNastepnego,
        wykonawca: d.wykonawca,
        opis: d.opis,
        dodany_by: kto,
        zmieniony_by: kto,
      })
      .select(PRZEGLAD_COLS)
      .single();
    if ((error as { code?: string } | null)?.code === '23503') throw new AppError('przegladNieMa');
    const przeglad = DatabaseService.przegladRow(unwrap(data, error, 'addPrzeglad'));
    const { error: clearError } = await getSupabase()
      .from('przeglady_wspolnoty')
      .update({ termin_reczny: null, zmieniony_by: kto, zmieniony_at: new Date().toISOString() })
      .eq('typ_id', typId)
      .eq('adres_id', adresId)
      .not('termin_reczny', 'is', null);
    if (clearError) log.warn(`[PRZEGLADY] manual deadline not cleared: ${clearError.message}`);
    return przeglad;
  }

  async updatePrzeglad(id: number, dane: unknown, kto: string): Promise<Przeglad> {
    const d = normalizePrzeglad(dane);
    if (!d) throw new AppError('przegladData');
    const { data, error } = await getSupabase()
      .from('przeglady')
      .update({
        data_przegladu: d.dataPrzegladu,
        termin_nastepnego: d.terminNastepnego,
        wykonawca: d.wykonawca,
        opis: d.opis,
        zmieniony_by: kto,
        zmieniony_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select(PRZEGLAD_COLS)
      .maybeSingle();
    if (error) throw new Error(`updatePrzeglad: ${error.message}`);
    if (!data) throw new AppError('przegladNieMa');
    return DatabaseService.przegladRow(data);
  }

  /** Delete an inspection with its attachment rows; their objects, for the caller to remove. */
  async deletePrzeglad(id: number): Promise<string[]> {
    const obiekty = await this.przegladyZalacznikiObiekty({ przegladId: id });
    const { error } = await getSupabase().from('przeglady').delete().eq('id', id);
    if (error) throw new Error(`deletePrzeglad: ${error.message}`);
    return obiekty;
  }

  /** A community's settings for one kind ("does not apply", a deadline by hand), written whole. */
  async setPrzegladWspolnota(typId: number, adresId: number, dane: unknown, kto: string): Promise<PrzegladWspolnota> {
    const d = normalizePrzegladWspolnota(dane);
    const adres = await this.getAdresById(adresId);
    if (!adres) throw new AppError('adresDokumentBrakAdresu');
    const { data, error } = await getSupabase()
      .from('przeglady_wspolnoty')
      .upsert(
        {
          typ_id: typId,
          adres_id: adresId,
          adres_nazwa: adres.nazwa,
          nie_dotyczy: d.nieDotyczy,
          termin_reczny: d.terminReczny,
          zmieniony_by: kto,
          zmieniony_at: new Date().toISOString(),
        },
        { onConflict: 'typ_id,adres_id' },
      )
      .select(PRZEGLAD_WSPOLNOTA_COLS)
      .single();
    if ((error as { code?: string } | null)?.code === '23503') throw new AppError('przegladNieMa');
    return DatabaseService.przegladWspolnotaRow(unwrap(data, error, 'setPrzegladWspolnota'));
  }

  /** Record an attachment whose file is already in the bucket. */
  async addPrzegladZalacznik(z: Omit<PrzegladZalacznik, 'id' | 'dodanyAt'>): Promise<PrzegladZalacznik> {
    const { data, error } = await getSupabase()
      .from('przeglady_zalaczniki')
      .insert({ przeglad_id: z.przegladId, nazwa: z.nazwa, obiekt: z.obiekt, rozmiar: z.rozmiar, dodany_by: z.dodanyBy })
      .select(PRZEGLAD_ZALACZNIK_COLS)
      .single();
    if ((error as { code?: string } | null)?.code === '23503') throw new AppError('przegladNieMa');
    return DatabaseService.przegladZalacznikRow(unwrap(data, error, 'addPrzegladZalacznik'));
  }

  async getPrzegladZalacznik(id: number): Promise<PrzegladZalacznik | null> {
    const { data, error } = await getSupabase()
      .from('przeglady_zalaczniki')
      .select(PRZEGLAD_ZALACZNIK_COLS)
      .eq('id', id)
      .maybeSingle();
    if (error) throw new Error(`getPrzegladZalacznik: ${error.message}`);
    return data ? DatabaseService.przegladZalacznikRow(data) : null;
  }

  /** Delete an attachment's row; its object, for the caller to remove (null when there was no such row). */
  async deletePrzegladZalacznik(id: number): Promise<string | null> {
    const { data, error } = await getSupabase().from('przeglady_zalaczniki').delete().eq('id', id).select('obiekt');
    if (error) throw new Error(`deletePrzegladZalacznik: ${error.message}`);
    return (data as { obiekt: string }[] | null)?.[0]?.obiekt ?? null;
  }

  /**
   * One-time fill of the tax identification from the DN-1 declarations: only
   * empty fields, only for communities the DN-1 names match. Afterwards the
   * data is kept by hand in Adresy.
   */
  async zasilAdresyZDn1(): Promise<AdresyZasilenieResult> {
    const [adresy, dn1] = await Promise.all([this.getAllAdresy(), this.getPodatkiNieruchomosci()]);
    const { patche, wynik } = zasilZDn1(adresy, dn1);
    for (const slice of DatabaseService.chunk(patche, 10)) {
      await Promise.all(slice.map((p) => this.setAdresIdentyfikacja(p.adresId, p.identyfikacja)));
    }
    return wynik;
  }

  async updateAdres(
    id: number,
    nazwa: string,
    alternativeNames?: string[],
    swrkIdentifiers?: string[],
    bankId?: number | null,
    accountNumbers?: string[],
    apartmentMappings?: ApartmentMapping[],
    accountTypes?: Record<string, number>,
    zgnJednostkaId?: number | null,
    bezZgn?: boolean,
  ): Promise<void> {
    const patch: Record<string, unknown> = { nazwa };
    if (alternativeNames !== undefined) patch.alternative_names = alternativeNames;
    if (swrkIdentifiers !== undefined) patch.swrk_identifiers = swrkIdentifiers;
    if (bankId !== undefined) patch.bank_id = bankId;
    if (zgnJednostkaId !== undefined) patch.zgn_jednostka_id = zgnJednostkaId;
    if (bezZgn !== undefined) patch.bez_zgn = bezZgn;
    // A unit and "no unit" never hold together: a picked unit wins.
    if (zgnJednostkaId != null) patch.bez_zgn = false;
    else if (bezZgn === true) patch.zgn_jednostka_id = null;
    let sanitizedAccounts: string[] | undefined;
    if (accountNumbers !== undefined) {
      sanitizedAccounts = await this.sanitizeAccountNumbers(accountNumbers, id);
      patch.account_numbers = sanitizedAccounts;
    }
    if (accountTypes !== undefined) {
      // Constrain against the accounts being written (or, if accounts weren't
      // part of this update, the ones already stored).
      const accounts =
        sanitizedAccounts ?? (await this.getAdresById(id))?.accountNumbers ?? [];
      patch.account_types = await this.sanitizeAccountTypes(accountTypes, accounts);
    }
    if (apartmentMappings !== undefined) {
      // The caller's list may be minutes old: the trust of each rule (its mark of
      // certainty and its counts) is taken from what is stored now, not from it.
      const stored = (await this.getAdresById(id))?.apartmentMappings ?? [];
      patch.apartment_mappings = this.sanitizeApartmentMappings(withStoredTrust(apartmentMappings, stored));
    }
    const { error } = await getSupabase().from('adresy').update(patch).eq('id', id);
    if ((error as { code?: string } | null)?.code === '23505') throw new AppError('adresTaken');
    if (error) throw new Error(`updateAdres: ${error.message}`);
    this.invalidateCache('adresy');
  }

  async deleteAdres(id: number): Promise<void> {
    const { error } = await getSupabase().from('adresy').delete().eq('id', id);
    if (error) throw new Error(`deleteAdres: ${error.message}`);
    this.invalidateCache('adresy');
  }

  async deleteAllAdresy(): Promise<void> {
    const { error } = await getSupabase().from('adresy').delete().gt('id', 0);
    if (error) throw new Error(`deleteAllAdresy: ${error.message}`);
    this.invalidateCache('adresy');
  }

  /**
   * Marks one of an address's rules certain (or takes the mark back), leaving the
   * rest of the address and the other rules as they are. Reads the address afresh —
   * the caller's copy may be stale — and returns what it stored: the rule as it is
   * now, or null when the rule is gone or cannot be certain (several apartments,
   * a lettered one without its account, a payer of many). Taking the mark back also counts the rule
   * as overruled once, so the app, which marks rules by itself, leaves it alone.
   */
  async setRuleCertain(adresId: number, ruleId: string, certain: boolean, by?: string): Promise<ApartmentMapping | null> {
    const adres = await this.getAdresById(adresId);
    const rules = adres?.apartmentMappings ?? [];
    const rule = rules.find(r => r.id === ruleId);
    if (!rule) return null;
    if (certain && !canBeCertain(rule)) return null;
    const next: ApartmentMapping = certain
      ? { ...rule, certain: certaintyFor(rule, by) }
      : takeCertaintyBack(rule);
    const stored = this.sanitizeApartmentMappings(rules.map(r => (r.id === ruleId ? next : r)));
    const { error } = await getSupabase().from('adresy').update({ apartment_mappings: stored }).eq('id', adresId);
    if (error) throw new Error(`setRuleCertain: ${error.message}`);
    this.invalidateCache('adresy');
    return stored.find(r => r.id === ruleId) ?? null;
  }

  /**
   * Hands the user's answers on rule hits to the database function that keeps each
   * rule's record (supabase/reguly-lokali-licznik.sql): one call per address, the
   * merge atomic under the address row's lock so two people converting at once
   * cannot overwrite each other's counts. Throws when the function is missing or the
   * call fails — the caller treats that as a note, never as a failed conversion.
   */
  async recordRuleEvents(events: RuleEvent[]): Promise<void> {
    const byAdres = new Map<number, RuleEvent[]>();
    for (const e of events) byAdres.set(e.adresId, [...(byAdres.get(e.adresId) ?? []), e]);
    for (const [adresId, list] of byAdres) {
      const { error } = await getSupabase().rpc('reguly_lokali_zdarzenia', {
        p_adres_id: adresId,
        p_zdarzenia: list.map(e => ({
          rule_id: e.ruleId,
          fp: e.fingerprint,
          month: e.month,
          confirmed: e.confirmed,
          deviated: e.deviated,
          ...(e.numbers ? { numbers: e.numbers } : {}),
        })),
      });
      if (error) throw new Error(`recordRuleEvents: ${error.message}`);
      // The record has changed: the rules that earned certainty with it are marked now.
      await this.syncRuleCertainty(adresId);
    }
    if (byAdres.size > 0) this.invalidateCache('adresy');
  }

  /**
   * Lets the app judge the certainty of an address's rules by their records
   * (`applyAutoCertainty`): rules confirmed in enough months without an exception
   * are marked certain, and a rule the app marked loses the mark when it has been
   * overruled. Reads the address afresh and writes only when something changed, and
   * only while the rules it judged still carry the record it judged them by and no
   * rule was added: a colleague's overruling or new rule saved in between wins, and
   * the next conversion judges again. Returns what changed.
   */
  async syncRuleCertainty(adresId: number): Promise<RuleCertaintyChange[]> {
    const adres = await this.getAdresById(adresId);
    const rules = adres?.apartmentMappings ?? [];
    const { rules: next, changes } = applyAutoCertainty(rules);
    if (changes.length === 0) return [];
    const judged = changes.map(({ ruleId }) => ({ id: ruleId, stats: rules.find((r) => r.id === ruleId)?.stats }));
    const { data, error } = await getSupabase()
      .from('adresy')
      .update({ apartment_mappings: this.sanitizeApartmentMappings(next) })
      .eq('id', adresId)
      .filter('apartment_mappings', 'cs', JSON.stringify(judged))
      .is(`apartment_mappings->${rules.length}`, null)
      .select('id');
    if (error) throw new Error(`syncRuleCertainty: ${error.message}`);
    this.invalidateCache('adresy');
    return data.length > 0 ? changes : [];
  }

  async getAdresById(id: number): Promise<Adres | undefined> {
    const { data, error } = await getSupabase()
      .from('adresy')
      .select(ADRES_COLS)
      .eq('id', id)
      .maybeSingle();
    if (error) throw new Error(`getAdresById: ${error.message}`);
    return (data ?? undefined) as Adres | undefined;
  }

  // ---------------------------- Konto typy ----------------------------

  async getKontoTypy(): Promise<KontoTyp[]> {
    const cached = this.cacheGet(this.cache.kontoTypy);
    if (cached) return cached;
    const { data, error } = await getSupabase()
      .from('konto_typy')
      .select(KONTO_TYP_COLS)
      .order('created_at', { ascending: true });
    if (error) throw new Error(`getKontoTypy: ${error.message}`);
    const rows = (data ?? []) as KontoTyp[];
    this.cache.kontoTypy = this.cacheSet(rows);
    return rows;
  }

  /** Clear is_default on every other row so exactly one type stays default. */
  private async clearDefaultKontoTyp(exceptId?: number): Promise<void> {
    let query = getSupabase().from('konto_typy').update({ is_default: false }).eq('is_default', true);
    if (exceptId !== undefined) query = query.neq('id', exceptId);
    const { error } = await query;
    if (error) throw new Error(`clearDefaultKontoTyp: ${error.message}`);
  }

  async addKontoTyp(
    name: string,
    bankAccountSymbol: string,
    apartmentPrefix: string,
    isDefault: boolean,
  ): Promise<KontoTyp> {
    if (isDefault) await this.clearDefaultKontoTyp();
    const { data, error } = await getSupabase()
      .from('konto_typy')
      .insert({
        name,
        bank_account_symbol: bankAccountSymbol,
        apartment_prefix: apartmentPrefix,
        is_default: isDefault,
      })
      .select(KONTO_TYP_COLS)
      .single();
    const kontoTyp = unwrap(data, error, 'addKontoTyp') as KontoTyp;
    this.invalidateCache('kontoTypy');
    return kontoTyp;
  }

  async updateKontoTyp(
    id: number,
    name: string,
    bankAccountSymbol: string,
    apartmentPrefix: string,
    isDefault: boolean,
  ): Promise<void> {
    if (isDefault) await this.clearDefaultKontoTyp(id);
    const { error } = await getSupabase()
      .from('konto_typy')
      .update({
        name,
        bank_account_symbol: bankAccountSymbol,
        apartment_prefix: apartmentPrefix,
        is_default: isDefault,
      })
      .eq('id', id);
    if (error) throw new Error(`updateKontoTyp: ${error.message}`);
    this.invalidateCache('kontoTypy');
  }

  async deleteKontoTyp(id: number): Promise<void> {
    const { error } = await getSupabase().from('konto_typy').delete().eq('id', id);
    if (error) throw new Error(`deleteKontoTyp: ${error.message}`);
    this.invalidateCache('kontoTypy');
  }

  /**
   * Upsert by type name (case-insensitive). add/update already enforce the
   * single-default invariant, so an imported default demotes the current one.
   */
  async importKontoTypy(rows: KontoTyp[]): Promise<{ added: number; updated: number }> {
    let added = 0;
    let updated = 0;
    if (rows.length === 0) return { added, updated };
    this.invalidateCache('kontoTypy');
    const byName = new Map((await this.getKontoTypy()).map(t => [t.name.trim().toLowerCase(), t]));
    for (const r of rows) {
      const existing = byName.get(r.name.trim().toLowerCase());
      if (existing) {
        await this.updateKontoTyp(existing.id, r.name.trim(), r.bankAccountSymbol, r.apartmentPrefix, r.isDefault);
        updated++;
      } else {
        await this.addKontoTyp(r.name.trim(), r.bankAccountSymbol, r.apartmentPrefix, r.isDefault);
        added++;
      }
    }
    return { added, updated };
  }

  // ----------------------------- History -----------------------------

  async addConversionHistory(data: {
    fileName: string;
    bankName: string;
    converterName: string;
    status: 'success' | 'error';
    errorMessage?: string;
    inputPath: string;
    outputPath: string;
    /** Community the file was converted for — powers the "Księgowania" view. */
    adresId?: number | null;
    /** The month the statement covers (`YYYY-MM`), when it could be read. */
    monthKey?: string | null;
    /** The first and last day the statement covers, when it could be read. */
    periodFrom?: string | null;
    periodTo?: string | null;
    /** SHA-1 of the input file, when it could be read. */
    inputHash?: string | null;
    /** What the statement file says about itself (period, balances), when it could be read. */
    statementFacts?: StatementFacts | null;
  }): Promise<{ error: string | null }> {
    // The name is stored next to the id on purpose: a restore renumbers the
    // addresses, and the name is what the Księgowania view falls back to.
    let adresNazwa: string | null = null;
    if (data.adresId != null) {
      try {
        adresNazwa = (await this.getAdresById(data.adresId))?.nazwa ?? null;
      } catch {
        adresNazwa = null; // best-effort label; never fail a conversion over it
      }
    }
    const row = {
      file_name: data.fileName,
      bank_name: data.bankName,
      converter_name: data.converterName,
      status: data.status,
      error_message: data.errorMessage || null,
      input_path: data.inputPath,
      output_path: data.outputPath,
      // One instant for both rows, so the record and its log line say the same
      // time — two separate `now()`s made them unmatchable.
      converted_at: new Date().toISOString(),
      adres_id: data.adresId ?? null,
      adres_nazwa: adresNazwa,
    };
    // Twice, on purpose: `ksiegowania_konwersje` is the dashboard's own record
    // with the DOM tick — what the Pulpit, the folder scan and the "already
    // processed" warning read — so it goes first; `history` is the log (the
    // Historia module, free to clear). Both are attempted whatever the other
    // did, and neither throws: by now the output file exists, so a failed write
    // must not turn a finished conversion into a failed one — the caller tells
    // the user instead.
    const { error: bookingError } = await this.insertKsKonwersja({
      ...row,
      month_key: data.monthKey ?? null,
      period_from: data.periodFrom ?? null,
      period_to: data.periodTo ?? null,
      input_hash: data.inputHash ?? null,
      statement_facts: data.statementFacts ?? null,
    });
    if (bookingError) log.error(`[KSIEGOWANIA] conversion record not saved: ${bookingError.message}`);
    const { error: historyError } = await getSupabase().from('history').insert(row);
    if (historyError) log.error(`[HISTORY] conversion log entry not saved: ${historyError.message}`);
    const problems = [
      bookingError ? `ksiegowania_konwersje: ${bookingError.message}` : null,
      historyError ? `history: ${historyError.message}` : null,
    ].filter((p): p is string => p !== null);
    return { error: problems.length > 0 ? problems.join('; ') : null };
  }

  async getAllHistory(): Promise<ConversionHistory[]> {
    const rows = await fetchAllPaged<any>('getAllHistory', (from, to) =>
      getSupabase()
        .from('history')
        .select(HISTORY_COLS)
        .order('converted_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to),
    );
    return rows.map(h => ({
      ...h,
      errorMessage: h.errorMessage ?? undefined,
      bookedInDom: h.bookedInDom === true,
    })) as ConversionHistory[];
  }

  /**
   * The dashboard's own record of conversions (Pulpit → Księgowania), with the
   * DOM tick. Same shape as the history, but its own table: clearing the
   * history log leaves it — and the team's posting state — untouched.
   */
  async getKsiegowaniaKonwersje(): Promise<ConversionHistory[]> {
    const read = (cols: string) =>
      fetchAllPaged<any>('getKsiegowaniaKonwersje', (from, to) =>
        getSupabase()
          .from('ksiegowania_konwersje')
          .select(cols)
          .order('converted_at', { ascending: false })
          .order('id', { ascending: false })
          .range(from, to),
      );
    // A column a migration has not added yet is left out, not the whole read:
    // the records still load, just without that fact (month, hash, manual mark).
    const optional = { ...KS_KONWERSJE_OPTIONAL };
    let rows: any[];
    for (;;) {
      try {
        rows = await read([HISTORY_COLS, ...Object.values(optional)].join(', '));
        break;
      } catch (error: unknown) {
        const missing = missingColumn(error instanceof Error ? error.message : String(error), Object.keys(optional));
        if (!missing) throw error;
        log.warn(`[KSIEGOWANIA] column ksiegowania_konwersje.${missing} is missing — run its migration`);
        delete optional[missing];
      }
    }
    this.konwersjeFactsColumn = 'statement_facts' in optional;
    return rows.map(h => ({
      ...h,
      errorMessage: h.errorMessage ?? undefined,
      statementFacts: normalizeStatementFacts(h.statementFacts),
      bookedInDom: h.bookedInDom === true,
      manual: h.manual === true,
      discardedAt: h.discardedAt ?? null,
      discardedBy: h.discardedBy ?? null,
    })) as ConversionHistory[];
  }

  /**
   * "Oznacz jako zaksięgowane": a pinned statement posted without converting it.
   * Writes a dashboard record tied to the statement (its name and hash, its
   * month and community) with no output file, already ticked in DOM.
   */
  async markKsiegowaniePlikBooked(plikId: number, by: string | null): Promise<void> {
    const { data, error } = await withKsPlikFacts(() =>
      getSupabase().from('ksiegowania_pliki').select(ksPlikCols()).eq('id', plikId).maybeSingle(),
    );
    if (error) throw new Error(`markKsiegowaniePlikBooked: ${error.message}`);
    const plik = data as unknown as KsiegowaniePlik | null;
    if (!plik) throw new Error('markKsiegowaniePlikBooked: the file is no longer pinned');
    if (plik.kind !== 'statement' || plik.status !== 'ok') {
      throw new Error('markKsiegowaniePlikBooked: only a readable statement can be marked');
    }
    const now = new Date().toISOString();
    const { error: insertError } = await this.insertKsKonwersja({
        file_name: plik.fileName,
        bank_name: plik.bankName ?? '',
        converter_name: '',
        status: 'success',
        error_message: null,
        input_path: plik.relPath,
        output_path: '',
        converted_at: now,
        adres_id: plik.adresId,
        adres_nazwa: plik.adresNazwa,
        booked_in_dom: true,
        booked_in_dom_at: now,
        booked_in_dom_by: by,
        month_key: plik.monthKey,
        input_hash: plik.fileHash,
        recznie: true,
      }, ['recznie']);
    if (insertError) throw new Error(`markKsiegowaniePlikBooked: ${insertError.message}`);
  }

  /**
   * Insert one dashboard record, leaving out an optional column the database
   * does not have yet (see `KS_KONWERSJE_OPTIONAL`) — except those in
   * `required`, without which the record would mean something else.
   */
  private async insertKsKonwersja(
    row: Record<string, unknown>,
    required: string[] = [],
  ): Promise<{ error: { message: string } | null }> {
    const values = { ...row };
    for (;;) {
      const { error } = await getSupabase().from('ksiegowania_konwersje').insert(values);
      if (!error) return { error: null };
      const droppable = Object.keys(KS_KONWERSJE_OPTIONAL).filter((c) => c in values && !required.includes(c));
      const missing = missingColumn(error.message, droppable);
      if (!missing) return { error };
      log.warn(`[KSIEGOWANIA] column ksiegowania_konwersje.${missing} is missing — run its migration`);
      delete values[missing];
    }
  }

  /** Undo a manual mark. Guarded by the flag: a real conversion is never deleted here. */
  async undoKsiegowanieManual(id: number): Promise<void> {
    const { error } = await getSupabase()
      .from('ksiegowania_konwersje')
      .delete()
      .eq('id', id)
      .eq('recznie', true);
    if (error) throw new Error(`undoKsiegowanieManual: ${error.message}`);
  }

  /**
   * "Odrzuć" / "Przywróć". Only a real conversion not yet ticked in
   * DOM can be discarded: a posted file is not a duplicate to throw away, and a
   * manual mark has its own undo. Restoring is always allowed.
   */
  async setKsiegowanieDiscarded(id: number, discarded: boolean, by: string | null): Promise<void> {
    let query = getSupabase()
      .from('ksiegowania_konwersje')
      .update(
        discarded
          ? { odrzucone_at: new Date().toISOString(), odrzucone_by: by }
          : { odrzucone_at: null, odrzucone_by: null },
      )
      .eq('id', id);
    if (discarded) query = query.eq('booked_in_dom', false).eq('status', 'success');
    const { data, error } = await query.select('id');
    if (error) {
      if (missingColumn(error.message, ['odrzucone_at', 'odrzucone_by'])) {
        throw new AppError('ksDiscardColumnMissing');
      }
      throw new Error(`setKsiegowanieDiscarded: ${error.message}`);
    }
    if (!data || data.length === 0) {
      throw new Error('setKsiegowanieDiscarded: the conversion is gone or already posted in DOM');
    }
  }

  /**
   * Record what an older conversion did not: the statement month and the input
   * file's hash, read from its source file afterwards. Only the given fields change.
   */
  async setKsiegowanieSourceFacts(
    id: number,
    facts: { monthKey?: string; periodFrom?: string; periodTo?: string; inputHash?: string; statementFacts?: StatementFacts },
  ): Promise<void> {
    const patch: Record<string, unknown> = {};
    if (facts.monthKey) patch.month_key = facts.monthKey;
    if (facts.periodFrom && facts.periodTo) {
      patch.period_from = facts.periodFrom;
      patch.period_to = facts.periodTo;
    }
    if (facts.inputHash) patch.input_hash = facts.inputHash;
    if (facts.statementFacts) patch.statement_facts = facts.statementFacts;
    if (Object.keys(patch).length === 0) return;
    let { error } = await getSupabase().from('ksiegowania_konwersje').update(patch).eq('id', id);
    // The facts column comes with ksiegowania-salda.sql: without it the rest is still written.
    if (error && 'statement_facts' in patch && missingColumn(error.message, ['statement_facts'])) {
      delete patch.statement_facts;
      if (Object.keys(patch).length === 0) return;
      ({ error } = await getSupabase().from('ksiegowania_konwersje').update(patch).eq('id', id));
    }
    // The period columns come with ksiegowania-okres.sql: without them the month
    // and the hash are still written.
    if (error && 'period_from' in patch && missingColumn(error.message, ['period_from', 'period_to'])) {
      delete patch.period_from;
      delete patch.period_to;
      if (Object.keys(patch).length === 0) return;
      ({ error } = await getSupabase().from('ksiegowania_konwersje').update(patch).eq('id', id));
    }
    if (error) throw new Error(`setKsiegowanieSourceFacts: ${error.message}`);
  }

  /**
   * Tick / untick "posted in the DOM program" for whole batches of the
   * dashboard's conversion records at once — the Księgowania view marks a
   * single file, a community's month or everything shown, and all three land here.
   */
  async setKsiegowanieBookedInDom(ids: number[], booked: boolean, by?: string | null): Promise<void> {
    if (ids.length === 0) return;
    const patch = booked
      ? { booked_in_dom: true, booked_in_dom_at: new Date().toISOString(), booked_in_dom_by: by ?? null }
      : { booked_in_dom: false, booked_in_dom_at: null, booked_in_dom_by: null };
    for (const slice of DatabaseService.chunk(ids)) {
      const { error } = await getSupabase().from('ksiegowania_konwersje').update(patch).in('id', slice);
      if (error) throw new Error(`setKsiegowanieBookedInDom: ${error.message}`);
    }
  }

  /**
   * Clears the LOG only — for the whole team: `history` is one shared table with
   * no author column, so this removes every user's entries (the History view's
   * confirmation says so). The dashboard's records (`ksiegowania_konwersje`) stay.
   */
  async clearHistory(): Promise<void> {
    const { error } = await getSupabase().from('history').delete().gt('id', 0);
    if (error) throw new Error(`clearHistory: ${error.message}`);
  }

  /**
   * Merge-import: only entries whose (convertedAt, fileName) pair isn't already
   * present are inserted, so re-importing the same file is a no-op.
   */
  async importHistory(rows: ConversionHistory[]): Promise<{ added: number; skipped: number }> {
    const seen = new Set((await this.getAllHistory()).map(h => `${h.convertedAt}|${h.fileName}`));
    const fresh = rows.filter(h => !seen.has(`${h.convertedAt}|${h.fileName}`));
    await this.insertChunked(
      'history',
      fresh.map(h => ({
        file_name: h.fileName,
        bank_name: h.bankName,
        converter_name: h.converterName,
        status: h.status,
        error_message: h.errorMessage || null,
        input_path: h.inputPath,
        output_path: h.outputPath,
        converted_at: h.convertedAt,
        // Ids come from whichever install wrote the file, so only the name is
        // trustworthy here; the view resolves the community from it.
        adres_id: null,
        adres_nazwa: h.adresNazwa ?? null,
        // No DOM tick: the posting state lives in `ksiegowania_konwersje`, and
        // a tick in the log would be a second, clearable copy of it.
      })),
    );
    return { added: fresh.length, skipped: rows.length - fresh.length };
  }

  // ------------------- Odczyty liczników — history -------------------

  async addOdczytyHistory(data: Omit<OdczytyHistoryEntry, 'id' | 'convertedAt'>): Promise<void> {
    const { error } = await getSupabase().from('odczyty_history').insert({
      supplier: data.supplier,
      status: data.status,
      error_message: data.errorMessage || null,
      output_dir: data.outputDir,
      source_files: data.sources,
      output_files: data.outputs,
      reading_count: data.readingCount,
      skipped_count: data.skippedCount,
    });
    if (error) throw new Error(`addOdczytyHistory: ${error.message}`);
  }

  async getOdczytyHistory(): Promise<OdczytyHistoryEntry[]> {
    const rows = await fetchAllPaged<any>('getOdczytyHistory', (from, to) =>
      getSupabase()
        .from('odczyty_history')
        .select(ODCZYTY_HISTORY_COLS)
        .order('converted_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to),
    );
    return rows.map(r => ({
      ...r,
      errorMessage: r.errorMessage ?? undefined,
      sources: Array.isArray(r.sources) ? r.sources : [],
      outputs: Array.isArray(r.outputs) ? r.outputs : [],
    })) as OdczytyHistoryEntry[];
  }

  async clearOdczytyHistory(): Promise<void> {
    const { error } = await getSupabase().from('odczyty_history').delete().gt('id', 0);
    if (error) throw new Error(`clearOdczytyHistory: ${error.message}`);
  }

  /** Merge-import keyed on (convertedAt, supplier), mirroring importHistory. */
  async importOdczytyHistory(
    rows: OdczytyHistoryEntry[],
  ): Promise<{ added: number; skipped: number }> {
    const key = (h: OdczytyHistoryEntry) => `${h.convertedAt}|${h.supplier}`;
    const seen = new Set((await this.getOdczytyHistory()).map(key));
    const fresh = rows.filter(h => !seen.has(key(h)));
    await this.insertChunked(
      'odczyty_history',
      fresh.map(h => ({
        supplier: h.supplier,
        status: h.status,
        error_message: h.errorMessage || null,
        output_dir: h.outputDir,
        source_files: h.sources,
        output_files: h.outputs,
        reading_count: h.readingCount,
        skipped_count: h.skippedCount,
        converted_at: h.convertedAt,
      })),
    );
    return { added: fresh.length, skipped: rows.length - fresh.length };
  }

  // ------------------- Podpis kwalifikowany — history -------------------

  /** One run of the Podpis module: a single PIN, one certificate, the files it handled. */
  async addPodpisHistoria(data: {
    signedBy: string;
    podpis: PodpisSlad | null;
    pliki: PodpisHistoriaPlik[];
    przerwano: string | null;
  }): Promise<void> {
    const { error } = await getSupabase().from('podpisy_historia').insert({
      signed_by: data.signedBy,
      podmiot: data.podpis?.podmiot ?? '',
      wystawca: data.podpis?.wystawca ?? '',
      numer_seryjny: data.podpis?.numerSeryjny ?? '',
      pliki: data.pliki,
      podpisanych: data.pliki.filter(p => p.status === 'podpisany').length,
      przerwano: data.przerwano,
    });
    if (error) throw new Error(`addPodpisHistoria: ${error.message}`);
  }

  async getPodpisHistoria(): Promise<PodpisHistoriaEntry[]> {
    const rows = await fetchAllPaged<any>('getPodpisHistoria', (from, to) =>
      getSupabase()
        .from('podpisy_historia')
        .select(PODPIS_HISTORIA_COLS)
        .order('signed_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to),
    );
    return rows.map(r => ({
      id: r.id,
      signedAt: r.signedAt,
      signedBy: r.signedBy ?? '',
      podpis: r.podmiot ? { podmiot: r.podmiot, wystawca: r.wystawca ?? '', numerSeryjny: r.numerSeryjny ?? '' } : null,
      pliki: Array.isArray(r.pliki) ? r.pliki : [],
      podpisanych: r.podpisanych ?? 0,
      przerwano: r.przerwano ?? null,
    }));
  }

  async clearPodpisHistoria(): Promise<void> {
    const { error } = await getSupabase().from('podpisy_historia').delete().gt('id', 0);
    if (error) throw new Error(`clearPodpisHistoria: ${error.message}`);
  }

  // ------------------------ Mailing — jednostki ZGN ------------------------

  async getZgnJednostki(): Promise<ZgnJednostka[]> {
    const { data, error } = await getSupabase()
      .from('zgn_jednostki')
      .select(ZGN_COLS)
      .order('nazwa', { ascending: true });
    if (error) throw new Error(`getZgnJednostki: ${error.message}`);
    return (data ?? []) as ZgnJednostka[];
  }

  async addZgnJednostka(nazwa: string, email: string): Promise<ZgnJednostka> {
    const { data, error } = await getSupabase()
      .from('zgn_jednostki')
      .insert({ nazwa: nazwa.trim(), email: email.trim() })
      .select(ZGN_COLS)
      .single();
    return unwrap(data, error, 'addZgnJednostka') as ZgnJednostka;
  }

  async updateZgnJednostka(id: number, nazwa: string, email: string): Promise<void> {
    const { error } = await getSupabase()
      .from('zgn_jednostki')
      .update({ nazwa: nazwa.trim(), email: email.trim() })
      .eq('id', id);
    if (error) throw new Error(`updateZgnJednostka: ${error.message}`);
  }

  /**
   * Delete a unit. `adresy.zgn_jednostka_id` is ON DELETE SET NULL, so the
   * addresses survive — they simply stop being mailable until a unit is picked
   * again. The caller warns about how many addresses that affects.
   */
  async deleteZgnJednostka(id: number): Promise<void> {
    const { error } = await getSupabase().from('zgn_jednostki').delete().eq('id', id);
    if (error) throw new Error(`deleteZgnJednostka: ${error.message}`);
    this.invalidateCache('adresy');
  }

  /**
   * Make a unit serve exactly `adresIds`: those addresses point at it (taking it
   * over from whichever unit they had), and the ones that pointed at it but are
   * no longer listed lose their unit. Lets the unit form assign its communities
   * in one go instead of editing every address.
   */
  async setZgnJednostkaAdresy(jednostkaId: number, adresIds: number[]): Promise<void> {
    const ids = [...new Set(adresIds.filter((id) => Number.isInteger(id) && id > 0))];
    let release = getSupabase()
      .from('adresy')
      .update({ zgn_jednostka_id: null })
      .eq('zgn_jednostka_id', jednostkaId);
    if (ids.length > 0) release = release.not('id', 'in', `(${ids.join(',')})`);
    const { error: releaseError } = await release;
    if (releaseError) throw new Error(`setZgnJednostkaAdresy: ${releaseError.message}`);
    if (ids.length > 0) {
      const { error } = await getSupabase()
        .from('adresy')
        .update({ zgn_jednostka_id: jednostkaId, bez_zgn: false })
        .in('id', ids);
      if (error) throw new Error(`setZgnJednostkaAdresy: ${error.message}`);
    }
    this.invalidateCache('adresy');
  }

  // ------------------------- Jednostki ZGN — pełnomocnicy -------------------------

  async getZgnPelnomocnicy(): Promise<ZgnPelnomocnik[]> {
    const { data, error } = await getSupabase()
      .from('zgn_pelnomocnicy')
      .select(ZGN_PELNOMOCNIK_COLS)
      .order('imie_nazwisko', { ascending: true });
    if (error) throw new Error(`getZgnPelnomocnicy: ${error.message}`);
    return (data ?? []) as unknown as ZgnPelnomocnik[];
  }

  async addZgnPelnomocnik(
    jednostkaId: number,
    imieNazwisko: string,
    email: string,
  ): Promise<ZgnPelnomocnik> {
    const name = (imieNazwisko ?? '').trim();
    if (!name) throw new AppError('pelnomocnikNameRequired');
    const { data, error } = await getSupabase()
      .from('zgn_pelnomocnicy')
      .insert({ jednostka_id: jednostkaId, imie_nazwisko: name, email: (email ?? '').trim() })
      .select(ZGN_PELNOMOCNIK_COLS)
      .single();
    return unwrap(data, error, 'addZgnPelnomocnik') as unknown as ZgnPelnomocnik;
  }

  async updateZgnPelnomocnik(id: number, imieNazwisko: string, email: string): Promise<void> {
    const name = (imieNazwisko ?? '').trim();
    if (!name) throw new AppError('pelnomocnikNameRequired');
    const { error } = await getSupabase()
      .from('zgn_pelnomocnicy')
      .update({ imie_nazwisko: name, email: (email ?? '').trim() })
      .eq('id', id);
    if (error) throw new Error(`updateZgnPelnomocnik: ${error.message}`);
  }

  /** Meetings that named this proxy keep their `zgn_nazwa`; only the link goes. */
  async deleteZgnPelnomocnik(id: number): Promise<void> {
    const { error } = await getSupabase().from('zgn_pelnomocnicy').delete().eq('id', id);
    if (error) throw new Error(`deleteZgnPelnomocnik: ${error.message}`);
  }

  // ------------------------- Mailing — typy mailingu -------------------------

  /** A stored recipient config, made whole: unknown shapes read as "the city unit". */
  static mailingAdresaci(value: unknown): MailingAdresaci {
    const a = (value && typeof value === 'object' ? value : {}) as Partial<MailingAdresaci>;
    const wlasne = Array.isArray(a.wlasne)
      ? [...new Set(a.wlasne.map(e => String(e ?? '').trim()).filter(Boolean))]
      : [];
    if (!value || typeof value !== 'object') {
      return { zgn: true, pelnomocnik: false, zarzad: false, wlasne: [] };
    }
    return {
      zgn: a.zgn === true,
      pelnomocnik: a.pelnomocnik === true,
      zarzad: a.zarzad === true,
      wlasne,
    };
  }

  private static mailingTypRow(r: any): MailingTypDef {
    return {
      id: r.id,
      klucz: r.klucz,
      nazwa: r.nazwa ?? '',
      opis: r.opis ?? '',
      systemowy: r.systemowy === true,
      adresaci: DatabaseService.mailingAdresaci(r.adresaci),
      createdAt: r.createdAt,
    };
  }

  /**
   * The built-in kinds, as they are created when missing: the Kalendarz and
   * Zebrania flows look templates up by these keys, so they can never be absent
   * (the SQL that seeds them may have been run before they existed).
   */
  private static readonly BUILTIN_MAILING_TYPY: {
    klucz: string;
    nazwa: string;
    opis: string;
    adresaci: MailingAdresaci;
  }[] = [
    {
      klucz: MAILING_TYP_ZAWIADOMIENIE,
      nazwa: MAILING_TYP_ZAWIADOMIENIE_NAZWA,
      opis: 'Zawiadomienie o zebraniu wspólnoty — tworzone ze spotkania w Kalendarzu lub z modułu Zebrania.',
      adresaci: { zgn: false, pelnomocnik: false, zarzad: true, wlasne: [] },
    },
    {
      klucz: MAILING_TYP_UCHWALA,
      nazwa: MAILING_TYP_UCHWALA_NAZWA,
      opis: 'Uchwały wspólnoty — dodawane do zebrania w zakładce „Uchwały” modułu Zebrania.',
      adresaci: { zgn: false, pelnomocnik: false, zarzad: false, wlasne: [] },
    },
  ];

  /** The fixed name of a built-in kind (a trigger refuses any other); null for an ordinary kind. */
  private static builtinMailingTypNazwa(klucz: string): string | null {
    return DatabaseService.BUILTIN_MAILING_TYPY.find(t => t.klucz === klucz)?.nazwa ?? null;
  }

  /**
   * Every kind, the built-in ones first. A built-in row that is missing is
   * created here, so the dictionary can never lack it.
   */
  async getMailingTypy(): Promise<MailingTypDef[]> {
    const read = async () => {
      const { data, error } = await getSupabase()
        .from('mailing_typy')
        .select(MAILING_TYP_COLS)
        .order('nazwa', { ascending: true });
      if (error) throw new Error(`getMailingTypy: ${error.message}`);
      return (data ?? []).map(DatabaseService.mailingTypRow);
    };
    let typy = await read();
    const missing = DatabaseService.BUILTIN_MAILING_TYPY.filter(b => !typy.some(t => t.klucz === b.klucz));
    if (missing.length > 0) {
      const { error } = await getSupabase()
        .from('mailing_typy')
        .upsert(
          missing.map(b => ({ klucz: b.klucz, nazwa: b.nazwa, opis: b.opis, systemowy: true, adresaci: b.adresaci })),
          { onConflict: 'klucz', ignoreDuplicates: true },
        );
      if (error) throw new Error(`getMailingTypy (typ wbudowany): ${error.message}`);
      typy = await read();
    }
    return [...typy.filter(t => t.systemowy), ...typy.filter(t => !t.systemowy)];
  }

  /** A key for a new kind: readable, and unique without a round trip. */
  private static mailingTypKlucz(nazwa: string): string {
    const slug = nazwa
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/ł/g, 'l')
      .replace(/Ł/g, 'L')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40);
    return `${slug || 'typ'}-${randomUUID().slice(0, 8)}`;
  }

  async addMailingTyp(nazwa: string, opis: string, adresaci: MailingAdresaci): Promise<MailingTypDef> {
    const name = (nazwa ?? '').trim();
    if (!name) throw new AppError('mailingTypNameRequired');
    const { data, error } = await getSupabase()
      .from('mailing_typy')
      .insert({
        klucz: DatabaseService.mailingTypKlucz(name),
        nazwa: name,
        opis: (opis ?? '').trim(),
        systemowy: false,
        adresaci: DatabaseService.mailingAdresaci(adresaci),
      })
      .select(MAILING_TYP_COLS)
      .single();
    return DatabaseService.mailingTypRow(unwrap(data, error, 'addMailingTyp'));
  }

  /**
   * Save a kind. The built-in one keeps its name whatever is sent — only its
   * description and default recipients are the office's to change.
   */
  async updateMailingTyp(
    id: number,
    nazwa: string,
    opis: string,
    adresaci: MailingAdresaci,
  ): Promise<void> {
    const { data: before, error: readError } = await getSupabase()
      .from('mailing_typy')
      .select('systemowy')
      .eq('id', id)
      .maybeSingle();
    if (readError) throw new Error(`updateMailingTyp (odczyt): ${readError.message}`);
    const systemowy = (before as { systemowy?: boolean } | null)?.systemowy === true;
    const name = (nazwa ?? '').trim();
    if (!systemowy && !name) throw new AppError('mailingTypNameRequired');
    const { error } = await getSupabase()
      .from('mailing_typy')
      .update({
        ...(systemowy ? {} : { nazwa: name }),
        opis: (opis ?? '').trim(),
        adresaci: DatabaseService.mailingAdresaci(adresaci),
      })
      .eq('id', id);
    if (error) throw new Error(`updateMailingTyp: ${error.message}`);
  }

  /**
   * Delete a kind. Refused for the built-in one, and while templates still use
   * it: a template of a kind that no longer exists would vanish from every
   * picker without anyone having decided to delete it.
   */
  async deleteMailingTyp(id: number): Promise<void> {
    const { data: row, error: readError } = await getSupabase()
      .from('mailing_typy')
      .select('klucz, nazwa, systemowy')
      .eq('id', id)
      .maybeSingle();
    if (readError) throw new Error(`deleteMailingTyp (odczyt): ${readError.message}`);
    if (!row) return;
    const typ = row as { klucz: string; nazwa: string; systemowy: boolean };
    if (typ.systemowy) {
      throw new AppError('mailingTypBuiltIn', { name: typ.nazwa });
    }
    const { count, error: countError } = await getSupabase()
      .from('mailing_szablony')
      .select('id', { count: 'exact', head: true })
      .eq('typ', typ.klucz);
    if (countError) throw new Error(`deleteMailingTyp (szablony): ${countError.message}`);
    if ((count ?? 0) > 0) {
      throw new AppError('mailingTypHasTemplates', { name: typ.nazwa, count: count ?? 0 });
    }
    // Fields bound to the kind go back to "every kind" rather than staying bound
    // to a key no template can carry — they would be offered nowhere.
    const { error: polaError } = await getSupabase()
      .from('mailing_pola')
      .update({ typ: null })
      .eq('typ', typ.klucz);
    if (polaError) throw new Error(`deleteMailingTyp (pola): ${polaError.message}`);
    const { error } = await getSupabase().from('mailing_typy').delete().eq('id', id);
    if (error) throw new Error(`deleteMailingTyp: ${error.message}`);
  }

  // ------------------------ Mailing — pola dynamiczne ------------------------

  async getMailingPola(): Promise<MailingPole[]> {
    const { data, error } = await getSupabase()
      .from('mailing_pola')
      .select(MAILING_POLE_COLS)
      .order('nazwa', { ascending: true });
    if (error) throw new Error(`getMailingPola: ${error.message}`);
    return (data ?? []) as MailingPole[];
  }

  async addMailingPole(
    nazwa: string,
    tekst: string,
    jednostka: string,
    typWartosci: MailingPoleTyp,
    typ: string | null,
  ): Promise<MailingPole> {
    const { data, error } = await getSupabase()
      .from('mailing_pola')
      .insert({
        nazwa: nazwa.trim(),
        tekst,
        jednostka: jednostka.trim(),
        typ_wartosci: typWartosci,
        typ: typ || null,
      })
      .select(MAILING_POLE_COLS)
      .single();
    return unwrap(data, error, 'addMailingPole') as MailingPole;
  }

  async updateMailingPole(
    id: number,
    nazwa: string,
    tekst: string,
    jednostka: string,
    typWartosci: MailingPoleTyp,
    typ: string | null,
  ): Promise<void> {
    const { error } = await getSupabase()
      .from('mailing_pola')
      .update({
        nazwa: nazwa.trim(),
        tekst,
        jednostka: jednostka.trim(),
        typ_wartosci: typWartosci,
        typ: typ || null,
      })
      .eq('id', id);
    if (error) throw new Error(`updateMailingPole: ${error.message}`);
  }

  async deleteMailingPole(id: number): Promise<void> {
    const { error } = await getSupabase().from('mailing_pola').delete().eq('id', id);
    if (error) throw new Error(`deleteMailingPole: ${error.message}`);
  }

  // -------------------------- Mailing — szablony --------------------------

  async getMailingSzablony(): Promise<MailingSzablon[]> {
    const { data, error } = await getSupabase()
      .from('mailing_szablony')
      .select(MAILING_SZABLON_COLS)
      .order('nazwa', { ascending: true });
    if (error) throw new Error(`getMailingSzablony: ${error.message}`);
    return (data ?? []) as MailingSzablon[];
  }

  async addMailingSzablon(
    data: Omit<MailingSzablon, 'id' | 'createdAt'>,
  ): Promise<MailingSzablon> {
    const { data: row, error } = await getSupabase()
      .from('mailing_szablony')
      .insert({
        nazwa: data.nazwa.trim(),
        typ: data.typ,
        temat: data.temat,
        tresc: data.tresc,
        attach_pdf: data.attachPdf,
        table_fields: data.tableFields ?? [],
      })
      .select(MAILING_SZABLON_COLS)
      .single();
    return unwrap(row, error, 'addMailingSzablon') as MailingSzablon;
  }

  async updateMailingSzablon(
    id: number,
    data: Omit<MailingSzablon, 'id' | 'createdAt'>,
  ): Promise<void> {
    const { error } = await getSupabase()
      .from('mailing_szablony')
      .update({
        nazwa: data.nazwa.trim(),
        typ: data.typ,
        temat: data.temat,
        tresc: data.tresc,
        attach_pdf: data.attachPdf,
        table_fields: data.tableFields ?? [],
      })
      .eq('id', id);
    if (error) throw new Error(`updateMailingSzablon: ${error.message}`);
  }

  async deleteMailingSzablon(id: number): Promise<void> {
    const { error } = await getSupabase().from('mailing_szablony').delete().eq('id', id);
    if (error) throw new Error(`deleteMailingSzablon: ${error.message}`);
  }

  // --------------------------- Mailing — historia ---------------------------

  async addMailingHistory(entry: Omit<MailingHistoryEntry, 'id' | 'sentAt'>): Promise<void> {
    const { error } = await getSupabase().from('mailing_history').insert({
      typ: entry.typ,
      template_name: entry.templateName,
      status: entry.status,
      error_message: entry.errorMessage || null,
      adres_id: entry.adresId,
      adres_nazwa: entry.adresNazwa,
      jednostka_nazwa: entry.jednostkaNazwa,
      jednostka_email: entry.jednostkaEmail,
      subject: entry.subject,
      body_html: entry.bodyHtml,
      body_text: entry.bodyText,
      field_values: entry.fieldValues,
      attachments: entry.attachments,
      sent_from: entry.sentFrom,
      spotkanie_id: entry.spotkanieId ?? null,
      odbiorcy: entry.odbiorcy ?? [],
    });
    if (error) throw new Error(`addMailingHistory: ${error.message}`);
  }

  async getMailingHistory(): Promise<MailingHistoryEntry[]> {
    const rows = await fetchAllPaged<any>('getMailingHistory', (from, to) =>
      getSupabase()
        .from('mailing_history')
        .select(MAILING_HISTORY_COLS)
        .order('sent_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to),
    );
    return rows.map(r => ({
      ...r,
      errorMessage: r.errorMessage ?? undefined,
      adresId: r.adresId ?? null,
      fieldValues: Array.isArray(r.fieldValues) ? r.fieldValues : [],
      attachments: Array.isArray(r.attachments) ? r.attachments : [],
      odbiorcy: Array.isArray(r.odbiorcy) ? (r.odbiorcy as MailingOdbiorca[]) : [],
    })) as MailingHistoryEntry[];
  }

  async clearMailingHistory(): Promise<void> {
    const { error } = await getSupabase().from('mailing_history').delete().gt('id', 0);
    if (error) throw new Error(`clearMailingHistory: ${error.message}`);
  }

  // ------------------------- Mailing — SMTP config -------------------------
  // Machine-local, like every other setting: the password to a real mailbox
  // must not travel through the shared Supabase project or into a backup file.

  getMailingSmtp(): MailingSmtpConfig & { pass: string } {
    // Booleans and numbers may be stored natively (store defaults) or as strings
    // (written through setSetting), so accept both — the same tolerance the
    // GET_SETTINGS handler applies to darkMode and friends.
    const raw = (key: string): unknown => this.getSetting(key) as unknown;
    const port = Number(raw('smtpPort'));
    const secure = raw('smtpSecure');
    const bccSelf = raw('smtpBccSelf');
    return {
      host: String(raw('smtpHost') || 'poczta.home.pl').trim(),
      port: Number.isFinite(port) && port > 0 ? port : 465,
      // Undefined ⇒ never configured; implicit TLS (465) is the safe default.
      secure: secure === true || secure === 'true' || secure === undefined,
      user: String(raw('smtpUser') || '').trim(),
      // Sealed on Windows (secretStorage); unreadable ⇒ none stored, the user re-enters it.
      pass: openSecret(String(raw('smtpPass') || ''), (sealed) => this.setSetting('smtpPass', sealed)) ?? '',
      fromName: String(raw('smtpFromName') || ''),
      bccSelf: bccSelf === true || bccSelf === 'true',
    };
  }

  /**
   * Persist the SMTP config. `pass` is optional on purpose: the renderer never
   * receives the stored password, so an edit that leaves the field untouched
   * passes `undefined` and must keep what's already there — but only for the
   * same server and the same login. A stored password goes with its account:
   * a new host or user without a new password clears it, or the next send would
   * hand this mailbox's password to whatever server the host now names.
   */
  setMailingSmtp(config: MailingSmtpConfig & { pass?: string }): void {
    const before = this.getMailingSmtp();
    const accountChanged =
      config.host.trim().toLowerCase() !== before.host.trim().toLowerCase() ||
      config.user.trim().toLowerCase() !== before.user.trim().toLowerCase();
    if (config.pass === undefined && accountChanged) this.setSetting('smtpPass', '');
    this.setSetting('smtpHost', config.host.trim());
    this.setSetting('smtpPort', String(config.port));
    this.setSetting('smtpSecure', String(config.secure));
    this.setSetting('smtpUser', config.user.trim());
    this.setSetting('smtpFromName', config.fromName);
    this.setSetting('smtpBccSelf', String(config.bccSelf));
    if (config.pass !== undefined) this.setSetting('smtpPass', sealSecret(config.pass));
  }

  // ------------------------------ Kalendarz ------------------------------

  /**
   * The application's accounts, as the participant picker offers them.
   *
   * Read from `public.app_users`, the trigger-maintained mirror of `auth.users`
   * — the publishable key cannot query the auth schema, and giving it that
   * reach would hand every client the whole user table. See supabase/kalendarz.sql.
   */
  async getAppUsers(): Promise<AppUser[]> {
    return this.cacheRead('appUsers', () => this.readAppUsers());
  }

  private async readAppUsers(): Promise<AppUser[]> {
    const read = (cols: string) =>
      getSupabase().from('app_users').select(cols).order('email', { ascending: true });
    let { data, error } = await read(APP_USER_COLS);
    // The colour column arrives with a SQL script run in Supabase. Until it has
    // been run, asking for it would fail — and with it EVERY list of people in the
    // app (the picker, the cards, the greeting) — so read without it instead.
    // The same for the scope column (supabase/poczta.sql) and the "takes no mail"
    // flag (supabase/poczta-ai-ulepszenia.sql).
    if (error && /poczta_wylaczona/i.test(error.message)) {
      ({ data, error } = await read(APP_USER_COLS_ZAKRES));
    }
    if (error && /zakres/i.test(error.message)) {
      ({ data, error } = await read(APP_USER_COLS_KOLOR));
    }
    if (error && /color/i.test(error.message)) {
      ({ data, error } = await read(APP_USER_COLS_BASE));
    }
    if (error) throw new Error(`getAppUsers: ${error.message}`);
    return (data ?? []) as unknown as AppUser[];
  }

  /**
   * Name an account, or clear its name (empty strings are stored as NULL, so
   * "no name" is one value rather than two).
   *
   * Only these two columns are writable by a signed-in client — the mailbox and
   * the id belong to the auth trigger, enforced by a column grant in Supabase
   * rather than by this method being polite about it.
   */
  async setAppUserName(
    id: string,
    firstName: string | null,
    lastName: string | null,
  ): Promise<void> {
    const { error } = await getSupabase()
      .from('app_users')
      .update({
        first_name: firstName?.trim() || null,
        last_name: lastName?.trim() || null,
      })
      .eq('id', id);
    if (error) throw new Error(`setAppUserName: ${error.message}`);
  }

  /**
   * Choose a person's colour, or hand it back to the app (null = automatic).
   * Anything that is not `#rrggbb` is stored as null rather than refused: a
   * colour that cannot be drawn is the same as no colour, and the column's own
   * check would reject it anyway.
   */
  async setAppUserColor(id: string, color: string | null): Promise<void> {
    const hex = typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color) ? color.toLowerCase() : null;
    const { error } = await getSupabase().from('app_users').update({ color: hex }).eq('id', id);
    if (error) throw new Error(`setAppUserColor: ${error.message}`);
  }

  /** Sets what a person is responsible for (a sentence; empty = nothing said). */
  async setAppUserZakres(id: string, zakres: string): Promise<void> {
    const { error } = await getSupabase()
      .from('app_users')
      .update({ zakres: String(zakres ?? '').trim().slice(0, 400) })
      .eq('id', id);
    if (error) throw new Error(`setAppUserZakres: ${error.message}`);
    this.invalidateTable('app_users');
  }

  /** Marks a person who takes no mail: the AI of "Poczta" never proposes them. */
  async setAppUserPocztaWylaczona(id: string, wylaczona: boolean): Promise<void> {
    const { error } = await getSupabase().from('app_users').update({ poczta_wylaczona: wylaczona }).eq('id', id);
    if (error) throw new Error(`setAppUserPocztaWylaczona: ${error.message}`);
    this.invalidateTable('app_users');
  }

  // ------------------------------ Poczta ------------------------------

  private static pocztaFromRow(r: any): PocztaWiadomosc {
    return {
      ...r,
      zalaczniki: Array.isArray(r.zalaczniki) ? r.zalaczniki : [],
      ai: r.ai && typeof r.ai === 'object' ? (r.ai as PocztaAiKarta) : null,
      maTresc: r.maTresc === true,
    } as PocztaWiadomosc;
  }

  /**
   * The list of the "Poczta" view: every mail still open, and what was closed in
   * the retention window. The text of a mail is not in it (`getPocztaWiadomosc`).
   */
  async getPoczta(): Promise<PocztaWiadomosc[]> {
    const od = granicaRetencji(new Date());
    const rows = await fetchAllPaged<any>('getPoczta', (from, to) =>
      getSupabase()
        .from('poczta_wiadomosci')
        .select(POCZTA_COLS)
        .or(`status.in.(nowa,przypisana,kosz),data_wiadomosci.gte.${od}`)
        .order('data_wiadomosci', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to),
    );
    return rows.map(DatabaseService.pocztaFromRow);
  }

  /**
   * Every mail of the shared view, for the backup (the list above leaves out what
   * was closed long ago). A person's private mails never go into a backup file.
   */
  async getPocztaWszystkie(): Promise<PocztaWiadomosc[]> {
    const rows = await fetchAllPaged<any>('getPocztaWszystkie', (from, to) =>
      getSupabase()
        .from('poczta_wiadomosci')
        .select(POCZTA_COLS)
        .is('wlasciciel_email', null)
        .order('id', { ascending: true })
        .range(from, to),
    );
    return rows.map(DatabaseService.pocztaFromRow);
  }

  /** Mails assigned to a mailbox and still open — what the notifier watches. */
  async getPocztaPrzypisane(email: string): Promise<PocztaWiadomosc[]> {
    const { data, error } = await getSupabase()
      .from('poczta_wiadomosci')
      .select(POCZTA_COLS)
      .eq('status', 'przypisana')
      .is('wlasciciel_email', null)
      .ilike('przypisany_email', likeLiteral(email))
      .order('przypisana_at', { ascending: false })
      .limit(200);
    if (error) throw new Error(`getPocztaPrzypisane: ${error.message}`);
    return (data ?? []).map(DatabaseService.pocztaFromRow);
  }

  /**
   * Three numbers for the sidebar badge: shared mails nobody has looked at, mails
   * given to this person, and this person's own mailboxes' mails not looked at.
   */
  async getPocztaLicznik(email: string): Promise<PocztaLicznik> {
    const count = async (build: (q: any) => any): Promise<number> => {
      const { count: n, error } = await build(
        getSupabase().from('poczta_wiadomosci').select('id', { count: 'exact', head: true }),
      );
      if (error) throw new Error(`getPocztaLicznik: ${error.message}`);
      return n ?? 0;
    };
    // "Do wiadomości" and "Spam" (the AI found nothing to do) wait for nobody: they are not counted.
    const [nowe, bezDzialania, moje, osobiste, bezDzialaniaOsobiste] = await Promise.all([
      count((q) => q.eq('status', 'nowa').is('wlasciciel_email', null)),
      count((q) => q.eq('status', 'nowa').is('wlasciciel_email', null).eq('ai->>wymagaDzialania', 'false')),
      count((q) => q.eq('status', 'przypisana').is('wlasciciel_email', null).ilike('przypisany_email', likeLiteral(email))),
      count((q) => q.eq('status', 'nowa').ilike('wlasciciel_email', likeLiteral(email))),
      count((q) => q.eq('status', 'nowa').ilike('wlasciciel_email', likeLiteral(email)).eq('ai->>wymagaDzialania', 'false')),
    ]);
    return { nowe: Math.max(0, nowe - bezDzialania), moje, osobiste: Math.max(0, osobiste - bezDzialaniaOsobiste) };
  }

  /** The mails with these ids (no text) — what a notification about a comment needs. */
  async getPocztaByIds(ids: number[]): Promise<PocztaWiadomosc[]> {
    const out: PocztaWiadomosc[] = [];
    for (const slice of DatabaseService.chunk([...new Set(ids)], 100)) {
      const { data, error } = await getSupabase().from('poczta_wiadomosci').select(POCZTA_COLS).in('id', slice);
      if (error) throw new Error(`getPocztaByIds: ${error.message}`);
      out.push(...(data ?? []).map(DatabaseService.pocztaFromRow));
    }
    return out;
  }

  /**
   * Whether `poczta_wiadomosci.zalaczniki_tekst` exists (supabase/poczta-ai-ulepszenia.sql).
   * Until the script is run, asking for it would fail the scan and every opened
   * mail, so the first such error turns it off for the session.
   */
  private pocztaZalacznikiTekstJest = true;

  private static brakZalacznikiTekst(error: { message?: string } | null | undefined): boolean {
    return !!error && /zalaczniki_tekst/i.test(error.message ?? '');
  }

  /** A mail row with its text (and, when the column exists, its PDF attachments' text). */
  private static pocztaSzczegolyFromRow(row: any): PocztaWiadomoscSzczegoly {
    return {
      ...DatabaseService.pocztaFromRow(row),
      trescTekst: row.trescTekst ?? null,
      zalacznikiTekst: row.zalacznikiTekst ?? null,
    };
  }

  /** Runs a read of mails with their text, without the PDF text column when it does not exist yet. */
  private async pocztaZTrescia<T extends { error: { message?: string } | null }>(
    run: (cols: string) => PromiseLike<T>,
  ): Promise<T> {
    if (this.pocztaZalacznikiTekstJest) {
      const res = await run(`${POCZTA_COLS}, trescTekst:tresc_tekst, zalacznikiTekst:zalaczniki_tekst`);
      if (!DatabaseService.brakZalacznikiTekst(res.error)) return res;
      this.pocztaZalacznikiTekstJest = false;
    }
    return run(`${POCZTA_COLS}, trescTekst:tresc_tekst`);
  }

  async getPocztaWiadomosc(id: number): Promise<PocztaWiadomoscSzczegoly | null> {
    const { data, error } = await this.pocztaZTrescia((cols) =>
      getSupabase().from('poczta_wiadomosci').select(cols).eq('id', id).maybeSingle(),
    );
    if (error) throw new Error(`getPocztaWiadomosc: ${error.message}`);
    if (!data) return null;
    return DatabaseService.pocztaSzczegolyFromRow(data);
  }

  /**
   * The mails of one thread, oldest first, with their text (`przed`: only those
   * older than this mail). `skrzynkaKlucz`: only that mailbox's mails — a thread
   * of the shared mailbox never pulls in somebody's private copy of it.
   */
  async getPocztaWatek(watekId: string, przedId?: number, skrzynkaKlucz?: string): Promise<PocztaWiadomoscSzczegoly[]> {
    const { data, error } = await this.pocztaZTrescia((cols) => {
      let q = getSupabase()
        .from('poczta_wiadomosci')
        .select(cols)
        .eq('watek_id', watekId)
        // The newest ones: a long thread loses its beginning, not what was said last.
        .order('data_wiadomosci', { ascending: false })
        .limit(50);
      // As context for the AI a deleted mail counts for nothing; on the screen the thread is shown whole.
      if (przedId != null) q = q.lt('id', przedId).neq('status', 'kosz');
      if (skrzynkaKlucz) q = q.eq('skrzynka_klucz', skrzynkaKlucz);
      return q;
    });
    if (error) throw new Error(`getPocztaWatek: ${error.message}`);
    return (data ?? []).map(DatabaseService.pocztaSzczegolyFromRow).reverse();
  }

  /**
   * Stores a mail the scan just read. The unique (mailbox, `message_id`) is the safety net:
   * a mail that is already there (a second computer, a re-read after a changed
   * UIDVALIDITY) is not stored again — returns null then, so nobody pays the AI
   * for it twice. Automatic mails are stored closed and never analysed.
   */
  async addPocztaWiadomosc(m: PocztaNowaWiadomosc): Promise<PocztaWiadomosc | null> {
    const automatyczna = m.rodzaj === 'automatyczna';
    const now = new Date().toISOString();
    const zalacznikiTekst = m.zalacznikiTekst ? { zalaczniki_tekst: m.zalacznikiTekst } : {};
    const zapisz = (zTekstemZalacznikow: boolean) => getSupabase()
      .from('poczta_wiadomosci')
      .upsert(
        {
          message_id: m.messageId,
          skrzynka_klucz: m.skrzynkaKlucz ?? POCZTA_WSPOLNA,
          skrzynka_nazwa: m.skrzynkaNazwa ?? null,
          wlasciciel_email: m.wlascicielEmail ? m.wlascicielEmail.trim().toLowerCase() : null,
          uid: m.uid,
          uidvalidity: m.uidvalidity,
          watek_id: m.watekId,
          od_email: m.odEmail,
          od_nazwa: m.odNazwa,
          do_adresy: m.doAdresy,
          temat: m.temat,
          data_wiadomosci: m.dataWiadomosci,
          tresc_tekst: m.trescTekst,
          ...(zTekstemZalacznikow ? zalacznikiTekst : {}),
          zalaczniki: m.zalaczniki,
          rodzaj: m.rodzaj,
          status: automatyczna ? 'automatyczna' : 'nowa',
          ai_status: automatyczna ? 'pominieta' : 'oczekuje',
          ...(automatyczna ? { zamknieta_at: now, zamknieta_przez: 'system' } : {}),
        },
        { onConflict: 'skrzynka_klucz,message_id', ignoreDuplicates: true },
      )
      .select(POCZTA_COLS);
    let { data, error } = await zapisz(this.pocztaZalacznikiTekstJest);
    // The PDF text column not there yet (poczta-ai-ulepszenia.sql): the mail is stored without it.
    if (DatabaseService.brakZalacznikiTekst(error)) {
      this.pocztaZalacznikiTekstJest = false;
      ({ data, error } = await zapisz(false));
    }
    if (error) throw new Error(`addPocztaWiadomosc: ${error.message}`);
    const row = (data ?? [])[0];
    return row ? DatabaseService.pocztaFromRow(row) : null;
  }

  /**
   * Mails saved but not analysed yet (the AI was unreachable, the night came) —
   * oldest first, of one mailbox: each scan analyses what it read, a person's own
   * mails on that person's computer only.
   */
  async getPocztaDoAnalizy(limit: number, skrzynkaKlucz: string = POCZTA_WSPOLNA): Promise<PocztaWiadomoscSzczegoly[]> {
    const { data, error } = await this.pocztaZTrescia((cols) =>
      getSupabase()
        .from('poczta_wiadomosci')
        .select(cols)
        .eq('ai_status', 'oczekuje')
        .eq('rodzaj', 'zwykla')
        // A mail restored from a backup has no text: there is nothing to analyse.
        .eq('ma_tresc', true)
        .eq('skrzynka_klucz', skrzynkaKlucz)
        .lt('ai_proby', POCZTA_MAX_PROB_AI)
        .order('data_wiadomosci', { ascending: true })
        .limit(limit),
    );
    if (error) throw new Error(`getPocztaDoAnalizy: ${error.message}`);
    return (data ?? []).map(DatabaseService.pocztaSzczegolyFromRow);
  }

  /**
   * The AI's card of the shared mailbox's copy of a mail (same Message-ID), when
   * it has one: the same mail in a person's own mailbox (they were in CC) takes
   * it instead of paying for a second analysis.
   */
  async getPocztaKartaWspolna(messageId: string): Promise<{ ai: PocztaAiKarta; aiModel: string | null } | null> {
    const { data, error } = await getSupabase()
      .from('poczta_wiadomosci')
      .select('ai, aiModel:ai_model')
      .eq('skrzynka_klucz', POCZTA_WSPOLNA)
      .eq('message_id', messageId)
      .eq('ai_status', 'gotowe')
      .maybeSingle();
    if (error) throw new Error(`getPocztaKartaWspolna: ${error.message}`);
    const row = data as { ai: unknown; aiModel: string | null } | null;
    return row?.ai && typeof row.ai === 'object' ? { ai: row.ai as PocztaAiKarta, aiModel: row.aiModel ?? null } : null;
  }

  /**
   * What the office did with a sender's earlier mails, the newest first: the ones
   * given to somebody, made a task, tied to a community, or taken back out of the
   * bin. Any row at all means a known sender, whose mail is never spam.
   */
  async getPocztaHistoriaNadawcy(odEmail: string, pozaId: number): Promise<PocztaHistoriaNadawcy[]> {
    const email = odEmail.trim().toLowerCase();
    if (!email) return [];
    const { data, error } = await getSupabase()
      .from('poczta_wiadomosci')
      .select(
        'przypisanyEmail:przypisany_email, zadanieId:zadanie_id, adresId:adres_id, wlascicielEmail:wlasciciel_email, aiAdresId:ai->adresId, kategoria:ai->>kategoria, oszustwo:ai->>oszustwo',
      )
      .eq('od_email', email)
      .neq('id', pozaId)
      .neq('status', 'kosz')
      .or('przypisany_email.not.is.null,zadanie_id.not.is.null,adres_id.not.is.null,ai->>nieSpam.eq.true')
      .order('data_wiadomosci', { ascending: false })
      .limit(30);
    if (error) throw new Error(`getPocztaHistoriaNadawcy: ${error.message}`);
    return ((data ?? []) as any[]).map((r) => ({
      przypisanyEmail: r.przypisanyEmail ?? null,
      zadanieId: r.zadanieId ?? null,
      adresId: r.adresId ?? null,
      aiAdresId: typeof r.aiAdresId === 'number' ? r.aiAdresId : null,
      kategoria: r.kategoria ?? '',
      oszustwo: r.oszustwo === 'true',
      wlascicielEmail: r.wlascicielEmail ?? null,
    }));
  }

  /**
   * The AI's card for a mail; the community it names is filled in unless a person
   * chose one. That second write lands only where the community is still empty —
   * or, on a repeated analysis, still the one the AI itself had put there
   * (`adresPoprzedniejAi`) — so a person's choice is never overwritten, also one
   * made while the model was answering.
   */
  async setPocztaAnaliza(
    id: number,
    karta: PocztaAiKarta,
    model: string,
    adresNazwa: string | null,
    adresPoprzedniejAi: number | null = null,
  ): Promise<void> {
    const { data, error } = await getSupabase()
      .from('poczta_wiadomosci')
      .update({
        ai: karta,
        ai_status: 'gotowe',
        ai_model: model,
        ai_blad: null,
        ai_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select('id');
    if (error) throw new Error(`setPocztaAnaliza: ${error.message}`);
    if ((data ?? []).length === 0 || karta.adresId === adresPoprzedniejAi) return;
    const zapis = getSupabase()
      .from('poczta_wiadomosci')
      .update({ adres_id: karta.adresId, adres_nazwa: adresNazwa })
      .eq('id', id);
    const { error: adresError } = await (adresPoprzedniejAi == null
      ? zapis.is('adres_id', null)
      : zapis.eq('adres_id', adresPoprzedniejAi));
    if (adresError) throw new Error(`setPocztaAnaliza (wspólnota): ${adresError.message}`);
  }

  /** An analysis that failed: counted, and given up on after `POCZTA_MAX_PROB_AI` tries. */
  async setPocztaAnalizaBlad(id: number, message: string): Promise<void> {
    const { data, error: readError } = await getSupabase()
      .from('poczta_wiadomosci')
      .select('ai_proby')
      .eq('id', id)
      .maybeSingle();
    if (readError) throw new Error(`setPocztaAnalizaBlad (odczyt): ${readError.message}`);
    if (!data) return;
    const proby = ((data as { ai_proby: number }).ai_proby ?? 0) + 1;
    const { error } = await getSupabase()
      .from('poczta_wiadomosci')
      .update({
        ai_proby: proby,
        ai_status: proby >= POCZTA_MAX_PROB_AI ? 'blad' : 'oczekuje',
        ai_blad: message.slice(0, 500),
      })
      .eq('id', id);
    if (error) throw new Error(`setPocztaAnalizaBlad: ${error.message}`);
  }

  /** Puts a mail back in the queue of the AI (after a failure the person wants retried). */
  async resetPocztaAnalizy(id: number): Promise<void> {
    const { error } = await getSupabase()
      .from('poczta_wiadomosci')
      .update({ ai_status: 'oczekuje', ai_proby: 0, ai_blad: null })
      .eq('id', id)
      .eq('rodzaj', 'zwykla');
    if (error) throw new Error(`resetPocztaAnalizy: ${error.message}`);
  }

  /**
   * Changes a mail's state. The screen's version (`expectedUpdatedAt`) must still
   * be the stored one, and the write itself lands only on that version — a mail
   * somebody else took or closed meanwhile is refused with `pocztaConflict`.
   * `from`: the statuses the change is allowed from (anything else = conflict).
   */
  private async pocztaZmien(
    id: number,
    values: Record<string, unknown>,
    expectedUpdatedAt: string | null,
    from?: readonly PocztaStatus[],
    opcje: { tylkoWspolna?: boolean; tylkoOsobista?: boolean } = {},
  ): Promise<PocztaWiadomosc> {
    const { data: before, error: readError } = await getSupabase()
      .from('poczta_wiadomosci')
      .select('status, updated_at, wlasciciel_email')
      .eq('id', id)
      .maybeSingle();
    if (readError) throw new Error(`pocztaZmien (odczyt): ${readError.message}`);
    if (!before) throw new AppError('pocztaGone');
    const stored = before as { status: PocztaStatus; updated_at: string; wlasciciel_email: string | null };
    const osobista = (stored.wlasciciel_email ?? '').trim() !== '';
    if (
      (expectedUpdatedAt && !sameInstant(expectedUpdatedAt, stored.updated_at)) ||
      (from && !from.includes(stored.status)) ||
      (opcje.tylkoWspolna && osobista) ||
      (opcje.tylkoOsobista && !osobista)
    ) {
      throw new AppError('pocztaConflict');
    }
    const { data: written, error } = await getSupabase()
      .from('poczta_wiadomosci')
      .update({ ...values, updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('updated_at', stored.updated_at)
      .select(POCZTA_COLS);
    if (error) throw new Error(`pocztaZmien: ${error.message}`);
    if (!written || written.length === 0) throw new AppError('pocztaConflict');
    return DatabaseService.pocztaFromRow(written[0]);
  }

  /** Gives a mail to a person (or takes it back with null). */
  async przypiszPoczte(id: number, email: string | null, expectedUpdatedAt: string, by: string): Promise<PocztaWiadomosc> {
    const mailbox = (email ?? '').trim().toLowerCase();
    return this.pocztaZmien(
      id,
      mailbox
        ? { status: 'przypisana', przypisany_email: mailbox, przypisana_przez: by, przypisana_at: new Date().toISOString() }
        : { status: 'nowa', przypisany_email: null, przypisana_przez: null, przypisana_at: null },
      expectedUpdatedAt,
      ['nowa', 'przypisana'],
      // A private mail cannot be handed to somebody who cannot see it: it is moved to the shared view first.
      { tylkoWspolna: true },
    );
  }

  /**
   * Moves a private mail to the shared view: from now on everybody sees it (and its
   * AI card and text) and anybody can take it. Only its owner can — the row is
   * invisible to everybody else. The mail keeps the mailbox it sits in.
   */
  async przeniesPoczteDoWspolnej(id: number, expectedUpdatedAt: string, by: string): Promise<PocztaWiadomosc> {
    return this.pocztaZmien(
      id,
      { wlasciciel_email: null, przeniesiona_przez: by, przeniesiona_at: new Date().toISOString() },
      expectedUpdatedAt,
      ['nowa', 'zalatwiona', 'bez_akcji', 'automatyczna'],
      { tylkoOsobista: true },
    );
  }

  /** Closes a mail as handled or as needing no action. */
  async zamknijPoczte(
    id: number,
    status: 'zalatwiona' | 'bez_akcji',
    expectedUpdatedAt: string,
    by: string,
  ): Promise<PocztaWiadomosc> {
    if (status !== 'zalatwiona' && status !== 'bez_akcji') throw new Error('zamknijPoczte: bad status');
    return this.pocztaZmien(
      id,
      { status, zamknieta_przez: by, zamknieta_at: new Date().toISOString() },
      expectedUpdatedAt,
      ['nowa', 'przypisana'],
    );
  }

  /**
   * Brings a closed mail back to the queue (a task it became stays, linked only by
   * this mail), or a deleted one out of the bin. The latter is a person's "this is
   * no spam": the card says so, or the mail would fall straight back into "Spam".
   */
  async otworzPoczte(id: number, expectedUpdatedAt: string): Promise<PocztaWiadomosc> {
    const { data, error } = await getSupabase().from('poczta_wiadomosci').select('status, ai').eq('id', id).maybeSingle();
    if (error) throw new Error(`otworzPoczte (odczyt): ${error.message}`);
    const row = data as { status: PocztaStatus; ai: PocztaAiKarta | null } | null;
    const zKosza = row?.status === 'kosz';
    return this.pocztaZmien(
      id,
      {
        status: 'nowa', zamknieta_przez: null, zamknieta_at: null, zadanie_id: null, przypisany_email: null, przypisana_przez: null, przypisana_at: null,
        ...(zKosza && row?.ai ? { ai: { ...row.ai, spam: false, nieSpam: true } } : {}),
      },
      expectedUpdatedAt,
      zKosza ? ['kosz'] : ['zalatwiona', 'bez_akcji', 'zadanie'],
    );
  }

  /**
   * Ties a mail to a task (new or existing) and closes it. `zadaniePrzypisany` is
   * the task's assignee: the mail takes that person over, so a mail with an
   * assigned task stays in the "Assigned" / "Mine" filters (the status leaves
   * 'przypisana', the owner does not). Without one, the mail keeps its own owner.
   */
  async powiazPoczteZZadaniem(
    id: number,
    zadanieId: number,
    expectedUpdatedAt: string | null,
    by: string,
    zadaniePrzypisany: string | null = null,
  ): Promise<PocztaWiadomosc> {
    const owner = (zadaniePrzypisany ?? '').trim().toLowerCase();
    return this.pocztaZmien(
      id,
      {
        status: 'zadanie',
        zadanie_id: zadanieId,
        zamknieta_przez: by,
        zamknieta_at: new Date().toISOString(),
        ...(owner ? { przypisany_email: owner, przypisana_przez: by, przypisana_at: new Date().toISOString() } : {}),
      },
      expectedUpdatedAt,
      ['nowa', 'przypisana'],
    );
  }

  /** The person's own choice of the community a mail is about (null clears it). */
  async setPocztaAdres(id: number, adresId: number | null, adresNazwa: string | null): Promise<void> {
    const { error } = await getSupabase()
      .from('poczta_wiadomosci')
      .update({ adres_id: adresId, adres_nazwa: adresId == null ? null : adresNazwa, updated_at: new Date().toISOString() })
      .eq('id', id);
    if (error) throw new Error(`setPocztaAdres: ${error.message}`);
  }

  /** Closes many open mails at once as "no action". Returns how many were still open. */
  async zamknijPoczteHurtem(ids: number[], by: string): Promise<number> {
    let closed = 0;
    for (const slice of DatabaseService.chunk(ids.filter((i) => Number.isInteger(i)), 200)) {
      const { data, error } = await getSupabase()
        .from('poczta_wiadomosci')
        .update({ status: 'bez_akcji', zamknieta_przez: by, zamknieta_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .in('id', slice)
        .in('status', ['nowa', 'przypisana'])
        .select('id');
      if (error) throw new Error(`zamknijPoczteHurtem: ${error.message}`);
      closed += (data ?? []).length;
    }
    return closed;
  }

  /**
   * Puts the given mails in the bin — only those still spam (new, and called an
   * advertisement or a fraud by the AI: `czySpam`), so a mail somebody took
   * meanwhile, or one that only needs no action, is kept. From there a person can
   * take it back for `POCZTA_KOSZ_DNI` days (`otworzPoczte`, `oproznijStaryKosz`).
   */
  async usunSpamPoczty(ids: number[], by: string): Promise<number> {
    let deleted = 0;
    for (const slice of DatabaseService.chunk(ids.filter((i) => Number.isInteger(i)), 200)) {
      const teraz = new Date().toISOString();
      const { data, error } = await getSupabase()
        .from('poczta_wiadomosci')
        .update({ status: 'kosz', zamknieta_przez: by, zamknieta_at: teraz, updated_at: teraz })
        .in('id', slice)
        .eq('status', 'nowa')
        .eq('ai_status', 'gotowe')
        .eq('ai->>spam', 'true')
        .select('id');
      // The database does not know the bin yet (supabase/poczta-kosz.sql): nothing was deleted.
      if (error?.code === '23514') throw new AppError('pocztaKoszNiegotowy');
      if (error) throw new Error(`usunSpamPoczty: ${error.message}`);
      deleted += (data ?? []).length;
    }
    return deleted;
  }

  /**
   * Deletes for good what has been in the bin longer than `POCZTA_KOSZ_DNI`. The
   * scan reads on from the UID watermark, so a deleted mail does not come back.
   */
  async oproznijStaryKosz(): Promise<number> {
    const { data, error } = await getSupabase()
      .from('poczta_wiadomosci')
      .delete()
      .eq('status', 'kosz')
      .lt('zamknieta_at', granicaKosza(new Date()))
      .select('id');
    if (error) throw new Error(`oproznijStaryKosz: ${error.message}`);
    return (data ?? []).length;
  }

  // The scan: one row, one lease (supabase/poczta.sql).

  async getPocztaSkan(): Promise<PocztaSkanStan> {
    const { data, error } = await getSupabase().from('poczta_skan').select(POCZTA_SKAN_COLS).eq('id', 1).maybeSingle();
    if (error) throw new Error(`getPocztaSkan: ${error.message}`);
    return (data ?? {
      skrzynka: null, dzierzawaKlucz: null, dzierzawaOsoba: null, dzierzawaKomputer: null, dzierzawaDo: null,
      uidvalidity: null, ostatniUid: null, postepZrobione: 0, postepRazem: 0, ostatniSkanAt: null,
      ostatniSkanOsoba: null, ostatniSkanKomputer: null, ostatniBlad: null, ostatniBladAt: null, porzadkiAt: null,
    }) as unknown as PocztaSkanStan;
  }

  /** Takes or renews the lease, by the server's clock. True = it is this app's now. */
  async przejmijSkanPoczty(klucz: string, osoba: string, komputer: string, sekundy: number): Promise<boolean> {
    const { data, error } = await getSupabase().rpc('poczta_przejmij_skan', {
      p_klucz: klucz,
      p_osoba: osoba,
      p_komputer: komputer,
      p_sekundy: sekundy,
    });
    if (error) throw new Error(`przejmijSkanPoczty: ${error.message}`);
    return data === true;
  }

  async zwolnijSkanPoczty(klucz: string): Promise<void> {
    const { error } = await getSupabase().rpc('poczta_zwolnij_skan', { p_klucz: klucz });
    if (error) throw new Error(`zwolnijSkanPoczty: ${error.message}`);
  }

  /** Moves the scan's watermark / progress / status. Only the keys given are written. */
  async zapiszSkanPoczty(patch: Partial<Record<keyof PocztaSkanStan, unknown>>): Promise<void> {
    const columns: Partial<Record<keyof PocztaSkanStan, string>> = {
      skrzynka: 'skrzynka', uidvalidity: 'uidvalidity', ostatniUid: 'ostatni_uid', postepZrobione: 'postep_zrobione',
      postepRazem: 'postep_razem', ostatniSkanAt: 'ostatni_skan_at', ostatniSkanOsoba: 'ostatni_skan_osoba',
      ostatniSkanKomputer: 'ostatni_skan_komputer', ostatniBlad: 'ostatni_blad', ostatniBladAt: 'ostatni_blad_at',
      porzadkiAt: 'porzadki_at',
    };
    const values: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(patch)) {
      const column = columns[key as keyof PocztaSkanStan];
      if (column) values[column] = value;
    }
    if (Object.keys(values).length === 0) return;
    const { error } = await getSupabase().from('poczta_skan').update(values).eq('id', 1);
    if (error) throw new Error(`zapiszSkanPoczty: ${error.message}`);
  }

  // A person's own mailboxes: the watermark of each, visible to its owner only.

  async getPocztaSkrzynkiOsobiste(email: string): Promise<PocztaSkrzynkaStan[]> {
    const { data, error } = await getSupabase()
      .from('poczta_skrzynki')
      .select(POCZTA_SKRZYNKA_COLS)
      .ilike('wlasciciel_email', likeLiteral(email));
    if (error) throw new Error(`getPocztaSkrzynkiOsobiste: ${error.message}`);
    return (data ?? []) as unknown as PocztaSkrzynkaStan[];
  }

  async getPocztaSkrzynkaOsobista(klucz: string): Promise<PocztaSkrzynkaStan | null> {
    const { data, error } = await getSupabase()
      .from('poczta_skrzynki')
      .select(POCZTA_SKRZYNKA_COLS)
      .eq('klucz', klucz)
      .maybeSingle();
    if (error) throw new Error(`getPocztaSkrzynkaOsobista: ${error.message}`);
    return (data as unknown as PocztaSkrzynkaStan | null) ?? null;
  }

  /** Creates the mailbox's row, or only refreshes its label when it is there already. */
  async zapewnijPocztaSkrzynkeOsobista(klucz: string, wlasciciel: string, adres: string, nazwa: string): Promise<void> {
    const { error } = await getSupabase()
      .from('poczta_skrzynki')
      .upsert(
        { klucz, wlasciciel_email: wlasciciel.trim().toLowerCase(), adres: adres.trim().toLowerCase(), nazwa: nazwa.trim() },
        { onConflict: 'klucz' },
      );
    if (error) throw new Error(`zapewnijPocztaSkrzynkeOsobista: ${error.message}`);
  }

  /** Takes or renews the lease on reading one personal mailbox, by the server's clock. True = it is this app's now. */
  async przejmijSkrzynkeOsobista(skrzynka: string, klucz: string, komputer: string, sekundy: number): Promise<boolean> {
    const { data, error } = await getSupabase().rpc('poczta_przejmij_skrzynke', {
      p_skrzynka: skrzynka,
      p_klucz: klucz,
      p_komputer: komputer,
      p_sekundy: sekundy,
    });
    if (error) throw new Error(`przejmijSkrzynkeOsobista: ${error.message}`);
    return data === true;
  }

  async zwolnijSkrzynkeOsobista(skrzynka: string, klucz: string): Promise<void> {
    const { error } = await getSupabase().rpc('poczta_zwolnij_skrzynke', { p_skrzynka: skrzynka, p_klucz: klucz });
    if (error) throw new Error(`zwolnijSkrzynkeOsobista: ${error.message}`);
  }

  /** Moves a personal mailbox's watermark / progress / status. Only the keys given are written. */
  async zapiszPocztaSkrzynkeOsobista(klucz: string, patch: Partial<Record<keyof PocztaSkanStan, unknown>>): Promise<void> {
    const columns: Partial<Record<keyof PocztaSkanStan, string>> = {
      uidvalidity: 'uidvalidity', ostatniUid: 'ostatni_uid', postepZrobione: 'postep_zrobione', postepRazem: 'postep_razem',
      ostatniSkanAt: 'ostatni_skan_at', ostatniSkanKomputer: 'ostatni_skan_komputer', ostatniBlad: 'ostatni_blad',
      ostatniBladAt: 'ostatni_blad_at',
    };
    const values: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(patch)) {
      const column = columns[key as keyof PocztaSkanStan];
      if (column) values[column] = value;
    }
    if (Object.keys(values).length === 0) return;
    const { error } = await getSupabase().from('poczta_skrzynki').update(values).eq('klucz', klucz);
    if (error) throw new Error(`zapiszPocztaSkrzynkeOsobista: ${error.message}`);
  }

  /**
   * A mailbox is detached: its row goes, and so do its mails that are still
   * private. What was moved to the shared view stays (it is the team's now).
   * Returns how many private mails were deleted.
   */
  async usunPocztaSkrzynkeOsobista(klucz: string, wlasciciel: string): Promise<number> {
    const { data, error } = await getSupabase()
      .from('poczta_wiadomosci')
      .delete()
      .eq('skrzynka_klucz', klucz)
      .ilike('wlasciciel_email', likeLiteral(wlasciciel))
      .select('id');
    if (error) throw new Error(`usunPocztaSkrzynkeOsobista (wiadomosci): ${error.message}`);
    const { error: rowError } = await getSupabase().from('poczta_skrzynki').delete().eq('klucz', klucz);
    if (rowError) throw new Error(`usunPocztaSkrzynkeOsobista: ${rowError.message}`);
    return (data ?? []).length;
  }

  /** Drops the text of mails closed more than the retention ago. Returns how many. */
  async usunTrescStarejPoczty(): Promise<number> {
    // The PDF attachments' text goes with the mail's own (it is read only next to it).
    const usun = (zTekstemZalacznikow: boolean) =>
      getSupabase()
        .from('poczta_wiadomosci')
        .update(zTekstemZalacznikow ? { tresc_tekst: null, zalaczniki_tekst: null } : { tresc_tekst: null })
        .lt('zamknieta_at', granicaRetencji(new Date()))
        .not('tresc_tekst', 'is', null)
        .select('id');
    let { data, error } = await usun(this.pocztaZalacznikiTekstJest);
    if (DatabaseService.brakZalacznikiTekst(error)) {
      this.pocztaZalacznikiTekstJest = false;
      ({ data, error } = await usun(false));
    }
    if (error) throw new Error(`usunTrescStarejPoczty: ${error.message}`);
    return (data ?? []).length;
  }

  async getSpotkaniaTypy(): Promise<SpotkanieTyp[]> {
    const { data, error } = await getSupabase()
      .from('spotkania_typy')
      .select(SPOTKANIE_TYP_COLS)
      .order('nazwa', { ascending: true });
    if (error) throw new Error(`getSpotkaniaTypy: ${error.message}`);
    return (data ?? []).map((r: any) => ({
      ...r,
      // Null means "this kind has no notice period", which is a real answer —
      // not a missing one, so it is never defaulted to a number.
      dniNaDokumenty: r.dniNaDokumenty ?? null,
    })) as SpotkanieTyp[];
  }

  /**
   * Days-before-the-meeting, as the column wants it: a whole number in range,
   * or null. Zero, a negative or a stray decimal all mean "no rule" rather
   * than a deadline nobody could satisfy.
   */
  private static noticeDays(value: number | null | undefined): number | null {
    if (value === null || value === undefined) return null;
    const days = Math.round(value);
    if (!Number.isFinite(days) || days < 1 || days > 365) return null;
    return days;
  }

  async addSpotkanieTyp(
    nazwa: string,
    kolor: string,
    opis: string,
    dniNaDokumenty: number | null = null,
  ): Promise<SpotkanieTyp> {
    const { data, error } = await getSupabase()
      .from('spotkania_typy')
      .insert({
        nazwa: nazwa.trim(),
        kolor: kolor.trim(),
        opis,
        dni_na_dokumenty: DatabaseService.noticeDays(dniNaDokumenty),
      })
      .select(SPOTKANIE_TYP_COLS)
      .single();
    return unwrap(data, error, 'addSpotkanieTyp') as unknown as SpotkanieTyp;
  }

  async updateSpotkanieTyp(
    id: number,
    nazwa: string,
    kolor: string,
    opis: string,
    dniNaDokumenty: number | null = null,
  ): Promise<void> {
    const { error } = await getSupabase()
      .from('spotkania_typy')
      .update({
        nazwa: nazwa.trim(),
        kolor: kolor.trim(),
        opis,
        dni_na_dokumenty: DatabaseService.noticeDays(dniNaDokumenty),
      })
      .eq('id', id);
    if (error) throw new Error(`updateSpotkanieTyp: ${error.message}`);
  }

  /**
   * Delete a type. `spotkania.typ_id` is ON DELETE SET NULL, so the meetings
   * survive as untyped rather than disappearing with the dictionary entry — the
   * caller warns about how many that affects.
   */
  async deleteSpotkanieTyp(id: number): Promise<void> {
    const { error } = await getSupabase().from('spotkania_typy').delete().eq('id', id);
    if (error) throw new Error(`deleteSpotkanieTyp: ${error.message}`);
  }

  /* --------------------------- Locations --------------------------- */

  async getSpotkaniaLokalizacje(): Promise<SpotkanieLokalizacja[]> {
    const { data, error } = await getSupabase()
      .from('spotkania_lokalizacje')
      .select(SPOTKANIE_LOKALIZACJA_COLS)
      .order('nazwa', { ascending: true });
    if (error) throw new Error(`getSpotkaniaLokalizacje: ${error.message}`);
    return (data ?? []).map((r: any) => ({
      ...r,
      adres: r.adres ?? '',
      opis: r.opis ?? '',
    })) as SpotkanieLokalizacja[];
  }

  async addSpotkanieLokalizacja(
    nazwa: string,
    adres: string,
    opis: string,
  ): Promise<SpotkanieLokalizacja> {
    const { data, error } = await getSupabase()
      .from('spotkania_lokalizacje')
      .insert({ nazwa: nazwa.trim(), adres: adres.trim(), opis })
      .select(SPOTKANIE_LOKALIZACJA_COLS)
      .single();
    return unwrap(data, error, 'addSpotkanieLokalizacja') as SpotkanieLokalizacja;
  }

  /**
   * Rename or re-address a location. The name is copied onto every meeting that
   * points at it, so a rename here follows through to the meetings rather than
   * leaving them displaying the old one — the snapshot exists to survive a
   * restore, not to freeze a typo.
   */
  async updateSpotkanieLokalizacja(
    id: number,
    nazwa: string,
    adres: string,
    opis: string,
  ): Promise<void> {
    const trimmed = nazwa.trim();
    const { error } = await getSupabase()
      .from('spotkania_lokalizacje')
      .update({ nazwa: trimmed, adres: adres.trim(), opis })
      .eq('id', id);
    if (error) throw new Error(`updateSpotkanieLokalizacja: ${error.message}`);

    const { error: syncError } = await getSupabase()
      .from('spotkania')
      .update({ lokalizacja_nazwa: trimmed })
      .eq('lokalizacja_id', id);
    if (syncError) {
      throw new Error(`updateSpotkanieLokalizacja (nazwa w spotkaniach): ${syncError.message}`);
    }
  }

  /**
   * Delete a location. `spotkania.lokalizacja_id` is ON DELETE SET NULL, so the
   * meetings survive — and because each one kept the name, they go on saying
   * where they were held. The caller warns how many that affects.
   */
  async deleteSpotkanieLokalizacja(id: number): Promise<void> {
    const { error } = await getSupabase().from('spotkania_lokalizacje').delete().eq('id', id);
    if (error) throw new Error(`deleteSpotkanieLokalizacja: ${error.message}`);
  }

  /* ----------------------------- Zadania (Kanban) ----------------------------- */

  /** An unknown status is a bug upstream; refusing it beats filing a card nowhere. */
  private static zadanieStatus(status: string): ZadanieStatus {
    if (!(ZADANIE_STATUSES as readonly string[]).includes(status)) {
      throw new AppError('zadanieStatusUnknown', { status });
    }
    return status as ZadanieStatus;
  }

  /** Absent (an old backup, an older renderer) means `normal`; anything else unknown is refused. */
  private static zadaniePriorytet(value: string | null | undefined): ZadaniePriorytet {
    if (value == null || value === '') return DEFAULT_ZADANIE_PRIORYTET;
    if (!(ZADANIE_PRIORYTETY as readonly string[]).includes(value)) {
      throw new AppError('zadaniePriorytetUnknown', { value });
    }
    return value as ZadaniePriorytet;
  }

  private static zadanieTermin(value: string | null | undefined): string | null {
    const termin = (value ?? '').trim();
    if (!termin) return null;
    if (!isValidDayKey(termin)) throw new AppError('zadanieTerminInvalid', { termin });
    return termin;
  }

  /**
   * The attachment descriptions the renderer sends back, checked field by field.
   * The paths are keys this app minted, so anything else is refused outright —
   * a card must never be made to point at some other object in the bucket.
   */
  private static zadanieZalaczniki(value: unknown, key: RegExp = ZADANIE_STORAGE_KEY): ZadanieZalacznik[] {
    if (value == null) return [];
    if (!Array.isArray(value)) throw new AppError('zadanieZalacznikiInvalid');
    return value.map((raw): ZadanieZalacznik => {
      const z = (raw ?? {}) as Partial<ZadanieZalacznik>;
      const rozmiar = Number(z.rozmiar);
      if (
        typeof z.id !== 'string' ||
        typeof z.sciezka !== 'string' ||
        !key.test(z.sciezka) ||
        !Number.isInteger(rozmiar) ||
        rozmiar < 0 ||
        rozmiar > ZADANIE_ATTACHMENT_MAX_BYTES
      ) {
        throw new AppError('zadanieZalacznikInvalid');
      }
      return {
        id: z.id,
        nazwa: String(z.nazwa ?? '').trim().slice(0, 255) || z.sciezka,
        rozmiar,
        sciezka: z.sciezka,
        dodanyBy: String(z.dodanyBy ?? ''),
        dodanyAt: String(z.dodanyAt ?? new Date().toISOString()),
      };
    });
  }

  private static zadaniePayload(input: ZadanieInput): Record<string, unknown> {
    const tytul = (input.tytul ?? '').trim();
    if (!tytul) throw new AppError('zadanieTitleRequired');
    return {
      tytul,
      opis: (input.opis ?? '').trim(),
      status: DatabaseService.zadanieStatus(input.status),
      priorytet: DatabaseService.zadaniePriorytet(input.priorytet),
      przypisany_email: (input.przypisanyEmail ?? '').trim() || null,
      termin: DatabaseService.zadanieTermin(input.termin),
      zalaczniki: DatabaseService.zadanieZalaczniki(input.zalaczniki),
      spotkanie_id: DatabaseService.zadanieSpotkanieId(input.spotkanieId),
    };
  }

  /** A meeting id, or null — anything else would be a broken link, not a task. */
  private static zadanieSpotkanieId(value: unknown): number | null {
    if (value == null) return null;
    const id = Number(value);
    if (!Number.isInteger(id) || id <= 0) throw new AppError('zadanieSpotkanieInvalid', { value: String(value) });
    return id;
  }

  /** Fill what a row written before a column existed leaves null. */
  private static zadanieFromRow(r: any): Zadanie {
    return {
      ...r,
      opis: r.opis ?? '',
      priorytet: DatabaseService.zadaniePriorytet(r.priorytet),
      pozycja: Number(r.pozycja ?? 0),
      przypisanyEmail: r.przypisanyEmail ?? null,
      termin: r.termin ?? null,
      zalaczniki: Array.isArray(r.zalaczniki) ? (r.zalaczniki as ZadanieZalacznik[]) : [],
      zarchiwizowane: r.zarchiwizowane === true,
      spotkanieId: r.spotkanieId != null ? Number(r.spotkanieId) : null,
      statusOd: r.statusOd ?? r.updatedAt ?? r.createdAt ?? '',
      createdBy: r.createdBy ?? '',
      updatedBy: r.updatedBy ?? '',
    } as Zadanie;
  }

  async getZadania(): Promise<Zadanie[]> {
    return this.cacheRead('zadania', () => this.readZadania());
  }

  private async readZadania(): Promise<Zadanie[]> {
    const rows = await fetchAllPaged<any>('getZadania', (from, to) =>
      getSupabase()
        .from('zadania')
        .select(ZADANIE_COLS)
        .order('updated_at', { ascending: false })
        // `updated_at` moves while the pages are read; the id keeps the paging stable.
        .order('id', { ascending: true })
        .range(from, to),
    );
    return rows.map(DatabaseService.zadanieFromRow);
  }

  /** One card as it is now — or null when it is gone. Never from the cache. */
  async getZadanie(id: number): Promise<Zadanie | null> {
    const { data, error } = await getSupabase().from('zadania').select(ZADANIE_COLS).eq('id', id).maybeSingle();
    if (error) throw new Error(`getZadanie: ${error.message}`);
    return data ? DatabaseService.zadanieFromRow(data) : null;
  }

  /**
   * Open mails of the shared mailbox per person (lower-cased email): the ones assigned to them plus the
   * new ones the AI proposed to them — what "spread the work evenly" counts.
   */
  async getPocztaObciazenie(): Promise<Record<string, number>> {
    const rows = await fetchAllPaged<any>('getPocztaObciazenie', (from, to) =>
      getSupabase()
        .from('poczta_wiadomosci')
        .select('status, przypisanyEmail:przypisany_email, proponowany:ai->>proponowanyEmail, wymaga:ai->>wymagaDzialania')
        .is('wlasciciel_email', null)
        .in('status', ['nowa', 'przypisana'])
        .order('id', { ascending: true })
        .range(from, to),
    );
    const out: Record<string, number> = {};
    for (const r of rows) {
      const raw = r.status === 'przypisana' ? r.przypisanyEmail : r.wymaga === 'true' ? r.proponowany : '';
      const who = String(raw ?? '').trim().toLowerCase();
      if (who) out[who] = (out[who] ?? 0) + 1;
    }
    return out;
  }

  /**
   * The cards assigned to one mailbox, without their description and files —
   * what the notifier compares every minute, instead of the whole board.
   */
  async getZadaniaPrzypisane(email: string): Promise<Zadanie[]> {
    const mailbox = email.trim();
    if (!mailbox) return [];
    // Case-insensitive like the app's own matching; LIKE's wildcards in the
    // mailbox itself are escaped, and the notifier re-checks the match anyway.
    const pattern = mailbox.replace(/[\\%_]/g, (c) => `\\${c}`);
    const rows = await fetchAllPaged<any>('getZadaniaPrzypisane', (from, to) =>
      getSupabase()
        .from('zadania')
        .select(ZADANIE_NOTIFIER_COLS)
        .ilike('przypisany_email', pattern)
        .order('id', { ascending: true })
        .range(from, to),
    );
    return rows.map(DatabaseService.zadanieFromRow);
  }

  /** Some cards by id, without their description and files — for the notifier's comment check. */
  async getZadaniaByIds(ids: number[]): Promise<Zadanie[]> {
    const out: Zadanie[] = [];
    for (const slice of DatabaseService.chunk([...new Set(ids)], 100)) {
      const { data, error } = await getSupabase().from('zadania').select(ZADANIE_NOTIFIER_COLS).in('id', slice);
      if (error) throw new Error(`getZadaniaByIds: ${error.message}`);
      out.push(...(data ?? []).map(DatabaseService.zadanieFromRow));
    }
    return out;
  }

  /** The place just above the top card of a column — where a card arriving there goes. */
  private async zadanieTopPozycja(status: ZadanieStatus): Promise<number> {
    const { data, error } = await getSupabase()
      .from('zadania')
      .select('pozycja')
      .eq('status', status)
      .order('pozycja', { ascending: true })
      .limit(1);
    if (error) throw new Error(`zadanieTopPozycja: ${error.message}`);
    return ((data?.[0] as { pozycja: number } | undefined)?.pozycja ?? 1) - 1;
  }

  async addZadanie(input: ZadanieInput, createdBy: string): Promise<Zadanie> {
    const payload = DatabaseService.zadaniePayload(input);
    const { data, error } = await getSupabase()
      .from('zadania')
      .insert({
        ...payload,
        pozycja: await this.zadanieTopPozycja(payload.status as ZadanieStatus),
        created_by: createdBy,
        updated_by: createdBy,
      })
      .select(ZADANIE_COLS)
      .single();
    return DatabaseService.zadanieFromRow(unwrap(data, error, 'addZadanie'));
  }

  /**
   * The form's full save of a card.
   *
   * Guarded twice against overwriting what somebody else saved meanwhile: the
   * card must still be at the `updatedAt` the form was opened on (when the form
   * says so), and the write itself only lands while the row is still the one
   * just read. Either failing refuses the save with the `zadanieConflict` AppError.
   *
   * Files are deleted from the bucket only when the person removed them in this
   * edit (`removedAttachments`) — and only if the card really had them and the
   * save really dropped them. Diffing against a list that may be stale is what
   * once deleted files a colleague had just attached.
   */
  async updateZadanie(id: number, input: ZadanieInput, changedBy: string): Promise<Zadanie> {
    const payload = DatabaseService.zadaniePayload(input);
    const { data: before, error: readError } = await getSupabase()
      .from('zadania')
      .select('zalaczniki, status, updated_at')
      .eq('id', id)
      .maybeSingle();
    if (readError) throw new Error(`updateZadanie (odczyt): ${readError.message}`);
    // Both refusals below come before any write, so nothing has reported the
    // table: the board's cached list is the one missing somebody else's change.
    if (!before) {
      this.invalidateTable('zadania');
      throw new AppError('zadanieGone');
    }
    const stored = before as { zalaczniki: unknown; status: string; updated_at: string };
    if (input.expectedUpdatedAt && !sameInstant(input.expectedUpdatedAt, stored.updated_at)) {
      this.invalidateTable('zadania');
      throw new AppError('zadanieConflict');
    }

    // A card the form sends to another column lands on top of it, like one moved
    // there by hand; an edit that keeps the column keeps the place.
    const pozycja =
      stored.status !== payload.status
        ? { pozycja: await this.zadanieTopPozycja(payload.status as ZadanieStatus) }
        : {};
    const { data: written, error } = await getSupabase()
      .from('zadania')
      .update({ ...payload, ...pozycja, updated_at: new Date().toISOString(), updated_by: changedBy })
      .eq('id', id)
      .eq('updated_at', stored.updated_at)
      .select(ZADANIE_COLS);
    if (error) throw new Error(`updateZadanie: ${error.message}`);
    if (!written || written.length === 0) {
      // Saved by somebody else between the read and the write — or deleted.
      if (await this.zadanieExists(id)) throw new AppError('zadanieConflict');
      throw new AppError('zadanieGone');
    }

    // Only once the row no longer points at them: a file dropped from the form
    // is deleted after the save that dropped it, never before.
    const kept = new Set((payload.zalaczniki as ZadanieZalacznik[]).map(z => z.sciezka));
    const had = new Set(DatabaseService.zalacznikPaths(stored.zalaczniki));
    const removed = (Array.isArray(input.removedAttachments) ? input.removedAttachments : [])
      .map(String)
      .filter(p => had.has(p) && !kept.has(p));
    await removeAttachments(removed);
    return DatabaseService.zadanieFromRow(written[0]);
  }

  /**
   * A quick edit from the board — a new title, assignee, deadline or priority.
   * Only the fields given are written, so it can never carry the rest of a card
   * the board loaded minutes ago over what somebody saved since (the old way
   * resent the description, the status and the files). It is an edit of the
   * card, so `updated_at`/`updated_by` move. Returns the card as it now is.
   */
  async patchZadanie(id: number, patch: ZadaniePatch, changedBy: string): Promise<Zadanie> {
    const values: Record<string, unknown> = {};
    if (patch.tytul !== undefined) {
      const tytul = String(patch.tytul ?? '').trim();
      if (!tytul) throw new AppError('zadanieTitleRequired');
      values.tytul = tytul;
    }
    if (patch.przypisanyEmail !== undefined) {
      values.przypisany_email = String(patch.przypisanyEmail ?? '').trim() || null;
    }
    if (patch.termin !== undefined) values.termin = DatabaseService.zadanieTermin(patch.termin);
    if (patch.priorytet !== undefined) values.priorytet = DatabaseService.zadaniePriorytet(patch.priorytet);
    if (patch.status !== undefined) {
      // A change of column from outside the board (the Pulpit): the card goes on
      // top of its new column, as a drag there would put it. Same column = no move.
      const status = DatabaseService.zadanieStatus(patch.status);
      const { data: current, error: readError } = await getSupabase()
        .from('zadania')
        .select('status')
        .eq('id', id)
        .maybeSingle();
      if (readError) throw new Error(`patchZadanie (odczyt): ${readError.message}`);
      if (!current) {
        this.invalidateTable('zadania');
        throw new AppError('zadanieGone');
      }
      if (current.status !== status) {
        values.status = status;
        values.pozycja = await this.zadanieTopPozycja(status);
      }
    }
    if (Object.keys(values).length === 0) {
      if (patch.status !== undefined) {
        const { data, error } = await getSupabase().from('zadania').select(ZADANIE_COLS).eq('id', id).maybeSingle();
        if (error) throw new Error(`patchZadanie: ${error.message}`);
        if (!data) throw new AppError('zadanieGone');
        return DatabaseService.zadanieFromRow(data);
      }
      throw new Error('patchZadanie: nothing to change');
    }
    const { data, error } = await getSupabase()
      .from('zadania')
      .update({ ...values, updated_at: new Date().toISOString(), updated_by: changedBy })
      .eq('id', id)
      .select(ZADANIE_COLS)
      .maybeSingle();
    if (error) throw new Error(`patchZadanie: ${error.message}`);
    if (!data) throw new AppError('zadanieGone');
    return DatabaseService.zadanieFromRow(data);
  }

  private async zadanieExists(id: number): Promise<boolean> {
    const { data, error } = await getSupabase().from('zadania').select('id').eq('id', id).maybeSingle();
    if (error) throw new Error(`zadanieExists: ${error.message}`);
    return !!data;
  }

  /** The storage paths a stored `zalaczniki` value points at, read leniently (it only decides deletions). */
  private static zalacznikPaths(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    return value
      .map(z => (z && typeof z === 'object' ? (z as { sciezka?: unknown }).sciezka : null))
      .filter((p): p is string => typeof p === 'string' && ZADANIE_STORAGE_KEY.test(p));
  }

  /**
   * Put a card in a column and set the order of that column. `orderedIds` is the
   * whole column, top first, with the card already in its place: it is numbered
   * 1..n. Only a change of column is an edit of the card (and so touches
   * `updated_at` / `updated_by`, which the notifier reads); reordering is not —
   * moving a card up must not tell its assignee it "changed".
   */
  async moveZadanie(
    id: number,
    status: ZadanieStatus,
    orderedIds: number[],
    changedBy: string,
  ): Promise<string | null> {
    const target = DatabaseService.zadanieStatus(status);
    const ids = [...new Set(orderedIds.filter((n) => Number.isInteger(n)))];
    if (!ids.includes(id)) throw new AppError('zadanieMoveNotInOrder');

    const { data: current, error: readError } = await getSupabase()
      .from('zadania')
      .select('status')
      .eq('id', id)
      .maybeSingle();
    if (readError) throw new Error(`moveZadanie (odczyt): ${readError.message}`);
    if (!current) {
      this.invalidateTable('zadania');
      throw new AppError('zadanieGone');
    }
    // The card's new `updated_at` when the column changed, so the board can keep
    // its copy current — a form opened on it later must not look stale.
    let updatedAt: string | null = null;
    if (current.status !== target) {
      const { data, error } = await getSupabase()
        .from('zadania')
        .update({ status: target, updated_at: new Date().toISOString(), updated_by: changedBy })
        .eq('id', id)
        .select('updated_at')
        .maybeSingle();
      if (error) throw new Error(`moveZadanie (status): ${error.message}`);
      updatedAt = (data as { updated_at: string } | null)?.updated_at ?? null;
    }

    // One small write per card — a position is all that changes, and an upsert
    // would have to carry whole rows (or insert a ghost card for an id deleted
    // meanwhile) — a few at a time rather than the whole column at once.
    const places = ids.map((cardId, i) => ({ cardId, pozycja: i + 1 }));
    for (const slice of DatabaseService.chunk(places, 10)) {
      const results = await Promise.all(
        slice.map(({ cardId, pozycja }) =>
          getSupabase().from('zadania').update({ pozycja }).eq('id', cardId),
        ),
      );
      const failed = results.find((r) => r.error);
      if (failed?.error) throw new Error(`moveZadanie (kolejność): ${failed.error.message}`);
    }
    return updatedAt;
  }

  /**
   * Archive a card or bring it back. It is an edit of the card (so `updated_by`
   * is set and a person's own archiving is not notified back to them), and it
   * leaves the place in its column alone.
   */
  /** Returns the card as it now is — its `updatedAt` moved, and a form open on it must know. */
  async setZadanieArchived(id: number, archived: boolean, changedBy: string): Promise<Zadanie> {
    const { data, error } = await getSupabase()
      .from('zadania')
      .update({
        zarchiwizowane: archived,
        updated_at: new Date().toISOString(),
        updated_by: changedBy,
      })
      .eq('id', id)
      .select(ZADANIE_COLS)
      .maybeSingle();
    if (error) throw new Error(`setZadanieArchived: ${error.message}`);
    if (!data) throw new AppError('zadanieGone');
    return DatabaseService.zadanieFromRow(data);
  }

  async deleteZadanie(id: number): Promise<void> {
    // Read first, and a failed read stops the delete: the files are found
    // through the row, and once it is gone nothing else knows them.
    const { data: before, error: readError } = await getSupabase()
      .from('zadania')
      .select('zalaczniki')
      .eq('id', id)
      .maybeSingle();
    if (readError) throw new Error(`deleteZadanie (odczyt): ${readError.message}`);
    const { error } = await getSupabase().from('zadania').delete().eq('id', id);
    if (error) throw new Error(`deleteZadanie: ${error.message}`);
    // The foreign key only nulls `poczta_wiadomosci.zadanie_id`; the mails that
    // became this task must come back to the queue too.
    await this.otworzOsieroconePoczte().catch(() => undefined);
    await removeAttachments(DatabaseService.zalacznikPaths(before?.zalaczniki));
  }

  /**
   * A mail whose task no longer exists (deleted here, by an older build or in the
   * cloud: the foreign key leaves `zadanie_id` null but the status says "zadanie")
   * goes back to the queue, as if it had been reopened. A mail is never linked
   * with status and id apart (`powiazPoczteZZadaniem` sets both), so this only
   * ever matches a deleted task. Returns how many mails it brought back.
   */
  async otworzOsieroconePoczte(): Promise<number> {
    const { data, error } = await getSupabase()
      .from('poczta_wiadomosci')
      .update({
        status: 'nowa',
        zamknieta_przez: null,
        zamknieta_at: null,
        zadanie_id: null,
        przypisany_email: null,
        przypisana_przez: null,
        przypisana_at: null,
        updated_at: new Date().toISOString(),
      })
      .eq('status', 'zadanie')
      .is('zadanie_id', null)
      .select('id');
    if (error) throw new Error(`otworzOsieroconePoczte: ${error.message}`);
    return (data ?? []).length;
  }

  /**
   * Remove uploads that never made it onto a card (the form was cancelled).
   * Anything a card still points at is left alone, so a renderer that asked for
   * the wrong path can delete nothing that is in use.
   */
  async discardZadanieZalaczniki(paths: string[]): Promise<void> {
    // Read live: a file somebody attached a moment ago is in use, cached list or not.
    const inUse = new Set(
      (await this.readZadania()).flatMap(z => z.zalaczniki.map(a => a.sciezka)),
    );
    await removeAttachments(paths.filter(p => !inUse.has(p)));
  }

  /* ------------------------- Zadania: komentarze ------------------------- */

  /**
   * The tagged mailboxes of a comment, checked: lower-cased, de-duplicated, and
   * only things that look like a mailbox — the notifier matches them literally,
   * so a stray value must not become a tag nobody can ever see.
   */
  /** Tagged mailboxes as stored — task comments and the dashboard's notes alike. */
  static komentarzMentions(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    const seen = new Set<string>();
    for (const raw of value) {
      const email = String(raw ?? '').trim().toLowerCase();
      if (/^[^\s@]+@[^\s@]+$/.test(email)) seen.add(email);
    }
    return [...seen];
  }

  private static komentarzFromRow(r: any): ZadanieKomentarz {
    return {
      ...r,
      autorEmail: r.autorEmail ?? '',
      mentions: Array.isArray(r.mentions) ? (r.mentions as string[]) : [],
    } as ZadanieKomentarz;
  }

  /** One task's conversation, oldest first. */
  async getZadanieKomentarze(zadanieId: number): Promise<ZadanieKomentarz[]> {
    const rows = await fetchAllPaged<any>('getZadanieKomentarze', (from, to) =>
      getSupabase()
        .from('zadania_komentarze')
        .select(ZADANIE_KOMENTARZ_COLS)
        .eq('zadanie_id', zadanieId)
        .order('id', { ascending: true })
        .range(from, to),
    );
    return rows.map(DatabaseService.komentarzFromRow);
  }

  /** Count and newest comment of every card that has any — what the board's cards show. */
  async getZadaniaKomentarzePodsumowanie(): Promise<ZadanieKomentarzPodsumowanie[]> {
    try {
      const rows = await fetchAllPaged<any>('getZadaniaKomentarzePodsumowanie', (from, to) =>
        getSupabase()
          .from('zadania_komentarze_podsumowanie')
          .select(`${ZADANIE_KOMENTARZ_COLS}, liczba`)
          .order('zadanie_id', { ascending: true })
          .range(from, to),
      );
      return rows.map(({ liczba, ...komentarz }) => ({
        zadanieId: komentarz.zadanieId as number,
        liczba: Number(liczba),
        ostatni: DatabaseService.komentarzFromRow(komentarz),
      }));
    } catch (error) {
      // The view is only a shortcut (see zadania-komentarze.sql). Without it —
      // the SQL not re-run yet — the same answer is worked out from the comments
      // themselves: slower for a very long history, identical in result, and the
      // board never loses its comment strips over a missing view.
      log.warn(
        '[ZADANIA] comment summary view unavailable, reading the comments instead:',
        error instanceof Error ? error.message : error,
      );
      const byCard = new Map<number, ZadanieKomentarzPodsumowanie>();
      // Oldest first, so the last one written for a card is the one that stays.
      for (const k of await this.getZadaniaKomentarze()) {
        byCard.set(k.zadanieId, {
          zadanieId: k.zadanieId,
          liczba: (byCard.get(k.zadanieId)?.liczba ?? 0) + 1,
          ostatni: k,
        });
      }
      return [...byCard.values()];
    }
  }

  /** Every comment — for the backup, which is the only reader that needs them all. */
  async getZadaniaKomentarze(): Promise<ZadanieKomentarz[]> {
    const rows = await fetchAllPaged<any>('getZadaniaKomentarze', (from, to) =>
      getSupabase()
        .from('zadania_komentarze')
        .select(ZADANIE_KOMENTARZ_COLS)
        .order('id', { ascending: true })
        .range(from, to),
    );
    return rows.map(DatabaseService.komentarzFromRow);
  }

  /**
   * Comments newer than `afterId`, oldest first — the notifier's cursor. Ids only
   * grow, so "greater than the last one seen" is the whole query.
   */
  async getZadaniaKomentarzeAfter(afterId: number): Promise<ZadanieKomentarz[]> {
    const rows = await fetchAllPaged<any>('getZadaniaKomentarzeAfter', (from, to) =>
      getSupabase()
        .from('zadania_komentarze')
        .select(ZADANIE_KOMENTARZ_COLS)
        .gt('id', afterId)
        .order('id', { ascending: true })
        .range(from, to),
    );
    return rows.map(DatabaseService.komentarzFromRow);
  }

  /** Id of the newest comment, or 0 when there is none — where a first poll starts from. */
  async getLatestZadanieKomentarzId(): Promise<number> {
    const { data, error } = await getSupabase()
      .from('zadania_komentarze')
      .select('id')
      .order('id', { ascending: false })
      .limit(1);
    if (error) throw new Error(`getLatestZadanieKomentarzId: ${error.message}`);
    return (data?.[0] as { id: number } | undefined)?.id ?? 0;
  }

  async addZadanieKomentarz(
    input: ZadanieKomentarzInput,
    autorEmail: string,
  ): Promise<ZadanieKomentarz> {
    const tresc = (input.tresc ?? '').trim();
    if (!tresc) throw new AppError('commentEmpty');
    if (tresc.length > ZADANIE_KOMENTARZ_MAX_LENGTH) throw new AppError('commentTooLong');
    if (!autorEmail) throw new AppError('notSignedIn');
    const { data, error } = await getSupabase()
      .from('zadania_komentarze')
      .insert({
        zadanie_id: input.zadanieId,
        autor_email: autorEmail,
        tresc,
        mentions: DatabaseService.komentarzMentions(input.mentions),
      })
      .select(ZADANIE_KOMENTARZ_COLS)
      .single();
    return DatabaseService.komentarzFromRow(unwrap(data, error, 'addZadanieKomentarz'));
  }

  /**
   * Only the author's own comment: the filter is the rule, not a courtesy of the
   * UI — and a filter that matched nothing is said out loud, not reported as done.
   */
  async deleteZadanieKomentarz(id: number, autorEmail: string): Promise<void> {
    const { data, error } = await getSupabase()
      .from('zadania_komentarze')
      .delete()
      .eq('id', id)
      .eq('autor_email', autorEmail)
      .select('id');
    if (error) throw new Error(`deleteZadanieKomentarz: ${error.message}`);
    if (!data || data.length === 0) {
      throw new AppError('commentNotDeletable');
    }
  }

  /* ------------------------------- Czat ------------------------------- */

  /** The conversations the person signed in is in, with what is unread. The database knows who asks. */
  async getCzatRozmowy(): Promise<CzatRozmowa[]> {
    const { data, error } = await getSupabase().rpc('czat_lista');
    if (error) throw new Error(`getCzatRozmowy: ${error.message}`);
    interface Wiersz {
      id: number;
      rodzaj: CzatRozmowa['rodzaj'];
      nazwa: string;
      uczestnicy: string[] | null;
      created_at: string;
      ostatnia_id: number | null;
      ostatnia_autor: string | null;
      ostatnia_tresc: string | null;
      ostatnia_at: string | null;
      nieprzeczytane: number;
    }
    return ((data ?? []) as Wiersz[]).map((r) => ({
      id: r.id,
      rodzaj: r.rodzaj,
      nazwa: r.nazwa,
      uczestnicy: r.uczestnicy ?? [],
      createdAt: r.created_at,
      ostatnia:
        r.ostatnia_id === null
          ? null
          : {
              id: r.ostatnia_id,
              autorEmail: r.ostatnia_autor ?? '',
              tresc: r.ostatnia_tresc ?? '',
              createdAt: r.ostatnia_at ?? r.created_at,
            },
      nieprzeczytane: r.nieprzeczytane,
    }));
  }

  /**
   * A part of a conversation, oldest first: everything newer than `poId`, one
   * page older than `przedId`, or the newest page.
   */
  async getCzatWiadomosci(zakres: CzatZakres): Promise<CzatWiadomosc[]> {
    const { rozmowaId, poId, przedId } = zakres;
    if (poId !== undefined) {
      return await fetchAllPaged<CzatWiadomosc>('getCzatWiadomosci', (from, to) =>
        getSupabase()
          .from('czat_wiadomosci')
          .select(CZAT_COLS)
          .eq('rozmowa_id', rozmowaId)
          .gt('id', poId)
          .order('id', { ascending: true })
          .range(from, to),
      );
    }
    let query = getSupabase()
      .from('czat_wiadomosci')
      .select(CZAT_COLS)
      .eq('rozmowa_id', rozmowaId)
      .order('id', { ascending: false })
      .limit(CZAT_STRONA);
    if (przedId !== undefined) query = query.lt('id', przedId);
    const { data, error } = await query;
    if (error) throw new Error(`getCzatWiadomosci: ${error.message}`);
    return ((data ?? []) as unknown as CzatWiadomosc[]).reverse();
  }

  async setCzatPrzeczytano(rozmowaId: number, id: number): Promise<void> {
    const { error } = await getSupabase().rpc('czat_przeczytano', { p_rozmowa: rozmowaId, p_id: id });
    if (error) throw new Error(`setCzatPrzeczytano: ${error.message}`);
  }

  /** How far each person has read the conversation. The rows are visible to those who are in it (czat.sql). */
  async getCzatOdczyty(rozmowaId: number): Promise<CzatOdczyt[]> {
    const { data, error } = await getSupabase()
      .from('czat_uczestnicy')
      .select('email, przeczytaneId:przeczytane_id, dolaczylAt:dolaczyl_at')
      .eq('rozmowa_id', rozmowaId);
    if (error) throw new Error(`getCzatOdczyty: ${error.message}`);
    return (data ?? []) as unknown as CzatOdczyt[];
  }

  /** Reports the person signed in as present, their computer idle for this many seconds. */
  async zglosCzatObecnosc(bezczynnyS: number): Promise<void> {
    const { error } = await getSupabase().rpc('czat_jestem', { p_bezczynny_s: Math.round(bezczynnyS) });
    if (error) throw new Error(`zglosCzatObecnosc: ${error.message}`);
  }

  async getCzatObecni(): Promise<CzatObecnosc[]> {
    const { data, error } = await getSupabase().rpc('czat_obecni');
    if (error) throw new Error(`getCzatObecni: ${error.message}`);
    return ((data ?? []) as { email: string; widziany_s: number; aktywny_s: number }[]).map((o) => ({
      email: o.email,
      widzianyS: o.widziany_s,
      aktywnyS: o.aktywny_s,
    }));
  }

  async getCzatZOsoba(email: string): Promise<number> {
    const { data, error } = await getSupabase().rpc('czat_z_osoba', { p_email: email });
    if (error) throw new Error(`getCzatZOsoba: ${error.message}`);
    return data as number;
  }

  async saveCzatGrupa(input: CzatGrupaInput): Promise<number> {
    const { data, error } = await getSupabase().rpc('czat_grupa', {
      p_id: input.id,
      p_nazwa: input.nazwa,
      p_dodaj: input.dodaj,
      p_usun: input.usun,
    });
    if (error) throw new Error(`saveCzatGrupa: ${error.message}`);
    return data as number;
  }

  async opuscCzatGrupe(id: number): Promise<void> {
    // The last person out gets the group's file keys back: they are removed only
    // once the database has confirmed the group is gone.
    const { data, error } = await getSupabase().rpc('czat_opusc', { p_id: id });
    if (error) throw new Error(`opuscCzatGrupe: ${error.message}`);
    const klucze = Array.isArray(data) ? (data as string[]) : [];
    await removeAttachments(DatabaseService.czatKlucze(id, klucze.map((sciezka) => ({ sciezka }))));
  }

  /** The storage keys a message of this conversation holds — nothing outside its folder is ever deleted by it. */
  private static czatKlucze(rozmowaId: number, zalaczniki: unknown): string[] {
    if (!Array.isArray(zalaczniki)) return [];
    return zalaczniki
      .map((z) => (z as Partial<CzatZalacznik> | null)?.sciezka)
      .filter(
        (p): p is string =>
          typeof p === 'string' && CZAT_STORAGE_KEY.test(p) && p.startsWith(`${rozmowaId}/`),
      );
  }

  /**
   * Messages whose sending ended with a lost connection: the database may have
   * taken them all the same. Sent again soon, such a one is looked for first.
   */
  private czatNiepewne: { rozmowaId: number; autor: string; kiedy: number; nadanie: CzatNadanie }[] = [];
  /** Own messages the database has confirmed — never the lost one. */
  private readonly czatPotwierdzone = new Set<number>();

  /** The message of an earlier, seemingly failed sending that did get there — or null. */
  private async znajdzDostarczona(rozmowaId: number, autor: string, nadanie: CzatNadanie): Promise<CzatWiadomosc | null> {
    const MINUTY_10 = 10 * 60_000;
    this.czatNiepewne = this.czatNiepewne.filter((n) => Date.now() - n.kiedy < MINUTY_10);
    const proba = this.czatNiepewne.find(
      (n) => n.rozmowaId === rozmowaId && n.autor === autor && toSamoNadanie(n.nadanie, nadanie),
    );
    if (!proba) return null;
    const { data, error } = await getSupabase()
      .from('czat_wiadomosci')
      .select(CZAT_COLS)
      .eq('rozmowa_id', rozmowaId)
      .eq('autor_email', autor)
      // The database's clock and this computer's may differ a little.
      .gte('created_at', new Date(proba.kiedy - MINUTY_10).toISOString())
      .order('id', { ascending: false })
      .limit(CZAT_STRONA);
    const rows = unwrap(data, error, 'addCzatWiadomosc') as unknown as CzatWiadomosc[];
    this.czatNiepewne = this.czatNiepewne.filter((n) => n !== proba);
    return (
      rows.find(
        (w) =>
          !this.czatPotwierdzone.has(w.id) &&
          toSamoNadanie({ tresc: w.tresc, mentions: w.mentions ?? [], pliki: w.zalaczniki ?? [] }, nadanie),
      ) ?? null
    );
  }

  /** A message: text, files, or both. The files are uploaded first and go again if the message is refused. */
  async addCzatWiadomosc(
    rozmowaId: number,
    tekst: string,
    mentions: string[],
    autorEmail: string,
    pliki: CzatPlik[] = [],
  ): Promise<CzatWiadomosc> {
    const tresc = tekst.trim();
    if (!tresc && pliki.length === 0) throw new AppError('czatEmpty');
    if (tresc.length > CZAT_MAX_LENGTH) throw new AppError('czatTooLong');
    if (!autorEmail) throw new AppError('notSignedIn');
    if (pliki.length > CZAT_ZALACZNIKI_MAX) throw new AppError('czatZaDuzoPlikow', { max: CZAT_ZALACZNIKI_MAX });
    if (pliki.some((p) => p.bytes.byteLength > ZADANIE_ATTACHMENT_MAX_BYTES)) throw new AppError('czatPlikZaDuzy');

    const zalaczniki: CzatZalacznik[] = [];
    const usunWgrane = () => removeAttachments(zalaczniki.map((z) => z.sciezka));
    // No connection is the one failure worth wording: the rest stays technical.
    const bezPolaczenia = (message: string): AppError | null => {
      if (!isServerUnreachable(message)) return null;
      log.warn(`[CZAT] message not sent, server unreachable: ${message}`);
      return new AppError('czatBezPolaczenia');
    };
    const nazwaPliku = (plik: CzatPlik) => String(plik.nazwa ?? '').trim().slice(0, 255) || 'plik';
    const oznaczeni = DatabaseService.komentarzMentions(mentions);
    const nadanie: CzatNadanie = {
      tresc,
      mentions: oznaczeni,
      pliki: pliki.map((p) => ({ nazwa: nazwaPliku(p), rozmiar: p.bytes.byteLength })),
    };
    try {
      const dostarczona = await this.znajdzDostarczona(rozmowaId, autorEmail, nadanie);
      if (dostarczona) {
        this.czatPotwierdzone.add(dostarczona.id);
        return dostarczona;
      }
      for (const plik of pliki) {
        zalaczniki.push(await uploadChatFile(rozmowaId, nazwaPliku(plik), plik.bytes, autorEmail));
      }
    } catch (error) {
      await usunWgrane();
      throw bezPolaczenia(error instanceof Error ? error.message : String(error)) ?? error;
    }

    const { data, error } = await getSupabase()
      .from('czat_wiadomosci')
      .insert({
        rozmowa_id: rozmowaId,
        autor_email: autorEmail,
        tresc,
        mentions: oznaczeni,
        zalaczniki,
      })
      .select(CZAT_COLS)
      .single();
    // Only a refusal by the server: a lost connection may have lost just the
    // answer, and a message must not be left pointing at files that are gone.
    if (error?.code) await usunWgrane();
    else if (error) this.czatNiepewne.push({ rozmowaId, autor: autorEmail, kiedy: Date.now(), nadanie });
    const brakSieci = error && bezPolaczenia(error.message);
    if (brakSieci) throw brakSieci;
    const nowa = unwrap(data, error, 'addCzatWiadomosc') as unknown as CzatWiadomosc;
    this.czatPotwierdzone.add(nowa.id);
    return nowa;
  }

  /** Id of the newest message this person can see, or 0 — where the notifier's first poll starts from. */
  async getLatestCzatId(): Promise<number> {
    const { data, error } = await getSupabase()
      .from('czat_wiadomosci')
      .select('id')
      .order('id', { ascending: false })
      .limit(1);
    if (error) throw new Error(`getLatestCzatId: ${error.message}`);
    return (data?.[0] as { id: number } | undefined)?.id ?? 0;
  }

  /**
   * Every message past `afterId` in the conversations this person is in, oldest
   * first, and whether they have already read it in the chat.
   */
  async getCzatNowe(email: string, afterId: number): Promise<CzatNowa[]> {
    const ja = email.trim().toLowerCase();
    const rows = await fetchAllPaged<any>('getCzatNowe', (from, to) =>
      getSupabase()
        .from('czat_wiadomosci')
        .select(`${CZAT_COLS}, rozmowaId:rozmowa_id, czat_rozmowy(rodzaj, nazwa)`)
        .gt('id', afterId)
        .order('id', { ascending: true })
        .range(from, to),
    );
    if (rows.length === 0) return [];
    const { data, error } = await getSupabase()
      .from('czat_uczestnicy')
      .select('rozmowa_id, przeczytane_id')
      .eq('email', ja)
      .in('rozmowa_id', [...new Set(rows.map((r) => r.rozmowaId))]);
    if (error) throw new Error(`getCzatNowe: ${error.message}`);
    const doKad = new Map((data ?? []).map((u) => [u.rozmowa_id as number, u.przeczytane_id as number]));
    return rows.map(({ czat_rozmowy: rozmowa, ...w }) => ({
      ...w,
      rodzaj: rozmowa?.rodzaj ?? 'grupa',
      nazwa: rozmowa?.nazwa ?? '',
      przeczytana: w.id <= (doKad.get(w.rozmowaId) ?? 0),
    }));
  }

  /** Only the author's own message — the filter is the rule, and a filter that matched nothing is said out loud. */
  async deleteCzatWiadomosc(id: number, autorEmail: string): Promise<void> {
    if (!autorEmail) throw new AppError('notSignedIn');
    const { data, error } = await getSupabase()
      .from('czat_wiadomosci')
      .delete()
      .eq('id', id)
      .eq('autor_email', autorEmail)
      .select('rozmowa_id, zalaczniki');
    if (error) throw new Error(`deleteCzatWiadomosc: ${error.message}`);
    if (!data || data.length === 0) throw new AppError('czatNotDeletable');
    await removeAttachments(data.flatMap((w) => DatabaseService.czatKlucze(w.rozmowa_id as number, w.zalaczniki)));
  }

  /* ------------------------ Poczta: komentarze ------------------------ */

  private static pocztaKomentarzFromRow(r: any): PocztaKomentarz {
    return {
      ...r,
      autorEmail: r.autorEmail ?? '',
      mentions: Array.isArray(r.mentions) ? (r.mentions as string[]) : [],
    } as PocztaKomentarz;
  }

  /** One mail's conversation, oldest first. */
  async getPocztaKomentarze(wiadomoscId: number): Promise<PocztaKomentarz[]> {
    const rows = await fetchAllPaged<any>('getPocztaKomentarze', (from, to) =>
      getSupabase()
        .from('poczta_komentarze')
        .select(POCZTA_KOMENTARZ_COLS)
        .eq('wiadomosc_id', wiadomoscId)
        .order('id', { ascending: true })
        .range(from, to),
    );
    return rows.map(DatabaseService.pocztaKomentarzFromRow);
  }

  /** Every comment under the shared mails — for the backup. */
  async getPocztaKomentarzeWszystkie(): Promise<PocztaKomentarz[]> {
    const rows = await fetchAllPaged<any>('getPocztaKomentarzeWszystkie', (from, to) =>
      getSupabase()
        .from('poczta_komentarze')
        .select(`${POCZTA_KOMENTARZ_COLS}, poczta_wiadomosci!inner(wlasciciel_email)`)
        .is('poczta_wiadomosci.wlasciciel_email', null)
        .order('id', { ascending: true })
        .range(from, to),
    );
    return rows.map(({ poczta_wiadomosci: _mail, ...k }) => DatabaseService.pocztaKomentarzFromRow(k));
  }

  /** Comments newer than `afterId`, oldest first — the notifier's cursor (ids only grow). */
  async getPocztaKomentarzeAfter(afterId: number): Promise<PocztaKomentarz[]> {
    const rows = await fetchAllPaged<any>('getPocztaKomentarzeAfter', (from, to) =>
      getSupabase()
        .from('poczta_komentarze')
        .select(POCZTA_KOMENTARZ_COLS)
        .gt('id', afterId)
        .order('id', { ascending: true })
        .range(from, to),
    );
    return rows.map(DatabaseService.pocztaKomentarzFromRow);
  }

  /** Id of the newest comment, or 0 when there is none — where a first poll starts from. */
  async getLatestPocztaKomentarzId(): Promise<number> {
    const { data, error } = await getSupabase()
      .from('poczta_komentarze')
      .select('id')
      .order('id', { ascending: false })
      .limit(1);
    if (error) throw new Error(`getLatestPocztaKomentarzId: ${error.message}`);
    return (data?.[0] as { id: number } | undefined)?.id ?? 0;
  }

  async addPocztaKomentarz(input: PocztaKomentarzInput, autorEmail: string): Promise<PocztaKomentarz> {
    const tresc = (input.tresc ?? '').trim();
    if (!tresc) throw new AppError('commentEmpty');
    if (tresc.length > ZADANIE_KOMENTARZ_MAX_LENGTH) throw new AppError('commentTooLong');
    if (!autorEmail) throw new AppError('notSignedIn');
    const { data, error } = await getSupabase()
      .from('poczta_komentarze')
      .insert({
        wiadomosc_id: input.wiadomoscId,
        autor_email: autorEmail,
        tresc,
        mentions: DatabaseService.komentarzMentions(input.mentions),
      })
      .select(POCZTA_KOMENTARZ_COLS)
      .single();
    return DatabaseService.pocztaKomentarzFromRow(unwrap(data, error, 'addPocztaKomentarz'));
  }

  /** Only the author's own comment — the filter is the rule, and a filter that matched nothing is said out loud. */
  async deletePocztaKomentarz(id: number, autorEmail: string): Promise<void> {
    const { data, error } = await getSupabase()
      .from('poczta_komentarze')
      .delete()
      .eq('id', id)
      .eq('autor_email', autorEmail)
      .select('id');
    if (error) throw new Error(`deletePocztaKomentarz: ${error.message}`);
    if (!data || data.length === 0) throw new AppError('commentNotDeletable');
  }

  /* --------------------- Zadania: przypięte notatki --------------------- */

  /** Notes pinned to the board, newest first. */
  async getZadaniaNotatki(): Promise<ZadanieNotatka[]> {
    const rows = await fetchAllPaged<any>('getZadaniaNotatki', (from, to) =>
      getSupabase()
        .from('zadania_notatki')
        .select(ZADANIE_NOTATKA_COLS)
        .order('id', { ascending: false })
        .range(from, to),
    );
    return rows.map(r => ({ ...r, autorEmail: r.autorEmail ?? '' })) as ZadanieNotatka[];
  }

  async addZadanieNotatka(tresc: string, autorEmail: string): Promise<ZadanieNotatka> {
    const text = tresc.trim();
    if (!text) throw new AppError('noteEmpty');
    if (text.length > ZADANIE_NOTATKA_MAX_LENGTH) throw new AppError('noteTooLong');
    if (!autorEmail) throw new AppError('notSignedIn');
    const { data, error } = await getSupabase()
      .from('zadania_notatki')
      .insert({ tresc: text, autor_email: autorEmail })
      .select(ZADANIE_NOTATKA_COLS)
      .single();
    return unwrap(data, error, 'addZadanieNotatka') as unknown as ZadanieNotatka;
  }

  /** Only the author's own note: the filter is the rule, not a courtesy of the UI. */
  async updateZadanieNotatka(id: number, tresc: string, autorEmail: string): Promise<void> {
    const text = tresc.trim();
    if (!text) throw new AppError('noteEmpty');
    if (text.length > ZADANIE_NOTATKA_MAX_LENGTH) throw new AppError('noteTooLong');
    const { data, error } = await getSupabase()
      .from('zadania_notatki')
      .update({ tresc: text })
      .eq('id', id)
      .eq('autor_email', autorEmail)
      .select('id');
    if (error) throw new Error(`updateZadanieNotatka: ${error.message}`);
    if (!data || data.length === 0) {
      throw new AppError('noteNotEditable');
    }
  }

  /** Only the author's own note: the filter is the rule, not a courtesy of the UI. */
  async deleteZadanieNotatka(id: number, autorEmail: string): Promise<void> {
    const { data, error } = await getSupabase()
      .from('zadania_notatki')
      .delete()
      .eq('id', id)
      .eq('autor_email', autorEmail)
      .select('id');
    if (error) throw new Error(`deleteZadanieNotatka: ${error.message}`);
    if (!data || data.length === 0) {
      throw new AppError('noteNotDeletable');
    }
  }

  /* ---------------------------- Meetings ---------------------------- */

  /**
   * Every meeting, newest first — or only those starting at `fromIso` or later
   * (the notifier's window), or the one `id`. Only the whole list is cached:
   * the window and the single row are read to see the table as it is now.
   */
  async getSpotkania(fromIso?: string, id?: number): Promise<Spotkanie[]> {
    if (fromIso === undefined && id === undefined) {
      return this.cacheRead('spotkania', () => this.readSpotkania());
    }
    return this.readSpotkania(fromIso, id);
  }

  private async readSpotkania(fromIso?: string, id?: number): Promise<Spotkanie[]> {
    const rows = await fetchAllPaged<any>('getSpotkania', (from, to) => {
      let query = getSupabase().from('spotkania').select(SPOTKANIE_COLS);
      if (fromIso) query = query.gte('starts_at', fromIso);
      if (id !== undefined) query = query.eq('id', id);
      return query.order('starts_at', { ascending: false }).order('id', { ascending: true }).range(from, to);
    });
    return rows.map(DatabaseService.spotkanieRow);
  }

  /** A `SPOTKANIE_COLS` row as a meeting — the one shape the list and every returned row share. */
  private static spotkanieRow(r: any): Spotkanie {
    return {
      ...r,
      typId: r.typId ?? null,
      adresId: r.adresId ?? null,
      adresNazwa: r.adresNazwa ?? '',
      lokalizacjaId: r.lokalizacjaId ?? null,
      lokalizacjaNazwa: r.lokalizacjaNazwa ?? '',
      endsAt: r.endsAt ?? null,
      opis: r.opis ?? '',
      uczestnicy: Array.isArray(r.uczestnicy) ? (r.uczestnicy as SpotkanieUczestnik[]) : [],
      // Rows written before the column existed carry no status; they meant a
      // real date, so that is what they keep meaning.
      terminStatus: (r.terminStatus ?? 'potwierdzony') as SpotkanieTerminStatus,
      terminWysylki: DatabaseService.dayKeyOrNull(r.terminWysylki),
      terminZmienionyAt: r.terminZmienionyAt ?? null,
      terminZmienionyZ: r.terminZmienionyZ ?? null,
      terminZmienionyBy: r.terminZmienionyBy ?? null,
      terminZmianaOdczytanaAt: r.terminZmianaOdczytanaAt ?? null,
      terminZmianaOdczytanaBy: r.terminZmianaOdczytanaBy ?? null,
      zgnJednostkaId: r.zgnJednostkaId != null ? Number(r.zgnJednostkaId) : null,
      zgnPelnomocnikId: r.zgnPelnomocnikId != null ? Number(r.zgnPelnomocnikId) : null,
      zgnNazwa: r.zgnNazwa ?? '',
      zarzad: DatabaseService.spotkanieZarzad(r.zarzad),
      materialyStatus: DatabaseService.materialyStatus(r.materialyStatus),
      materialyZmienioneAt: r.materialyZmienioneAt ?? null,
      materialyZmienioneBy: r.materialyZmienioneBy ?? null,
      createdBy: r.createdBy ?? '',
    } as Spotkanie;
  }

  /** One meeting, shaped exactly as the list shapes it — or null when it is gone. */
  async getSpotkanie(id: number): Promise<Spotkanie | null> {
    return (await this.getSpotkania(undefined, id))[0] ?? null;
  }

  /**
   * Shape one meeting for the table. Shared by insert and update so the two can
   * never disagree, and the one invariant lives in a single place: an end before
   * its start would silently reorder the day, so it is rejected rather than
   * stored or quietly dropped.
   */
  private static spotkaniePayload(input: SpotkanieInput): Record<string, unknown> {
    const nazwa = input.nazwa.trim();
    if (!nazwa) throw new AppError('spotkanieNameRequired');
    if (!input.startsAt) throw new AppError('spotkanieStartRequired');
    if (
      input.endsAt &&
      new Date(input.endsAt).getTime() <= new Date(input.startsAt).getTime()
    ) {
      throw new AppError('spotkanieEndBeforeStart');
    }
    return {
      nazwa,
      typ_id: input.typId,
      adres_id: input.adresId,
      adres_nazwa: input.adresNazwa.trim(),
      lokalizacja_id: input.lokalizacjaId,
      lokalizacja_nazwa: input.lokalizacjaNazwa.trim(),
      starts_at: input.startsAt,
      ends_at: input.endsAt,
      opis: input.opis,
      uczestnicy: input.uczestnicy,
      termin_status: input.terminStatus === 'wstepny' ? 'wstepny' : 'potwierdzony',
      termin_wysylki: DatabaseService.dayKeyOrNull(input.terminWysylki),
      // A proxy always comes with its own unit; no unit means no proxy either.
      zgn_jednostka_id: input.zgnJednostkaId ?? null,
      zgn_pelnomocnik_id: input.zgnJednostkaId != null ? input.zgnPelnomocnikId ?? null : null,
      zgn_nazwa: input.zgnJednostkaId != null ? (input.zgnNazwa ?? '').trim() : '',
      zarzad: DatabaseService.spotkanieZarzad(input.zarzad),
    };
  }

  async addSpotkanie(input: SpotkanieInput, createdBy: string): Promise<Spotkanie> {
    const { data, error } = await getSupabase()
      .from('spotkania')
      .insert({ ...DatabaseService.spotkaniePayload(input), created_by: createdBy })
      .select(SPOTKANIE_COLS)
      .single();
    return DatabaseService.spotkanieRow(unwrap(data, error, 'addSpotkanie'));
  }

  /**
   * Save an edit, and notice when the edit moved the date.
   *
   * Read-then-write rather than a trigger: the comparison is on instants, and
   * the app is the only writer here. Instants are compared numerically, never
   * as strings — Supabase renders `timestamptz` with a `+00:00` offset while
   * the values the app builds end in `Z`, and the two only agree as numbers.
   *
   * A move resets the acknowledgement: whoever had seen the previous date has
   * not seen this one. `terminZmienionyZ` keeps the start the meeting had
   * before THIS move, which is the one thing a reader needs ("było 14:00").
   *
   * Under `casUpdate`: the move is judged against the date the row has when the
   * write lands, never against one somebody changed in between. With
   * `expectedUpdatedAt` (what the form loaded) a meeting saved meanwhile by
   * somebody else is refused instead.
   *
   * Returns the meeting as saved — with its new `updatedAt` — so the screen can
   * put it in place of the old one instead of reading the calendar again.
   */
  async updateSpotkanie(
    id: number,
    input: SpotkanieInput,
    changedBy: string,
    expectedUpdatedAt?: string | null,
  ): Promise<Spotkanie> {
    const base = DatabaseService.spotkaniePayload(input);
    const result = await this.casUpdate<{ starts_at: string; ends_at: string | null; updated_at: string }>(
      'spotkania',
      id,
      'starts_at, ends_at',
      'updateSpotkanie',
      (previous) => {
        const payload: Record<string, unknown> = { ...base };
        const instant = (value: string | null | undefined): number | null =>
          value ? new Date(value).getTime() : null;
        const moved =
          instant(previous.starts_at) !== instant(input.startsAt) ||
          instant(previous.ends_at) !== instant(input.endsAt);
        if (moved) {
          payload.termin_zmieniony_at = new Date().toISOString();
          payload.termin_zmieniony_z = previous.starts_at;
          payload.termin_zmieniony_by = changedBy;
          payload.termin_zmiana_odczytana_at = null;
          payload.termin_zmiana_odczytana_by = null;
        }
        return payload;
      },
      { expectedUpdatedAt, returning: SPOTKANIE_COLS },
    );
    if (!result) throw new AppError('spotkanieGone');
    return DatabaseService.spotkanieRow(result.written);
  }

  /**
   * "I have seen that this moved." Records who said so and stops the meeting
   * being marked — the record of the move itself stays, so its details still
   * read "termin zmieniony z 14:00".
   */
  async ackSpotkanieTermin(id: number, who: string): Promise<void> {
    const { error } = await getSupabase()
      .from('spotkania')
      .update({
        termin_zmiana_odczytana_at: new Date().toISOString(),
        termin_zmiana_odczytana_by: who,
      })
      .eq('id', id);
    if (error) throw new Error(`ackSpotkanieTermin: ${error.message}`);
  }

  /**
   * A stored materials status; anything unknown (or absent) reads as none
   * needed. `gotowe` is the earlier draft's name for `przygotowane`.
   */
  private static materialyStatus(value: unknown): SpotkanieMaterialyStatus {
    if (value === 'gotowe') return 'przygotowane';
    return SPOTKANIE_MATERIALY_STATUSES.includes(value as SpotkanieMaterialyStatus)
      ? (value as SpotkanieMaterialyStatus)
      : 'brak';
  }

  /**
   * Move the materials status, recording who did it — the notifier reads that.
   *
   * The meeting's Zebranie follows: its newest version takes the status this one
   * stands for (see `zebranieStatusFromMaterialy`), so the card and the module
   * can never say two different things.
   */
  async setSpotkanieMaterialy(
    id: number,
    status: SpotkanieMaterialyStatus,
    who: string,
  ): Promise<void> {
    await this.writeSpotkanieMaterialy(id, status, who);
    const target = zebranieStatusFromMaterialy(status);
    if (!target) return;
    // The meeting's own status is already saved — that is what the user clicked.
    // A failed follow-up must not report the click itself as failed; it is
    // logged, and the next status change brings the two back in step.
    try {
      const zebranie = await this.getZebranieBySpotkanie(id);
      const latest = zebranie ? latestWersja(zebranie) : null;
      if (latest && latest.status !== target) {
        await this.writeZebranieWersjaGotowe(latest.id, gotoweForStatus(target), who);
      }
    } catch (error: unknown) {
      log.error(
        '[ZEBRANIA] status sync from meeting failed:',
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  /** The bare write — no Zebranie sync, so the two syncs cannot call each other forever. */
  private async writeSpotkanieMaterialy(
    id: number,
    status: SpotkanieMaterialyStatus,
    who: string,
  ): Promise<void> {
    if (!SPOTKANIE_MATERIALY_STATUSES.includes(status)) {
      throw new AppError('materialyStatusUnknown', { status });
    }
    const now = new Date().toISOString();
    const { error } = await getSupabase()
      .from('spotkania')
      .update({
        materialy_status: status,
        materialy_zmienione_at: now,
        materialy_zmienione_by: who,
        updated_at: now,
      })
      .eq('id', id);
    if (error) throw new Error(`setSpotkanieMaterialy: ${error.message}`);
  }

  /** Settle a tentative date, or put a settled one back to tentative. */
  async setSpotkanieTerminStatus(id: number, status: SpotkanieTerminStatus): Promise<void> {
    const { error } = await getSupabase()
      .from('spotkania')
      .update({
        termin_status: status === 'wstepny' ? 'wstepny' : 'potwierdzony',
        updated_at: new Date().toISOString(),
      })
      .eq('id', id);
    if (error) throw new Error(`setSpotkanieTerminStatus: ${error.message}`);
  }

  /**
   * Every Mailing send that was triggered from a meeting, newest first.
   *
   * One query for all of them rather than one per meeting: the calendar shows a
   * month of meetings at a time, and the rows carrying a `spotkanie_id` are a
   * small slice of the mailing history.
   */
  async getSpotkaniaMailingi(): Promise<SpotkanieMailing[]> {
    const rows = await fetchAllPaged<any>('getSpotkaniaMailingi', (from, to) =>
      getSupabase()
        .from('mailing_history')
        .select(SPOTKANIE_MAILING_COLS)
        .not('spotkanie_id', 'is', null)
        .order('sent_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to),
    );
    return rows.map(r => ({
      id: r.id,
      spotkanieId: r.spotkanieId,
      templateName: r.templateName ?? '',
      status: r.status,
      errorMessage: r.errorMessage ?? undefined,
      adresNazwa: r.adresNazwa ?? '',
      jednostkaNazwa: r.jednostkaNazwa ?? '',
      jednostkaEmail: r.jednostkaEmail ?? '',
      subject: r.subject ?? '',
      attachmentNames: Array.isArray(r.attachments)
        ? (r.attachments as { fileName?: string }[]).map(a => a.fileName ?? '').filter(Boolean)
        : [],
      sentFrom: r.sentFrom ?? '',
      sentAt: r.sentAt,
    }));
  }

  async deleteSpotkanie(id: number): Promise<void> {
    // The meeting's Zebrania entry goes with it: the entry is that meeting's
    // materials, and left behind it would turn into a stray "niezależne" entry
    // for a meeting that no longer exists (the delete confirmation says so).
    // Its versions go with it (ON DELETE CASCADE).
    // The meeting goes first: should the second step fail, what is left is a
    // standalone entry somebody can still see and delete — not a meeting whose
    // materials are already gone.
    const { data: zeb, error: zebReadError } = await getSupabase().from('zebrania').select('id').eq('spotkanie_id', id);
    if (zebReadError) throw new Error(`deleteSpotkanie (zebranie): ${zebReadError.message}`);
    const { error } = await getSupabase().from('spotkania').delete().eq('id', id);
    if (error) throw new Error(`deleteSpotkanie: ${error.message}`);
    const zebIds = (zeb ?? []).map(z => z.id as number);
    if (zebIds.length === 0) return;
    const { error: zebError } = await getSupabase().from('zebrania').delete().in('id', zebIds);
    if (zebError) throw new Error(`deleteSpotkanie (zebranie): ${zebError.message}`);
  }

  /* ----------------------------- Zebrania ----------------------------- */

  /** A `YYYY-MM-DD` day, or null for anything else (absent, empty, malformed). */
  private static dayKeyOrNull(value: unknown): string | null {
    if (typeof value !== 'string') return null;
    const day = value.slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
  }

  private static zebranieStatus(value: unknown): ZebranieStatus {
    return ZEBRANIE_STATUSES.includes(value as ZebranieStatus)
      ? (value as ZebranieStatus)
      : 'w_przygotowaniu';
  }

  /** A version row; `biblioteka` holds the library rows its statement may link (with their figures). */
  private static zebranieWersjaRow(r: any, biblioteka: Map<number, SprawozdanieZapisane>): ZebranieWersja {
    return {
      id: r.id,
      zebranieId: r.zebranieId,
      major: Number(r.major ?? 1),
      minor: Number(r.minor ?? 0),
      nazwa: r.nazwa ?? '',
      status: DatabaseService.zebranieStatus(r.status),
      opis: r.opis ?? '',
      materialy: normalizeMaterialy(r.materialy),
      gotowe: normalizeGotowe(r.gotowe),
      createdBy: r.createdBy ?? '',
      createdAt: r.createdAt,
      updatedAt: r.updatedAt ?? r.createdAt,
      updatedBy: r.updatedBy ?? '',
      sprawozdanie:
        r.sprawozdanie_id != null
          ? zebranieSprawozdanie(r.sprawozdanie, biblioteka.get(Number(r.sprawozdanie_id)))
          : null,
      sprawozdanieOdlaczone: r.sprawozdanie_id == null && isSprawozdanieOdlaczone(r.sprawozdanie),
      plan: normalizePlan(r.plan),
    };
  }

  private static zebranieRow(r: any, wersje: ZebranieWersja[]): Zebranie {
    return {
      id: r.id,
      spotkanieId: r.spotkanieId != null ? Number(r.spotkanieId) : null,
      nazwa: r.nazwa ?? '',
      adresId: r.adresId != null ? Number(r.adresId) : null,
      adresNazwa: r.adresNazwa ?? '',
      lokalizacjaId: r.lokalizacjaId != null ? Number(r.lokalizacjaId) : null,
      lokalizacjaNazwa: r.lokalizacjaNazwa ?? '',
      lokalizacjaAdres: r.lokalizacjaAdres ?? '',
      startsAt: r.startsAt ?? null,
      createdBy: r.createdBy ?? '',
      createdAt: r.createdAt,
      updatedAt: r.updatedAt ?? r.createdAt,
      wersje: sortWersje(wersje.filter(w => w.zebranieId === r.id)),
    };
  }

  /**
   * Version rows as versions: the statements they link are read from the
   * library — figures included — in one query, not once per version.
   */
  private async zebranieWersjeRows(rows: any[]): Promise<ZebranieWersja[]> {
    const ids = [...new Set(rows.map(r => r.sprawozdanie_id).filter((id): id is number => id != null))];
    const biblioteka = new Map<number, SprawozdanieZapisane>();
    for (const slice of DatabaseService.chunk(ids, 100)) {
      const { data, error } = await getSupabase()
        .from('zebrania_sprawozdania')
        .select(`${SPRAWOZDANIE_LISTA_COLS}, dane`)
        .in('id', slice);
      if (error) throw new Error(`zebranieWersjeRows (sprawozdania): ${error.message}`);
      for (const r of data ?? []) biblioteka.set(Number(r.id), DatabaseService.sprawozdanieZapisaneRow(r));
    }
    return rows.map(r => DatabaseService.zebranieWersjaRow(r, biblioteka));
  }

  /** Every entry with its versions, newest entry first. Two queries, joined here. */
  async getZebrania(): Promise<Zebranie[]> {
    return this.cacheRead('zebrania', () => this.readZebrania());
  }

  private async readZebrania(): Promise<Zebranie[]> {
    const [rows, wersje] = await Promise.all([
      fetchAllPaged<any>('getZebrania', (from, to) =>
        getSupabase()
          .from('zebrania')
          .select(ZEBRANIE_COLS)
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .range(from, to),
      ),
      fetchAllPaged<any>('getZebraniaWersje', (from, to) =>
        getSupabase()
          .from('zebrania_wersje')
          .select(ZEBRANIE_WERSJA_COLS)
          .order('id', { ascending: true })
          .range(from, to),
      ),
    ]);
    const versions = await this.zebranieWersjeRows(wersje);
    return rows.map(r => DatabaseService.zebranieRow(r, versions));
  }

  /**
   * Every entry with only what the calendar shows of it: the meeting it belongs
   * to and its newest version's status and ready marks. Two narrow selects — no
   * statement, plan or materials JSON, and no lookup of linked statements.
   */
  async getZebraniaStatus(): Promise<ZebranieStatusRow[]> {
    return this.cacheRead('zebraniaStatus', () => this.readZebraniaStatus());
  }

  private async readZebraniaStatus(): Promise<ZebranieStatusRow[]> {
    const [rows, wersje] = await Promise.all([
      fetchAllPaged<any>('getZebraniaStatus', (from, to) =>
        getSupabase()
          .from('zebrania')
          .select('id, spotkanieId:spotkanie_id')
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .range(from, to),
      ),
      fetchAllPaged<any>('getZebraniaStatusWersje', (from, to) =>
        getSupabase()
          .from('zebrania_wersje')
          .select('id, zebranieId:zebranie_id, major, minor, status, gotowe')
          .order('id', { ascending: true })
          .range(from, to),
      ),
    ]);
    // The newest version per entry, by the same order `sortWersje` keeps.
    const newest = new Map<number, NonNullable<ZebranieStatusRow['wersja']>>();
    for (const r of wersje) {
      const w = {
        id: Number(r.id),
        major: Number(r.major ?? 1),
        minor: Number(r.minor ?? 0),
        status: DatabaseService.zebranieStatus(r.status),
        gotowe: normalizeGotowe(r.gotowe),
      };
      const have = newest.get(Number(r.zebranieId));
      if (!have || (w.major - have.major || w.minor - have.minor || w.id - have.id) > 0) {
        newest.set(Number(r.zebranieId), w);
      }
    }
    return rows.map(r => ({
      id: Number(r.id),
      spotkanieId: r.spotkanieId != null ? Number(r.spotkanieId) : null,
      wersja: newest.get(Number(r.id)) ?? null,
    }));
  }

  private async getZebranieWhere(column: 'id' | 'spotkanie_id', value: number): Promise<Zebranie | null> {
    const { data, error } = await getSupabase()
      .from('zebrania')
      .select(ZEBRANIE_COLS)
      .eq(column, value)
      .maybeSingle();
    if (error) throw new Error(`getZebranie: ${error.message}`);
    if (!data) return null;
    const row = data as any;
    const { data: wersje, error: wError } = await getSupabase()
      .from('zebrania_wersje')
      .select(ZEBRANIE_WERSJA_COLS)
      .eq('zebranie_id', row.id)
      .order('id', { ascending: true });
    if (wError) throw new Error(`getZebranie (wersje): ${wError.message}`);
    return DatabaseService.zebranieRow(row, await this.zebranieWersjeRows(wersje ?? []));
  }

  async getZebranie(id: number): Promise<Zebranie | null> {
    return this.getZebranieWhere('id', id);
  }

  async getZebranieBySpotkanie(spotkanieId: number): Promise<Zebranie | null> {
    return this.getZebranieWhere('spotkanie_id', spotkanieId);
  }

  /** The meeting's data as an entry's snapshot columns. */
  private async spotkanieSnapshot(spotkanieId: number): Promise<Record<string, unknown> | null> {
    const { data, error } = await getSupabase()
      .from('spotkania')
      .select('nazwa, adres_id, adres_nazwa, lokalizacja_id, lokalizacja_nazwa, starts_at, materialy_status')
      .eq('id', spotkanieId)
      .maybeSingle();
    if (error) throw new Error(`spotkanieSnapshot: ${error.message}`);
    if (!data) return null;
    const m = data as any;
    let lokalizacjaAdres = '';
    if (m.lokalizacja_id != null) {
      // A failed read is an error, not an empty address: the snapshot would keep
      // the blank for good.
      const { data: lok, error: lokError } = await getSupabase()
        .from('spotkania_lokalizacje')
        .select('nazwa, adres')
        .eq('id', m.lokalizacja_id)
        .maybeSingle();
      if (lokError) throw new Error(`spotkanieSnapshot (lokalizacja): ${lokError.message}`);
      lokalizacjaAdres = ((lok as any)?.adres ?? '').trim();
    }
    return {
      nazwa: m.nazwa ?? '',
      adres_id: m.adres_id ?? null,
      adres_nazwa: m.adres_nazwa ?? '',
      lokalizacja_id: m.lokalizacja_id ?? null,
      lokalizacja_nazwa: m.lokalizacja_nazwa ?? '',
      lokalizacja_adres: lokalizacjaAdres,
      starts_at: m.starts_at ?? null,
      materialy_status: m.materialy_status ?? 'brak',
    };
  }

  /**
   * The template meeting's notice and resolutions, for a new meeting's first
   * version (see `ZebraniaUstawienia.szablonAdresNazwa`). A template that cannot
   * be read leaves the meeting empty rather than failing its creation.
   */
  private async materialySzablonu(who: string): Promise<ZebranieMaterial[]> {
    try {
      const { szablonAdresNazwa } = await this.getZebraniaUstawienia();
      if (!szablonAdresNazwa) return [];
      const [zebrania, spotkania] = await Promise.all([this.getZebrania(), this.getSpotkania()]);
      const zrodlo = zrodloSzablonu(zebrania, spotkania, [], szablonAdresNazwa);
      return zrodlo ? materialyZeSzablonu(materialySzablonu(zrodlo), who) : [];
    } catch (err) {
      console.warn('[Zebrania] template materials not applied:', err);
      return [];
    }
  }

  private async insertFirstWersja(zebranieId: number, who: string): Promise<void> {
    const materialy = await this.materialySzablonu(who);
    const { error } = await getSupabase().from('zebrania_wersje').insert({
      zebranie_id: zebranieId,
      major: 1,
      minor: 0,
      status: 'w_przygotowaniu',
      opis: '',
      materialy,
      created_by: who,
      updated_by: who,
    });
    if (error) throw new Error(`addZebranie (wersja 1.0): ${error.message}`);
  }

  /**
   * "Przygotuj materiały" on a meeting: its entry, created on the first click and
   * opened on every later one — one entry per meeting. Creating it puts the
   * meeting's materials at "to prepare" when they were needed but not yet asked
   * for, since preparing them is what just started. A meeting marked "no
   * materials needed" keeps that (see `materialyTargetForWersja`).
   */
  async createZebranieFromSpotkanie(spotkanieId: number, who: string): Promise<Zebranie> {
    return this.zebranieForSpotkanieOrNew(spotkanieId, who, true);
  }

  /**
   * The meeting form saved a meeting that needs materials: make sure it has its
   * Zebranie, without touching the meeting's materials status. Saving a meeting
   * is not "start preparing" — moving it to "to prepare" here would announce a
   * status change to everyone for every meeting typed into the calendar.
   */
  async ensureZebranieForSpotkanie(spotkanieId: number, who: string): Promise<Zebranie> {
    return this.zebranieForSpotkanieOrNew(spotkanieId, who, false);
  }

  private async zebranieForSpotkanieOrNew(
    spotkanieId: number,
    who: string,
    advanceMaterialy: boolean,
  ): Promise<Zebranie> {
    const existing = await this.getZebranieBySpotkanie(spotkanieId);
    if (existing) return existing;
    const snapshot = await this.spotkanieSnapshot(spotkanieId);
    if (!snapshot) throw new AppError('spotkanieMissing');
    const { materialy_status: materialyStatus, ...columns } = snapshot;

    const { data, error } = await getSupabase()
      .from('zebrania')
      .insert({ ...columns, spotkanie_id: spotkanieId, created_by: who })
      .select('id')
      .single();
    if (error) {
      // Somebody else clicked at the same moment: the unique link means theirs won.
      if ((error as { code?: string }).code === '23505') {
        const raced = await this.getZebranieBySpotkanie(spotkanieId);
        if (raced) return raced;
      }
      throw new Error(`createZebranieFromSpotkanie: ${error.message}`);
    }
    const id = (data as { id: number }).id;
    await this.insertFirstWersja(id, who);
    if (advanceMaterialy && materialyStatus === 'potrzebne') {
      await this.writeSpotkanieMaterialy(spotkanieId, 'do_przygotowania', who);
    }
    const created = await this.getZebranie(id);
    if (!created) throw new Error('createZebranieFromSpotkanie: no data returned');
    return created;
  }

  private static zebraniePayload(input: ZebranieInput): Record<string, unknown> {
    const nazwa = (input.nazwa ?? '').trim();
    if (!nazwa) throw new AppError('zebranieNameRequired');
    return {
      nazwa,
      adres_id: input.adresId ?? null,
      adres_nazwa: (input.adresNazwa ?? '').trim(),
      lokalizacja_id: input.lokalizacjaId ?? null,
      lokalizacja_nazwa: (input.lokalizacjaNazwa ?? '').trim(),
      lokalizacja_adres: (input.lokalizacjaAdres ?? '').trim(),
      starts_at: input.startsAt || null,
    };
  }

  /** A standalone entry — not linked to any meeting — starting at version 1.0. */
  async addZebranie(input: ZebranieInput, who: string): Promise<Zebranie> {
    const { data, error } = await getSupabase()
      .from('zebrania')
      .insert({ ...DatabaseService.zebraniePayload(input), spotkanie_id: null, created_by: who })
      .select('id')
      .single();
    const id = (unwrap(data, error, 'addZebranie') as { id: number }).id;
    await this.insertFirstWersja(id, who);
    const created = await this.getZebranie(id);
    if (!created) throw new Error('addZebranie: no data returned');
    return created;
  }

  /**
   * Edit a standalone entry's own data. A linked entry has none of its own — its
   * date and place are the meeting's, edited in the Kalendarz — so it is refused
   * rather than given a second copy that would silently disagree.
   */
  /**
   * Save a standalone entry's own fields. `expected`: those fields as the form
   * loaded them — changed since by somebody else, the save is refused with
   * `concurrentEdit`. Only these fields count: a version saved meanwhile (which
   * moves the entry's `updated_at` too) is no conflict for this form.
   */
  async updateZebranie(id: number, input: ZebranieInput, expected?: ZebranieInput | null): Promise<void> {
    const payload = DatabaseService.zebraniePayload(input);
    const fieldsKey = (r: Record<string, unknown>) =>
      JSON.stringify([
        String(r.nazwa ?? '').trim(),
        r.adres_id ?? null,
        String(r.adres_nazwa ?? '').trim(),
        r.lokalizacja_id ?? null,
        String(r.lokalizacja_nazwa ?? '').trim(),
        String(r.lokalizacja_adres ?? '').trim(),
        // Supabase writes "+00:00" where the app writes "Z": compared as instants.
        r.starts_at ? Date.parse(String(r.starts_at)) : null,
      ]);
    const result = await this.casUpdate<Record<string, unknown> & { spotkanie_id: number | null; updated_at: string }>(
      'zebrania',
      id,
      'spotkanie_id, nazwa, adres_id, adres_nazwa, lokalizacja_id, lokalizacja_nazwa, lokalizacja_adres, starts_at',
      'updateZebranie',
      (row) => {
        if (row.spotkanie_id != null) {
          throw new AppError('zebranieLinkedToSpotkanie');
        }
        return payload;
      },
      {
        expectedVersion: expected
          ? {
              value: fieldsKey({
                nazwa: expected.nazwa,
                adres_id: expected.adresId,
                adres_nazwa: expected.adresNazwa,
                lokalizacja_id: expected.lokalizacjaId,
                lokalizacja_nazwa: expected.lokalizacjaNazwa,
                lokalizacja_adres: expected.lokalizacjaAdres,
                starts_at: expected.startsAt,
              }),
              of: fieldsKey,
            }
          : undefined,
      },
    );
    if (!result) throw new AppError('zebranieMissing');
  }

  /** Delete an entry and its versions (ON DELETE CASCADE). The meeting is left as it is. */
  async deleteZebranie(id: number): Promise<void> {
    const { error } = await getSupabase().from('zebrania').delete().eq('id', id);
    if (error) throw new Error(`deleteZebranie: ${error.message}`);
  }

  /**
   * Delete one version. The only version is refused — an entry without one has
   * nothing to show; delete the whole entry instead. When the newest version
   * goes, the one before becomes current and a linked meeting follows its status.
   */
  async deleteZebranieWersja(id: number, who: string): Promise<void> {
    const { data, error } = await getSupabase()
      .from('zebrania_wersje')
      .select('zebranie_id')
      .eq('id', id)
      .maybeSingle();
    if (error) throw new Error(`deleteZebranieWersja (odczyt): ${error.message}`);
    if (!data) return;
    const zebranieId = (data as { zebranie_id: number }).zebranie_id;
    const before = await this.getZebranie(zebranieId);
    if (!before) return;
    if (before.wersje.length <= 1) {
      throw new AppError('zebranieOnlyWersja');
    }
    const { error: delError } = await getSupabase().from('zebrania_wersje').delete().eq('id', id);
    if (delError) throw new Error(`deleteZebranieWersja: ${delError.message}`);
    await this.touchZebranie(zebranieId);
    if (latestWersja(before)?.id === id) {
      const after = await this.getZebranie(zebranieId);
      const newest = after ? latestWersja(after) : null;
      if (after && newest) await this.syncSpotkanieFromWersja(after.spotkanieId, newest.status, who);
    }
  }

  private async touchZebranie(zebranieId: number): Promise<void> {
    const { error } = await getSupabase()
      .from('zebrania')
      .update({ updated_at: new Date().toISOString() })
      .eq('id', zebranieId);
    if (error) throw new Error(`touchZebranie: ${error.message}`);
  }

  /**
   * A new revision (1.0 → 1.1): a copy of the newest version's materials, being
   * prepared again. It becomes the current version, so a linked meeting goes
   * back to "to prepare" — corrections are materials not yet ready.
   */
  async addZebranieWersja(zebranieId: number, who: string): Promise<ZebranieWersja> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const zebranie = await this.getZebranie(zebranieId);
      if (!zebranie) throw new AppError('zebranieMissing');
      const from = latestWersja(zebranie);
      const { major, minor } = nextWersjaNumber(zebranie.wersje);
      const { data, error } = await getSupabase()
        .from('zebrania_wersje')
        .insert({
          zebranie_id: zebranieId,
          major,
          minor,
          status: 'w_przygotowaniu',
          // A revision is corrections still to make — every document starts not ready.
          gotowe: {},
          opis: '',
          materialy: copyMaterialyForRevision(from?.materialy ?? []),
          // The statement and the plan come along too; their downloads were of
          // the old version and stay behind with it. The statement stays the
          // same library row; a hand-made unlink carries over as well.
          sprawozdanie_id: from?.sprawozdanie?.sprawozdanieId ?? null,
          sprawozdanie: from?.sprawozdanie
            ? DatabaseService.sprawozdanieMetaRow({ ...from.sprawozdanie, pobrania: [] })
            : from?.sprawozdanieOdlaczone
              ? SPRAWOZDANIE_ODLACZONE
              : null,
          plan: from?.plan ? { ...from.plan, pobrania: [] } : null,
          created_by: who,
          updated_by: who,
        })
        .select(ZEBRANIE_WERSJA_COLS)
        .single();
      if (error) {
        // Two people added a revision at once and took the same number: re-read and take the next.
        if ((error as { code?: string }).code === '23505' && attempt === 0) continue;
        throw new Error(`addZebranieWersja: ${error.message}`);
      }
      await this.touchZebranie(zebranieId);
      await this.syncSpotkanieFromWersja(zebranie.spotkanieId, 'w_przygotowaniu', who);
      return (await this.zebranieWersjeRows([data]))[0];
    }
    log.warn(`[DB] addZebranieWersja: no free version number for zebranie ${zebranieId}`);
    throw new AppError('wersjaNumberFailed');
  }

  /**
   * Save a version's description and materials. Any version, not only the newest.
   * Each material's download record is the server's, kept from the stored row —
   * a download noted while the form was open is not undone by its save — and a
   * material's fields this version does not know are kept as stored.
   */
  async updateZebranieWersja(
    id: number,
    input: ZebranieWersjaInput,
    who: string,
    expectedUpdatedAt?: string | null,
  ): Promise<void> {
    const result = await this.casUpdate<{ zebranie_id: number; materialy: unknown; updated_at: string }>(
      'zebrania_wersje',
      id,
      'zebranie_id, materialy',
      'updateZebranieWersja',
      (row) => {
        const stored = new Map(normalizeMaterialy(row.materialy).map((m) => [m.id, m] as const));
        const materialy = normalizeMaterialy(input.materialy).map((m) => {
          const before = stored.get(m.id);
          return before ? { ...m, pobrania: before.pobrania } : m;
        });
        return {
          opis: (input.opis ?? '').trim(),
          materialy: keepUnknownItems(row.materialy, materialy, 'id'),
          updated_by: who,
        };
      },
      { expectedUpdatedAt },
    );
    if (!result) throw new AppError('wersjaGone');
    await this.touchZebranie(result.row.zebranie_id);
  }

  /**
   * Rename a revision. Only the name is written, so a rename cannot overwrite a
   * notice or a note saved meanwhile.
   */
  async setZebranieWersjaNazwa(id: number, nazwa: string, who: string): Promise<void> {
    const { data, error } = await getSupabase()
      .from('zebrania_wersje')
      .update({
        nazwa: (nazwa ?? '').trim().slice(0, ZEBRANIE_WERSJA_NAZWA_MAX),
        updated_at: new Date().toISOString(),
        updated_by: who,
      })
      .eq('id', id)
      .select('zebranie_id')
      .maybeSingle();
    if (error) throw new Error(`setZebranieWersjaNazwa: ${error.message}`);
    if (!data) throw new AppError('wersjaGone');
    await this.touchZebranie((data as { zebranie_id: number }).zebranie_id);
  }

  /** The documents' ready marks and the status they add up to — always written together. */
  private async writeZebranieWersjaGotowe(id: number, gotowe: ZebranieGotowe, who: string): Promise<ZebranieStatus> {
    const clean = normalizeGotowe(gotowe);
    const status = wersjaStatusFromGotowe(clean);
    const { error } = await getSupabase()
      .from('zebrania_wersje')
      .update({ gotowe: clean, status, updated_at: new Date().toISOString(), updated_by: who })
      .eq('id', id);
    if (error) throw new Error(`setZebranieDokumentGotowe: ${error.message}`);
    return status;
  }

  /** Move a linked meeting's materials to what its newest version now says. */
  private async syncSpotkanieFromWersja(
    spotkanieId: number | null,
    status: ZebranieStatus,
    who: string,
  ): Promise<void> {
    if (spotkanieId == null) return;
    const { data, error } = await getSupabase()
      .from('spotkania')
      .select('materialy_status')
      .eq('id', spotkanieId)
      .maybeSingle();
    if (error) throw new Error(`syncSpotkanieFromWersja: ${error.message}`);
    if (!data) return;
    const current = DatabaseService.materialyStatus((data as any).materialy_status);
    const target = materialyTargetForWersja(current, status);
    if (target) await this.writeSpotkanieMaterialy(spotkanieId, target, who);
  }

  /**
   * Mark one document of a version ready (or not). The version's status follows
   * — prepared only when every document is — and when it is the newest version
   * of a linked entry, the meeting's materials status follows that.
   */
  async setZebranieDokumentGotowe(
    id: number,
    dokument: ZebranieDokumentKlucz,
    gotowe: boolean,
    who: string,
  ): Promise<void> {
    if (!ZEBRANIE_DOKUMENTY.includes(dokument)) throw new AppError('zebranieDokumentUnknown', { dokument });
    // One mark among several: applied to the marks as they are when the write
    // lands, so two people marking two documents at once both count.
    let status: ZebranieStatus = 'w_przygotowaniu';
    const result = await this.casUpdate<{ zebranie_id: number; gotowe: unknown; updated_at: string }>(
      'zebrania_wersje',
      id,
      'zebranie_id, gotowe',
      'setZebranieDokumentGotowe',
      (row) => {
        const clean = normalizeGotowe({ ...normalizeGotowe(row.gotowe), [dokument]: gotowe });
        status = wersjaStatusFromGotowe(clean);
        return { gotowe: clean, status, updated_by: who };
      },
    );
    if (!result) throw new AppError('wersjaMissing');
    const zebranie = await this.getZebranie(result.row.zebranie_id);
    if (!zebranie) return;
    await this.touchZebranie(zebranie.id);
    if (latestWersja(zebranie)?.id === id) {
      await this.syncSpotkanieFromWersja(zebranie.spotkanieId, status, who);
    }
  }

  /** Note a download on the material it was made from — who, when, which files. */
  async recordZebraniePobranie(
    wersjaId: number,
    materialId: string,
    pliki: string[],
    who: string,
  ): Promise<void> {
    // Appended to the list as it is when the write lands (see casUpdate): a form
    // saved, or another download noted, at the same moment loses nothing.
    const entry = { at: new Date().toISOString(), by: who, pliki };
    await this.casUpdate<{ materialy: unknown; updated_at: string }>(
      'zebrania_wersje',
      wersjaId,
      'materialy',
      'recordZebraniePobranie',
      (row) => {
        const materialy = normalizeMaterialy(row.materialy).map((m) =>
          m.id === materialId ? { ...m, pobrania: [...m.pobrania, entry] } : m,
        );
        return { materialy: keepUnknownItems(row.materialy, materialy, 'id') };
      },
      { stamp: 'note' },
    );
  }

  // ---------------- Zebrania: statements, plans, settings ----------------

  async getZebranieWersja(id: number): Promise<ZebranieWersja | null> {
    const { data, error } = await getSupabase()
      .from('zebrania_wersje')
      .select(ZEBRANIE_WERSJA_COLS)
      .eq('id', id)
      .maybeSingle();
    if (error) throw new Error(`getZebranieWersja: ${error.message}`);
    return data ? (await this.zebranieWersjeRows([data]))[0] : null;
  }

  /** The version's own part of its statement, as stored. */
  private static sprawozdanieMetaRow(meta: ZebranieSprawozdanieMeta): ZebranieSprawozdanieMeta {
    const m = normalizeSprawozdanieMeta(meta);
    return { dodano: m.dodano, dodal: m.dodal, pobrania: m.pobrania, wstep: m.wstep, laczenia: m.laczenia, podkategorie: m.podkategorie };
  }

  /**
   * Link a library statement to a version. The figures stay the library's: a
   * newer print uploaded in Sprawozdania shows in the meeting at once.
   */
  async attachZebranieSprawozdanie(wersjaId: number, sprawozdanieId: number, who: string): Promise<void> {
    const { data: row, error: rowError } = await getSupabase()
      .from('zebrania_sprawozdania')
      .select('id')
      .eq('id', sprawozdanieId)
      .maybeSingle();
    if (rowError) throw new Error(`attachZebranieSprawozdanie (odczyt): ${rowError.message}`);
    if (!row) throw new AppError('sprawozdanieGoneFromModule');
    await this.writeZebranieWersjaSprawozdanie(
      wersjaId,
      sprawozdanieId,
      // Another statement means other figures: an introduction edited for the old one, and its merges, do not carry over.
      DatabaseService.sprawozdanieMetaRow({
        dodano: new Date().toISOString(),
        dodal: who,
        pobrania: [],
        wstep: null,
        laczenia: [],
        podkategorie: [],
      }),
      who,
    );
  }

  /**
   * Unlink a version's statement. The library row stays; the version is marked
   * so the tab does not link one again by itself.
   */
  async unlinkZebranieSprawozdanie(wersjaId: number, who: string): Promise<void> {
    await this.writeZebranieWersjaSprawozdanie(wersjaId, null, SPRAWOZDANIE_ODLACZONE, who);
  }

  private async writeZebranieWersjaSprawozdanie(
    wersjaId: number,
    sprawozdanieId: number | null,
    stored: object,
    who: string,
  ): Promise<void> {
    const { data, error } = await getSupabase()
      .from('zebrania_wersje')
      .update({
        sprawozdanie_id: sprawozdanieId,
        sprawozdanie: stored,
        updated_at: new Date().toISOString(),
        updated_by: who,
      })
      .eq('id', wersjaId)
      .select('zebranie_id')
      .maybeSingle();
    if (error) throw new Error(`writeZebranieWersjaSprawozdanie: ${error.message}`);
    if (!data) throw new AppError('wersjaGone');
    await this.touchZebranie((data as { zebranie_id: number }).zebranie_id);
  }

  /**
   * Save the edited introduction of a version's statement (null = back to the
   * computed one). Written into the version's own part, so the download record
   * is kept as it is.
   */
  async setZebranieSprawozdanieWstep(
    wersjaId: number,
    wstep: SprawozdanieWstepTekst | null,
    who: string,
  ): Promise<void> {
    await this.patchZebranieSprawozdanieMeta(wersjaId, { wstep: normalizeWstepTekst(wstep) }, who, 'setZebranieSprawozdanieWstep');
  }

  /** Save the rows merged, or the subcategories, of a version's statement (an empty list = none). */
  async setZebranieSprawozdanieLaczenia(
    wersjaId: number,
    rodzaj: SprawozdanieGrupowanie,
    lista: SprawozdanieLaczenie[],
    who: string,
  ): Promise<void> {
    await this.patchZebranieSprawozdanieMeta(
      wersjaId,
      rodzaj === 'podkategorie' ? { podkategorie: normalizeLaczenia(lista) } : { laczenia: normalizeLaczenia(lista) },
      who,
      'setZebranieSprawozdanieLaczenia',
    );
  }

  /** Rewrite part of a version's own statement data, keeping the rest — the download record too — as stored. */
  private async patchZebranieSprawozdanieMeta(
    wersjaId: number,
    patch: Partial<ZebranieSprawozdanieMeta>,
    who: string,
    op: string,
  ): Promise<void> {
    const result = await this.casUpdate<{
      zebranie_id: number;
      sprawozdanie: unknown;
      sprawozdanie_id: number | null;
      updated_at: string;
    }>('zebrania_wersje', wersjaId, 'zebranie_id, sprawozdanie, sprawozdanie_id', op, (row) => {
      if (row.sprawozdanie_id == null) throw new AppError('wersjaSprawozdanieGone');
      return {
        sprawozdanie: DatabaseService.sprawozdanieMetaRow({ ...normalizeSprawozdanieMeta(row.sprawozdanie), ...patch }),
        updated_by: who,
      };
    });
    if (!result) throw new AppError('wersjaGone');
    await this.touchZebranie(result.row.zebranie_id);
  }

  /**
   * Save a version's plan (or remove it with null). The download record is
   * kept from the stored row, so saving an edit cannot drop a download noted
   * meanwhile. `expected`: the plan the editor started from — its `zmieniono`,
   * null when the version had none; a plan saved (or drafted) since by
   * somebody else is refused with `concurrentEdit` instead of overwritten.
   */
  async setZebranieWersjaPlan(
    wersjaId: number,
    value: PlanGospodarczy | null,
    who: string,
    expected?: PlanExpected | null,
  ): Promise<void> {
    const normalized = value ? normalizePlan(value) : null;
    const zmieniono = new Date().toISOString();
    const result = await this.casUpdate<{ zebranie_id: number; plan: unknown; updated_at: string }>(
      'zebrania_wersje',
      wersjaId,
      'zebranie_id, plan',
      'setZebranieWersjaPlan',
      (row) => ({
        plan: normalized
          ? { ...normalized, zmieniono, zmienil: who, pobrania: normalizePlan(row.plan)?.pobrania ?? [] }
          : null,
        updated_by: who,
      }),
      { expectedVersion: expected ? { value: expected.zmieniono, of: (row) => planStamp(row.plan) } : undefined },
    );
    if (!result) throw new AppError('wersjaGone');
    await this.touchZebranie(result.row.zebranie_id);
  }

  /** Note a download of a version's statement or plan. */
  async recordZebranieDokumentPobranie(
    wersjaId: number,
    dokument: ZebranieDokument,
    pliki: string[],
    who: string,
  ): Promise<void> {
    const entry = { at: new Date().toISOString(), by: who, pliki };
    await this.casUpdate<Record<string, unknown> & { updated_at: string }>(
      'zebrania_wersje',
      wersjaId,
      dokument,
      'recordZebranieDokumentPobranie',
      (row) => {
        const stored = row[dokument];
        if (!stored || typeof stored !== 'object') return null;
        const doc = stored as Record<string, unknown>;
        return { [dokument]: { ...doc, pobrania: [...normalizePobrania(doc.pobrania), entry] } };
      },
      { stamp: 'note' },
    );
  }

  private static sprawozdanieZapisaneRow(r: any): SprawozdanieZapisane {
    return {
      id: r.id,
      nrWsp: r.nr_wsp ?? null,
      nazwa: r.nazwa ?? '',
      okresOd: r.okres_od ?? '',
      okresDo: r.okres_do ?? '',
      plikNazwa: r.plik_nazwa ?? '',
      importedAt: r.imported_at ?? '',
      importedBy: r.imported_by ?? '',
      ...(r.dane !== undefined ? { dane: normalizeSprawozdanieDane(r.dane) ?? undefined } : {}),
    };
  }

  /**
   * Store every statement of an uploaded file — the Sprawozdania module is the
   * one place they are uploaded, and the source of truth. A statement of a
   * period already in the library replaces it in place (a newer print of the
   * same figures, same row), so every meeting linked to it shows the new print.
   * A statement without a community number or a period cannot be matched and
   * is skipped.
   */
  async importSprawozdania(lista: Sprawozdanie[], plikNazwa: string, who: string): Promise<SprawozdanieZapisane[]> {
    const rows = lista
      .filter((s) => s.nrWsp != null && s.okresOd && s.okresDo)
      .map((s) => ({
        nr_wsp: s.nrWsp,
        nazwa: s.nazwa,
        okres_od: s.okresOd,
        okres_do: s.okresDo,
        dane: s,
        plik_nazwa: plikNazwa,
        imported_at: new Date().toISOString(),
        imported_by: who,
      }));
    const out: SprawozdanieZapisane[] = [];
    for (const slice of DatabaseService.chunk(rows, 100)) {
      const { data, error } = await getSupabase()
        .from('zebrania_sprawozdania')
        .upsert(slice, { onConflict: 'nr_wsp,okres_od,okres_do' })
        .select(SPRAWOZDANIE_LISTA_COLS);
      if (error) throw new Error(`importSprawozdania: ${error.message}`);
      out.push(...(data ?? []).map(DatabaseService.sprawozdanieZapisaneRow));
    }
    return out;
  }

  /**
   * Remove a statement from the library. One a meeting's version links is
   * refused — unlink it in Zebrania first, so no meeting loses its statement
   * without anyone deciding so.
   */
  async deleteSprawozdanie(id: number): Promise<void> {
    const { count, error: linkError } = await getSupabase()
      .from('zebrania_wersje')
      .select('id', { count: 'exact', head: true })
      .eq('sprawozdanie_id', id);
    if (linkError) throw new Error(`deleteSprawozdanie (powiązania): ${linkError.message}`);
    if ((count ?? 0) > 0) {
      throw new AppError('sprawozdanieLinked');
    }
    const { data, error } = await getSupabase().from('zebrania_sprawozdania').delete().eq('id', id).select('id');
    if (error) throw new Error(`deleteSprawozdanie: ${error.message}`);
    if (!data || data.length === 0) throw new AppError('sprawozdanieGone');
  }

  /** The library, without the statements themselves — newest period first. */
  async getSprawozdaniaLista(): Promise<SprawozdanieZapisane[]> {
    const rows = await fetchAllPaged<any>('getSprawozdaniaLista', (from, to) =>
      getSupabase()
        .from('zebrania_sprawozdania')
        .select(SPRAWOZDANIE_LISTA_COLS)
        .order('okres_do', { ascending: false })
        .order('nazwa', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to),
    );
    return rows.map(DatabaseService.sprawozdanieZapisaneRow);
  }

  /** The library statement of a community and period, figures included — what a module plan was drafted from. */
  async getSprawozdanieOkresu(nrWsp: number, od: string, doDnia: string): Promise<SprawozdanieZapisane | null> {
    const { data, error } = await getSupabase()
      .from('zebrania_sprawozdania')
      .select(`${SPRAWOZDANIE_LISTA_COLS}, dane`)
      .eq('nr_wsp', nrWsp)
      .eq('okres_od', od)
      .eq('okres_do', doDnia)
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(`getSprawozdanieOkresu: ${error.message}`);
    return data ? DatabaseService.sprawozdanieZapisaneRow(data) : null;
  }

  async getSprawozdanie(id: number): Promise<SprawozdanieZapisane | null> {
    const { data, error } = await getSupabase()
      .from('zebrania_sprawozdania')
      .select(`${SPRAWOZDANIE_LISTA_COLS}, dane`)
      .eq('id', id)
      .maybeSingle();
    if (error) throw new Error(`getSprawozdanie: ${error.message}`);
    return data ? DatabaseService.sprawozdanieZapisaneRow(data) : null;
  }

  /* ---------------------- Plany gospodarcze (own plans) ---------------------- */

  private static planWlasnyRow(r: any): PlanWlasny | null {
    const plan = normalizePlan(r.plan);
    if (!plan || r.nr_wsp == null) return null;
    return {
      id: r.id,
      nrWsp: r.nr_wsp,
      nazwa: r.nazwa ?? '',
      rok: r.rok ?? plan.rok,
      plan,
      // Absent before plany-gospodarcze-sprawozdanie.sql: nothing regrouped yet.
      sprawozdanie: normalizePlanSprawozdanieMeta(r.sprawozdanie),
      createdAt: r.created_at ?? '',
      createdBy: r.created_by ?? '',
      updatedAt: r.updated_at ?? '',
      updatedBy: r.updated_by ?? '',
    };
  }

  /** A second plan of one community and year — the unique key says no. */
  private static planWlasnyError(op: string, error: { code?: string; message: string }): Error {
    return error.code === '23505'
      ? new AppError('planTaken')
      : new Error(`${op}: ${error.message}`);
  }

  /** Plans made in the Plany gospodarcze module — newest year first. */
  async getPlanyWlasne(): Promise<PlanWlasny[]> {
    const rows = await fetchAllPaged<any>('getPlanyWlasne', (from, to) =>
      getSupabase()
        .from('plany_gospodarcze')
        .select('*')
        .order('rok', { ascending: false })
        .order('nazwa', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to),
    );
    return rows.map(DatabaseService.planWlasnyRow).filter((p): p is PlanWlasny => p !== null);
  }

  async getPlanWlasny(id: number): Promise<PlanWlasny | null> {
    const { data, error } = await getSupabase().from('plany_gospodarcze').select('*').eq('id', id).maybeSingle();
    if (error) throw new Error(`getPlanWlasny: ${error.message}`);
    return data ? DatabaseService.planWlasnyRow(data) : null;
  }

  async addPlanWlasny(nrWsp: number, nazwa: string, value: PlanGospodarczy, who: string): Promise<PlanWlasny> {
    const plan = normalizePlan(value);
    if (!plan) throw new AppError('planEmpty');
    const now = new Date().toISOString();
    const { data, error } = await getSupabase()
      .from('plany_gospodarcze')
      .insert({
        nr_wsp: nrWsp,
        nazwa,
        rok: plan.rok,
        plan: { ...plan, zmieniono: now, zmienil: who, pobrania: [] },
        created_at: now,
        created_by: who,
        updated_at: now,
        updated_by: who,
      })
      .select('*')
      .single();
    if (error) throw DatabaseService.planWlasnyError('addPlanWlasny', error);
    const row = DatabaseService.planWlasnyRow(data);
    if (!row) {
      log.warn('[DB] addPlanWlasny: the saved row does not read as a plan');
      throw new AppError('planUnreadable');
    }
    return row;
  }

  /**
   * Save an edited plan. The year follows the plan's own, and the download
   * record is kept from the stored row, like a version's plan — the row as it is
   * when the write lands (see casUpdate). `expected`: as for a version's plan.
   */
  async setPlanWlasny(
    id: number,
    value: PlanGospodarczy,
    who: string,
    expected?: PlanExpected | null,
  ): Promise<void> {
    const normalized = normalizePlan(value);
    if (!normalized) throw new AppError('planEmpty');
    const now = new Date().toISOString();
    const result = await this.casUpdate<any>(
      'plany_gospodarcze',
      id,
      '*',
      'setPlanWlasny',
      (row) => ({
        rok: normalized.rok,
        plan: {
          ...normalized,
          zmieniono: now,
          zmienil: who,
          pobrania: DatabaseService.planWlasnyRow(row)?.plan.pobrania ?? [],
        },
        updated_by: who,
      }),
      {
        expectedVersion: expected
          ? { value: expected.zmieniono, of: (row) => planStamp(row.plan) }
          : undefined,
        mapError: (error) => DatabaseService.planWlasnyError('setPlanWlasny', error),
      },
    );
    if (!result) throw new AppError('planGone');
  }

  async deletePlanWlasny(id: number): Promise<void> {
    const { error } = await getSupabase().from('plany_gospodarcze').delete().eq('id', id);
    if (error) throw new Error(`deletePlanWlasny: ${error.message}`);
  }

  /** Note a download of a module plan, or of its statement. */
  async recordPlanWlasnyPobranie(
    id: number,
    dokument: 'plan' | 'sprawozdanie',
    pliki: string[],
    who: string,
  ): Promise<void> {
    const entry = { at: new Date().toISOString(), by: who, pliki };
    // `*`, not named columns: `sprawozdanie` arrives with a migration that may not have run.
    await this.casUpdate<any>(
      'plany_gospodarcze',
      id,
      '*',
      'recordPlanWlasnyPobranie',
      (row) => {
        const stored = DatabaseService.planWlasnyRow(row);
        if (!stored) return null;
        return dokument === 'sprawozdanie'
          ? { sprawozdanie: { ...stored.sprawozdanie, pobrania: [...stored.sprawozdanie.pobrania, entry] } }
          : { plan: { ...stored.plan, pobrania: [...stored.plan.pobrania, entry] } };
      },
      { stamp: 'note' },
    );
  }

  /**
   * Rewrite part of a module plan's own statement data (merges, subcategories,
   * the introduction), keeping the rest as stored.
   */
  async patchPlanWlasnySprawozdanie(
    id: number,
    patch: Partial<Omit<PlanSprawozdanieMeta, 'pobrania'>>,
    who: string,
  ): Promise<void> {
    const result = await this.casUpdate<any>(
      'plany_gospodarcze',
      id,
      '*',
      'patchPlanWlasnySprawozdanie',
      (row) => {
        const stored = DatabaseService.planWlasnyRow(row);
        if (!stored) throw new AppError('planGone');
        return {
          sprawozdanie: normalizePlanSprawozdanieMeta({ ...stored.sprawozdanie, ...patch }),
          updated_by: who,
        };
      },
      {
        mapError: (error) =>
          /sprawozdanie/.test(error.message)
            ? new AppError('planSprawozdanieColumnMissing')
            : new Error(`patchPlanWlasnySprawozdanie: ${error.message}`),
      },
    );
    if (!result) throw new AppError('planGone');
  }

  /* ------------------------ Podatki — nieruchomości (DN-1) ------------------------ */

  private static podatekRow(r: any): PodatekNieruchomosci {
    return {
      id: r.id,
      nip: r.nip ?? '',
      rok: r.rok,
      dane: normalizeDane(r.dane),
      createdAt: r.created_at ?? '',
      createdBy: r.created_by ?? '',
      updatedAt: r.updated_at ?? '',
      updatedBy: r.updated_by ?? '',
    };
  }

  /** A second declaration of one community and year — the unique key says no. */
  private static podatekError(op: string, error: { code?: string; message: string }): Error {
    return error.code === '23505'
      ? new AppError('dn1Taken')
      : new Error(`${op}: ${error.message}`);
  }

  /** Every year's declarations — newest year first, then by name. */
  async getPodatkiNieruchomosci(): Promise<PodatekNieruchomosci[]> {
    const rows = await fetchAllPaged<any>('getPodatkiNieruchomosci', (from, to) =>
      getSupabase()
        .from('podatki_nieruchomosci')
        .select('*')
        .order('rok', { ascending: false })
        .order('id', { ascending: true })
        .range(from, to),
    );
    return rows.map(DatabaseService.podatekRow);
  }

  async getPodatekNieruchomosci(id: number): Promise<PodatekNieruchomosci | null> {
    const { data, error } = await getSupabase().from('podatki_nieruchomosci').select('*').eq('id', id).maybeSingle();
    if (error) throw new Error(`getPodatekNieruchomosci: ${error.message}`);
    return data ? DatabaseService.podatekRow(data) : null;
  }

  async addPodatekNieruchomosci(
    nip: string,
    rok: number,
    value: PodatekNieruchomosciDane,
    who: string,
  ): Promise<PodatekNieruchomosci> {
    const now = new Date().toISOString();
    const { data, error } = await getSupabase()
      .from('podatki_nieruchomosci')
      .insert({
        nip: tylkoCyfry(nip),
        rok,
        dane: { ...normalizeDane(value), pobrania: [], dom: null },
        created_at: now,
        created_by: who,
        updated_at: now,
        updated_by: who,
      })
      .select('*')
      .single();
    if (error) throw DatabaseService.podatekError('addPodatekNieruchomosci', error);
    return DatabaseService.podatekRow(data);
  }

  /**
   * Save an edited declaration; the download record and the DOM tick are kept
   * from the stored row — as it is when the write lands (see casUpdate) — and so
   * are the fields of `dane` this version of the app does not know.
   */
  async setPodatekNieruchomosci(
    id: number,
    nip: string,
    value: PodatekNieruchomosciDane,
    who: string,
  ): Promise<PodatekNieruchomosci> {
    const result = await this.casUpdate<{ dane: unknown; updated_at: string }>(
      'podatki_nieruchomosci',
      id,
      'dane',
      'setPodatekNieruchomosci',
      (row) => {
        const stored = normalizeDane(row.dane);
        return {
          nip: tylkoCyfry(nip),
          dane: keepUnknownKeys(row.dane, { ...normalizeDane(value), pobrania: stored.pobrania, dom: stored.dom }),
          updated_by: who,
        };
      },
      { returning: '*', mapError: (error) => DatabaseService.podatekError('setPodatekNieruchomosci', error) },
    );
    if (!result?.written) throw new AppError('dn1Gone');
    return DatabaseService.podatekRow(result.written);
  }

  async deletePodatekNieruchomosci(id: number): Promise<void> {
    const { error } = await getSupabase().from('podatki_nieruchomosci').delete().eq('id', id);
    if (error) throw new Error(`deletePodatekNieruchomosci: ${error.message}`);
  }

  /** Note a downloaded PDF of a declaration — appended to the list as it is when the write lands. */
  async recordPodatekPobranie(id: number, plik: string, who: string, podpis?: PodpisSlad): Promise<void> {
    const entry: PodatekPobranie = { at: new Date().toISOString(), by: who, plik, ...(podpis ? { podpis } : {}) };
    await this.casUpdate<{ dane: unknown; updated_at: string }>(
      'podatki_nieruchomosci',
      id,
      'dane',
      'recordPodatekPobranie',
      (row) => {
        const dane = normalizeDane(row.dane);
        return { dane: keepUnknownKeys(row.dane, { ...dane, pobrania: [...dane.pobrania, entry] }) };
      },
      { stamp: 'note' },
    );
  }

  /** Rows by id, read in slices so a long selection never makes an over-long request. */
  private async readByIds(table: string, ids: number[], op: string): Promise<any[]> {
    const out: any[] = [];
    for (const slice of DatabaseService.chunk([...new Set(ids)], 100)) {
      const { data, error } = await getSupabase().from(table).select('*').in('id', slice);
      if (error) throw new Error(`${op}: ${error.message}`);
      out.push(...(data ?? []));
    }
    return out;
  }

  /**
   * Tick declarations as posted in DOM, or take the tick off. A row already
   * ticked keeps who ticked it and when. Returns the rows as they now are.
   * Read in one go; each row is then written under casUpdate, so a download
   * noted on it meanwhile is kept rather than overwritten.
   */
  async setPodatkiDom(ids: number[], booked: boolean, who: string): Promise<PodatekNieruchomosci[]> {
    if (ids.length === 0) return [];
    const rows = await this.readByIds('podatki_nieruchomosci', ids, 'setPodatkiDom');
    const stamp = { at: new Date().toISOString(), by: who };
    const out: PodatekNieruchomosci[] = [];
    for (const slice of DatabaseService.chunk(rows, 10)) {
      const results = await Promise.all(
        slice.map((initial) =>
          this.casUpdate<any>(
            'podatki_nieruchomosci',
            initial.id,
            '*',
            'setPodatkiDom',
            (row) => {
              const dane = normalizeDane(row.dane);
              const dom = booked ? dane.dom ?? stamp : null;
              // Already as asked: nothing to write.
              if ((dom === null) === (dane.dom === null)) return null;
              return { dane: keepUnknownKeys(row.dane, { ...dane, dom }) };
            },
            { stamp: 'note', initial, returning: '*' },
          ),
        ),
      );
      for (const result of results) {
        if (result) out.push(DatabaseService.podatekRow(result.written ?? result.row));
      }
    }
    return out;
  }

  /**
   * Add declarations a year does not have yet. A community (NIP) the year
   * already holds is left as it is — never overwritten. Returns how many were
   * added and how many skipped.
   */
  async addPodatkiNieruchomosciBrakujace(
    rekordy: { nip: string; rok: number; dane: PodatekNieruchomosciDane }[],
    who: string,
  ): Promise<{ dodane: number; istniejace: number }> {
    const existing = new Set((await this.getPodatkiNieruchomosci()).map((p) => `${p.nip}|${p.rok}`));
    const now = new Date().toISOString();
    const nowe = rekordy
      .map((r) => ({ ...r, nip: tylkoCyfry(r.nip) }))
      .filter((r) => !existing.has(`${r.nip}|${r.rok}`));
    await this.insertChunked(
      'podatki_nieruchomosci',
      nowe.map((r) => ({
        nip: r.nip,
        rok: r.rok,
        dane: { ...normalizeDane(r.dane), pobrania: [], dom: null },
        created_at: now,
        created_by: who,
        updated_at: now,
        updated_by: who,
      })),
    );
    return { dodane: nowe.length, istniejace: rekordy.length - nowe.length };
  }

  /**
   * Start year `naRok` from `zRoku`: every community of `zRoku` the new year
   * does not have yet gets next year's draft of its declaration. The rates
   * come along too when the new year has none — marked unconfirmed, as they
   * are last year's until somebody checks the new resolution.
   */
  async przeniesPodatkiNaRok(zRoku: number, naRok: number, who: string): Promise<number> {
    const all = await this.getPodatkiNieruchomosci();
    const zrodlo = all.filter((p) => p.rok === zRoku);
    const { dodane } = await this.addPodatkiNieruchomosciBrakujace(
      zrodlo.map((p) => ({ nip: p.nip, rok: naRok, dane: daneNaKolejnyRok(p.dane) })),
      who,
    );
    const stawki = await this.getPodatkiStawki();
    const stare = stawki.find((s) => s.rok === zRoku);
    if (stare && !stawki.some((s) => s.rok === naRok)) {
      const { error } = await getSupabase().from('podatki_stawki').insert({
        rok: naRok,
        stawki: stare.stawki,
        potwierdzone: false,
        updated_at: new Date().toISOString(),
        updated_by: who,
      });
      if (error && error.code !== '23505') throw new Error(`przeniesPodatkiNaRok: ${error.message}`);
    }
    return dodane;
  }

  private static stawkiRow(r: any): PodatkiStawki {
    return {
      rok: r.rok,
      stawki: normalizeStawki(r.stawki),
      potwierdzone: r.potwierdzone === true,
      updatedAt: r.updated_at ?? '',
      updatedBy: r.updated_by ?? '',
    };
  }

  async getPodatkiStawki(): Promise<PodatkiStawki[]> {
    const { data, error } = await getSupabase()
      .from('podatki_stawki')
      .select('*')
      .order('rok', { ascending: false });
    if (error) throw new Error(`getPodatkiStawki: ${error.message}`);
    return (data ?? []).map(DatabaseService.stawkiRow);
  }

  /** Save a year's rates — saving them is what confirms them. */
  async setPodatkiStawki(rok: number, stawki: PodatkiStawkiDane, who: string): Promise<PodatkiStawki> {
    const { data, error } = await getSupabase()
      .from('podatki_stawki')
      .upsert(
        {
          rok,
          stawki: normalizeStawki(stawki),
          potwierdzone: true,
          updated_at: new Date().toISOString(),
          updated_by: who,
        },
        { onConflict: 'rok' },
      )
      .select('*')
      .single();
    if (error) throw new Error(`setPodatkiStawki: ${error.message}`);
    return DatabaseService.stawkiRow(data);
  }

  /* ------------------------------- Podatki — PIT ------------------------------- */

  private static pitRow(r: any): PodatekPit {
    return {
      id: r.id,
      nip: r.nip ?? '',
      rok: r.rok,
      dane: normalizeDanePit(r.dane),
      createdAt: r.created_at ?? '',
      createdBy: r.created_by ?? '',
      updatedAt: r.updated_at ?? '',
      updatedBy: r.updated_by ?? '',
    };
  }

  /** A second PIT of one community and year — the unique key says no. */
  private static pitError(op: string, error: { code?: string; message: string }): Error {
    return error.code === '23505'
      ? new AppError('pitTaken')
      : new Error(`${op}: ${error.message}`);
  }

  /** Every year's PIT rows — newest year first, then in the order they were added. */
  async getPodatkiPit(): Promise<PodatekPit[]> {
    const rows = await fetchAllPaged<any>('getPodatkiPit', (from, to) =>
      getSupabase()
        .from('podatki_pit')
        .select('*')
        .order('rok', { ascending: false })
        .order('id', { ascending: true })
        .range(from, to),
    );
    return rows.map(DatabaseService.pitRow);
  }

  async getPodatekPit(id: number): Promise<PodatekPit | null> {
    const { data, error } = await getSupabase().from('podatki_pit').select('*').eq('id', id).maybeSingle();
    if (error) throw new Error(`getPodatekPit: ${error.message}`);
    return data ? DatabaseService.pitRow(data) : null;
  }

  /**
   * What a save from the screen must not overwrite: what was filed, downloaded and sent to the gateway, kept
   * per person — a send recorded meanwhile carries the refId, the UPO and the guard against a second filing.
   */
  private static pitZachowaj(nowe: PitDane, zapisane: PitDane): PitDane {
    const stare = new Map(zapisane.osoby.map(o => [o.klucz, o]));
    const osoby = nowe.osoby.map((o): PitOsoba => {
      const poprzednia = stare.get(o.klucz);
      return poprzednia
        ? { ...o, zlozone: poprzednia.zlozone, pobrania: poprzednia.pobrania, wysylki: poprzednia.wysylki }
        : { ...o, zlozone: null, pobrania: [], wysylki: [] };
    });
    const pit4r =
      nowe.pit4r && zapisane.pit4r
        ? { ...nowe.pit4r, zlozone: zapisane.pit4r.zlozone, pobrania: zapisane.pit4r.pobrania, wysylki: zapisane.pit4r.wysylki }
        : nowe.pit4r
          ? { ...nowe.pit4r, zlozone: null, pobrania: [], wysylki: [] }
          : null;
    return { ...nowe, osoby, pit4r };
  }

  async addPodatekPit(nip: string, rok: number, value: PitDane, who: string): Promise<PodatekPit> {
    const now = new Date().toISOString();
    const { data, error } = await getSupabase()
      .from('podatki_pit')
      .insert({
        nip: tylkoCyfry(nip),
        rok,
        dane: DatabaseService.pitZachowaj(normalizeDanePit(value), normalizeDanePit(null)),
        created_at: now,
        created_by: who,
        updated_at: now,
        updated_by: who,
      })
      .select('*')
      .single();
    if (error) throw DatabaseService.pitError('addPodatekPit', error);
    return DatabaseService.pitRow(data);
  }

  /**
   * Save an edited community; the filed marks and the download records are kept
   * from the stored row — as it is when the write lands (see casUpdate) — and so
   * are the fields this version of the app does not know.
   */
  async setPodatekPit(id: number, nip: string, value: PitDane, who: string): Promise<PodatekPit> {
    const result = await this.casUpdate<{ dane: unknown; updated_at: string }>(
      'podatki_pit',
      id,
      'dane',
      'setPodatekPit',
      (row) => ({
        nip: tylkoCyfry(nip),
        dane: DatabaseService.pitKeepUnknown(
          row.dane,
          DatabaseService.pitZachowaj(normalizeDanePit(value), normalizeDanePit(row.dane)),
        ),
        updated_by: who,
      }),
      { returning: '*', mapError: (error) => DatabaseService.pitError('setPodatekPit', error) },
    );
    if (!result?.written) throw new AppError('pitGone');
    return DatabaseService.pitRow(result.written);
  }

  /** PIT data over the stored object: unknown keys kept at the top, on each person (by `klucz`) and on the PIT-4R. */
  private static pitKeepUnknown(raw: unknown, dane: PitDane): PitDane {
    const stored = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
    return keepUnknownKeys(raw, {
      ...dane,
      osoby: keepUnknownItems(stored.osoby, dane.osoby, 'klucz'),
      pit4r: dane.pit4r ? keepUnknownKeys(stored.pit4r, dane.pit4r) : null,
    });
  }

  /**
   * Store data the app itself worked out (Excel read back) — the amounts as given, the filed marks, downloads
   * and sends as stored when the write lands: the Excel was read moments ago, and a send recorded meanwhile
   * must not be wiped by it.
   */
  async zapiszDanePit(id: number, dane: PitDane, who: string): Promise<PodatekPit> {
    const result = await this.casUpdate<{ dane: unknown; updated_at: string }>(
      'podatki_pit',
      id,
      'dane',
      'zapiszDanePit',
      (row) => ({
        dane: DatabaseService.pitKeepUnknown(row.dane, DatabaseService.pitZachowaj(normalizeDanePit(dane), normalizeDanePit(row.dane))),
        updated_by: who,
      }),
      { returning: '*', mapError: (error) => DatabaseService.pitError('zapiszDanePit', error) },
    );
    if (!result?.written) throw new AppError('pitGone');
    return DatabaseService.pitRow(result.written);
  }

  /**
   * Change the sends and the filed mark of PIT documents of one row — every send, its answer, the UPO pass and
   * a person's settling go through here, under casUpdate (the row also takes the form's saves and downloads).
   * `zmiana` gets each document named in `klucze` (a person's key, null = the PIT-4R) as stored at the moment
   * of writing — null when it is no longer there — and returns its new sends and mark, or null to leave it.
   * It may run more than once (a lost race is read again), so it must not count anything outside itself.
   * Null when the row is gone.
   */
  async zmienWysylkiPit(
    wierszId: number,
    klucze: (string | null)[],
    op: string,
    zmiana: (
      klucz: string | null,
      dokument: { cel: 1 | 2; wysylki: EDeklaracjeWysylka[]; zlozone: PitZlozone | null } | null,
    ) => { wysylki: EDeklaracjeWysylka[]; zlozone: PitZlozone | null } | null,
  ): Promise<PodatekPit | null> {
    const result = await this.casUpdate<any>(
      'podatki_pit',
      wierszId,
      '*',
      op,
      (row) => {
        const stored = normalizeDanePit(row.dane);
        let zmienione = false;
        const nowe = new Map<string | null, { wysylki: EDeklaracjeWysylka[]; zlozone: PitZlozone | null }>();
        for (const klucz of klucze) {
          const doc = klucz === null ? stored.pit4r : (stored.osoby.find(o => o.klucz === klucz) ?? null);
          const po = zmiana(klucz, doc ? { cel: doc.cel, wysylki: doc.wysylki, zlozone: doc.zlozone } : null);
          if (po && doc) {
            nowe.set(klucz, po);
            zmienione = true;
          }
        }
        if (!zmienione) return null;
        const dane: PitDane = {
          ...stored,
          osoby: stored.osoby.map(o => {
            const po = nowe.get(o.klucz);
            return po ? { ...o, wysylki: po.wysylki, zlozone: po.zlozone } : o;
          }),
          pit4r: stored.pit4r && nowe.has(null) ? { ...stored.pit4r, ...nowe.get(null)! } : stored.pit4r,
        };
        return { dane: DatabaseService.pitKeepUnknown(row.dane, dane) };
      },
      { stamp: 'note', returning: '*' },
    );
    if (!result) return null;
    return DatabaseService.pitRow(result.written ?? result.row);
  }

  async deletePodatekPit(id: number): Promise<void> {
    const { error } = await getSupabase().from('podatki_pit').delete().eq('id', id);
    if (error) throw new Error(`deletePodatekPit: ${error.message}`);
  }

  /**
   * Note the files made of documents of one row: the entries go on the person's list (`klucz`) or on the
   * PIT-4R's (`klucz` null).
   */
  async recordPitPliki(
    id: number,
    wpisy: { klucz: string | null; entry: PodatekPobranie }[],
  ): Promise<void> {
    if (wpisy.length === 0) return;
    // Appended to the lists as they are when the write lands (see casUpdate).
    await this.casUpdate<{ dane: unknown; updated_at: string }>(
      'podatki_pit',
      id,
      'dane',
      'recordPitPliki',
      (row) => {
        const stored = normalizeDanePit(row.dane);
        const dane: PitDane = {
          ...stored,
          osoby: stored.osoby.map(o => {
            const moje = wpisy.filter(w => w.klucz === o.klucz).map(w => w.entry);
            return moje.length > 0 ? { ...o, pobrania: [...o.pobrania, ...moje] } : o;
          }),
          pit4r: stored.pit4r
            ? {
                ...stored.pit4r,
                pobrania: [...stored.pit4r.pobrania, ...wpisy.filter(w => w.klucz === null).map(w => w.entry)],
              }
            : null,
        };
        return { dane: DatabaseService.pitKeepUnknown(row.dane, dane) };
      },
      { stamp: 'note' },
    );
  }

  /**
   * Mark documents as filed with the tax office (`zlozone` set) or take the mark off (null). Documents are
   * (row, person key | null for the PIT-4R). Returns the rows as they now are.
   */
  async setPitZlozone(
    dokumenty: { wierszId: number; klucz: string | null }[],
    zlozone: PitZlozone | null,
  ): Promise<PodatekPit[]> {
    const ids = [...new Set(dokumenty.map(d => d.wierszId))];
    if (ids.length === 0) return [];
    // Read in one go; each row is then written under casUpdate, so a download
    // noted on it meanwhile is kept rather than overwritten.
    const rows = await this.readByIds('podatki_pit', ids, 'setPitZlozone');
    const out: PodatekPit[] = [];
    for (const slice of DatabaseService.chunk(rows, 10)) {
      const results = await Promise.all(
        slice.map(initial =>
          this.casUpdate<any>(
            'podatki_pit',
            initial.id,
            '*',
            'setPitZlozone',
            row => {
              const stored = normalizeDanePit(row.dane);
              const moje = dokumenty.filter(d => d.wierszId === row.id);
              const dane: PitDane = {
                ...stored,
                osoby: stored.osoby.map(o => (moje.some(d => d.klucz === o.klucz) ? { ...o, zlozone } : o)),
                pit4r:
                  stored.pit4r && moje.some(d => d.klucz === null) ? { ...stored.pit4r, zlozone } : stored.pit4r,
              };
              return { dane: DatabaseService.pitKeepUnknown(row.dane, dane) };
            },
            { stamp: 'note', initial, returning: '*' },
          ),
        ),
      );
      for (const result of results) {
        if (result) out.push(DatabaseService.pitRow(result.written ?? result.row));
      }
    }
    return out;
  }

  /**
   * Add communities a year does not have yet (import). A community (NIP) the year already holds is left
   * as it is — never overwritten. Returns how many were added and how many skipped.
   */
  async addPodatkiPitBrakujace(
    rekordy: { nip: string; rok: number; dane: PitDane }[],
    who: string,
  ): Promise<{ dodane: number; istniejace: number }> {
    const existing = new Set((await this.getPodatkiPit()).map(p => `${p.nip}|${p.rok}`));
    const now = new Date().toISOString();
    const nowe = rekordy.map(r => ({ ...r, nip: tylkoCyfry(r.nip) })).filter(r => !existing.has(`${r.nip}|${r.rok}`));
    await this.insertChunked(
      'podatki_pit',
      nowe.map(r => ({
        nip: r.nip,
        rok: r.rok,
        dane: normalizeDanePit(r.dane),
        created_at: now,
        created_by: who,
        updated_at: now,
        updated_by: who,
      })),
    );
    return { dodane: nowe.length, istniejace: rekordy.length - nowe.length };
  }

  /** Start year `naRok` from `zRoku`: every community of `zRoku` the new year lacks gets a draft with the same people. */
  async przeniesPitNaRok(zRoku: number, naRok: number, who: string): Promise<number> {
    const zrodlo = (await this.getPodatkiPit()).filter(p => p.rok === zRoku);
    const { dodane } = await this.addPodatkiPitBrakujace(
      zrodlo.map(p => ({ nip: p.nip, rok: naRok, dane: daneNaKolejnyRokPit(p.dane) })),
      who,
    );
    return dodane;
  }

  /* ------------------------------- Podatki — ZUS ------------------------------- */

  private static zusRow(r: any): PodatekZusPlatnik {
    return {
      id: r.id,
      nip: r.nip ?? '',
      dane: normalizeDaneZusPlatnika(r.dane),
      createdAt: r.created_at ?? '',
      createdBy: r.created_by ?? '',
      updatedAt: r.updated_at ?? '',
      updatedBy: r.updated_by ?? '',
    };
  }

  private static zusRozliczenieRow(r: any): PodatekZusRozliczenie {
    return {
      id: r.id,
      nip: r.nip ?? '',
      okres: r.okres ?? '',
      identyfikator: r.identyfikator ?? 1,
      dane: normalizeDaneRozliczenia(r.dane),
      createdAt: r.created_at ?? '',
      createdBy: r.created_by ?? '',
      updatedAt: r.updated_at ?? '',
      updatedBy: r.updated_by ?? '',
    };
  }

  /** A second payer of one NIP, or a second set of one month and identifier — the unique keys say no. */
  private static zusError(op: string, kod: 'zusTaken' | 'zusRozliczenieTaken', error: { code?: string; message: string }): Error {
    return error.code === '23505' ? new AppError(kod) : new Error(`${op}: ${error.message}`);
  }

  /** Every payer of the ZUS register, in the order they were added. */
  async getPodatkiZus(): Promise<PodatekZusPlatnik[]> {
    const rows = await fetchAllPaged<any>('getPodatkiZus', (from, to) =>
      getSupabase().from('podatki_zus').select('*').order('id', { ascending: true }).range(from, to),
    );
    return rows.map(DatabaseService.zusRow);
  }

  /** Every monthly set of every payer — newest month first, versions in order. */
  async getPodatkiZusRozliczenia(): Promise<PodatekZusRozliczenie[]> {
    const rows = await fetchAllPaged<any>('getPodatkiZusRozliczenia', (from, to) =>
      getSupabase()
        .from('podatki_zus_rozliczenia')
        .select('*')
        .order('okres', { ascending: false })
        .order('identyfikator', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to),
    );
    return rows.map(DatabaseService.zusRozliczenieRow);
  }

  /**
   * What a save from the screen must not overwrite: the "sent" marks and the downloads of each title and family
   * member, kept from the stored row (they are written by their own calls).
   */
  private static zusZachowaj(nowe: ZusPlatnikDane, zapisane: ZusPlatnikDane): ZusPlatnikDane {
    const osoby = new Map(zapisane.ubezpieczeni.map((o) => [o.klucz, o]));
    return {
      ...nowe,
      ubezpieczeni: nowe.ubezpieczeni.map((o) => {
        const stara = osoby.get(o.klucz);
        const tytuly = new Map((stara?.tytuly ?? []).map((t) => [t.klucz, t]));
        const czlonkowie = new Map((stara?.czlonkowie ?? []).map((c) => [c.klucz, c]));
        return {
          ...o,
          tytuly: o.tytuly.map((t) => {
            const s = tytuly.get(t.klucz);
            return { ...t, zgloszenie: s?.zgloszenie ?? null, wyrejestrowanie: s?.wyrejestrowanie ?? null, pobrania: s?.pobrania ?? [] };
          }),
          czlonkowie: o.czlonkowie.map((c) => {
            const s = czlonkowie.get(c.klucz);
            return { ...c, zgloszenie: s?.zgloszenie ?? null, wyrejestrowanie: s?.wyrejestrowanie ?? null, pobrania: s?.pobrania ?? [] };
          }),
        };
      }),
    };
  }

  /** ZUS data over the stored object: unknown keys kept at the top, on each person, title and family member. */
  private static zusKeepUnknown(raw: unknown, dane: ZusPlatnikDane): ZusPlatnikDane {
    const stored = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
    const storedOsoby = new Map<string, Record<string, unknown>>();
    if (Array.isArray(stored.ubezpieczeni)) {
      for (const o of stored.ubezpieczeni) if (o && typeof o === 'object' && typeof o.klucz === 'string') storedOsoby.set(o.klucz, o);
    }
    const ubezpieczeni = keepUnknownItems(stored.ubezpieczeni, dane.ubezpieczeni, 'klucz').map((o) => {
      const s = storedOsoby.get(o.klucz) ?? {};
      return { ...o, tytuly: keepUnknownItems(s.tytuly, o.tytuly, 'klucz'), czlonkowie: keepUnknownItems(s.czlonkowie, o.czlonkowie, 'klucz') };
    });
    return keepUnknownKeys(raw, { ...dane, ubezpieczeni });
  }

  async addPodatekZus(nip: string, value: ZusPlatnikDane, who: string): Promise<PodatekZusPlatnik> {
    const now = new Date().toISOString();
    const { data, error } = await getSupabase()
      .from('podatki_zus')
      .insert({
        nip: tylkoCyfry(nip),
        dane: DatabaseService.zusZachowaj(normalizeDaneZusPlatnika(value), normalizeDaneZusPlatnika(null)),
        created_at: now,
        created_by: who,
        updated_at: now,
        updated_by: who,
      })
      .select('*')
      .single();
    if (error) throw DatabaseService.zusError('addPodatekZus', 'zusTaken', error);
    return DatabaseService.zusRow(data);
  }

  /**
   * Save an edited payer; the marks and downloads stay as stored when the write lands (see casUpdate).
   * With `expectedUpdatedAt` (what the form loaded) a payer someone else EDITED meanwhile is refused —
   * notes (a download, a filing mark) only move the version by a millisecond each, so those do not count.
   */
  async setPodatekZus(id: number, value: ZusPlatnikDane, who: string, expectedUpdatedAt?: string | null): Promise<PodatekZusPlatnik> {
    const result = await this.casUpdate<{ dane: unknown; updated_at: string }>(
      'podatki_zus',
      id,
      'dane',
      'setPodatekZus',
      (row) => {
        const loaded = expectedUpdatedAt ? Date.parse(expectedUpdatedAt) : NaN;
        const stored = Date.parse(row.updated_at);
        if (Number.isFinite(loaded) && Number.isFinite(stored) && stored - loaded > ZUS_NOTE_TOLERANCE_MS) {
          this.invalidateTable('podatki_zus');
          throw new AppError('concurrentEdit');
        }
        return DatabaseService.zusSaveValues(row, value, who);
      },
      { returning: '*', mapError: (error) => DatabaseService.zusError('setPodatekZus', 'zusTaken', error) },
    );
    if (!result?.written) throw new AppError('zusGone');
    return DatabaseService.zusRow(result.written);
  }

  private static zusSaveValues(row: { dane: unknown }, value: ZusPlatnikDane, who: string): Record<string, unknown> {
    return {
      dane: DatabaseService.zusKeepUnknown(row.dane, DatabaseService.zusZachowaj(normalizeDaneZusPlatnika(value), normalizeDaneZusPlatnika(row.dane))),
      updated_by: who,
    };
  }

  /** The payer and every monthly set of its NIP. */
  async deletePodatekZus(id: number): Promise<void> {
    // The payer row goes last: it is what the list shows and what holds the NIP,
    // so a step that fails leaves a payer whose delete can simply be repeated —
    // not monthly sets nobody can reach any more.
    const { data, error: readError } = await getSupabase().from('podatki_zus').select('nip').eq('id', id);
    if (readError) throw new Error(`deletePodatekZus: ${readError.message}`);
    const nip = (data ?? [])[0]?.nip;
    if (nip) {
      const { error: e2 } = await getSupabase().from('podatki_zus_rozliczenia').delete().eq('nip', nip);
      if (e2) throw new Error(`deletePodatekZus (rozliczenia): ${e2.message}`);
      const { error: e3 } = await getSupabase().from('podatki_zus_wysylki').delete().eq('nip', nip);
      if (e3) throw new Error(`deletePodatekZus (wysyłki): ${e3.message}`);
    }
    const { error } = await getSupabase().from('podatki_zus').delete().eq('id', id);
    if (error) throw new Error(`deletePodatekZus: ${error.message}`);
  }

  async addZusRozliczenie(nip: string, okres: string, identyfikator: number, value: ZusRozliczenieDane, who: string): Promise<PodatekZusRozliczenie> {
    const now = new Date().toISOString();
    const { data, error } = await getSupabase()
      .from('podatki_zus_rozliczenia')
      .insert({
        nip: tylkoCyfry(nip),
        okres,
        identyfikator,
        dane: { ...normalizeDaneRozliczenia(value), wyslane: null, pobrania: [] },
        created_at: now,
        created_by: who,
        updated_at: now,
        updated_by: who,
      })
      .select('*')
      .single();
    if (error) throw DatabaseService.zusError('addZusRozliczenie', 'zusRozliczenieTaken', error);
    return DatabaseService.zusRozliczenieRow(data);
  }

  /** Save an edited month; its "sent" mark and downloads stay as stored. */
  async setZusRozliczenie(id: number, value: ZusRozliczenieDane, who: string): Promise<PodatekZusRozliczenie> {
    const result = await this.casUpdate<{ dane: unknown; updated_at: string }>(
      'podatki_zus_rozliczenia',
      id,
      'dane',
      'setZusRozliczenie',
      (row) => {
        const stored = normalizeDaneRozliczenia(row.dane);
        return {
          dane: keepUnknownKeys(row.dane, { ...normalizeDaneRozliczenia(value), wyslane: stored.wyslane, pobrania: stored.pobrania }),
          updated_by: who,
        };
      },
      { returning: '*' },
    );
    if (!result?.written) throw new AppError('zusRozliczenieGone');
    return DatabaseService.zusRozliczenieRow(result.written);
  }

  async deleteZusRozliczenie(id: number): Promise<void> {
    const { error } = await getSupabase().from('podatki_zus_rozliczenia').delete().eq('id', id);
    if (error) throw new Error(`deleteZusRozliczenie: ${error.message}`);
  }

  /** Apply `zmien` to the stored data of each payer in `wpisy` (by id), under casUpdate. */
  private async zmienZusPlatnikow<W extends { platnikId: number }>(
    wpisy: W[],
    op: string,
    zmien: (dane: ZusPlatnikDane, moje: W[]) => ZusPlatnikDane,
  ): Promise<PodatekZusPlatnik[]> {
    const ids = [...new Set(wpisy.map((w) => w.platnikId))];
    const out: PodatekZusPlatnik[] = [];
    for (const id of ids) {
      const result = await this.casUpdate<{ dane: unknown; updated_at: string }>(
        'podatki_zus',
        id,
        'dane',
        op,
        (row) => ({ dane: DatabaseService.zusKeepUnknown(row.dane, zmien(normalizeDaneZusPlatnika(row.dane), wpisy.filter((w) => w.platnikId === id))) }),
        { stamp: 'note', returning: '*' },
      );
      if (result?.written) out.push(DatabaseService.zusRow(result.written));
    }
    return out;
  }

  /** Note the files made of registrations (on the title / family member) and of monthly sets. */
  async recordZusPliki(
    rejestr: { platnikId: number; kluczOsoby: string; klucz: string; entry: PodatekPobranie }[],
    rozliczenia: { rozliczenieId: number; entry: PodatekPobranie }[],
  ): Promise<void> {
    if (rejestr.length > 0) {
      await this.zmienZusPlatnikow(rejestr, 'recordZusPliki', (dane, moje) => ({
        ...dane,
        ubezpieczeni: dane.ubezpieczeni.map((o) => ({
          ...o,
          tytuly: o.tytuly.map((t) => {
            const nowe = moje.filter((w) => w.kluczOsoby === o.klucz && w.klucz === t.klucz).map((w) => w.entry);
            return nowe.length > 0 ? { ...t, pobrania: [...t.pobrania, ...nowe] } : t;
          }),
          czlonkowie: o.czlonkowie.map((c) => {
            const nowe = moje.filter((w) => w.kluczOsoby === o.klucz && w.klucz === c.klucz).map((w) => w.entry);
            return nowe.length > 0 ? { ...c, pobrania: [...c.pobrania, ...nowe] } : c;
          }),
        })),
      }));
    }
    for (const id of [...new Set(rozliczenia.map((r) => r.rozliczenieId))]) {
      await this.casUpdate<{ dane: unknown; updated_at: string }>(
        'podatki_zus_rozliczenia',
        id,
        'dane',
        'recordZusPliki',
        (row) => {
          const stored = normalizeDaneRozliczenia(row.dane);
          const nowe = rozliczenia.filter((r) => r.rozliczenieId === id).map((r) => r.entry);
          return { dane: keepUnknownKeys(row.dane, { ...stored, pobrania: [...stored.pobrania, ...nowe] }) };
        },
        { stamp: 'note' },
      );
    }
  }

  /**
   * Mark documents as sent to ZUS (`znak`) or take the mark off (null): registrations on their title / family
   * member, monthly sets on the set. Returns what the rows now are.
   */
  async setZusWyslane(
    rejestr: { platnikId: number; typ: 'z' | 'w' | 'c'; kluczOsoby: string; klucz: string; zdarzenie?: 'z' | 'w' }[],
    rozliczenia: number[],
    znak: ZusZnak | null,
  ): Promise<{ platnicy: PodatekZusPlatnik[]; rozliczenia: PodatekZusRozliczenie[] }> {
    const platnicy = await this.zmienZusPlatnikow(rejestr, 'setZusWyslane', (dane, moje) => ({
      ...dane,
      ubezpieczeni: dane.ubezpieczeni.map((o) => ({
        ...o,
        tytuly: o.tytuly.map((t) => {
          const m = moje.filter((w) => w.kluczOsoby === o.klucz && w.klucz === t.klucz);
          return {
            ...t,
            zgloszenie: m.some((w) => w.typ === 'z') ? znak : t.zgloszenie,
            wyrejestrowanie: m.some((w) => w.typ === 'w') ? znak : t.wyrejestrowanie,
          };
        }),
        czlonkowie: o.czlonkowie.map((c) => {
          const m = moje.filter((w) => w.typ === 'c' && w.kluczOsoby === o.klucz && w.klucz === c.klucz);
          return {
            ...c,
            zgloszenie: m.some((w) => w.zdarzenie === 'z') ? znak : c.zgloszenie,
            wyrejestrowanie: m.some((w) => w.zdarzenie === 'w') ? znak : c.wyrejestrowanie,
          };
        }),
      })),
    }));
    const zmienione: PodatekZusRozliczenie[] = [];
    for (const id of [...new Set(rozliczenia)]) {
      const result = await this.casUpdate<{ dane: unknown; updated_at: string }>(
        'podatki_zus_rozliczenia',
        id,
        'dane',
        'setZusWyslane',
        (row) => ({ dane: keepUnknownKeys(row.dane, { ...normalizeDaneRozliczenia(row.dane), wyslane: znak }) }),
        { stamp: 'note', returning: '*' },
      );
      if (result?.written) zmienione.push(DatabaseService.zusRozliczenieRow(result.written));
    }
    return { platnicy, rozliczenia: zmienione };
  }

  private static zusWysylkaRow(r: any): ZusWysylka {
    return {
      id: r.id,
      nip: r.nip ?? '',
      okres: r.okres ?? '',
      dokument: r.dokument ?? '',
      srodowisko: normalizeZusSrodowisko(r.srodowisko),
      at: r.at ?? '',
      ...normalizeDaneWysylki(r.dane),
    };
  }

  /** The row of a send: the columns the queries and the unique index read, the rest in `dane`. */
  private static zusWysylkaKolumny(w: Omit<ZusWysylka, 'id'>) {
    const { nip, okres, dokument, srodowisko, at, ...dane } = w;
    return {
      nip,
      okres,
      dokument,
      klucz: kluczWysylki(dokument, w.identyfikator),
      srodowisko,
      aktywna: blokujeDokument({ ...w, id: 0 }),
      at,
      dane,
    };
  }

  /** Every send of documents to ZUS, oldest first. */
  async getZusWysylki(): Promise<ZusWysylka[]> {
    const rows = await fetchAllPaged<any>('getZusWysylki', (from, to) =>
      getSupabase().from('podatki_zus_wysylki').select('*').order('id', { ascending: true }).range(from, to),
    );
    return rows.map(DatabaseService.zusWysylkaRow);
  }

  /**
   * Record a send before it goes. Null when another production send of the same document is still in the
   * air or waiting for its confirmation — the unique index says so, even for one made on another computer a
   * moment ago.
   */
  async dodajZusWysylke(w: Omit<ZusWysylka, 'id'>): Promise<ZusWysylka | null> {
    const { data, error } = await getSupabase()
      .from('podatki_zus_wysylki')
      .insert({ ...DatabaseService.zusWysylkaKolumny(w), updated_at: new Date().toISOString() })
      .select('*')
      .single();
    if (error?.code === '23505') return null;
    if (error) throw new Error(`dodajZusWysylke: ${error.message}`);
    return DatabaseService.zusWysylkaRow(data);
  }

  /**
   * Change a stored send: `zmien` gets it as stored now and returns the new one (null = leave it). Under
   * casUpdate, so the automat writing a confirmation and a person settling the send never lose each other's
   * word. Null when the send is gone.
   */
  async zmienZusWysylke(id: number, op: string, zmien: (w: ZusWysylka) => ZusWysylka | null): Promise<ZusWysylka | null> {
    let po: ZusWysylka | null = null;
    const result = await this.casUpdate<any>(
      'podatki_zus_wysylki',
      id,
      '*',
      op,
      (row) => {
        const teraz = DatabaseService.zusWysylkaRow(row);
        const nowa = zmien(teraz);
        po = nowa ?? teraz;
        if (!nowa) return null;
        const { aktywna, dane } = DatabaseService.zusWysylkaKolumny(nowa);
        return { aktywna, dane: keepUnknownKeys(row.dane, dane) };
      },
      { stamp: 'note', returning: '*' },
    );
    if (!result) return null;
    return result.written ? DatabaseService.zusWysylkaRow(result.written) : po;
  }

  /**
   * Write what an import of KEDU files worked out: new payers inserted, the ones it added people or titles to
   * replaced with the merged data (read and merged moments before — a save landing in between wins and the
   * import's additions to that payer are lost, which the summary then shows as fewer additions), months added.
   */
  async zapiszImportZus(
    nowi: { nip: string; dane: ZusPlatnikDane }[],
    zmienieni: { id: number; dane: ZusPlatnikDane; updatedAt: string }[],
    rozliczenia: { nip: string; okres: string; identyfikator: number; dane: ZusRozliczenieDane }[],
    who: string,
  ): Promise<{ dodaniPlatnicy: number; zmienieniPlatnicy: number; dodaneRozliczenia: number }> {
    const now = new Date().toISOString();
    await this.insertChunked(
      'podatki_zus',
      nowi.map((p) => ({ nip: p.nip, dane: normalizeDaneZusPlatnika(p.dane), created_at: now, created_by: who, updated_at: now, updated_by: who })),
    );
    let zmienieniPlatnicy = 0;
    for (const p of zmienieni) {
      try {
        const result = await this.casUpdate<{ dane: unknown; updated_at: string }>(
          'podatki_zus',
          p.id,
          'dane',
          'zapiszImportZus',
          (row) => ({ dane: DatabaseService.zusKeepUnknown(row.dane, normalizeDaneZusPlatnika(p.dane)), updated_by: who }),
          { expectedUpdatedAt: p.updatedAt },
        );
        if (result?.written) zmienieniPlatnicy += 1;
      } catch (error: unknown) {
        if (!(error instanceof AppError)) throw error;
        log.warn('[ZUS] import: a payer changed meanwhile — its additions were not written');
      }
    }
    // A month written meanwhile (same payer, month and identifier) is skipped by the unique key.
    let dodaneRozliczenia = 0;
    for (const slice of DatabaseService.chunk(rozliczenia, 200)) {
      const { data, error } = await getSupabase()
        .from('podatki_zus_rozliczenia')
        .upsert(
          slice.map((r) => ({
            nip: r.nip,
            okres: r.okres,
            identyfikator: r.identyfikator,
            dane: normalizeDaneRozliczenia(r.dane),
            created_at: now,
            created_by: who,
            updated_at: now,
            updated_by: who,
          })),
          { onConflict: 'nip,okres,identyfikator', ignoreDuplicates: true },
        )
        .select('id');
      if (error) throw new Error(`zapiszImportZus: ${error.message}`);
      dodaneRozliczenia += (data ?? []).length;
    }
    return { dodaniPlatnicy: nowi.length, zmienieniPlatnicy, dodaneRozliczenia };
  }

  /* ------------------------------ Podatki — CIT-8 ------------------------------ */

  private static citRow(r: any): PodatekCit {
    return {
      id: r.id,
      adresNazwa: r.adres_nazwa ?? '',
      rok: r.rok,
      dane: normalizeDaneCit(r.dane),
      createdAt: r.created_at ?? '',
      createdBy: r.created_by ?? '',
      updatedAt: r.updated_at ?? '',
      updatedBy: r.updated_by ?? '',
    };
  }

  /** A second return of one community and year — the unique key says no. */
  private static citError(op: string, error: { code?: string; message: string }): Error {
    return error.code === '23505'
      ? new AppError('citTaken')
      : new Error(`${op}: ${error.message}`);
  }

  /** Every year's returns — newest year first, then in the order they were added. */
  async getPodatkiCit(): Promise<PodatekCit[]> {
    const rows = await fetchAllPaged<any>('getPodatkiCit', (from, to) =>
      getSupabase()
        .from('podatki_cit')
        .select('*')
        .order('rok', { ascending: false })
        .order('id', { ascending: true })
        .range(from, to),
    );
    return rows.map(DatabaseService.citRow);
  }

  async getPodatekCit(id: number): Promise<PodatekCit | null> {
    const { data, error } = await getSupabase().from('podatki_cit').select('*').eq('id', id).maybeSingle();
    if (error) throw new Error(`getPodatekCit: ${error.message}`);
    return data ? DatabaseService.citRow(data) : null;
  }

  async addPodatekCit(adresNazwa: string, rok: number, value: PodatekCitDane, who: string): Promise<PodatekCit> {
    const now = new Date().toISOString();
    const { data, error } = await getSupabase()
      .from('podatki_cit')
      .insert({
        adres_nazwa: adresNazwa,
        rok,
        dane: { ...normalizeDaneCit(value), pobrania: [], zlozone: null },
        created_at: now,
        created_by: who,
        updated_at: now,
        updated_by: who,
      })
      .select('*')
      .single();
    if (error) throw DatabaseService.citError('addPodatekCit', error);
    return DatabaseService.citRow(data);
  }

  /** Tries of a read-modify-write of a return before giving up on a row that keeps changing under it. */
  private static readonly CIT_PROBY = 5;

  /**
   * Every change of a return's `dane` goes through here — the form's save, a download, a send and its
   * answer, the UPO automat (which runs on every computer), the filed tick: read the row, apply `zmiana` to
   * what is stored NOW, and write only if nobody wrote in between (`updated_at` as read — every write here
   * moves it). Lost the race: read again and apply the change again. Writing back a whole JSON read
   * seconds earlier let one computer's save wipe another's send record — and with it the refId, the UPO and
   * the guard against a second filing. `zmiana` returns null when there is nothing to write; the result is
   * the row as written (or as found), null when the row is gone. `kto` also stamps `updated_by` — only the
   * form's save does, the rest is the app's own bookkeeping.
   */
  private async zmienDaneCit(
    id: number,
    op: string,
    zmiana: (stored: PodatekCit) => PodatekCitDane | null,
    kto?: string,
  ): Promise<PodatekCit | null> {
    for (let proba = 0; proba < DatabaseService.CIT_PROBY; proba += 1) {
      const stored = await this.getPodatekCit(id);
      if (!stored) return null;
      const dane = zmiana(stored);
      if (!dane) return stored;
      // A new stamp, never the one read — two writes under one stamp would both pass the check.
      let teraz = new Date().toISOString();
      const byl = Date.parse(stored.updatedAt);
      if (Number.isFinite(byl) && Date.parse(teraz) <= byl) teraz = new Date(byl + 1).toISOString();
      const { data, error } = await getSupabase()
        .from('podatki_cit')
        .update({ dane, updated_at: teraz, ...(kto !== undefined ? { updated_by: kto } : {}) })
        .eq('id', id)
        // The stamp exactly as Postgres gave it (microseconds and all), never re-serialized.
        .eq('updated_at', stored.updatedAt)
        .select('*');
      if (error) throw DatabaseService.citError(op, error);
      if (data && data.length > 0) return DatabaseService.citRow(data[0]);
      await new Promise((r) => setTimeout(r, 50 + Math.random() * 150 * (proba + 1)));
    }
    log.warn(`[DB] ${op}: gave up after repeated writes lost to another computer`);
    throw new AppError('citChangedMeanwhile');
  }

  /** Save an edited return; the download record, the sends and the "filed" tick are kept from the stored row. */
  async setPodatekCit(id: number, value: PodatekCitDane, who: string): Promise<PodatekCit> {
    const dane = normalizeDaneCit(value);
    const po = await this.zmienDaneCit(
      id,
      'setPodatekCit',
      // What the main process records (files, sends, the filed tick) is never the form's to overwrite —
      // taken from the row as it is at the moment of writing, so a send made meanwhile stays.
      (stored) => ({ ...dane, pobrania: stored.dane.pobrania, wysylki: stored.dane.wysylki, zlozone: stored.dane.zlozone }),
      who,
    );
    if (!po) throw new AppError('citGone');
    return po;
  }

  async deletePodatekCit(id: number): Promise<void> {
    const { error } = await getSupabase().from('podatki_cit').delete().eq('id', id);
    if (error) throw new Error(`deletePodatekCit: ${error.message}`);
  }

  /** Note a downloaded PDF of a return. */
  async recordPodatekCitPobranie(id: number, plik: string, who: string, podpis?: PodpisSlad): Promise<void> {
    const entry: PodatekPobranie = { at: new Date().toISOString(), by: who, plik, ...(podpis ? { podpis } : {}) };
    await this.zmienDaneCit(id, 'recordPodatekCitPobranie', (stored) => ({
      ...stored.dane,
      pobrania: [...stored.dane.pobrania, entry],
    }));
  }

  /**
   * Record a send BEFORE it goes to the gateway, if `blokada` — asked about the row as it is at the moment
   * of writing — lets it: the record is both the lock against a second computer sending the same return
   * (it finds this one, `niepewna`, and holds back) and the trace of a send the app may not live to see
   * answered. Null `rek` = the return is gone; a `powod` = held back, nothing written.
   */
  async rezerwujPodatekCitWysylke(
    id: number,
    wysylka: EDeklaracjeWysylka,
    blokada: (stored: PodatekCit) => string | null,
  ): Promise<{ rek: PodatekCit | null; powod: string | null }> {
    const stan: { powod: string | null } = { powod: null };
    const rek = await this.zmienDaneCit(id, 'rezerwujPodatekCitWysylke', (stored) => {
      stan.powod = blokada(stored);
      return stan.powod ? null : { ...stored.dane, wysylki: [...stored.dane.wysylki, wysylka] };
    });
    return { rek, powod: stan.powod };
  }

  /** The gateway's answer to a send recorded by `rezerwujPodatekCitWysylke` (found by its `at`). */
  async zakonczPodatekCitWysylke(
    id: number,
    at: string,
    wynik: Pick<EDeklaracjeWysylka, 'refId' | 'status' | 'opis' | 'niepewna'>,
  ): Promise<PodatekCit | null> {
    return this.zmienDaneCit(id, 'zakonczPodatekCitWysylke', (stored) => {
      if (!stored.dane.wysylki.some((w) => w.at === at)) return null;
      const wysylki = stored.dane.wysylki.map((w) => {
        if (w.at !== at) return w;
        const po: EDeklaracjeWysylka = { ...w, refId: wynik.refId, status: wynik.status, opis: wynik.opis };
        // An answer settles what a person may have guessed meanwhile; still none keeps the send uncertain.
        if (wynik.niepewna) return po;
        delete po.niepewna;
        delete po.rozstrzygnieta;
        return po;
      });
      return { ...stored.dane, wysylki };
    });
  }

  /**
   * The gateway's later answer about a send (found by its refId): status, and the UPO once there is one. A
   * production UPO also ticks the return as filed — the office has it, by the gateway's own receipt; a 200
   * that came without the UPO itself ticks nothing.
   */
  async updatePodatekCitWysylka(
    id: number,
    refId: string,
    zmiana: Pick<EDeklaracjeWysylka, 'status' | 'opis' | 'sprawdzono' | 'upo'>,
    who: string,
  ): Promise<PodatekCit | null> {
    return this.zmienDaneCit(id, 'updatePodatekCitWysylka', (stored) => {
      const wyslana = stored.dane.wysylki.find((w) => w.refId === refId);
      if (!wyslana) return null;
      const wysylki = stored.dane.wysylki.map((w) => (w.refId === refId ? { ...w, ...zmiana } : w));
      const zlozone =
        wyslana.srodowisko === 'prod' && zmiana.status === 200 && zmiana.upo?.tresc && !stored.dane.zlozone
          ? { at: new Date().toISOString(), by: who }
          : stored.dane.zlozone;
      return { ...stored.dane, wysylki, zlozone };
    });
  }

  /**
   * A person settles a send (found by its `at`): an uncertain one did not reach the gateway (`nie_dotarla`
   * — it stops blocking) or did (`dotarla` — on production that ticks the return as filed, like a UPO); a
   * send stuck in progress is no longer waited for (`porzucona`). Anything else is refused: the send was
   * answered meanwhile, or settled by someone else.
   */
  async rozstrzygnijPodatekCitWysylke(
    id: number,
    at: string,
    jak: WysylkaRozstrzygniecie['jak'],
    who: string,
  ): Promise<PodatekCit> {
    const stan: { odmowa: AppErrorCode | null } = { odmowa: null };
    const po = await this.zmienDaneCit(id, 'rozstrzygnijPodatekCitWysylke', (stored) => {
      stan.odmowa = null;
      const w = stored.dane.wysylki.find((x) => x.at === at);
      if (!w) {
        stan.odmowa = 'citWysylkaGone';
        return null;
      }
      if (!(jak === 'porzucona' ? czekaNaUpo(w) : niepewnaOtwarta(w))) {
        stan.odmowa = 'citWysylkaSettled';
        return null;
      }
      const stamp = { at: new Date().toISOString(), by: who };
      const wysylki = stored.dane.wysylki.map((x) => (x.at === at ? { ...x, rozstrzygnieta: { ...stamp, jak } } : x));
      const zlozone = jak === 'dotarla' && w.srodowisko === 'prod' ? stored.dane.zlozone ?? stamp : stored.dane.zlozone;
      return { ...stored.dane, wysylki, zlozone };
    });
    if (!po) throw new AppError('citGone');
    if (stan.odmowa) throw new AppError(stan.odmowa);
    return po;
  }

  /**
   * Tick returns as filed with the tax office, or take the tick off. A row
   * already ticked keeps who ticked it and when. Returns the rows as they now are.
   */
  async setPodatkiCitZlozone(ids: number[], filed: boolean, who: string): Promise<PodatekCit[]> {
    if (ids.length === 0) return [];
    const stamp = { at: new Date().toISOString(), by: who };
    const out: PodatekCit[] = [];
    for (const slice of DatabaseService.chunk(ids, 10)) {
      const rows = await Promise.all(
        slice.map((id) =>
          this.zmienDaneCit(id, 'setPodatkiCitZlozone', (rek) =>
            !!rek.dane.zlozone === filed ? null : { ...rek.dane, zlozone: filed ? stamp : null },
          ),
        ),
      );
      for (const row of rows) if (row) out.push(row);
    }
    return out;
  }

  /**
   * Start year `naRok` from `zRoku`: every community of `zRoku` the new year
   * does not have yet gets a draft of its return — identification and signer
   * carried over, statement and decisions left to the new year.
   */
  async przeniesCitNaRok(zRoku: number, naRok: number, who: string): Promise<number> {
    const all = await this.getPodatkiCit();
    const have = new Set(all.filter((p) => p.rok === naRok).map((p) => p.adresNazwa));
    const now = new Date().toISOString();
    const nowe = all
      .filter((p) => p.rok === zRoku && !have.has(p.adresNazwa))
      .map((p) => ({
        adres_nazwa: p.adresNazwa,
        rok: naRok,
        dane: daneCitNaKolejnyRok(p.dane),
        created_at: now,
        created_by: who,
        updated_at: now,
        updated_by: who,
      }));
    await this.insertChunked('podatki_cit', nowe);
    return nowe.length;
  }

  /** The stored dictionary row, or null while the defaults are in use — for the backup. */
  private async getPodatkiCitUstawieniaRow(): Promise<PodatkiCitUstawienia | null> {
    const { data, error } = await getSupabase()
      .from('podatki_cit_ustawienia')
      .select('dane')
      .eq('id', 1)
      .maybeSingle();
    if (error) throw new Error(`getPodatkiCitUstawieniaRow: ${error.message}`);
    return data ? normalizeCitUstawienia((data as { dane?: unknown }).dane) : null;
  }

  /** The CIT dictionary; the built-in one until someone saves changes. */
  async getPodatkiCitUstawienia(): Promise<PodatkiCitUstawienia> {
    return (await this.getPodatkiCitUstawieniaRow()) ?? normalizeCitUstawienia(null);
  }

  async setPodatkiCitUstawienia(value: PodatkiCitUstawienia, who: string): Promise<PodatkiCitUstawienia> {
    const dane = normalizeCitUstawienia(value);
    const poprzedni = (await this.getPodatkiCitUstawieniaRow())?.slownik ?? [];
    dane.slownik = oznaczAutorowRegul(dane.slownik, poprzedni, who, new Date().toISOString());
    const { error } = await getSupabase()
      .from('podatki_cit_ustawienia')
      .upsert({ id: 1, dane, updated_at: new Date().toISOString(), updated_by: who });
    if (error) throw new Error(`setPodatkiCitUstawienia: ${error.message}`);
    return dane;
  }

  // ------------------------------ Pozwy sądowe ------------------------------

  private static pozewRow(r: any): Pozew {
    return {
      id: r.id,
      adresNazwa: r.adres_nazwa ?? '',
      dane: normalizePozewDane(r.dane),
      createdAt: r.created_at ?? '',
      createdBy: r.created_by ?? '',
      updatedAt: r.updated_at ?? '',
      updatedBy: r.updated_by ?? '',
    };
  }

  /**
   * The list's rows: who, where, the case and the last result's totals — read
   * straight out of the JSON, so the list never carries every entry's imported
   * files and interest periods.
   */
  async getPozwySkrot(): Promise<PozewSkrot[]> {
    const rows = await fetchAllPaged<any>('getPozwySkrot', (from, to) =>
      getSupabase()
        .from('pozwy_sadowe')
        .select(
          'id, adres_nazwa, created_at, created_by, updated_at, updated_by, ' +
            'dluznik:dane->dluznik, tryb:dane->>tryb, status:dane->>status, statusy:dane->statusy, ' +
            'wezwanie:dane->>wezwanieData, ' +
            'sygnatura:dane->postepowanie->>sadSygnatura, obliczono:dane->wynik->>obliczono, ' +
            'naleznosc:dane->wynik->wynik->naleznoscGlowna, odsetki:dane->wynik->wynik->odsetki, ' +
            'odKiedy:dane->wynik->wynik->>odKiedy, doKiedy:dane->wynik->wynik->>doKiedy, ' +
            'naDzien:dane->wynik->wynik->>odsetkiNaDzien, ' +
            'gotowy:dane->wynik->wynik->gotowy, pobrania:dane->pobrania',
        )
        .order('updated_at', { ascending: false })
        .range(from, to),
    );
    return rows.map((r): PozewSkrot => {
      const { dluznik: dl, status, statusy } = normalizePozewDane({ dluznik: r.dluznik, status: r.status, statusy: r.statusy });
      const liczba = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
      const pobrania = Array.isArray(r.pobrania) ? r.pobrania : [];
      const ost = pobrania[pobrania.length - 1];
      return {
        id: r.id,
        adresNazwa: r.adres_nazwa ?? '',
        dluznik: dl,
        tryb: (['epu', 'nakazowe', 'upominawcze'].includes(r.tryb) ? r.tryb : '') as PozewSkrot['tryb'],
        status,
        statusZmiana: statusy[statusy.length - 1] ?? null,
        wezwanieData: r.wezwanie ?? '',
        sadSygnatura: r.sygnatura ?? '',
        obliczono: r.obliczono ?? null,
        naleznoscGlowna: liczba(r.naleznosc),
        odsetki: liczba(r.odsetki),
        odKiedy: r.odKiedy ?? null,
        doKiedy: r.doKiedy ?? null,
        odsetkiNaDzien: r.naDzien ?? null,
        gotowy: typeof r.gotowy === 'boolean' ? r.gotowy : null,
        ostatniePobranie: ost && typeof ost.at === 'string' ? ost.at : null,
        createdAt: r.created_at ?? '',
        createdBy: r.created_by ?? '',
        updatedAt: r.updated_at ?? '',
        updatedBy: r.updated_by ?? '',
      };
    });
  }

  /** Every entry whole — the backup's read. */
  async getPozwy(): Promise<Pozew[]> {
    const rows = await fetchAllPaged<any>('getPozwy', (from, to) =>
      getSupabase().from('pozwy_sadowe').select('*').order('id', { ascending: true }).range(from, to),
    );
    return rows.map(DatabaseService.pozewRow);
  }

  async getPozew(id: number): Promise<Pozew | null> {
    return (await this.getPozewZRewizja(id))?.pozew ?? null;
  }

  /**
   * The entry with its write revision — `dane.rev`, raised by every write (the
   * form, the status, a download). `updated_at` is the form's own stamp and a
   * status or a download leaves it alone, so it cannot tell two such writes
   * apart; the revision can. Null on a row no write has touched since it was made.
   */
  private async getPozewZRewizja(id: number): Promise<{ pozew: Pozew; rev: number | null } | null> {
    const { data, error } = await getSupabase().from('pozwy_sadowe').select('*').eq('id', id).maybeSingle();
    if (error) throw new Error(`getPozew: ${error.message}`);
    if (!data) return null;
    const rev = data.dane && typeof data.dane.rev === 'number' && Number.isFinite(data.dane.rev) ? data.dane.rev : null;
    return { pozew: DatabaseService.pozewRow(data), rev };
  }

  /** The update only lands on the row still at revision `rev`. */
  private static naRewizji<Q extends { eq: (c: string, v: string) => Q; is: (c: string, v: null) => Q }>(
    query: Q,
    rev: number | null,
  ): Q {
    return rev === null ? query.is('dane->rev', null) : query.eq('dane->>rev', String(rev));
  }

  private static czekajPrzedPonowieniem(proba: number): Promise<void> {
    return new Promise((r) => setTimeout(r, 50 + Math.random() * 150 * (proba + 1)));
  }

  async addPozew(adresNazwa: string, dane: PozewDane, who: string): Promise<Pozew> {
    const now = new Date().toISOString();
    const { data, error } = await getSupabase()
      .from('pozwy_sadowe')
      .insert({
        adres_nazwa: adresNazwa,
        dane: { ...normalizePozewDane(dane), pobrania: [] },
        created_at: now,
        created_by: who,
        updated_at: now,
        updated_by: who,
      })
      .select('*')
      .single();
    if (error) throw new Error(`addPozew: ${error.message}`);
    return DatabaseService.pozewRow(data);
  }

  /**
   * Save the form. Written only over the row as the form read it (`updated_at`):
   * a save made meanwhile on another computer is never overwritten — the user
   * reopens the entry instead. The download record is the main process's and is
   * kept from the stored row.
   */
  async setPozew(id: number, adresNazwa: string, dane: PozewDane, wczytano: string, who: string): Promise<Pozew> {
    for (let proba = 0; proba < 5; proba += 1) {
      const odczyt = await this.getPozewZRewizja(id);
      if (!odczyt) throw new AppError('pozewGone');
      const { pozew: stored, rev } = odczyt;
      if (stored.updatedAt !== wczytano) throw new AppError('pozewChangedMeanwhile');
      let teraz = new Date().toISOString();
      const byl = Date.parse(stored.updatedAt);
      if (Number.isFinite(byl) && Date.parse(teraz) <= byl) teraz = new Date(byl + 1).toISOString();
      const { data, error } = await DatabaseService.naRewizji(
        getSupabase()
          .from('pozwy_sadowe')
          .update({
            adres_nazwa: adresNazwa,
            // Downloads and the status are written on their own (recordPozewPobranie, setPozewStatus), never by the form.
            dane: {
              ...normalizePozewDane(dane),
              pobrania: stored.dane.pobrania,
              status: stored.dane.status,
              statusy: stored.dane.statusy,
              rev: (rev ?? 0) + 1,
            },
            updated_at: teraz,
            updated_by: who,
          })
          .eq('id', id)
          .eq('updated_at', stored.updatedAt),
        rev,
      ).select('*');
      if (error) throw new Error(`setPozew: ${error.message}`);
      if (data && data.length > 0) return DatabaseService.pozewRow(data[0]);
      // A status or a download slipped in (the form's stamp is checked again on the next read).
      await DatabaseService.czekajPrzedPonowieniem(proba);
    }
    throw new AppError('pozewChangedMeanwhile');
  }

  async deletePozew(id: number): Promise<void> {
    const { error } = await getSupabase().from('pozwy_sadowe').delete().eq('id', id);
    if (error) throw new Error(`deletePozew: ${error.message}`);
  }

  /**
   * The case's status, set on its own (the list's dropdown, the entry's status
   * cards) — written onto what is stored now with the change appended to its
   * history, retried when another write slipped in. Like a download it leaves
   * the entry's "changed" stamp alone, so a form open elsewhere still saves.
   */
  async setPozewStatus(id: number, status: PozewStatus, who: string): Promise<Pozew> {
    for (let proba = 0; proba < 5; proba += 1) {
      const odczyt = await this.getPozewZRewizja(id);
      if (!odczyt) throw new AppError('pozewGone');
      const { pozew: stored, rev } = odczyt;
      if (stored.dane.status === status) return stored;
      const dane = {
        ...stored.dane,
        status,
        statusy: [...stored.dane.statusy, { status, at: new Date().toISOString(), by: who }],
        rev: (rev ?? 0) + 1,
      };
      const { data, error } = await DatabaseService.naRewizji(
        getSupabase().from('pozwy_sadowe').update({ dane }).eq('id', id),
        rev,
      ).select('*');
      if (error) throw new Error(`setPozewStatus: ${error.message}`);
      if (data && data.length > 0) return DatabaseService.pozewRow(data[0]);
      await DatabaseService.czekajPrzedPonowieniem(proba);
    }
    throw new AppError('pozewChangedMeanwhile');
  }

  /** Note a downloaded card — appended to what is stored now, retried when another write slipped in. */
  async recordPozewPobranie(id: number, plik: string, who: string): Promise<void> {
    for (let proba = 0; proba < 5; proba += 1) {
      const odczyt = await this.getPozewZRewizja(id);
      if (!odczyt) return;
      const { pozew: stored, rev } = odczyt;
      const dane = {
        ...stored.dane,
        pobrania: [...stored.dane.pobrania, { at: new Date().toISOString(), by: who, plik }],
        rev: (rev ?? 0) + 1,
      };
      const { data, error } = await DatabaseService.naRewizji(
        getSupabase().from('pozwy_sadowe').update({ dane }).eq('id', id),
        rev,
      ).select('id');
      if (error) throw new Error(`recordPozewPobranie: ${error.message}`);
      if (data && data.length > 0) return;
      await DatabaseService.czekajPrzedPonowieniem(proba);
    }
    log.warn('[DB] recordPozewPobranie: gave up after repeated writes lost to another computer');
  }

  private static pozwyStawkaRow(r: any): PozwyStawkaZapis {
    return {
      id: r.id,
      obowiazujeOd: String(r.obowiazuje_od ?? '').slice(0, 10),
      stopaReferencyjna: Number(r.stopa_referencyjna),
      stawka: Number(r.stawka),
      zrodlo: r.zrodlo ?? 'nbp',
      pobranoAt: r.pobrano_at ?? null,
      sprawdzonoAt: r.sprawdzono_at ?? null,
    };
  }

  /** The stored statutory-interest periods, oldest first. */
  async getPozwyStawki(): Promise<PozwyStawkaZapis[]> {
    const { data, error } = await getSupabase()
      .from('pozwy_stawki')
      .select('*')
      .order('obowiazuje_od', { ascending: true });
    if (error) throw new Error(`getPozwyStawki: ${error.message}`);
    return (data ?? []).map(DatabaseService.pozwyStawkaRow);
  }

  /** The stored table with when NBP last confirmed it (the oldest confirmation among its rows). */
  async getPozwyStawkiStan(): Promise<PozwyStawkiStan> {
    const rows = await this.getPozwyStawki();
    const potwierdzenia = rows.map((r) => r.sprawdzonoAt);
    const sprawdzono = potwierdzenia.length > 0 && potwierdzenia.every(Boolean) ? (potwierdzenia as string[]).sort()[0] : null;
    return {
      stawki: rows.map(({ obowiazujeOd, stopaReferencyjna, stawka }) => ({ obowiazujeOd, stopaReferencyjna, stawka })),
      sprawdzono,
    };
  }

  /**
   * Make the stored table NBP's, as just read: new periods added, changed ones
   * corrected, ones NBP no longer gives removed — and every row stamped as
   * confirmed now. A changed or removed period is logged (it should never happen).
   */
  async zapiszStawkiNbp(stawki: PozwyStawka[], at: string): Promise<PozwyStawkiStan> {
    const stare = await this.getPozwyStawki();
    const nowe = new Map(stawki.map((s) => [s.obowiazujeOd, s] as const));
    for (const s of stare) {
      const n = nowe.get(s.obowiazujeOd);
      if (!n) log.warn(`[DB] pozwy_stawki: NBP no longer gives the period from ${s.obowiazujeOd} — removed`);
      else if (n.stawka !== s.stawka || n.stopaReferencyjna !== s.stopaReferencyjna) {
        log.warn(`[DB] pozwy_stawki: the period from ${s.obowiazujeOd} changed: ${s.stawka}% → ${n.stawka}%`);
      }
    }
    const usun = stare.filter((s) => !nowe.has(s.obowiazujeOd)).map((s) => s.id);
    const poprzednie = new Map(stare.map((s) => [s.obowiazujeOd, s] as const));
    const { error } = await getSupabase()
      .from('pozwy_stawki')
      .upsert(
        stawki.map((s) => {
          const byl = poprzednie.get(s.obowiazujeOd);
          const bezZmian = byl && byl.stawka === s.stawka && byl.stopaReferencyjna === s.stopaReferencyjna;
          return {
            obowiazuje_od: s.obowiazujeOd,
            stopa_referencyjna: s.stopaReferencyjna,
            stawka: s.stawka,
            zrodlo: 'nbp',
            pobrano_at: bezZmian ? byl!.pobranoAt ?? at : at,
            sprawdzono_at: at,
          };
        }),
        { onConflict: 'obowiazuje_od' },
      );
    if (error) throw new Error(`zapiszStawkiNbp: ${error.message}`);
    // Stale periods go only after NBP's are safely written: a failure between the two steps
    // leaves the table with a period too many, never with none.
    if (usun.length > 0) {
      const { error: deleteError } = await getSupabase().from('pozwy_stawki').delete().in('id', usun);
      if (deleteError) throw new Error(`zapiszStawkiNbp: ${deleteError.message}`);
    }
    return { stawki: [...stawki].sort((a, b) => a.obowiazujeOd.localeCompare(b.obowiazujeOd)), sprawdzono: at };
  }

  /** Every library row with its statement — for the backup and the CIT dictionary review. */
  async getSprawozdaniaFull(): Promise<SprawozdanieZapisane[]> {
    const rows = await fetchAllPaged<any>('getSprawozdaniaFull', (from, to) =>
      getSupabase()
        .from('zebrania_sprawozdania')
        .select(`${SPRAWOZDANIE_LISTA_COLS}, dane`)
        .order('id', { ascending: true })
        .range(from, to),
    );
    return rows.map(DatabaseService.sprawozdanieZapisaneRow);
  }

  private static zebraniaWspolnotaRow(r: any): ZebraniaWspolnota {
    const u = r.udzialy && typeof r.udzialy === 'object' ? r.udzialy : null;
    return {
      adresNazwa: r.adres_nazwa ?? '',
      vdomNr: r.vdom_nr ?? null,
      udzialy: u ? { miastoM2: Number(u.miastoM2) || 0, pozytkiM2: Number(u.pozytkiM2) || 0 } : null,
      updatedAt: r.updated_at ?? '',
      updatedBy: r.updated_by ?? '',
    };
  }

  async getZebraniaWspolnoty(): Promise<ZebraniaWspolnota[]> {
    const rows = await fetchAllPaged<any>('getZebraniaWspolnoty', (from, to) =>
      getSupabase().from('zebrania_wspolnoty').select('*').order('adres_nazwa').range(from, to),
    );
    return rows.map(DatabaseService.zebraniaWspolnotaRow);
  }

  /**
   * Remember a community's vDom number and/or ownership split. Only the fields
   * passed are written, so saving the split never forgets the number.
   */
  async setZebraniaWspolnota(
    adresNazwa: string,
    patch: { vdomNr?: number | null; udzialy?: ZebraniaWspolnota['udzialy'] },
    who: string,
  ): Promise<void> {
    const nazwa = adresNazwa.trim();
    if (!nazwa) throw new AppError('zebranieNoAdres');
    const row: Record<string, unknown> = { adres_nazwa: nazwa, updated_at: new Date().toISOString(), updated_by: who };
    if (patch.vdomNr !== undefined) row.vdom_nr = patch.vdomNr;
    if (patch.udzialy !== undefined) {
      row.udzialy = patch.udzialy
        ? { miastoM2: Number(patch.udzialy.miastoM2) || 0, pozytkiM2: Number(patch.udzialy.pozytkiM2) || 0 }
        : null;
    }
    const { error } = await getSupabase().from('zebrania_wspolnoty').upsert(row, { onConflict: 'adres_nazwa' });
    if (error) throw new Error(`setZebraniaWspolnota: ${error.message}`);
  }

  /** The stored settings row, or null while the defaults are in use — for the backup. */
  private async getZebraniaUstawieniaRow(): Promise<ZebraniaUstawienia | null> {
    const { data, error } = await getSupabase()
      .from('zebrania_ustawienia')
      .select('dane')
      .eq('id', 1)
      .maybeSingle();
    if (error) throw new Error(`getZebraniaUstawieniaRow: ${error.message}`);
    return data ? normalizeUstawienia((data as { dane?: unknown }).dane) : null;
  }

  /** The module's settings; the built-in defaults until someone saves them. */
  async getZebraniaUstawienia(): Promise<ZebraniaUstawienia> {
    const { data, error } = await getSupabase()
      .from('zebrania_ustawienia')
      .select('dane')
      .eq('id', 1)
      .maybeSingle();
    if (error) throw new Error(`getZebraniaUstawienia: ${error.message}`);
    return normalizeUstawienia((data as { dane?: unknown } | null)?.dane ?? null);
  }

  async setZebraniaUstawienia(value: ZebraniaUstawienia, who: string): Promise<void> {
    const { error } = await getSupabase()
      .from('zebrania_ustawienia')
      .upsert({ id: 1, dane: normalizeUstawienia(value), updated_at: new Date().toISOString(), updated_by: who });
    if (error) throw new Error(`setZebraniaUstawienia: ${error.message}`);
  }

  // ------------------ Pulpit: thresholds for stuck tasks ------------------

  /** The stored row, or null while the defaults are in use — for the backup. */
  private async getPulpitUstawieniaRow(): Promise<PulpitUstawienia | null> {
    const { data, error } = await getSupabase()
      .from('pulpit_ustawienia')
      .select('todoDni:todo_dni, inProgressDni:in_progress_dni, updatedAt:updated_at, updatedBy:updated_by')
      .eq('id', 1)
      .maybeSingle();
    if (error) throw new Error(`getPulpitUstawieniaRow: ${error.message}`);
    return data ? normalizujUstawieniaPulpitu(data as Partial<PulpitUstawienia>) : null;
  }

  /** The team's thresholds; the built-in defaults until an admin saves them (or a restore left no row). */
  async getPulpitUstawienia(): Promise<PulpitUstawienia> {
    return (await this.getPulpitUstawieniaRow()) ?? normalizujUstawieniaPulpitu(null);
  }

  async setPulpitUstawienia(zmiana: { todoDni: unknown; inProgressDni: unknown }, who: string): Promise<PulpitUstawienia> {
    const value = normalizujUstawieniaPulpitu(zmiana as Partial<PulpitUstawienia>);
    const { error } = await getSupabase().from('pulpit_ustawienia').upsert({
      id: 1,
      todo_dni: value.todoDni,
      in_progress_dni: value.inProgressDni,
      updated_at: new Date().toISOString(),
      updated_by: who,
    });
    if (error) throw new Error(`setPulpitUstawienia: ${error.message}`);
    return this.getPulpitUstawienia();
  }

  // ------------------ Księgowania: priorities and notes ------------------

  /** Every priority — or only those of `fromMonthKey` (`YYYY-MM`) and later (the notifier's window). */
  async getKsiegowaniaPriorytety(fromMonthKey?: string): Promise<KsiegowaniePriorytet[]> {
    const rows = await fetchAllPaged<any>('getKsiegowaniaPriorytety', (from, to) => {
      let query = getSupabase().from('ksiegowania_priorytety').select(KS_PRIORYTET_COLS);
      if (fromMonthKey) query = query.gte('month_key', fromMonthKey);
      return query
        .order('month_key', { ascending: false })
        .order('position', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to);
    });
    return rows.map(r => ({
      ...r,
      adresId: r.adresId ?? null,
      notatka: r.notatka ?? '',
      notatkaBy: r.notatkaBy ?? '',
      mentions: DatabaseService.komentarzMentions(r.mentions),
      createdBy: r.createdBy ?? '',
    })) as KsiegowaniePriorytet[];
  }

  async getKsiegowaniaPrzypisania(): Promise<KsiegowaniePrzypisanie[]> {
    const rows = await fetchAllPaged<any>('getKsiegowaniaPrzypisania', (from, to) =>
      getSupabase()
        .from('ksiegowania_przypisania')
        .select(KS_PRZYPISANIE_COLS)
        .order('month_key', { ascending: false })
        .order('id', { ascending: true })
        .range(from, to),
    );
    return rows.map(r => ({
      ...r,
      adresId: r.adresId ?? null,
      assignedBy: r.assignedBy ?? '',
    })) as KsiegowaniePrzypisanie[];
  }

  /**
   * Who posts this community in this month. One row per (month, community):
   * a new person replaces the old one, and `email: null` removes the row —
   * the community is unassigned again.
   */
  async setKsiegowaniePrzypisanie(
    monthKey: string,
    adresId: number | null,
    adresNazwa: string,
    email: string | null,
    assignedBy: string,
  ): Promise<KsiegowaniePrzypisanie | null> {
    const nazwa = adresNazwa.trim();
    if (!/^\d{4}-\d{2}$/.test(monthKey)) throw new AppError('monthInvalid');
    if (!nazwa) throw new AppError('ksAssignmentNeedsAdres');
    const mailbox = email?.trim() ?? '';
    if (!mailbox) {
      const { error } = await getSupabase()
        .from('ksiegowania_przypisania')
        .delete()
        .eq('month_key', monthKey)
        .eq('adres_nazwa', nazwa);
      if (error) throw new Error(`setKsiegowaniePrzypisanie: ${error.message}`);
      return null;
    }
    const { data, error } = await getSupabase()
      .from('ksiegowania_przypisania')
      .upsert(
        {
          month_key: monthKey,
          adres_id: adresId,
          adres_nazwa: nazwa,
          email: mailbox,
          assigned_by: assignedBy,
          assigned_at: new Date().toISOString(),
        },
        { onConflict: 'month_key,adres_nazwa' },
      )
      .select(KS_PRZYPISANIE_COLS)
      .single();
    return unwrap(data, error, 'setKsiegowaniePrzypisanie') as unknown as KsiegowaniePrzypisanie;
  }

  async getKsiegowaniaNieksiegowalne(): Promise<KsiegowanieNieksiegowalne[]> {
    const rows = await fetchAllPaged<any>('getKsiegowaniaNieksiegowalne', (from, to) =>
      getSupabase()
        .from('ksiegowania_nieksiegowalne')
        .select(KS_NIEKSIEGOWALNE_COLS)
        .order('month_key', { ascending: false })
        .order('id', { ascending: true })
        .range(from, to),
    );
    return rows.map(r => DatabaseService.nieksiegowalneRow(r));
  }

  private static nieksiegowalneRow(r: any): KsiegowanieNieksiegowalne {
    return { ...r, adresId: r.adresId ?? null, createdBy: r.createdBy ?? '' } as KsiegowanieNieksiegowalne;
  }

  /**
   * Mark a community "nieksięgowalna" for a month. One row per (month,
   * community): one somebody has just marked keeps their mark — two people
   * marking at once is not an error.
   */
  async addKsiegowanieNieksiegowalne(
    monthKey: string,
    adresId: number | null,
    adresNazwa: string,
    by: string,
  ): Promise<KsiegowanieNieksiegowalne> {
    const nazwa = adresNazwa.trim();
    if (!/^\d{4}-\d{2}$/.test(monthKey)) throw new AppError('monthInvalid');
    if (!nazwa) throw new AppError('ksNieksiegowalneNeedsAdres');
    const { data, error } = await getSupabase()
      .from('ksiegowania_nieksiegowalne')
      .insert({ month_key: monthKey, adres_id: adresId, adres_nazwa: nazwa, created_by: by })
      .select(KS_NIEKSIEGOWALNE_COLS)
      .single();
    if (error && (error as { code?: string }).code === '23505') {
      const existing = await getSupabase()
        .from('ksiegowania_nieksiegowalne')
        .select(KS_NIEKSIEGOWALNE_COLS)
        .eq('month_key', monthKey)
        .eq('adres_nazwa', nazwa)
        .single();
      return DatabaseService.nieksiegowalneRow(
        unwrap(existing.data, existing.error, 'addKsiegowanieNieksiegowalne (już oznaczona)'),
      );
    }
    return DatabaseService.nieksiegowalneRow(unwrap(data, error, 'addKsiegowanieNieksiegowalne'));
  }

  /** Take the mark off — the community is posted as usual that month again. */
  async removeKsiegowanieNieksiegowalne(monthKey: string, adresNazwa: string): Promise<void> {
    const { error } = await getSupabase()
      .from('ksiegowania_nieksiegowalne')
      .delete()
      .eq('month_key', monthKey)
      .eq('adres_nazwa', adresNazwa.trim());
    if (error) throw new Error(`removeKsiegowanieNieksiegowalne: ${error.message}`);
  }

  // The booking audit's PDFs (supabase/ksiegowania-kontrole.sql). The rows are
  // written by scripts/booking-audit-pdf.ts; the app marks them done and
  // assigns them. Read with `*`: `przypisany_email` comes from a later file
  // (ksiegowania-kontrole-przypisania.sql), and naming it would take the whole
  // list, the marks and the backup's section down until that file is run.

  private static kontrolaRow(row: unknown): KsiegowanieKontrola {
    const r = (row ?? {}) as Record<string, unknown>;
    return {
      id: Number(r.id),
      email: String(r.email ?? ''),
      okres: String(r.okres ?? ''),
      nazwa: String(r.nazwa ?? ''),
      obiekt: String(r.obiekt ?? ''),
      rozmiar: Number(r.rozmiar) || 0,
      dodanyAt: String(r.dodany_at ?? ''),
      zrobioneAt: r.zrobione_at == null ? null : String(r.zrobione_at),
      zrobioneBy: String(r.zrobione_by ?? ''),
      ...('przypisany_email' in r ? { przypisanyEmail: r.przypisany_email ? String(r.przypisany_email) : null } : {}),
    };
  }

  /** Everyone's PDFs. Throws when the table is missing — the backup names that section as skipped. */
  async getKsiegowaniaKontrole(): Promise<KsiegowanieKontrola[]> {
    const rows = await fetchAllPaged<unknown>('getKsiegowaniaKontrole', (from, to) =>
      getSupabase()
        .from('ksiegowania_kontrole')
        .select('*')
        .order('id', { ascending: true })
        .range(from, to),
    );
    return rows.map(DatabaseService.kontrolaRow);
  }

  /** For the view: the PDFs, or "not there" while the SQL has not been run. */
  async getKsiegowaniaKontroleStan(): Promise<KsiegowaniaKontroleStan> {
    try {
      return { dostepne: true, kontrole: await this.getKsiegowaniaKontrole() };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      if (!isMissingRelationOrColumn(message)) throw error;
      return { dostepne: false, kontrole: [] };
    }
  }

  async getKsiegowanieKontrola(id: number): Promise<KsiegowanieKontrola | null> {
    const { data, error } = await getSupabase()
      .from('ksiegowania_kontrole')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) throw new Error(`getKsiegowanieKontrola: ${error.message}`);
    return data ? DatabaseService.kontrolaRow(data) : null;
  }

  async setKsiegowanieKontrolaDone(id: number, done: boolean, by: string): Promise<KsiegowanieKontrola> {
    const { data, error } = await getSupabase()
      .from('ksiegowania_kontrole')
      .update({ zrobione_at: done ? new Date().toISOString() : null, zrobione_by: done ? by : '' })
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (error) throw new Error(`setKsiegowanieKontrolaDone: ${error.message}`);
    if (!data) throw new AppError('ksKontrolaNieMa');
    return DatabaseService.kontrolaRow(data);
  }

  /** Who takes care of the PDF; an empty e-mail = nobody. */
  async setKsiegowanieKontrolaOsoba(id: number, email: string | null): Promise<KsiegowanieKontrola> {
    const { data, error } = await getSupabase()
      .from('ksiegowania_kontrole')
      .update({ przypisany_email: email?.trim() || null })
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (error) throw new Error(`setKsiegowanieKontrolaOsoba: ${error.message}`);
    if (!data) throw new AppError('ksKontrolaNieMa');
    return DatabaseService.kontrolaRow(data);
  }

  /**
   * Flag a community for a month. It joins the END of that month's queue — the
   * first one flagged is first, the next is second — which is the whole rule the
   * team asked for; moving it is the reorder dialog's job.
   *
   * Flagging twice is a no-op that returns the existing row: the table is unique
   * per (month, community), and two people clicking the flag at once should not
   * turn into an error for the second of them.
   */
  async addKsiegowaniePriorytet(
    monthKey: string,
    adresId: number | null,
    adresNazwa: string,
    notatka: string,
    createdBy: string,
  ): Promise<KsiegowaniePriorytet> {
    const nazwa = adresNazwa.trim();
    if (!/^\d{4}-\d{2}$/.test(monthKey)) throw new AppError('monthInvalid');
    if (!nazwa) throw new AppError('ksPriorytetNeedsAdres');

    const { data: existing, error: readError } = await getSupabase()
      .from('ksiegowania_priorytety')
      .select(KS_PRIORYTET_COLS)
      .eq('month_key', monthKey)
      .eq('adres_nazwa', nazwa)
      .maybeSingle();
    if (readError) throw new Error(`addKsiegowaniePriorytet (odczyt): ${readError.message}`);
    if (existing) return existing as unknown as KsiegowaniePriorytet;

    const { data: last, error: lastError } = await getSupabase()
      .from('ksiegowania_priorytety')
      .select('position')
      .eq('month_key', monthKey)
      .order('position', { ascending: false })
      .limit(1);
    if (lastError) throw new Error(`addKsiegowaniePriorytet (pozycja): ${lastError.message}`);
    const position = ((last?.[0] as { position: number } | undefined)?.position ?? 0) + 1;

    const { data, error } = await getSupabase()
      .from('ksiegowania_priorytety')
      .insert({
        month_key: monthKey,
        adres_id: adresId,
        adres_nazwa: nazwa,
        position,
        notatka: notatka.trim(),
        // The note is written by whoever flags it, so the notifier has an author
        // for it from the first moment.
        notatka_by: createdBy,
        created_by: createdBy,
      })
      .select(KS_PRIORYTET_COLS)
      .single();
    if (error && (error as { code?: string }).code === '23505') {
      // Somebody flagged it between the read above and this insert: theirs stands.
      const { data: raced, error: racedError } = await getSupabase()
        .from('ksiegowania_priorytety')
        .select(KS_PRIORYTET_COLS)
        .eq('month_key', monthKey)
        .eq('adres_nazwa', nazwa)
        .maybeSingle();
      if (racedError) throw new Error(`addKsiegowaniePriorytet (odczyt): ${racedError.message}`);
      if (raced) return raced as unknown as KsiegowaniePriorytet;
    }
    return unwrap(data, error, 'addKsiegowaniePriorytet') as unknown as KsiegowaniePriorytet;
  }

  /**
   * `by` is the mailbox of whoever wrote the note: the notifier skips a note its
   * own author wrote. `updated_at` is not enough for that — a reorder bumps it too.
   */
  async setKsiegowaniePriorytetNotatka(
    id: number,
    notatka: string,
    mentions: string[],
    by: string,
  ): Promise<void> {
    const text = notatka.trim();
    const { error } = await getSupabase()
      .from('ksiegowania_priorytety')
      .update({
        notatka: text,
        // An emptied note tags nobody.
        mentions: text ? DatabaseService.komentarzMentions(mentions) : [],
        notatka_by: by,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id);
    if (error) throw new Error(`setKsiegowaniePriorytetNotatka: ${error.message}`);
  }

  async removeKsiegowaniePriorytet(id: number): Promise<void> {
    const { error } = await getSupabase().from('ksiegowania_priorytety').delete().eq('id', id);
    if (error) throw new Error(`removeKsiegowaniePriorytet: ${error.message}`);
  }

  /**
   * Rewrite a month's queue to the given order: the first id becomes position 1,
   * and so on. Ids that do not belong to the month are ignored by the filter, so
   * a stale dialog cannot move another month's rows; a priority added by someone
   * else while the dialog was open is not in the list and keeps its own place,
   * which sorts it after the ones just numbered.
   */
  async reorderKsiegowaniaPriorytety(monthKey: string, orderedIds: number[]): Promise<void> {
    // A few writes at a time instead of one round trip after another. Not an
    // upsert: the ids are generated always, and a position is all that changes.
    const now = new Date().toISOString();
    const places = orderedIds.map((id, i) => ({ id, position: i + 1 }));
    for (const slice of DatabaseService.chunk(places, 10)) {
      const results = await Promise.all(
        slice.map(({ id, position }) =>
          getSupabase()
            .from('ksiegowania_priorytety')
            .update({ position, updated_at: now })
            .eq('id', id)
            .eq('month_key', monthKey),
        ),
      );
      const failed = results.find((r) => r.error);
      if (failed?.error) throw new Error(`reorderKsiegowaniaPriorytety: ${failed.error.message}`);
    }
  }

  async getKsiegowaniaUwagi(): Promise<KsiegowanieUwaga[]> {
    return this.readKsiegowaniaUwagi('getKsiegowaniaUwagi', (q) => q);
  }

  /** Notes newer than `afterId`, oldest first — the notifier's cursor (ids only grow). */
  async getKsiegowaniaUwagiAfter(afterId: number): Promise<KsiegowanieUwaga[]> {
    return this.readKsiegowaniaUwagi('getKsiegowaniaUwagiAfter', (q) => q.gt('id', afterId), true);
  }

  /** Notes that tag this mailbox — mentions are stored lower-cased, so the match is exact. */
  async getKsiegowaniaUwagiTagging(email: string): Promise<KsiegowanieUwaga[]> {
    const mailbox = email.trim().toLowerCase();
    if (!mailbox) return [];
    return this.readKsiegowaniaUwagi('getKsiegowaniaUwagiTagging', (q) => q.contains('mentions', [mailbox]));
  }

  /** Id of the newest note, or 0 — where the notifier's first poll starts from. */
  async getLatestKsiegowanieUwagaId(): Promise<number> {
    const { data, error } = await getSupabase()
      .from('ksiegowania_uwagi')
      .select('id')
      .order('id', { ascending: false })
      .limit(1);
    if (error) throw new Error(`getLatestKsiegowanieUwagaId: ${error.message}`);
    return (data?.[0] as { id: number } | undefined)?.id ?? 0;
  }

  private async readKsiegowaniaUwagi(
    context: string,
    filter: (query: any) => any,
    oldestFirst = false,
  ): Promise<KsiegowanieUwaga[]> {
    const rows = await fetchAllPaged<any>(context, (from, to) => {
      const query = filter(getSupabase().from('ksiegowania_uwagi').select(KS_UWAGA_COLS));
      return (oldestFirst
        ? query.order('id', { ascending: true })
        : query.order('created_at', { ascending: false }).order('id', { ascending: false })
      ).range(from, to);
    });
    return rows.map(r => ({
      ...r,
      adresId: r.adresId ?? null,
      mentions: DatabaseService.komentarzMentions(r.mentions),
      createdBy: r.createdBy ?? '',
      resolvedAt: r.resolvedAt ?? null,
      resolvedBy: r.resolvedBy ?? null,
    })) as KsiegowanieUwaga[];
  }

  async addKsiegowanieUwaga(
    adresId: number | null,
    adresNazwa: string,
    tresc: string,
    mentions: string[],
    createdBy: string,
  ): Promise<KsiegowanieUwaga> {
    const nazwa = adresNazwa.trim();
    const text = tresc.trim();
    if (!nazwa) throw new AppError('ksUwagaNeedsAdres');
    if (!text) throw new AppError('ksUwagaEmpty');
    const { data, error } = await getSupabase()
      .from('ksiegowania_uwagi')
      .insert({
        adres_id: adresId,
        adres_nazwa: nazwa,
        tresc: text,
        mentions: DatabaseService.komentarzMentions(mentions),
        created_by: createdBy,
      })
      .select(KS_UWAGA_COLS)
      .single();
    const row = unwrap(data, error, 'addKsiegowanieUwaga') as any;
    return { ...row, mentions: DatabaseService.komentarzMentions(row.mentions) } as KsiegowanieUwaga;
  }

  async updateKsiegowanieUwaga(id: number, tresc: string, mentions: string[]): Promise<void> {
    const text = tresc.trim();
    if (!text) throw new AppError('ksUwagaEmpty');
    const { error } = await getSupabase()
      .from('ksiegowania_uwagi')
      .update({ tresc: text, mentions: DatabaseService.komentarzMentions(mentions) })
      .eq('id', id);
    if (error) throw new Error(`updateKsiegowanieUwaga: ${error.message}`);
  }

  /** "Sprawa rozwiązana" — or back to open, which clears who resolved it. */
  async setKsiegowanieUwagaResolved(id: number, resolved: boolean, by: string): Promise<void> {
    const { error } = await getSupabase()
      .from('ksiegowania_uwagi')
      .update(
        resolved
          ? { resolved_at: new Date().toISOString(), resolved_by: by }
          : { resolved_at: null, resolved_by: null },
      )
      .eq('id', id);
    if (error) throw new Error(`setKsiegowanieUwagaResolved: ${error.message}`);
  }

  async deleteKsiegowanieUwaga(id: number): Promise<void> {
    const { error } = await getSupabase().from('ksiegowania_uwagi').delete().eq('id', id);
    if (error) throw new Error(`deleteKsiegowanieUwaga: ${error.message}`);
  }

  // ------------- Księgowania: files pinned by the folder scan -------------

  private static ksPlik(r: any): KsiegowaniePlik {
    return {
      ...r,
      errorMessage: r.errorMessage ?? null,
      adresId: r.adresId ?? null,
      accountNumber: r.accountNumber ?? null,
      accountTypeName: r.accountTypeName ?? null,
      bankId: r.bankId ?? null,
      bankName: r.bankName ?? null,
      converterId: r.converterId ?? null,
      originalName: r.originalName ?? null,
      fileSize: Number(r.fileSize ?? 0),
      periodFrom: r.periodFrom ?? null,
      periodTo: r.periodTo ?? null,
      statementFacts: normalizeStatementFacts(r.statementFacts),
      ignoredHashes: Array.isArray(r.ignoredHashes) ? r.ignoredHashes : [],
      scannedBy: r.scannedBy ?? null,
    } as KsiegowaniePlik;
  }

  /** Every pinned file, or one month's (`YYYY-MM`) when given. */
  async getKsiegowaniaPliki(monthKey?: string): Promise<KsiegowaniePlik[]> {
    const rows = await fetchAllPaged<any>('getKsiegowaniaPliki', (from, to) =>
      withKsPlikFacts(() => {
        let query = getSupabase().from('ksiegowania_pliki').select(ksPlikCols());
        if (monthKey) query = query.eq('month_key', monthKey);
        return query.order('month_key', { ascending: false }).order('id', { ascending: true }).range(from, to);
      }),
    );
    return rows.map(DatabaseService.ksPlik);
  }

  private static ksPlikRow(p: Omit<KsiegowaniePlik, 'id' | 'scannedAt'>): Record<string, unknown> {
    return {
      month_key: p.monthKey,
      kind: p.kind,
      status: p.status,
      error_message: p.errorMessage,
      adres_id: p.adresId,
      adres_nazwa: p.adresNazwa,
      account_number: p.accountNumber,
      account_type_name: p.accountTypeName,
      bank_id: p.bankId,
      bank_name: p.bankName,
      converter_id: p.converterId,
      rel_path: p.relPath,
      file_name: p.fileName,
      original_name: p.originalName,
      file_size: p.fileSize,
      file_mtime: p.fileMtime,
      file_hash: p.fileHash,
      ignored_hashes: p.ignoredHashes,
      period_from: p.periodFrom,
      period_to: p.periodTo,
      ...(ksPlikFactsColumn ? { statement_facts: p.statementFacts ?? null } : {}),
      scanned_by: p.scannedBy,
    };
  }

  async addKsiegowaniePlik(p: Omit<KsiegowaniePlik, 'id' | 'scannedAt'>): Promise<KsiegowaniePlik> {
    const { data, error } = await withKsPlikFacts(() =>
      getSupabase().from('ksiegowania_pliki').insert(DatabaseService.ksPlikRow(p)).select(ksPlikCols()).single(),
    );
    return DatabaseService.ksPlik(unwrap(data, error, 'addKsiegowaniePlik'));
  }

  /** Point a pinned row at another file (a newer version, a moved file) — the whole record is rewritten. */
  async replaceKsiegowaniePlik(id: number, p: Omit<KsiegowaniePlik, 'id' | 'scannedAt'>): Promise<KsiegowaniePlik> {
    const { data, error } = await withKsPlikFacts(() =>
      getSupabase()
        .from('ksiegowania_pliki')
        .update({ ...DatabaseService.ksPlikRow(p), scanned_at: new Date().toISOString() })
        .eq('id', id)
        .select(ksPlikCols())
        .single(),
    );
    return DatabaseService.ksPlik(unwrap(data, error, 'replaceKsiegowaniePlik'));
  }

  /**
   * Whether the statements' header facts can be stored (ksiegowania-salda.sql
   * has been run) — as the last read of each table found it. The backfill in
   * main downloads nothing it could not keep.
   */
  statementFactsStored(table: 'konwersje' | 'pliki'): boolean {
    return table === 'konwersje' ? this.konwersjeFactsColumn : ksPlikFactsColumn;
  }

  /** Record a pinned statement's header facts read afterwards (see the backfill in main). */
  async setKsiegowaniePlikFacts(id: number, facts: StatementFacts): Promise<void> {
    if (!ksPlikFactsColumn) return;
    const { error } = await getSupabase().from('ksiegowania_pliki').update({ statement_facts: facts }).eq('id', id);
    if (error && missingColumn(error.message, ['statement_facts'])) {
      ksPlikFactsColumn = false;
      return;
    }
    if (error) throw new Error(`setKsiegowaniePlikFacts: ${error.message}`);
  }

  /** Remember newer files the user chose not to swap in, so the scan stops offering them. */
  async setKsiegowaniePlikIgnored(id: number, hashes: string[]): Promise<void> {
    const { error } = await getSupabase()
      .from('ksiegowania_pliki')
      .update({ ignored_hashes: hashes })
      .eq('id', id);
    if (error) throw new Error(`setKsiegowaniePlikIgnored: ${error.message}`);
  }

  /** "Odepnij" — the record goes, the file stays where it is. */
  async deleteKsiegowaniePlik(id: number): Promise<void> {
    const { error } = await getSupabase().from('ksiegowania_pliki').delete().eq('id', id);
    if (error) throw new Error(`deleteKsiegowaniePlik: ${error.message}`);
  }

  // ------------------------ Notification switches ------------------------
  // One row per person (mailbox), in the cloud: the choice belongs to the
  // account, so it is the same on every machine the person signs in on.

  /** Only known notifications with a true/false — whatever else was sent is dropped. */
  private static notificationPrefsClean(value: unknown): NotificationPrefs {
    const out: NotificationPrefs = {};
    if (value && typeof value === 'object') {
      for (const def of NOTIFICATION_DEFS) {
        const v = (value as Record<string, unknown>)[def.id];
        if (typeof v === 'boolean') out[def.id] = v;
      }
    }
    return out;
  }

  /** What this person has flipped; nobody who never opened the list has a row. */
  async getNotificationPrefs(email: string): Promise<NotificationPrefs> {
    const { data, error } = await getSupabase()
      .from('notification_prefs')
      .select('prefs')
      .eq('email', email.trim().toLowerCase())
      .maybeSingle();
    if (error) throw new Error(`getNotificationPrefs: ${error.message}`);
    return DatabaseService.notificationPrefsClean(data?.prefs);
  }

  async getAllNotificationPrefs(): Promise<NotificationPrefsRow[]> {
    const { data, error } = await getSupabase()
      .from('notification_prefs')
      .select('email, prefs')
      .order('email', { ascending: true });
    if (error) throw new Error(`getAllNotificationPrefs: ${error.message}`);
    return (data ?? []).map(r => ({
      email: r.email as string,
      prefs: DatabaseService.notificationPrefsClean(r.prefs),
    }));
  }

  /** Flip one switch, keeping the person's others. */
  async setNotificationPref(email: string, id: NotificationId, enabled: boolean): Promise<void> {
    const key = email.trim().toLowerCase();
    if (!key) throw new AppError('notSignedIn');
    const prefs = { ...(await this.getNotificationPrefs(key)), [id]: enabled };
    const { error } = await getSupabase()
      .from('notification_prefs')
      .upsert({ email: key, prefs, updated_at: new Date().toISOString() });
    if (error) throw new Error(`setNotificationPref: ${error.message}`);
  }

  // ---------------------------- App config ----------------------------
  // Shared secrets/config living in Supabase (`app_config`, authenticated
  // read-only). Keeps API keys out of the publicly downloadable binaries.

  // ------------------- Pliki z historii w chmurze -------------------
  // The rows of `archiwum_pliki` (supabase/archiwum-pliki.sql); the bytes and
  // the queue are main/archiwum.ts's. Never cached: each read is a decision
  // about what to send, open or delete.

  /** Record a sent file — or move the row of the same file at the same place to the newer entry. */
  async zapiszArchiwumPlik(p: Omit<ArchiwumPlik, 'id' | 'dodanyAt'>): Promise<void> {
    const { error } = await getSupabase().rpc('archiwum_zapisz', {
      p_wiersz: {
        zrodlo: p.zrodlo,
        wpis: p.wpis,
        wpis_at: p.wpisAt,
        rola: p.rola,
        nazwa: p.nazwa,
        sciezka: p.sciezka,
        klucz: p.klucz,
        sha256: p.sha256,
        obiekt: p.obiekt,
        rozmiar: p.rozmiar,
        rozmiar_oryginalu: p.rozmiarOryginalu,
        gzip: p.gzip,
        adres_nazwa: p.adresNazwa,
        dodany_by: p.dodanyBy,
      },
    });
    if (error) throw new Error(`zapiszArchiwumPlik: ${error.message}`);
  }

  async getArchiwumPliki(): Promise<ArchiwumPlik[]> {
    const rows = await fetchAllPaged<any>('getArchiwumPliki', (from, to) =>
      getSupabase().from('archiwum_pliki').select(ARCHIWUM_PLIK_COLS).order('id', { ascending: true }).range(from, to),
    );
    return rows.map(DatabaseService.archiwumRow);
  }

  private static archiwumRow(r: any): ArchiwumPlik {
    return {
      id: r.id,
      zrodlo: r.zrodlo,
      wpis: r.wpis ?? '',
      wpisAt: r.wpisAt,
      rola: r.rola ?? '',
      nazwa: r.nazwa ?? '',
      sciezka: r.sciezka ?? '',
      klucz: r.klucz ?? '',
      sha256: r.sha256 ?? '',
      obiekt: r.obiekt ?? '',
      rozmiar: Number(r.rozmiar) || 0,
      rozmiarOryginalu: Number(r.rozmiarOryginalu) || 0,
      gzip: r.gzip === true,
      adresNazwa: r.adresNazwa ?? null,
      dodanyBy: r.dodanyBy ?? '',
      dodanyAt: r.dodanyAt,
    };
  }

  /** The newest file recorded under any of these keys — what "Otwórz" falls back to. */
  async findArchiwumPlik(klucze: string[]): Promise<ArchiwumPlik | null> {
    const keys = [...new Set(klucze.filter(Boolean))];
    if (keys.length === 0) return null;
    const { data, error } = await getSupabase()
      .from('archiwum_pliki')
      .select(ARCHIWUM_PLIK_COLS)
      .in('klucz', keys)
      .order('wpis_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(1);
    if (error) throw new Error(`findArchiwumPlik: ${error.message}`);
    const row = (data ?? [])[0];
    return row ? DatabaseService.archiwumRow(row) : null;
  }

  /** What a clean-up weighs: every row, by entry, with its object and size. */
  async getArchiwumWierszePorzadkow(zrodlo?: ArchiwumZrodlo): Promise<WierszPorzadkow[]> {
    const rows = await fetchAllPaged<any>('getArchiwumWierszePorzadkow', (from, to) => {
      let q = getSupabase().from('archiwum_pliki').select('id, wpis, wpisAt:wpis_at, obiekt, rozmiar');
      if (zrodlo) q = q.eq('zrodlo', zrodlo);
      return q.order('id', { ascending: true }).range(from, to);
    });
    return rows.map((r) => ({ id: r.id, wpis: r.wpis, wpisAt: r.wpisAt, obiekt: r.obiekt, rozmiar: Number(r.rozmiar) || 0 }));
  }

  /** Removes rows of `archiwum_pliki`; their objects go separately, once no row describes them. */
  async deleteArchiwumWiersze(ids: number[]): Promise<void> {
    for (const slice of DatabaseService.chunk(ids)) {
      const { error } = await getSupabase().from('archiwum_pliki').delete().in('id', slice);
      if (error) throw new Error(`deleteArchiwumWiersze: ${error.message}`);
    }
  }

  /** Which of these objects some row still describes — those must stay in the bucket. */
  async archiwumObiektyWUzyciu(obiekty: string[]): Promise<Set<string>> {
    const out = new Set<string>();
    for (const slice of DatabaseService.chunk([...new Set(obiekty)], 200)) {
      // Paged: one object can be described by several rows, so 200 objects may come to more than 1000 rows,
      // and an object cut off the answer would be deleted from the bucket while a row still points at it.
      const rows = await fetchAllPaged<{ obiekt: string }>('archiwumObiektyWUzyciu', (from, to) =>
        getSupabase().from('archiwum_pliki').select('obiekt').in('obiekt', slice).order('id', { ascending: true }).range(from, to),
      );
      for (const r of rows) out.add(r.obiekt);
    }
    return out;
  }

  /** Bytes per bucket, from Storage itself (orphans included) — what the plan's limit counts. */
  async getArchiwumZajetosc(): Promise<{ bucket: string; bajty: number; obiekty: number }[]> {
    const { data, error } = await getSupabase().rpc('archiwum_zajetosc');
    if (error) throw new Error(`getArchiwumZajetosc: ${error.message}`);
    return ((data ?? []) as any[]).map((r) => ({
      bucket: String(r.bucket ?? ''),
      bajty: Number(r.bajty) || 0,
      obiekty: Number(r.obiekty) || 0,
    }));
  }

  /** Objects of `archiwum` no row describes, older than a day. */
  async getArchiwumOsierocone(limit = 500): Promise<string[]> {
    const { data, error } = await getSupabase().rpc('archiwum_osierocone', { p_limit: limit });
    if (error) throw new Error(`getArchiwumOsierocone: ${error.message}`);
    return ((data ?? []) as unknown[]).map((r) => (typeof r === 'string' ? r : String((r as any)?.archiwum_osierocone ?? '')));
  }

  /** How many rows there are, and the oldest entry they belong to. */
  async getArchiwumPodsumowanie(): Promise<{ plikow: number; najstarszyWpis: string | null }> {
    const { data, error, count } = await getSupabase()
      .from('archiwum_pliki')
      .select('wpisAt:wpis_at', { count: 'exact' })
      .order('wpis_at', { ascending: true })
      .limit(1);
    if (error) throw new Error(`getArchiwumPodsumowanie: ${error.message}`);
    const first = ((data ?? []) as { wpisAt: string }[])[0];
    return { plikow: count ?? 0, najstarszyWpis: first?.wpisAt ?? null };
  }

  /** Several app_config values in one read; a key without a row is absent from the map. */
  async getAppConfigValues(keys: string[]): Promise<Map<string, string>> {
    const { data, error } = await getSupabase().from('app_config').select('key, value').in('key', keys);
    if (error) throw new Error(`getAppConfigValues: ${error.message}`);
    return new Map(((data ?? []) as { key: string; value: string }[]).map((r) => [r.key, r.value]));
  }

  /** Every key already in the cloud — so catching up skips what this or another computer sent. */
  async getArchiwumKlucze(): Promise<Set<string>> {
    const rows = await fetchAllPaged<any>('getArchiwumKlucze', (from, to) =>
      getSupabase().from('archiwum_pliki').select('klucz').order('id', { ascending: true }).range(from, to),
    );
    return new Set(rows.map((r) => String(r.klucz)));
  }

  async getAppConfigValue(key: string): Promise<string | null> {
    const { data, error } = await getSupabase()
      .from('app_config')
      .select('value')
      .eq('key', key)
      .maybeSingle();
    if (error) throw new Error(`getAppConfigValue(${key}): ${error.message}`);
    return (data as { value: string } | null)?.value ?? null;
  }

  // ----------------------------- Settings -----------------------------
  // Stay local to the machine — these are UI prefs, not shared data.

  getSetting(key: string): string | undefined {
    const settings = this.settingsStore.get('settings');
    return (settings as any)[key];
  }

  getSettings(): AppSettings {
    return this.settingsStore.get('settings');
  }

  /**
   * The Claude model to call, read at the call so a change in Settings applies
   * to the next request. Installs that predate the setting, or a value no build
   * serves any more, get the default.
   */
  getAiModel(): string {
    return resolveAiModel(this.getSetting('aiModel'));
  }

  /** The gateway to send to — an install that predates the setting, or any odd value, is on test. */
  getEDeklaracjeSrodowisko(): EDeklaracjeSrodowisko {
    return normalizeSrodowisko(this.getSetting('eDeklaracjeSrodowisko'));
  }

  /** ZUS's EWD service to send to — test unless switched, like the gateway above. */
  getZusSrodowisko(): ZusSrodowisko {
    return normalizeZusSrodowisko(this.getSetting('zusSrodowisko'));
  }

  setSetting(key: string, value: string): void {
    const settings = this.settingsStore.get('settings');
    this.settingsStore.set('settings', { ...settings, [key]: value });
  }

  /**
   * Settings as they may leave this machine: the `PORTABLE_SETTINGS` only (see
   * there for what stays and why). Backups are pushed to a remote repository and
   * restored on other computers — paths, the SMTP account and the e-Deklaracje
   * gateway have no business travelling with them.
   */
  private settingsForExport(): PortableSettings {
    const all = this.getSettings() as unknown as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of PORTABLE_SETTINGS) {
      if (all[key] !== undefined) out[key] = all[key];
    }
    return out as PortableSettings;
  }

  exportSettings(): { settings: PortableSettings } {
    return { settings: this.settingsForExport() };
  }

  /**
   * Take the portable settings from a settings file or a backup. Anything else
   * the file carries is ignored — older files hold every setting, the
   * machine-local ones too. Values are copied as stored (the order lists are
   * JSON strings); only plain values are accepted, never objects.
   */
  /** Take the portable settings a file carries; answers how many it took (0 = nothing usable in it). */
  importSettings(data: { settings?: unknown }): number {
    const incoming = data.settings;
    if (!incoming || typeof incoming !== 'object') return 0;
    const picked: Record<string, unknown> = {};
    for (const key of PORTABLE_SETTINGS) {
      const value = (incoming as Record<string, unknown>)[key];
      if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) picked[key] = value;
    }
    if (Object.keys(picked).length === 0) return 0;
    this.settingsStore.set('settings', {
      ...this.settingsStore.get('settings'),
      ...picked,
    });
    return Object.keys(picked).length;
  }

  // ------------------------------ Backup ------------------------------
  // Full snapshot of the shared Supabase data + this machine's settings.
  // Restore replaces the cloud data wholesale; because every install shares
  // one Supabase project, restoring affects all users — the UI double-confirms.
  //
  // EVERY new persisted table belongs in both methods below, in the same change
  // that creates it: a table missing here is silently dropped by the next
  // restore, on all installs at once. The full checklist is on `BackupData` in
  // shared/types.ts.

  async exportFullBackup(appVersion: string): Promise<BackupData> {
    // A copy of the tables as they are, not as this computer last read them.
    this.invalidateAllCaches();
    // Tables added by a migration that may not have run yet: a missing one is
    // left out of the backup (its key absent = "leave live rows alone" on
    // restore) and named in `meta.skippedSections`, so the summary says so.
    // Anything else — a dropped connection, an expired session, a timeout —
    // fails the whole backup: a copy with a silent hole in it is worse than no
    // copy, and the same method takes the safety copy before a restore.
    const skippedSections: BackupSectionKey[] = [];
    const optionalSection = async <T>(key: BackupSectionKey, read: () => Promise<T>): Promise<T | undefined> => {
      try {
        return await read();
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        if (!isMissingRelationOrColumn(message)) throw error;
        log.warn(`[BACKUP] section ${key} left out — its table is missing (run its migration): ${message}`);
        skippedSections.push(key);
        return undefined;
      }
    };
    const [
      banks,
      kontrahenci,
      adresy,
      kontoTypy,
      history,
      odczytyHistory,
      zgnJednostki,
      zgnPelnomocnicy,
      mailingPola,
      mailingSzablony,
      mailingHistory,
      spotkaniaTypy,
      spotkania,
      spotkaniaLokalizacje,
      zadania,
      zadaniaKomentarze,
      zadaniaNotatki,
      appUsers,
      ksiegowaniaPriorytety,
      ksiegowaniaUwagi,
      ksiegowaniaPliki,
      ksiegowaniaKonwersje,
      notificationPrefs,
      mailingTypy,
      zebrania,
      ksiegowaniaPrzypisania,
      ksiegowaniaNieksiegowalne,
      ksiegowaniaKontrole,
      zebraniaSprawozdania,
      zebraniaWspolnoty,
      zebraniaUstawienia,
      pulpitUstawienia,
      planyGospodarcze,
      podatkiNieruchomosci,
      podatkiStawki,
      podatkiCit,
      podatkiPit,
      podatkiZus,
      podatkiZusRozliczenia,
      podatkiZusWysylki,
      podatkiCitUstawienia,
      podpisHistoria,
      pozwySadowe,
      pozwyStawki,
      archiwumPliki,
      adresyDokumenty,
      przegladyTypy,
      przeglady,
      przegladyZalaczniki,
      przegladyWspolnoty,
      asystentRozmowy,
      asystentZuzycie,
      asystentUstawienia,
      pocztaWiadomosci,
      pocztaKomentarze,
      czatWiadomosci,
    ] = await Promise.all([
      this.getAllBanks(),
      this.getAllKontrahenci(),
      this.getAllAdresy(),
      this.getKontoTypy(),
      this.getAllHistory(),
      this.getOdczytyHistory(),
      this.getZgnJednostki(),
      this.getZgnPelnomocnicy(),
      this.getMailingPola(),
      this.getMailingSzablony(),
      this.getMailingHistory(),
      this.getSpotkaniaTypy(),
      this.getSpotkania(),
      this.getSpotkaniaLokalizacje(),
      this.getZadania(),
      this.getZadaniaKomentarze(),
      this.getZadaniaNotatki(),
      this.getAppUsers(),
      this.getKsiegowaniaPriorytety(),
      this.getKsiegowaniaUwagi(),
      optionalSection('ksiegowaniaPliki', () => this.getKsiegowaniaPliki()),
      optionalSection('ksiegowaniaKonwersje', () => this.getKsiegowaniaKonwersje()),
      this.getAllNotificationPrefs(),
      this.getMailingTypy(),
      this.getZebrania(),
      optionalSection('ksiegowaniaPrzypisania', () => this.getKsiegowaniaPrzypisania()),
      optionalSection('ksiegowaniaNieksiegowalne', () => this.getKsiegowaniaNieksiegowalne()),
      optionalSection('ksiegowaniaKontrole', () => this.getKsiegowaniaKontrole()),
      optionalSection('zebraniaSprawozdania', () => this.getSprawozdaniaFull()),
      optionalSection('zebraniaWspolnoty', () => this.getZebraniaWspolnoty()),
      optionalSection('zebraniaUstawienia', () => this.getZebraniaUstawieniaRow()),
      optionalSection('pulpitUstawienia', () => this.getPulpitUstawieniaRow()),
      optionalSection('planyGospodarcze', () => this.getPlanyWlasne()),
      optionalSection('podatkiNieruchomosci', () => this.getPodatkiNieruchomosci()),
      optionalSection('podatkiStawki', () => this.getPodatkiStawki()),
      optionalSection('podatkiCit', () => this.getPodatkiCit()),
      optionalSection('podatkiPit', () => this.getPodatkiPit()),
      optionalSection('podatkiZus', () => this.getPodatkiZus()),
      optionalSection('podatkiZusRozliczenia', () => this.getPodatkiZusRozliczenia()),
      optionalSection('podatkiZusWysylki', () => this.getZusWysylki()),
      optionalSection('podatkiCitUstawienia', () => this.getPodatkiCitUstawieniaRow()),
      optionalSection('podpisHistoria', () => this.getPodpisHistoria()),
      optionalSection('pozwySadowe', () => this.getPozwy()),
      optionalSection('pozwyStawki', () => this.getPozwyStawki()),
      optionalSection('archiwumPliki', () => this.getArchiwumPliki()),
      optionalSection('adresyDokumenty', () => this.getAdresyDokumenty()),
      optionalSection('przegladyTypy', () => this.getPrzegladyTypy()),
      optionalSection('przeglady', () => this.getPrzeglady()),
      optionalSection('przegladyZalaczniki', () => this.getPrzegladyZalaczniki()),
      optionalSection('przegladyWspolnoty', () => this.getPrzegladyWspolnoty()),
      optionalSection('asystentRozmowy', () => asystentBaza.wszystkieRozmowy()),
      optionalSection('asystentZuzycie', () => asystentBaza.caleZuzycie()),
      optionalSection('asystentUstawienia', () => asystentBaza.wierszUstawien()),
      optionalSection('pocztaWiadomosci', () => this.getPocztaWszystkie()),
      optionalSection('pocztaKomentarze', () => this.getPocztaKomentarzeWszystkie()),
      // The office channel only: the rest is private, and unreadable to whoever makes the backup.
      optionalSection('czatWiadomosci', () => this.getCzatWiadomosci({ rozmowaId: CZAT_OGOLNY_ID, poId: 0 })),
    ]);
    return {
      format: 'filefunky-backup',
      formatVersion: 1,
      appVersion,
      createdAt: new Date().toISOString(),
      meta: { skippedSections },
      data: {
        banks,
        kontrahenci,
        adresy,
        kontoTypy,
        history,
        odczytyHistory,
        zgnJednostki,
        zgnPelnomocnicy,
        mailingPola,
        mailingSzablony,
        mailingHistory,
        spotkaniaTypy,
        spotkania,
        spotkaniaLokalizacje,
        zadania,
        zadaniaKomentarze,
        zadaniaNotatki,
        ksiegowaniaPriorytety,
        ksiegowaniaUwagi,
        ksiegowaniaPrzypisania,
        ksiegowaniaNieksiegowalne,
        ksiegowaniaKontrole,
        ksiegowaniaPliki,
        ksiegowaniaKonwersje,
        notificationPrefs,
        mailingTypy,
        zebrania,
        zebraniaSprawozdania,
        zebraniaWspolnoty,
        zebraniaUstawienia,
        pulpitUstawienia,
        planyGospodarcze,
        podatkiNieruchomosci,
        podatkiStawki,
        podatkiCit,
        podatkiPit,
        podatkiZus,
        podatkiZusRozliczenia,
        podatkiZusWysylki,
        podatkiCitUstawienia,
        podpisHistoria,
        pozwySadowe,
        pozwyStawki,
        archiwumPliki,
        adresyDokumenty,
        przegladyTypy,
        przeglady,
        przegladyZalaczniki,
        przegladyWspolnoty,
        asystentRozmowy,
        asystentZuzycie,
        asystentUstawienia,
        pocztaWiadomosci,
        pocztaKomentarze,
        czatWiadomosci,
        // The `app_users` ROWS are deliberately absent: they mirror the Supabase
        // auth accounts, rebuilt by a trigger, not data this app authors — and
        // the participants stored on each meeting carry their own snapshot. The
        // NAMES are the exception: someone typed them here, nothing can rebuild
        // them, so they travel keyed by mailbox. Accounts nobody has named carry
        // nothing worth restoring, hence the filter.
        appUserNames: appUsers
          .filter(
            u => (u.firstName ?? '') !== '' || (u.lastName ?? '') !== '' || !!u.color || !!u.zakres || u.pocztaWylaczona === true,
          )
          .map((u): AppUserName => ({
            email: u.email,
            firstName: u.firstName,
            lastName: u.lastName,
            color: u.color ?? null,
            zakres: u.zakres ?? '',
            // Only once the column exists: a backup taken before says nothing about it.
            ...(typeof u.pocztaWylaczona === 'boolean' ? { pocztaWylaczona: u.pocztaWylaczona } : {}),
          })),
        settings: this.settingsForExport(),
      },
    };
  }

  /** PostgREST rejects huge payloads; insert big tables in slices. */
  private static chunk<T>(rows: T[], size = 500): T[][] {
    const out: T[][] = [];
    for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
    return out;
  }

  private async insertChunked(table: string, rows: Record<string, unknown>[]): Promise<void> {
    for (const slice of DatabaseService.chunk(rows)) {
      const { error } = await getSupabase().from(table).insert(slice);
      if (error) throw new Error(`restore ${table}: ${error.message}`);
    }
  }

  // ------------------------------ Restore ------------------------------

  /**
   * The rows a restore writes, table by table, as `restore_apply` takes them
   * (supabase/restore-transakcja.sql) — built from the backup alone, with its
   * own ids, and the few live facts in `lookups`. Pure, so a test can check
   * every rule below without a database; the order the tables are written in
   * is the function's, not this list's.
   *
   * The rules:
   *   - a table is in the plan only when the backup carries its section — an
   *     older backup leaves the tables it knows nothing about alone; meeting
   *     kinds and places only travel with the meetings;
   *   - links by NAME stay by name: a row's community (`adres_id`) is the
   *     backup's community of that name, a notice's template its template of
   *     that name;
   *   - a link the backup cannot back (a meeting, city unit or proxy it does
   *     not carry) is dropped, never guessed;
   *   - a unique name or key the backup holds twice (one written before the
   *     database refused that) is written once, and links follow the row kept;
   *   - a version's statement links its library row by community and period,
   *     and a statement the library lacks goes back into it from the version's
   *     own copy.
   */
  static planRestore(backup: BackupData, lookups: RestoreLookups): RestorePlan {
    const d = backup.data;
    const now = lookups.now;
    const tables: RestorePlan['tables'] = [];
    const bezUsuwania: string[] = [];
    const put = (tabela: string, wiersze: Record<string, unknown>[]) => tables.push({ tabela, wiersze });
    const nameKey = (value: unknown) => String(value ?? '').trim().toLowerCase();
    const isId = (value: unknown): value is number => Number.isInteger(value) && (value as number) > 0;
    // The backup's id of each row — or, for a row an old backup wrote without
    // one, the next one free among them.
    const idsOf = (rows: { id?: unknown }[]): number[] => {
      let next = rows.reduce((max, r) => (isId(r.id) && r.id > max ? r.id : max), 0);
      return rows.map((r) => (isId(r.id) ? r.id : ++next));
    };
    // One row per id, and per unique key: the last one, as an upsert keeps.
    const lastPer = <T>(rows: T[], key: (row: T) => string): T[] => [
      ...new Map(rows.map((row) => [key(row), row] as const)).values(),
    ];

    // ---------------- Dictionaries ----------------
    // Banks and communities carry a unique name: a name the backup holds twice
    // is written once, and the other row's id follows it.
    const foldByName = <T extends { id?: unknown }>(rows: T[], nameOf: (row: T) => unknown) => {
      const ids = idsOf(rows);
      const keptByName = new Map<string, number>();
      const idOf = new Map<number, number>();
      const kept: { row: T; id: number }[] = [];
      rows.forEach((row, i) => {
        const key = nameKey(nameOf(row));
        const first = keptByName.get(key);
        if (first !== undefined) {
          idOf.set(ids[i], first);
          return;
        }
        keptByName.set(key, ids[i]);
        idOf.set(ids[i], ids[i]);
        kept.push({ row, id: ids[i] });
      });
      return { kept, idOf, idByName: keptByName };
    };

    const banks = foldByName(d.banks, (b) => b.name);
    put(
      'banks',
      banks.kept.map(({ row: b, id }) => ({
        id,
        name: b.name,
        converter_id: b.converterId,
        account_prefixes: b.accountPrefixes ?? [],
        created_at: b.createdAt,
      })),
    );
    const bankIdOf = (id: number | null | undefined) => (id != null ? banks.idOf.get(id) ?? null : null);

    // Exactly one default: the backup's first.
    const typIds = idsOf(d.kontoTypy);
    const defaultTyp = d.kontoTypy.findIndex((t) => t.isDefault);
    put(
      'konto_typy',
      lastPer(
        d.kontoTypy.map((t, i) => ({
          id: typIds[i],
          name: t.name,
          bank_account_symbol: t.bankAccountSymbol,
          apartment_prefix: t.apartmentPrefix,
          is_default: i === defaultTyp,
          created_at: t.createdAt,
        })),
        (r) => String(r.id),
      ),
    );
    const typIdSet = new Set(typIds);

    // City units and their proxies (Mailing). Backups predating the module carry
    // no units: then the live ones stay, and so do the communities' links to them.
    let zgnIdSet: Set<number> | null = null;
    let pelnomocnikIdSet = new Set<number>();
    if (d.zgnJednostki) {
      const zgnIds = idsOf(d.zgnJednostki);
      zgnIdSet = new Set(zgnIds);
      put(
        'zgn_jednostki',
        d.zgnJednostki.map((z, i) => ({ id: zgnIds[i], nazwa: z.nazwa, email: z.email, created_at: z.createdAt })),
      );
      // A backup written before proxies existed says nothing about them — the
      // live ones stay (those of units the backup drops go with the unit).
      if (d.zgnPelnomocnicy) {
        const units = zgnIdSet;
        const proxies = d.zgnPelnomocnicy.filter((p) => units.has(p.jednostkaId));
        const proxyIds = idsOf(proxies);
        pelnomocnikIdSet = new Set(proxyIds);
        put(
          'zgn_pelnomocnicy',
          proxies.map((p, i) => ({
            id: proxyIds[i],
            jednostka_id: p.jednostkaId,
            imie_nazwisko: p.imieNazwisko,
            email: p.email ?? '',
            created_at: p.createdAt,
          })),
        );
      }
    }

    const adresy = foldByName(d.adresy, (a) => a.nazwa);
    put(
      'adresy',
      adresy.kept.map(({ row: a, id }) => {
        const accountTypes: Record<string, number> = {};
        for (const [account, typId] of Object.entries(a.accountTypes ?? {})) {
          if (typIdSet.has(typId)) accountTypes[account] = typId;
        }
        return {
          id,
          nazwa: a.nazwa,
          alternative_names: a.alternativeNames ?? [],
          swrk_identifiers: a.swrkIdentifiers ?? [],
          account_numbers: a.accountNumbers ?? [],
          apartment_mappings: a.apartmentMappings ?? [],
          // Absent in backups written before communities had a board.
          zarzad: DatabaseService.zarzadList(a.zarzad),
          // Absent in backups written before communities had a tax identification.
          identyfikacja: normalizeIdentyfikacja(a.identyfikacja),
          // Absent in backups written before communities kept their areas.
          powierzchnie: normalizePowierzchnie(a.powierzchnie),
          created_at: a.createdAt,
          bank_id: bankIdOf(a.bankId),
          account_types: accountTypes,
          // Absent in backups written before an address could be marked as having no unit.
          bez_zgn: a.bezZgn === true,
          // Without units in the backup the live link stays (the column is left out).
          ...(zgnIdSet
            ? { zgn_jednostka_id: a.zgnJednostkaId != null && zgnIdSet.has(a.zgnJednostkaId) ? a.zgnJednostkaId : null }
            : {}),
        };
      }),
    );
    // Rows elsewhere keep a community's NAME next to its id, and the name is
    // what they are linked through.
    const adresIdOf = (nazwa: string | null | undefined) => (nazwa ? adresy.idByName.get(nameKey(nazwa)) ?? null : null);

    // Nothing points at contractors.
    const kontrahentIds = idsOf(d.kontrahenci);
    put(
      'kontrahenci',
      d.kontrahenci.map((k, i) => {
        const typy: KontrahentTyp[] = k.typy && k.typy.length > 0 ? k.typy : ['Kontrahent'];
        return {
          id: kontrahentIds[i],
          nazwa: k.nazwa,
          konto_kontrahenta: k.kontoKontrahenta,
          nip: k.nip || null,
          typ: legacyTyp(typy),
          typy,
          alternative_names: k.alternativeNames ?? [],
          nieaktywny: k.nieaktywny === true,
          created_at: k.createdAt,
        };
      }),
    );

    // The conversion log. No DOM tick here: the posting state lives in
    // `ksiegowania_konwersje`, never in the clearable log.
    const historyIds = idsOf(d.history);
    put(
      'history',
      d.history.map((h, i) => ({
        id: historyIds[i],
        file_name: h.fileName,
        bank_name: h.bankName,
        converter_name: h.converterName,
        status: h.status,
        error_message: h.errorMessage || null,
        input_path: h.inputPath,
        output_path: h.outputPath,
        converted_at: h.convertedAt,
        adres_id: adresIdOf(h.adresNazwa),
        adres_nazwa: h.adresNazwa ?? null,
      })),
    );

    if (d.odczytyHistory) {
      const ids = idsOf(d.odczytyHistory);
      put(
        'odczyty_history',
        d.odczytyHistory.map((h, i) => ({
          id: ids[i],
          supplier: h.supplier,
          status: h.status,
          error_message: h.errorMessage || null,
          output_dir: h.outputDir,
          source_files: h.sources,
          output_files: h.outputs,
          reading_count: h.readingCount,
          skipped_count: h.skippedCount,
          converted_at: h.convertedAt,
        })),
      );
    }

    // Mailing kinds by key: templates and history point at kinds by key. The
    // built-in kind's name is fixed (a trigger refuses any other).
    if (d.mailingTypy) {
      put(
        'mailing_typy',
        lastPer(d.mailingTypy, (t) => t.klucz).map((typ) => ({
          klucz: typ.klucz,
          nazwa: typ.systemowy ? DatabaseService.builtinMailingTypNazwa(typ.klucz) ?? typ.nazwa : typ.nazwa,
          systemowy: typ.systemowy === true,
          opis: typ.opis ?? '',
          adresaci: DatabaseService.mailingAdresaci(typ.adresaci),
          created_at: typ.createdAt,
        })),
      );
    }

    if (d.mailingPola) {
      const ids = idsOf(d.mailingPola);
      put(
        'mailing_pola',
        // `typ` is absent in backups written before fields could be bound to a
        // kind: null keeps them offered everywhere.
        d.mailingPola.map((p, i) => ({
          id: ids[i],
          nazwa: p.nazwa,
          tekst: p.tekst,
          jednostka: p.jednostka ?? '',
          typ_wartosci: p.typWartosci ?? 'tekst',
          typ: p.typ ?? null,
          created_at: p.createdAt,
        })),
      );
    }

    // Zebrania's notices find their template by name among these.
    let szablonIdByNazwa = lookups.szablonIdByNazwa ?? new Map<string, number>();
    if (d.mailingSzablony) {
      const ids = idsOf(d.mailingSzablony);
      szablonIdByNazwa = new Map(d.mailingSzablony.map((s, i) => [nameKey(s.nazwa), ids[i]] as const));
      put(
        'mailing_szablony',
        d.mailingSzablony.map((s, i) => ({
          id: ids[i],
          nazwa: s.nazwa,
          typ: s.typ,
          temat: s.temat,
          tresc: s.tresc,
          attach_pdf: s.attachPdf,
          // Absent in backups written before the field table existed.
          table_fields: s.tableFields ?? [],
          created_at: s.createdAt,
        })),
      );
    }

    // Kalendarz. Gated on the meetings: kinds and places only exist to be
    // pointed at, and a backup with them but no meetings would replace the
    // dictionaries out from under the live meetings. Without meetings in the
    // backup, a link to one (from a task, an entry, a mail) is dropped.
    let spotkanieIdSet = new Set<number>();
    let lokalizacjaIdSet = new Set<number>();
    if (d.spotkania) {
      let typIdsSpotkan = new Set<number>();
      if (d.spotkaniaTypy) {
        const ids = idsOf(d.spotkaniaTypy);
        typIdsSpotkan = new Set(ids);
        put(
          'spotkania_typy',
          d.spotkaniaTypy.map((t, i) => ({
            id: ids[i],
            nazwa: t.nazwa,
            kolor: t.kolor,
            opis: t.opis,
            // Absent in backups written before types had a notice period.
            dni_na_dokumenty: DatabaseService.noticeDays(t.dniNaDokumenty),
            created_at: t.createdAt,
          })),
        );
      }
      if (d.spotkaniaLokalizacje) {
        const ids = idsOf(d.spotkaniaLokalizacje);
        lokalizacjaIdSet = new Set(ids);
        put(
          'spotkania_lokalizacje',
          d.spotkaniaLokalizacje.map((l, i) => ({
            id: ids[i],
            nazwa: l.nazwa,
            adres: l.adres ?? '',
            opis: l.opis ?? '',
            created_at: l.createdAt,
          })),
        );
      }
      const ids = idsOf(d.spotkania);
      spotkanieIdSet = new Set(ids);
      const keep = (set: Set<number>, id: number | null | undefined) => (id != null && set.has(id) ? id : null);
      put(
        'spotkania',
        d.spotkania.map((m, i) => ({
          id: ids[i],
          nazwa: m.nazwa,
          typ_id: keep(typIdsSpotkan, m.typId),
          // The name is what survives a restore, and what the meeting displays.
          adres_id: adresIdOf(m.adresNazwa),
          adres_nazwa: m.adresNazwa ?? '',
          lokalizacja_id: keep(lokalizacjaIdSet, m.lokalizacjaId),
          lokalizacja_nazwa: m.lokalizacjaNazwa ?? '',
          starts_at: m.startsAt,
          ends_at: m.endsAt ?? null,
          opis: m.opis ?? '',
          // The participants are a snapshot of accounts, whose ids are auth
          // uuids — stable across a restore, so they travel verbatim.
          uczestnicy: m.uczestnicy ?? [],
          // Absent in backups written before these columns existed: a meeting
          // from back then meant a real date and no paperwork trail.
          termin_status: m.terminStatus === 'wstepny' ? 'wstepny' : 'potwierdzony',
          termin_wysylki: DatabaseService.dayKeyOrNull(m.terminWysylki),
          termin_zmieniony_at: m.terminZmienionyAt ?? null,
          termin_zmieniony_z: m.terminZmienionyZ ?? null,
          termin_zmieniony_by: m.terminZmienionyBy ?? null,
          termin_zmiana_odczytana_at: m.terminZmianaOdczytanaAt ?? null,
          termin_zmiana_odczytana_by: m.terminZmianaOdczytanaBy ?? null,
          // The name travels regardless; the links only to what the backup carries.
          zgn_jednostka_id: zgnIdSet ? keep(zgnIdSet, m.zgnJednostkaId) : null,
          zgn_pelnomocnik_id: keep(pelnomocnikIdSet, m.zgnPelnomocnikId),
          zgn_nazwa: m.zgnNazwa ?? '',
          // Absent in backups written before meetings carried board members.
          zarzad: DatabaseService.spotkanieZarzad(m.zarzad),
          // Absent in backups written before meetings had a materials status.
          materialy_status: DatabaseService.materialyStatus(m.materialyStatus),
          materialy_zmienione_at: m.materialyZmienioneAt ?? null,
          materialy_zmienione_by: m.materialyZmienioneBy ?? null,
          created_by: m.createdBy ?? '',
          created_at: m.createdAt,
          updated_at: m.updatedAt,
        })),
      );
    }
    const spotkanieIdOf = (id: number | null | undefined) => (id != null && spotkanieIdSet.has(id) ? id : null);

    // The statement library — its rows are linked by the Zebrania versions.
    // Keyed by community and period (unique). A backup written before the
    // library existed does not own it: the live rows stay, and the versions
    // link them by key (`lookups.sprawozdania`).
    const sprawozdanieKey = (nr: number | null, od: string, doDnia: string) => `${nr}|${od}|${doDnia}`;
    const biblioteka: Record<string, unknown>[] = [];
    const sprawozdanieIdByKey = new Map<string, number>(lookups.sprawozdania?.idByKey ?? []);
    let nextSprawozdanieId = lookups.sprawozdania?.maxId ?? 0;
    if (d.zebraniaSprawozdania) {
      sprawozdanieIdByKey.clear();
      const valid = d.zebraniaSprawozdania.filter((s) => s.nrWsp != null && s.okresOd && s.okresDo && s.dane);
      const ids = idsOf(valid);
      const rows = lastPer(
        valid.map((s, i) => ({ s, id: ids[i] })),
        ({ s }) => sprawozdanieKey(s.nrWsp, s.okresOd, s.okresDo),
      );
      for (const { s, id } of rows) {
        sprawozdanieIdByKey.set(sprawozdanieKey(s.nrWsp, s.okresOd, s.okresDo), id);
        nextSprawozdanieId = Math.max(nextSprawozdanieId, id);
        biblioteka.push({
          id,
          nr_wsp: s.nrWsp,
          nazwa: s.nazwa ?? '',
          okres_od: s.okresOd,
          okres_do: s.okresDo,
          dane: normalizeSprawozdanieDane(s.dane),
          plik_nazwa: s.plikNazwa ?? '',
          imported_at: s.importedAt,
          imported_by: s.importedBy ?? '',
        });
      }
    }

    // Zebrania, with their versions. A version's statement links the library row
    // of its community and period; one the library lacks (an older backup's copy
    // of a print replaced since) goes back in from the copy the version carries,
    // under the id it had when it can.
    if (d.zebrania) {
      const zebranieIds = idsOf(d.zebrania);
      const wersje = d.zebrania.flatMap((z, i) => (z.wersje ?? []).map((w) => ({ w, zebranieId: zebranieIds[i] })));
      const wersjaIds = idsOf(wersje.map(({ w }) => w));
      const usedLibraryIds = new Set(sprawozdanieIdByKey.values());
      const sprawozdanieOf = (raw: unknown): { sprawozdanie_id: number; sprawozdanie: unknown } | null => {
        const kopia = sprawozdanieZKopii(raw);
        if (!kopia || kopia.dane.nrWsp == null || !kopia.dane.okresOd || !kopia.dane.okresDo) return null;
        const key = sprawozdanieKey(kopia.dane.nrWsp, kopia.dane.okresOd, kopia.dane.okresDo);
        let id = sprawozdanieIdByKey.get(key);
        if (id === undefined) {
          const own = (raw as { sprawozdanieId?: unknown }).sprawozdanieId;
          id = isId(own) && !usedLibraryIds.has(own) ? own : ++nextSprawozdanieId;
          nextSprawozdanieId = Math.max(nextSprawozdanieId, id);
          usedLibraryIds.add(id);
          sprawozdanieIdByKey.set(key, id);
          biblioteka.push({
            id,
            nr_wsp: kopia.dane.nrWsp,
            nazwa: kopia.dane.nazwa ?? '',
            okres_od: kopia.dane.okresOd,
            okres_do: kopia.dane.okresDo,
            dane: kopia.dane,
            plik_nazwa: kopia.plikNazwa,
            imported_at: now,
            imported_by: 'kopia zapasowa',
          });
        }
        return { sprawozdanie_id: id, sprawozdanie: DatabaseService.sprawozdanieMetaRow(kopia.meta) };
      };
      const wersjeRows = wersje.map(({ w, zebranieId }, i) => {
        const gotowe = w.gotowe ? normalizeGotowe(w.gotowe) : gotoweForStatus(DatabaseService.zebranieStatus(w.status));
        return {
          id: wersjaIds[i],
          zebranie_id: zebranieId,
          major: w.major ?? 1,
          minor: w.minor ?? 0,
          nazwa: w.nazwa ?? '',
          // Older backups have no marks: a prepared version then counts every document ready.
          gotowe,
          status: wersjaStatusFromGotowe(gotowe),
          opis: w.opis ?? '',
          materialy: normalizeMaterialy(w.materialy).map((m) => ({
            ...m,
            szablonId: m.szablonNazwa ? szablonIdByNazwa.get(nameKey(m.szablonNazwa)) ?? null : null,
          })),
          // Absent in backups written before versions carried a statement and a plan.
          ...(sprawozdanieOf(w.sprawozdanie) ?? {
            sprawozdanie_id: null,
            sprawozdanie: w.sprawozdanieOdlaczone ? SPRAWOZDANIE_ODLACZONE : null,
          }),
          plan: normalizePlan(w.plan),
          created_by: w.createdBy ?? '',
          created_at: w.createdAt,
          updated_at: w.updatedAt ?? w.createdAt,
          updated_by: w.updatedBy ?? '',
        };
      });
      // One entry per meeting at most (a unique link).
      const linkedMeetings = new Set<number>();
      put(
        'zebrania',
        d.zebrania.map((z, i) => {
          let spotkanieId = spotkanieIdOf(z.spotkanieId);
          if (spotkanieId !== null && linkedMeetings.has(spotkanieId)) spotkanieId = null;
          if (spotkanieId !== null) linkedMeetings.add(spotkanieId);
          return {
            id: zebranieIds[i],
            spotkanie_id: spotkanieId,
            nazwa: z.nazwa ?? '',
            adres_id: adresIdOf(z.adresNazwa),
            adres_nazwa: z.adresNazwa ?? '',
            lokalizacja_id: z.lokalizacjaId != null && lokalizacjaIdSet.has(z.lokalizacjaId) ? z.lokalizacjaId : null,
            lokalizacja_nazwa: z.lokalizacjaNazwa ?? '',
            lokalizacja_adres: z.lokalizacjaAdres ?? '',
            starts_at: z.startsAt ?? null,
            created_by: z.createdBy ?? '',
            created_at: z.createdAt,
            updated_at: z.updatedAt ?? z.createdAt,
          };
        }),
      );
      put(
        'zebrania_wersje',
        lastPer(wersjeRows, (r) => `${r.zebranie_id}|${r.major}|${r.minor}`),
      );
    }
    if (d.zebraniaSprawozdania) {
      put('zebrania_sprawozdania', biblioteka);
    } else if (biblioteka.length > 0) {
      // Added to the live library, never replacing it (see above).
      put('zebrania_sprawozdania', biblioteka);
      bezUsuwania.push('zebrania_sprawozdania');
    }

    // The per-community data and the module settings — keyed by name, year and
    // NIP, nothing that points elsewhere by id.
    if (d.zebraniaWspolnoty) {
      put(
        'zebrania_wspolnoty',
        lastPer(
          d.zebraniaWspolnoty.filter((w) => w.adresNazwa),
          (w) => w.adresNazwa,
        ).map((w) => ({
          adres_nazwa: w.adresNazwa,
          vdom_nr: w.vdomNr ?? null,
          udzialy: w.udzialy ?? null,
          updated_at: w.updatedAt || now,
          updated_by: w.updatedBy ?? '',
        })),
      );
    }
    if (d.zebraniaUstawienia !== undefined) {
      put('zebrania_ustawienia', d.zebraniaUstawienia ? [{ id: 1, dane: normalizeUstawienia(d.zebraniaUstawienia) }] : []);
    }
    // The Pulpit's thresholds: one row, or none (the defaults) when the backup had none.
    if (d.pulpitUstawienia !== undefined) {
      const p = d.pulpitUstawienia ? normalizujUstawieniaPulpitu(d.pulpitUstawienia) : null;
      put(
        'pulpit_ustawienia',
        p
          ? [{ id: 1, todo_dni: p.todoDni, in_progress_dni: p.inProgressDni, updated_at: p.updatedAt || now, updated_by: p.updatedBy }]
          : [],
      );
    }
    if (d.planyGospodarcze) {
      const ids = idsOf(d.planyGospodarcze);
      const rows = d.planyGospodarcze
        .map((p, i) => ({ p, id: ids[i], plan: normalizePlan(p.plan) }))
        .filter(({ p, plan }) => p.nrWsp != null && plan)
        .map(({ p, id, plan }) => ({
          id,
          nr_wsp: p.nrWsp,
          nazwa: p.nazwa ?? '',
          rok: plan!.rok,
          plan,
          sprawozdanie: normalizePlanSprawozdanieMeta(p.sprawozdanie),
          created_at: p.createdAt || now,
          created_by: p.createdBy ?? '',
          updated_at: p.updatedAt || now,
          updated_by: p.updatedBy ?? '',
        }));
      put('plany_gospodarcze', lastPer(rows, (r) => `${r.nr_wsp}|${r.rok}`));
    }
    if (d.podatkiNieruchomosci) {
      const ids = idsOf(d.podatkiNieruchomosci);
      const rows = d.podatkiNieruchomosci
        .map((p, i) => ({ p, id: ids[i] }))
        .filter(({ p }) => p.nip && Number.isInteger(p.rok))
        .map(({ p, id }) => ({
          id,
          nip: tylkoCyfry(p.nip),
          rok: p.rok,
          dane: normalizeDane(p.dane),
          created_at: p.createdAt || now,
          created_by: p.createdBy ?? '',
          updated_at: p.updatedAt || now,
          updated_by: p.updatedBy ?? '',
        }));
      put('podatki_nieruchomosci', lastPer(rows, (r) => `${r.nip}|${r.rok}`));
    }
    if (d.podatkiStawki) {
      put(
        'podatki_stawki',
        lastPer(
          d.podatkiStawki.filter((s) => Number.isInteger(s.rok)),
          (s) => String(s.rok),
        ).map((s) => ({
          rok: s.rok,
          stawki: normalizeStawki(s.stawki),
          potwierdzone: s.potwierdzone === true,
          updated_at: s.updatedAt || now,
          updated_by: s.updatedBy ?? '',
        })),
      );
    }
    // CIT-8 returns: keyed by the community's name and the year.
    if (d.podatkiCit) {
      const ids = idsOf(d.podatkiCit);
      const rows = d.podatkiCit
        .map((p, i) => ({ p, id: ids[i] }))
        .filter(({ p }) => p.adresNazwa && Number.isInteger(p.rok))
        .map(({ p, id }) => ({
          id,
          adres_nazwa: p.adresNazwa,
          rok: p.rok,
          dane: normalizeDaneCit(p.dane),
          created_at: p.createdAt || now,
          created_by: p.createdBy ?? '',
          updated_at: p.updatedAt || now,
          updated_by: p.updatedBy ?? '',
        }));
      put('podatki_cit', lastPer(rows, (r) => `${r.adres_nazwa}|${r.rok}`));
    }
    // PIT: one row per community (NIP) and year.
    if (d.podatkiPit) {
      const ids = idsOf(d.podatkiPit);
      const rows = d.podatkiPit
        .map((p, i) => ({ p, id: ids[i] }))
        .filter(({ p }) => p.nip && Number.isInteger(p.rok))
        .map(({ p, id }) => ({
          id,
          nip: tylkoCyfry(p.nip),
          rok: p.rok,
          dane: normalizeDanePit(p.dane),
          created_at: p.createdAt || now,
          created_by: p.createdBy ?? '',
          updated_at: p.updatedAt || now,
          updated_by: p.updatedBy ?? '',
        }));
      put('podatki_pit', lastPer(rows, (r) => `${r.nip}|${r.rok}`));
    }
    // ZUS: the register one row per payer (NIP), the monthly sets per payer, month and identifier.
    if (d.podatkiZus) {
      const ids = idsOf(d.podatkiZus);
      const rows = d.podatkiZus
        .map((p, i) => ({ p, id: ids[i] }))
        .filter(({ p }) => /^\d{10}$/.test(tylkoCyfry(p.nip)))
        .map(({ p, id }) => ({
          id,
          nip: tylkoCyfry(p.nip),
          dane: normalizeDaneZusPlatnika(p.dane),
          created_at: p.createdAt || now,
          created_by: p.createdBy ?? '',
          updated_at: p.updatedAt || now,
          updated_by: p.updatedBy ?? '',
        }));
      put('podatki_zus', lastPer(rows, (r) => r.nip));
    }
    if (d.podatkiZusRozliczenia) {
      const ids = idsOf(d.podatkiZusRozliczenia);
      const rows = d.podatkiZusRozliczenia
        .map((p, i) => ({ p, id: ids[i] }))
        .filter(({ p }) => /^\d{10}$/.test(tylkoCyfry(p.nip)) && /^\d{4}-(0[1-9]|1[0-2])$/.test(p.okres) && Number.isInteger(p.identyfikator))
        .map(({ p, id }) => ({
          id,
          nip: tylkoCyfry(p.nip),
          okres: p.okres,
          identyfikator: p.identyfikator,
          dane: normalizeDaneRozliczenia(p.dane),
          created_at: p.createdAt || now,
          created_by: p.createdBy ?? '',
          updated_at: p.updatedAt || now,
          updated_by: p.updatedBy ?? '',
        }));
      put('podatki_zus_rozliczenia', lastPer(rows, (r) => `${r.nip}|${r.okres}|${r.identyfikator}`));
    }
    // ZUS sends: history with the confirmations; `aktywna` worked out again from the send itself.
    if (d.podatkiZusWysylki) {
      const ids = idsOf(d.podatkiZusWysylki);
      put(
        'podatki_zus_wysylki',
        d.podatkiZusWysylki
          .map((w, i) => ({ w, id: ids[i] }))
          .filter(({ w }) => /^\d{10}$/.test(tylkoCyfry(w.nip)) && /^\d{4}-(0[1-9]|1[0-2])$/.test(w.okres) && !!w.dokument && !!w.at)
          .map(({ w, id }) => {
            const wysylka: ZusWysylka = {
              ...normalizeDaneWysylki(w),
              id,
              nip: tylkoCyfry(w.nip),
              okres: w.okres,
              dokument: w.dokument,
              srodowisko: normalizeZusSrodowisko(w.srodowisko),
              at: w.at,
            };
            return { id, ...DatabaseService.zusWysylkaKolumny(wysylka), updated_at: now };
          }),
      );
    }
    if (d.podatkiCitUstawienia !== undefined) {
      put(
        'podatki_cit_ustawienia',
        d.podatkiCitUstawienia ? [{ id: 1, dane: normalizeCitUstawienia(d.podatkiCitUstawienia) }] : [],
      );
    }
    // The Podpis module's runs: nothing that points elsewhere.
    if (d.podpisHistoria) {
      const ids = idsOf(d.podpisHistoria);
      put(
        'podpisy_historia',
        d.podpisHistoria.map((h, i) => ({
          id: ids[i],
          signed_at: h.signedAt || now,
          signed_by: h.signedBy ?? '',
          podmiot: h.podpis?.podmiot ?? '',
          wystawca: h.podpis?.wystawca ?? '',
          numer_seryjny: h.podpis?.numerSeryjny ?? '',
          pliki: Array.isArray(h.pliki) ? h.pliki : [],
          podpisanych: h.podpisanych ?? 0,
          przerwano: h.przerwano ?? null,
        })),
      );
    }
    // Pozwy sądowe: keyed by the community's name, nothing that points elsewhere by id.
    if (d.pozwySadowe) {
      const ids = idsOf(d.pozwySadowe);
      put(
        'pozwy_sadowe',
        d.pozwySadowe
          .map((p, i) => ({ p, id: ids[i] }))
          .filter(({ p }) => !!p.adresNazwa)
          .map(({ p, id }) => ({
            id,
            adres_nazwa: p.adresNazwa,
            dane: normalizePozewDane(p.dane),
            created_at: p.createdAt || now,
            created_by: p.createdBy ?? '',
            updated_at: p.updatedAt || now,
            updated_by: p.updatedBy ?? '',
          })),
      );
    }
    // The statutory-interest periods: one per start day.
    if (d.pozwyStawki) {
      const ids = idsOf(d.pozwyStawki);
      const rows = d.pozwyStawki
        .map((s, i) => ({ s, id: ids[i] }))
        .filter(({ s }) => /^\d{4}-\d{2}-\d{2}$/.test(String(s.obowiazujeOd ?? '').slice(0, 10)) && Number.isFinite(s.stawka))
        .map(({ s, id }) => ({
          id,
          obowiazuje_od: String(s.obowiazujeOd).slice(0, 10),
          stopa_referencyjna: s.stopaReferencyjna,
          stawka: s.stawka,
          zrodlo: s.zrodlo || 'nbp',
          pobrano_at: s.pobranoAt ?? null,
          sprawdzono_at: s.sprawdzonoAt ?? null,
        }));
      put('pozwy_stawki', lastPer(rows, (r) => r.obowiazuje_od));
    }
    // Descriptions of the cloud copies: no id of another table. The bytes stay
    // in the bucket; an object a newer row described and this backup does not
    // is swept as an orphan a day later (supabase/archiwum-pliki.sql).
    if (d.archiwumPliki) {
      const ids = idsOf(d.archiwumPliki);
      const zrodla: ArchiwumZrodlo[] = ['konwersja', 'skan', 'odczyty', 'mailing', 'podpis'];
      const rows = d.archiwumPliki
        .map((p, i) => ({ p, id: ids[i] }))
        .filter(
          ({ p }) =>
            zrodla.includes(p.zrodlo) &&
            !!p.wpis &&
            !!p.klucz &&
            !!p.nazwa &&
            /^[0-9a-f]{64}$/.test(String(p.sha256 ?? '')) &&
            ARCHIWUM_OBIEKT.test(String(p.obiekt ?? '')) &&
            !Number.isNaN(Date.parse(p.wpisAt)),
        )
        .map(({ p, id }) => ({
          id,
          zrodlo: p.zrodlo,
          wpis: p.wpis,
          wpis_at: p.wpisAt,
          rola: p.rola ?? '',
          nazwa: p.nazwa,
          sciezka: p.sciezka ?? '',
          klucz: p.klucz,
          sha256: p.sha256,
          obiekt: p.obiekt,
          rozmiar: Number(p.rozmiar) || 0,
          rozmiar_oryginalu: Number(p.rozmiarOryginalu) || 0,
          gzip: p.gzip === true,
          adres_nazwa: p.adresNazwa ?? null,
          dodany_by: p.dodanyBy ?? '',
          dodany_at: p.dodanyAt || now,
        }));
      put('archiwum_pliki', lastPer(rows, (r) => `${r.klucz}|${r.sha256}`));
    }
    // Documents of the communities. Linked by the community's id when the
    // backup carries that community (a restore keeps the backup's ids), else by
    // the name kept on the row; one whose community the backup lacks is left
    // out — a document belongs to a community. The bytes stay in the bucket.
    if (d.adresyDokumenty) {
      const ids = idsOf(d.adresyDokumenty);
      const nazwaById = new Map(adresy.kept.map(({ row, id }) => [id, row.nazwa] as const));
      const rows = d.adresyDokumenty.flatMap((p, i) => {
        const adresId = (isId(p.adresId) ? adresy.idOf.get(p.adresId) : undefined) ?? adresIdOf(p.adresNazwa);
        const ok =
          adresId != null &&
          (ADRES_DOKUMENT_RODZAJE as readonly string[]).includes(p.rodzaj) &&
          !!String(p.nazwa ?? '').trim() &&
          ADRES_DOKUMENT_OBIEKT.test(String(p.obiekt ?? ''));
        if (!ok) return [];
        const opis = normalizeDokumentOpis(p);
        return [
          {
            id: ids[i],
            adres_id: adresId,
            adres_nazwa: nazwaById.get(adresId) ?? p.adresNazwa ?? '',
            rodzaj: p.rodzaj,
            nazwa: p.nazwa,
            numer: opis.numer,
            data_dokumentu: opis.dataDokumentu,
            obiekt: p.obiekt,
            rozmiar: Number(p.rozmiar) || 0,
            dodany_by: p.dodanyBy ?? '',
            dodany_at: p.dodanyAt || now,
          },
        ];
      });
      put('adresy_dokumenty', lastPer(rows, (r) => r.obiekt));
    }

    // Przeglądy. A kind keeps its id (the inspections and settings point at
    // it), one name the backup holds twice is written once; a row whose kind
    // or community the backup lacks is left out. The attachment bytes stay in
    // the bucket.
    if (d.przegladyTypy) {
      const ids = idsOf(d.przegladyTypy);
      const typy = d.przegladyTypy
        .map((t, i) => ({ t, id: ids[i] }))
        .filter(({ t }) => !!String(t.nazwa ?? '').trim());
      const kept = lastPer(typy.reverse(), ({ t }) => nameKey(t.nazwa)).reverse();
      const typIdOf = new Map<number, number>();
      const idByName = new Map(kept.map(({ t, id }) => [nameKey(t.nazwa), id] as const));
      typy.forEach(({ t, id }) => typIdOf.set(id, idByName.get(nameKey(t.nazwa))!));
      put(
        'przeglady_typy',
        kept.map(({ t, id }) => {
          const dane = normalizePrzegladTyp(t);
          return {
            id,
            nazwa: dane.nazwa,
            okres_miesiace: dane.okresMiesiace,
            dni_ostrzezenia: dane.dniOstrzezenia,
            opis: dane.opis,
            kolejnosc: Number(t.kolejnosc) || 0,
            created_by: t.createdBy ?? '',
            created_at: t.createdAt || now,
          };
        }),
      );
      const typOf = (id: unknown) => (isId(id) ? typIdOf.get(id) ?? null : null);
      const nazwaById = new Map(adresy.kept.map(({ row, id }) => [id, row.nazwa] as const));
      const adresOf = (adresId: unknown, nazwa: string | null | undefined) =>
        (isId(adresId) ? adresy.idOf.get(adresId) : undefined) ?? adresIdOf(nazwa);

      const przegladIds = idsOf(d.przeglady ?? []);
      const przegladIdOf = new Map<number, number>();
      const przeglady = (d.przeglady ?? []).flatMap((p, i) => {
        const typId = typOf(p.typId);
        const adresId = adresOf(p.adresId, p.adresNazwa);
        const dane = normalizePrzeglad(p);
        if (typId == null || adresId == null || !dane) return [];
        przegladIdOf.set(przegladIds[i], przegladIds[i]);
        return [
          {
            id: przegladIds[i],
            typ_id: typId,
            adres_id: adresId,
            adres_nazwa: nazwaById.get(adresId) ?? p.adresNazwa ?? '',
            data_przegladu: dane.dataPrzegladu,
            termin_nastepnego: dane.terminNastepnego,
            wykonawca: dane.wykonawca,
            opis: dane.opis,
            dodany_by: p.dodanyBy ?? '',
            dodany_at: p.dodanyAt || now,
            zmieniony_by: p.zmienionyBy ?? '',
            zmieniony_at: p.zmienionyAt || p.dodanyAt || now,
          },
        ];
      });
      put('przeglady', lastPer(przeglady, (r) => String(r.id)));

      const zalacznikIds = idsOf(d.przegladyZalaczniki ?? []);
      const zalaczniki = (d.przegladyZalaczniki ?? []).flatMap((z, i) => {
        const przegladId = isId(z.przegladId) ? przegladIdOf.get(z.przegladId) : undefined;
        if (przegladId == null || !String(z.nazwa ?? '').trim() || !PRZEGLAD_ZALACZNIK_OBIEKT.test(String(z.obiekt ?? ''))) {
          return [];
        }
        return [
          {
            id: zalacznikIds[i],
            przeglad_id: przegladId,
            nazwa: z.nazwa,
            obiekt: z.obiekt,
            rozmiar: Number(z.rozmiar) || 0,
            dodany_by: z.dodanyBy ?? '',
            dodany_at: z.dodanyAt || now,
          },
        ];
      });
      put('przeglady_zalaczniki', lastPer(zalaczniki, (r) => r.obiekt));

      const wspolnotaIds = idsOf(d.przegladyWspolnoty ?? []);
      const wspolnoty = (d.przegladyWspolnoty ?? []).flatMap((w, i) => {
        const typId = typOf(w.typId);
        const adresId = adresOf(w.adresId, w.adresNazwa);
        if (typId == null || adresId == null) return [];
        return [
          {
            id: wspolnotaIds[i],
            typ_id: typId,
            adres_id: adresId,
            adres_nazwa: nazwaById.get(adresId) ?? w.adresNazwa ?? '',
            nie_dotyczy: w.nieDotyczy === true,
            termin_reczny: dzienPrzegladu(w.terminReczny),
            zmieniony_by: w.zmienionyBy ?? '',
            zmieniony_at: w.zmienionyAt || now,
          },
        ];
      });
      put('przeglady_wspolnoty', lastPer(wspolnoty, (r) => `${r.typ_id}|${r.adres_id}`));
    }

    // The AI assistant. A message whose conversation is not in the backup has
    // nowhere to live; usage points at nothing and travels whole.
    if (d.asystentRozmowy) {
      const ids = idsOf(d.asystentRozmowy);
      put(
        'asystent_rozmowy',
        d.asystentRozmowy.map((r, i) => ({
          id: ids[i],
          autor_email: r.autorEmail ?? '',
          tytul: r.tytul ?? '',
          created_at: r.createdAt || now,
          updated_at: r.updatedAt || r.createdAt || now,
        })),
      );
      const wiadomosci = d.asystentRozmowy.flatMap((r, i) => (r.wiadomosci ?? []).map((w) => ({ ...w, rozmowaId: ids[i] })));
      const wiadomoscIds = idsOf(wiadomosci);
      // The "Poprawione" columns only when the backup carries a mark: a restore names a column to
      // every row or to none, and refuses one the database does not have (asystent-poprawione.sql).
      const zPoprawionymi = wiadomosci.some((w) => w.poprawioneAt);
      put(
        'asystent_wiadomosci',
        wiadomosci.map((w, i) => ({
          id: wiadomoscIds[i],
          rozmowa_id: w.rozmowaId,
          rola: w.rola === 'assistant' ? 'assistant' : 'user',
          tresc: w.tresc ?? '',
          sprawdzenia: Array.isArray(w.sprawdzenia) ? w.sprawdzenia : [],
          nie_wiem: w.nieWiem === true,
          ocena: w.ocena === 1 || w.ocena === -1 ? w.ocena : null,
          ocena_komentarz: w.ocenaKomentarz ?? '',
          ...(zPoprawionymi ? { poprawione_at: w.poprawioneAt || null, poprawione_by: w.poprawioneBy ?? '' } : {}),
          model: w.model ?? null,
          koszt_usd: Number(w.kosztUsd) || 0,
          created_at: w.createdAt || now,
        })),
      );
    }
    // `asystent_zuzycie` is exported (a record of the spend) but never restored: it is the ledger the
    // monthly limit is counted from, and a backup from earlier in the month would hand back the money
    // spent since — or, restored into a fresh month, put last month's spend on it.
    if (d.asystentUstawienia !== undefined) {
      put(
        'asystent_ustawienia',
        d.asystentUstawienia
          ? [
              {
                id: 1,
                limit_usd: normalizujLimitAsystenta(d.asystentUstawienia.limitUsd),
                model: resolveAsystentModel(d.asystentUstawienia.model).id,
                updated_at: d.asystentUstawienia.updatedAt || now,
                updated_by: d.asystentUstawienia.updatedBy ?? '',
              },
            ]
          : [],
      );
    }
    // Mails of the shared mailbox: what was done with each and the AI's card —
    // not the text. A task link the backup cannot back is dropped (the mail stays,
    // unlinked); a community by id, else by the name kept on the row.
    if (d.pocztaWiadomosci) {
      const ids = idsOf(d.pocztaWiadomosci);
      const zadaniaIds = new Set(idsOf(d.zadania ?? []));
      const STATUSY: readonly string[] = POCZTA_STATUSY;
      const AI_STATUSY = ['oczekuje', 'gotowe', 'blad', 'pominieta'];
      const nazwaById = new Map(adresy.kept.map(({ row, id }) => [id, row.nazwa] as const));
      const rows = d.pocztaWiadomosci.flatMap((p, i) => {
        if (!String(p.messageId ?? '').trim() || !STATUSY.includes(p.status) || Number.isNaN(Date.parse(p.dataWiadomosci))) return [];
        const adresId = (isId(p.adresId) ? adresy.idOf.get(p.adresId) : undefined) ?? adresIdOf(p.adresNazwa);
        const zadanieId = isId(p.zadanieId) && zadaniaIds.has(p.zadanieId) ? p.zadanieId : null;
        return [
          {
            id: ids[i],
            message_id: p.messageId,
            uid: Number(p.uid) || 0,
            uidvalidity: Number(p.uidvalidity) || 0,
            // The mailbox the UID belongs to: a mail moved to the shared view from a
            // person's mailbox keeps that key, and its original is fetched from there.
            skrzynka_klucz: String(p.skrzynkaKlucz ?? '').trim() || POCZTA_WSPOLNA,
            skrzynka_nazwa: p.skrzynkaNazwa ?? null,
            przeniesiona_przez: p.przeniesionaPrzez ?? null,
            przeniesiona_at: p.przeniesionaAt ?? null,
            watek_id: p.watekId || p.messageId,
            od_email: p.odEmail ?? '',
            od_nazwa: p.odNazwa ?? '',
            do_adresy: p.doAdresy ?? '',
            temat: p.temat ?? '',
            data_wiadomosci: p.dataWiadomosci,
            zalaczniki: Array.isArray(p.zalaczniki) ? p.zalaczniki : [],
            rodzaj: p.rodzaj === 'automatyczna' ? 'automatyczna' : 'zwykla',
            // A task the backup cannot back leaves the mail closed as handled, not "linked".
            status: p.status === 'zadanie' && zadanieId == null ? 'zalatwiona' : p.status,
            przypisany_email: p.przypisanyEmail ?? null,
            przypisana_przez: p.przypisanaPrzez ?? null,
            przypisana_at: p.przypisanaAt ?? null,
            zadanie_id: zadanieId,
            adres_id: adresId,
            adres_nazwa: adresId != null ? nazwaById.get(adresId) ?? p.adresNazwa ?? null : null,
            zamknieta_przez: p.zamknietaPrzez ?? null,
            zamknieta_at: p.zamknietaAt ?? null,
            ai_status: AI_STATUSY.includes(p.aiStatus) ? p.aiStatus : 'oczekuje',
            ai_proby: Number(p.aiProby) || 0,
            ai_blad: p.aiBlad ?? null,
            ai_model: p.aiModel ?? null,
            ai_at: p.aiAt ?? null,
            ai: p.ai ?? null,
            created_at: p.createdAt || now,
            updated_at: p.updatedAt || now,
          },
        ];
      });
      const zapisane = lastPer(rows, (r) => `${r.skrzynka_klucz}|${r.message_id}`);
      put('poczta_wiadomosci', zapisane);
      // A comment whose mail did not come back (dropped above, or a private one) has nowhere to live.
      const mailIds = new Set(zapisane.map((r) => r.id));
      const komentarze = (d.pocztaKomentarze ?? []).filter(
        (k) => String(k.tresc ?? '').trim() && mailIds.has(k.wiadomoscId),
      );
      const komentarzIds = idsOf(komentarze);
      put(
        'poczta_komentarze',
        komentarze.map((k, i) => ({
          id: komentarzIds[i],
          wiadomosc_id: k.wiadomoscId,
          autor_email: k.autorEmail ?? '',
          tresc: k.tresc,
          mentions: DatabaseService.komentarzMentions(k.mentions),
          created_at: k.createdAt || now,
        })),
      );
    }

    // The chat's office channel. Private conversations stay as they are.
    if (d.czatWiadomosci) {
      const ids = idsOf(d.czatWiadomosci);
      put(
        'czat_wiadomosci',
        d.czatWiadomosci.map((w, i) => ({
          id: ids[i],
          rozmowa_id: CZAT_OGOLNY_ID,
          autor_email: w.autorEmail ?? '',
          tresc: w.tresc ?? '',
          mentions: DatabaseService.komentarzMentions(w.mentions),
          zalaczniki: DatabaseService.zadanieZalaczniki(w.zalaczniki, CZAT_STORAGE_KEY),
          created_at: w.createdAt || now,
        })),
      );
    }

    // Księgowania. Each key is absent in backups written before it existed.
    if (d.ksiegowaniaPriorytety) {
      const ids = idsOf(d.ksiegowaniaPriorytety);
      const rows = d.ksiegowaniaPriorytety.map((p, i) => ({
        id: ids[i],
        month_key: p.monthKey,
        adres_id: adresIdOf(p.adresNazwa),
        adres_nazwa: p.adresNazwa,
        position: p.position,
        notatka: p.notatka ?? '',
        // Absent in backups written before notes had an author.
        notatka_by: p.notatkaBy || null,
        // Absent in backups written before notes could tag people.
        mentions: DatabaseService.komentarzMentions(p.mentions),
        created_by: p.createdBy ?? '',
        created_at: p.createdAt,
      }));
      put('ksiegowania_priorytety', lastPer(rows, (r) => `${r.month_key}|${r.adres_nazwa}`));
    }
    // Who posts which community in which month.
    if (d.ksiegowaniaPrzypisania) {
      const ids = idsOf(d.ksiegowaniaPrzypisania);
      const rows = d.ksiegowaniaPrzypisania.map((p, i) => ({
        id: ids[i],
        month_key: p.monthKey,
        adres_id: adresIdOf(p.adresNazwa),
        adres_nazwa: p.adresNazwa,
        email: p.email,
        assigned_by: p.assignedBy || null,
        assigned_at: p.assignedAt,
      }));
      put('ksiegowania_przypisania', lastPer(rows, (r) => `${r.month_key}|${r.adres_nazwa}`));
    }
    // Communities marked "nieksięgowalna" for a month.
    if (d.ksiegowaniaNieksiegowalne) {
      const ids = idsOf(d.ksiegowaniaNieksiegowalne);
      const rows = d.ksiegowaniaNieksiegowalne.map((n, i) => ({
        id: ids[i],
        month_key: n.monthKey,
        adres_id: adresIdOf(n.adresNazwa),
        adres_nazwa: n.adresNazwa,
        created_by: n.createdBy || null,
        created_at: n.createdAt,
      }));
      put('ksiegowania_nieksiegowalne', lastPer(rows, (r) => `${r.month_key}|${r.adres_nazwa}`));
    }
    // The booking audit's PDFs. The bytes stay in their bucket, so a row whose object key is not one of ours is left out.
    if (d.ksiegowaniaKontrole) {
      const ids = idsOf(d.ksiegowaniaKontrole);
      const rows = d.ksiegowaniaKontrole.flatMap((k, i) => {
        if (!KONTROLA_OBIEKT.test(String(k.obiekt ?? '')) || !k.email || !k.nazwa) return [];
        return [
          {
            id: ids[i],
            email: k.email,
            okres: k.okres ?? '',
            nazwa: k.nazwa,
            obiekt: k.obiekt,
            rozmiar: Number(k.rozmiar) || 0,
            dodany_at: k.dodanyAt || now,
            zrobione_at: k.zrobioneAt || null,
            zrobione_by: k.zrobioneBy ?? '',
            przypisany_email: k.przypisanyEmail || null,
          },
        ];
      });
      put('ksiegowania_kontrole', lastPer(lastPer(rows, (r) => r.obiekt), (r) => `${r.email}|${r.nazwa}`));
    }
    if (d.ksiegowaniaUwagi) {
      const ids = idsOf(d.ksiegowaniaUwagi);
      put(
        'ksiegowania_uwagi',
        d.ksiegowaniaUwagi.map((u, i) => ({
          id: ids[i],
          adres_id: adresIdOf(u.adresNazwa),
          adres_nazwa: u.adresNazwa,
          tresc: u.tresc,
          mentions: DatabaseService.komentarzMentions(u.mentions),
          created_by: u.createdBy ?? '',
          created_at: u.createdAt,
          resolved_at: u.resolvedAt ?? null,
          resolved_by: u.resolvedAt ? u.resolvedBy ?? null : null,
        })),
      );
    }
    // The dashboard's conversion records — the posting state with its DOM ticks.
    if (d.ksiegowaniaKonwersje) {
      // The manual flag and the discard columns go on every row or on none, so
      // a backup without any still restores into a database that has not had
      // ksiegowania-recznie.sql / ksiegowania-odrzucone.sql / ksiegowania-okres.sql run.
      const anyManual = d.ksiegowaniaKonwersje.some((h) => h.manual === true);
      const anyDiscarded = d.ksiegowaniaKonwersje.some((h) => !!h.discardedAt);
      const anyPeriod = d.ksiegowaniaKonwersje.some((h) => !!h.periodFrom);
      // Header facts (ksiegowania-salda.sql) the same way.
      const anyFacts = d.ksiegowaniaKonwersje.some((h) => !!h.statementFacts);
      const ids = idsOf(d.ksiegowaniaKonwersje);
      put(
        'ksiegowania_konwersje',
        d.ksiegowaniaKonwersje.map((h, i) => ({
          id: ids[i],
          file_name: h.fileName,
          bank_name: h.bankName,
          converter_name: h.converterName,
          status: h.status,
          error_message: h.errorMessage ?? null,
          input_path: h.inputPath,
          output_path: h.outputPath,
          converted_at: h.convertedAt,
          adres_id: adresIdOf(h.adresNazwa),
          adres_nazwa: h.adresNazwa ?? null,
          booked_in_dom: h.bookedInDom === true,
          booked_in_dom_at: h.bookedInDom ? h.bookedInDomAt ?? null : null,
          booked_in_dom_by: h.bookedInDom ? h.bookedInDomBy ?? null : null,
          month_key: h.monthKey ?? null,
          input_hash: h.inputHash ?? null,
          ...(anyPeriod ? { period_from: h.periodFrom ?? null, period_to: h.periodTo ?? null } : {}),
          ...(anyFacts ? { statement_facts: normalizeStatementFacts(h.statementFacts) } : {}),
          ...(anyManual ? { recznie: h.manual === true } : {}),
          ...(anyDiscarded
            ? { odrzucone_at: h.discardedAt ?? null, odrzucone_by: h.discardedAt ? h.discardedBy ?? null : null }
            : {}),
        })),
      );
    }
    // Files pinned by the folder scan — records only; the files stay in the folder.
    if (d.ksiegowaniaPliki) {
      const ids = idsOf(d.ksiegowaniaPliki);
      // Header facts go on every row or on none (see ksiegowania_konwersje above).
      const anyPlikFacts = d.ksiegowaniaPliki.some((p) => !!p.statementFacts);
      const rows = d.ksiegowaniaPliki.map((p, i) => ({
        id: ids[i],
        month_key: p.monthKey,
        kind: p.kind,
        status: p.status,
        error_message: p.errorMessage ?? null,
        adres_id: adresIdOf(p.adresNazwa),
        adres_nazwa: p.adresNazwa,
        account_number: p.accountNumber ?? null,
        account_type_name: p.accountTypeName ?? null,
        bank_id: bankIdOf(p.bankId),
        bank_name: p.bankName ?? null,
        converter_id: p.converterId ?? null,
        rel_path: p.relPath,
        file_name: p.fileName,
        original_name: p.originalName ?? null,
        file_size: p.fileSize ?? 0,
        file_mtime: p.fileMtime,
        file_hash: p.fileHash,
        ignored_hashes: p.ignoredHashes ?? [],
        period_from: p.periodFrom ?? null,
        period_to: p.periodTo ?? null,
        ...(anyPlikFacts ? { statement_facts: normalizeStatementFacts(p.statementFacts) } : {}),
        scanned_at: p.scannedAt,
        scanned_by: p.scannedBy ?? null,
      }));
      put('ksiegowania_pliki', lastPer(rows, (r) => `${r.kind}|${r.rel_path}`));
    }

    // Zadania with their comments. The attachment files are not touched: the
    // restored cards describe the same objects in the bucket. A backup that has
    // cards but no comments (written before comments existed) restores the
    // board with empty conversations.
    if (d.zadania) {
      const ids = idsOf(d.zadania);
      const zadanieIdSet = new Set(ids);
      put(
        'zadania',
        d.zadania.map((z, i) => ({
          id: ids[i],
          tytul: z.tytul,
          opis: z.opis ?? '',
          status: DatabaseService.zadanieStatus(z.status),
          // Absent in backups written before tasks had a priority.
          priorytet: DatabaseService.zadaniePriorytet(z.priorytet),
          // Absent in backups written before cards could be reordered.
          pozycja: Number.isFinite(z.pozycja) ? z.pozycja : 0,
          przypisany_email: z.przypisanyEmail ?? null,
          // Absent in backups written before tasks had a deadline and files.
          termin: DatabaseService.zadanieTermin(z.termin),
          zalaczniki: DatabaseService.zadanieZalaczniki(z.zalaczniki),
          // Absent in backups written before tasks could be archived.
          zarchiwizowane: z.zarchiwizowane === true,
          // Absent in backups written before tasks could belong to a meeting.
          spotkanie_id: spotkanieIdOf(z.spotkanieId),
          // Absent in backups written before the Pulpit measured stuck cards.
          status_od: z.statusOd || z.updatedAt || z.createdAt,
          created_by: z.createdBy ?? '',
          created_at: z.createdAt,
          updated_at: z.updatedAt,
          updated_by: z.updatedBy ?? '',
        })),
      );
      // A comment whose card is not in the backup has nowhere to live.
      const komentarze = (d.zadaniaKomentarze ?? []).filter((k) => zadanieIdSet.has(k.zadanieId));
      const komentarzIds = idsOf(komentarze);
      put(
        'zadania_komentarze',
        komentarze.map((k, i) => ({
          id: komentarzIds[i],
          zadanie_id: k.zadanieId,
          autor_email: k.autorEmail ?? '',
          tresc: k.tresc,
          mentions: DatabaseService.komentarzMentions(k.mentions),
          created_at: k.createdAt,
        })),
      );
    }
    // Notes pinned to the board.
    if (d.zadaniaNotatki) {
      const ids = idsOf(d.zadaniaNotatki);
      put(
        'zadania_notatki',
        d.zadaniaNotatki.map((n, i) => ({
          id: ids[i],
          tresc: n.tresc,
          autor_email: n.autorEmail ?? '',
          created_at: n.createdAt,
        })),
      );
    }
    // Each person's notification switches, keyed by mailbox.
    if (d.notificationPrefs) {
      put(
        'notification_prefs',
        lastPer(
          d.notificationPrefs.map((r) => ({
            email: r.email.trim().toLowerCase(),
            prefs: DatabaseService.notificationPrefsClean(r.prefs),
          })),
          (r) => r.email,
        ),
      );
    }
    // The mailing history: a mail sent from a meeting keeps the meeting when the
    // backup carries it; the row keeps every detail of what was sent regardless.
    if (d.mailingHistory) {
      const ids = idsOf(d.mailingHistory);
      put(
        'mailing_history',
        d.mailingHistory.map((h, i) => ({
          id: ids[i],
          typ: h.typ,
          template_name: h.templateName,
          status: h.status,
          error_message: h.errorMessage || null,
          adres_id: adresIdOf(h.adresNazwa),
          spotkanie_id: spotkanieIdOf(h.spotkanieId),
          adres_nazwa: h.adresNazwa,
          jednostka_nazwa: h.jednostkaNazwa,
          jednostka_email: h.jednostkaEmail,
          subject: h.subject,
          body_html: h.bodyHtml,
          body_text: h.bodyText,
          field_values: h.fieldValues,
          attachments: h.attachments,
          sent_from: h.sentFrom,
          sent_at: h.sentAt,
          // Absent in rows written before kinds had recipients.
          odbiorcy: Array.isArray(h.odbiorcy) ? h.odbiorcy : [],
        })),
      );
    }

    // Names of the accounts: only "this mailbox is called X" — the rows belong to
    // the sign-in. A name for an account that no longer exists matches nothing.
    // The colour only when the backup says anything about it: one written before
    // colours existed leaves a colour chosen since untouched.
    if (d.appUserNames && d.appUserNames.length > 0) {
      put(
        'app_users',
        d.appUserNames.map((person) => ({
          email: person.email.trim().toLowerCase(),
          first_name: person.firstName?.trim() || null,
          last_name: person.lastName?.trim() || null,
          ...(person.color !== undefined
            ? {
                color:
                  typeof person.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(person.color)
                    ? person.color.toLowerCase()
                    : null,
              }
            : {}),
          // Only when the backup says anything about it (older backups do not).
          ...(person.zakres !== undefined ? { zakres: (person.zakres ?? '').trim() } : {}),
          ...(typeof person.pocztaWylaczona === 'boolean' ? { poczta_wylaczona: person.pocztaWylaczona } : {}),
        })),
      );
    }

    return { tables, bezUsuwania };
  }

  /** How much of a table's rows one staging request carries — well under any request limit. */
  private static readonly RESTORE_SLICE_BYTES = 1_500_000;

  /** `rows` in slices of at most `maxBytes` of JSON each (a row bigger than that alone). */
  private static byteSlices<T>(rows: T[], maxBytes: number): T[][] {
    const out: T[][] = [];
    let slice: T[] = [];
    let bytes = 0;
    for (const row of rows) {
      const size = Buffer.byteLength(JSON.stringify(row), 'utf8');
      if (slice.length > 0 && bytes + size > maxBytes) {
        out.push(slice);
        slice = [];
        bytes = 0;
      }
      slice.push(row);
      bytes += size;
    }
    if (slice.length > 0) out.push(slice);
    return out;
  }

  /** A restore's database error; the one a missing migration gives says which file to run. */
  private static restoreError(step: string, message: string): Error {
    if (/restore_staging|restore_apply/.test(message) && /does not exist|Could not find/i.test(message)) {
      return new AppError('restoreMigrationMissing');
    }
    return new Error(`restore (${step}): ${message}`);
  }

  /**
   * Make the shared tables equal to the backup (the sections it carries) in ONE
   * database transaction: the rows go to `restore_staging` in slices, then
   * `restore_apply` writes them all or nothing (supabase/restore-transakcja.sql).
   * A failure anywhere leaves the data exactly as it was; the safety copy taken
   * just before (main.ts) remains the way back from restoring the wrong file.
   *
   * Every row keeps the backup's id, so links between restored rows hold as
   * they were. Rows the backup does not have are deleted — a community added
   * after the backup was taken goes with it.
   */
  async importFullBackup(backup: BackupData): Promise<void> {
    const d = backup.data;
    // Every read below must see the live tables.
    this.invalidateAllCaches();
    const nameKey = (value: unknown) => String(value ?? '').trim().toLowerCase();
    // The few live facts a backup without its own library or templates still
    // links its versions through.
    const liveLibrary = d.zebrania && !d.zebraniaSprawozdania ? await this.getSprawozdaniaLista() : null;
    const lookups: RestoreLookups = {
      now: new Date().toISOString(),
      sprawozdania: liveLibrary
        ? {
            idByKey: new Map(liveLibrary.map((r) => [`${r.nrWsp}|${r.okresOd}|${r.okresDo}`, r.id] as const)),
            maxId: liveLibrary.reduce((max, r) => Math.max(max, r.id), 0),
          }
        : null,
      szablonIdByNazwa:
        d.zebrania && !d.mailingSzablony
          ? new Map((await this.getMailingSzablony()).map((t) => [nameKey(t.nazwa), t.id] as const))
          : null,
    };
    const plan = DatabaseService.planRestore(backup, lookups);

    const restoreId = randomUUID();
    try {
      let seq = 0;
      for (const { tabela, wiersze } of plan.tables) {
        for (const slice of DatabaseService.byteSlices(wiersze, DatabaseService.RESTORE_SLICE_BYTES)) {
          const { error } = await getSupabase()
            .from('restore_staging')
            .insert({ restore_id: restoreId, seq: seq++, tabela, wiersze: slice });
          if (error) throw DatabaseService.restoreError('staging', error.message);
        }
      }
      const { data, error } = await getSupabase().rpc('restore_apply', {
        p_restore_id: restoreId,
        p_tabele: plan.tables.map((t) => t.tabela),
        p_bez_usuwania: plan.bezUsuwania,
      });
      if (error) throw DatabaseService.restoreError('apply', error.message);
      log.info(`[BACKUP] restore_apply wrote: ${JSON.stringify(data)}`);
    } catch (error) {
      // The function empties the staging itself — but not when it failed (its
      // transaction is rolled back) or was never reached.
      await getSupabase()
        .from('restore_staging')
        .delete()
        .eq('restore_id', restoreId)
        .then(
          () => undefined,
          () => undefined,
        );
      throw error;
    } finally {
      this.invalidateAllCaches();
    }

    this.importSettings({ settings: d.settings });
  }

  close(): void {
    // Nothing to release; the Supabase client + electron-store don't need explicit closing.
  }
}

export default DatabaseService;
