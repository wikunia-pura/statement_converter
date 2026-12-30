/**
 * The restore plan (DatabaseService.planRestore): which tables a backup
 * writes, with which ids and links. The SQL that applies it is
 * supabase/restore-transakcja.sql.
 */
import fs from 'fs';
import path from 'path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  app: { getPath: () => '/tmp', getVersion: () => '0' },
  safeStorage: { isEncryptionAvailable: () => false },
}));
vi.mock('electron-store', () => ({ default: class { get() { return undefined; } set() {} } }));
vi.mock('electron-log', () => ({ default: { info() {}, warn() {}, error() {}, debug() {} } }));

import DatabaseService, { RestoreLookups, RestorePlan } from './database';
import type { BackupData } from '../shared/types';

const T = '2026-01-01T00:00:00.000Z';
const NO_LOOKUPS: RestoreLookups = { now: T, sprawozdania: null, szablonIdByNazwa: null };

function backup(data: Record<string, unknown>): BackupData {
  return {
    format: 'filefunky-backup',
    formatVersion: 1,
    appVersion: '11.0.0',
    createdAt: T,
    data: { banks: [], kontrahenci: [], adresy: [], kontoTypy: [], history: [], settings: {}, ...data },
  } as unknown as BackupData;
}

const rows = (plan: RestorePlan, tabela: string) => plan.tables.find((t) => t.tabela === tabela)?.wiersze;
const tablesOf = (plan: RestorePlan) => plan.tables.map((t) => t.tabela).sort();

const adres = (id: number, nazwa: string, extra: Record<string, unknown> = {}) => ({ id, nazwa, createdAt: T, ...extra });
const statement = (nrWsp: number, rok: number) => ({
  nrWsp,
  nazwa: `Wsp ${nrWsp}`,
  okresOd: `${rok}-01-01`,
  okresDo: `${rok}-12-31`,
  sekcje: [],
});

describe('planRestore', () => {
  it('keeps the backup ids and links rows to communities by name', () => {
    const plan = DatabaseService.planRestore(
      backup({
        banks: [{ id: 4, name: 'PKO', converterId: 'pko_mt940', createdAt: T }],
        adresy: [adres(11, 'Lipowa 1', { bankId: 4 }), adres(12, 'Brzozowa 2', { bankId: 99 })],
        history: [
          { id: 7, fileName: 'a', bankName: 'PKO', converterName: 'x', status: 'success', inputPath: '/', outputPath: '/', convertedAt: T, adresNazwa: ' lipowa 1 ' },
          { id: 8, fileName: 'b', bankName: 'PKO', converterName: 'x', status: 'success', inputPath: '/', outputPath: '/', convertedAt: T, adresNazwa: 'Nie ma takiej' },
        ],
      }),
      NO_LOOKUPS,
    );
    expect(rows(plan, 'banks')!.map((r) => r.id)).toEqual([4]);
    expect(rows(plan, 'adresy')!.map((r) => [r.id, r.bank_id])).toEqual([
      [11, 4],
      // A bank the backup does not carry is no link.
      [12, null],
    ]);
    expect(rows(plan, 'history')!.map((r) => [r.id, r.adres_id])).toEqual([
      [7, 11],
      [8, null],
    ]);
    // Sections the backup does not have are not in the plan, so their tables are left alone.
    expect(tablesOf(plan)).toEqual(['adresy', 'banks', 'history', 'konto_typy', 'kontrahenci']);
    expect(plan.bezUsuwania).toEqual([]);
  });

  it('writes a unique name the backup holds twice once, and links follow the row kept', () => {
    const plan = DatabaseService.planRestore(
      backup({
        banks: [
          { id: 1, name: 'PKO', converterId: 'a', createdAt: T },
          { id: 2, name: ' pko ', converterId: 'b', createdAt: T },
        ],
        adresy: [adres(5, 'Lipowa 1', { bankId: 2 }), adres(6, 'LIPOWA 1', { bankId: 1 })],
        ksiegowaniaPliki: [
          { id: 1, monthKey: '2026-09', kind: 'statement', status: 'ok', adresNazwa: 'Lipowa 1', bankId: 2, relPath: 'a', fileName: 'a', fileMtime: T, fileHash: 'h', scannedAt: T },
        ],
      }),
      NO_LOOKUPS,
    );
    expect(rows(plan, 'banks')!.map((r) => r.id)).toEqual([1]);
    expect(rows(plan, 'adresy')!.map((r) => [r.id, r.bank_id])).toEqual([[5, 1]]);
    expect(rows(plan, 'ksiegowania_pliki')!.map((r) => [r.adres_id, r.bank_id])).toEqual([[5, 1]]);
  });

  it("keeps when a task entered its column, and the Pulpit's thresholds", () => {
    const zadanie = { id: 3, tytul: 'x', status: 'in_progress', createdAt: T, updatedAt: '2026-02-01T00:00:00.000Z' };
    const plan = DatabaseService.planRestore(
      backup({
        zadania: [zadanie, { ...zadanie, id: 4, statusOd: '2026-01-15T00:00:00.000Z' }],
        pulpitUstawienia: { todoDni: 21, inProgressDni: 999, updatedAt: T, updatedBy: 'admin@example.pl' },
      }),
      NO_LOOKUPS,
    );
    // A backup written before `status_od` existed: the last change is the best that is known.
    expect(rows(plan, 'zadania')!.map((r) => [r.id, r.status_od])).toEqual([
      [3, '2026-02-01T00:00:00.000Z'],
      [4, '2026-01-15T00:00:00.000Z'],
    ]);
    // A threshold out of range falls back to its default.
    expect(rows(plan, 'pulpit_ustawienia')).toEqual([
      { id: 1, todo_dni: 21, in_progress_dni: 7, updated_at: T, updated_by: 'admin@example.pl' },
    ]);
    // Null = the defaults were in use: the row goes. Absent = an older backup: the table is left alone.
    expect(rows(DatabaseService.planRestore(backup({ pulpitUstawienia: null }), NO_LOOKUPS), 'pulpit_ustawienia')).toEqual([]);
    expect(tablesOf(DatabaseService.planRestore(backup({}), NO_LOOKUPS))).not.toContain('pulpit_ustawienia');
  });

  it('drops a link the backup cannot back, and gives a meeting one entry at most', () => {
    const zadanie = { id: 3, tytul: 'x', status: 'todo', spotkanieId: 40, createdAt: T, updatedAt: T };
    const withoutMeetings = DatabaseService.planRestore(backup({ zadania: [zadanie] }), NO_LOOKUPS);
    expect(rows(withoutMeetings, 'zadania')![0].spotkanie_id).toBeNull();

    const plan = DatabaseService.planRestore(
      backup({
        spotkania: [{ id: 40, nazwa: 'Zebranie', startsAt: T, typId: 9, lokalizacjaId: 9, zgnJednostkaId: 9, createdAt: T, updatedAt: T }],
        zadania: [zadanie],
        zebrania: [
          { id: 1, spotkanieId: 40, nazwa: 'A', createdAt: T, wersje: [] },
          { id: 2, spotkanieId: 40, nazwa: 'B', createdAt: T, wersje: [] },
        ],
      }),
      NO_LOOKUPS,
    );
    expect(rows(plan, 'zadania')![0].spotkanie_id).toBe(40);
    expect(rows(plan, 'zebrania')!.map((r) => r.spotkanie_id)).toEqual([40, null]);
    // Kinds, places and units the backup does not carry: no link, and their tables untouched.
    expect(rows(plan, 'spotkania')![0]).toMatchObject({ typ_id: null, lokalizacja_id: null, zgn_jednostka_id: null });
    expect(tablesOf(plan)).not.toContain('spotkania_typy');
    expect(tablesOf(plan)).not.toContain('spotkania_lokalizacje');
  });

  it('moves meeting kinds and places only with the meetings', () => {
    const kinds = { spotkaniaTypy: [{ id: 1, nazwa: 'Zebranie', kolor: '#000000', opis: '', createdAt: T }] };
    expect(tablesOf(DatabaseService.planRestore(backup(kinds), NO_LOOKUPS))).not.toContain('spotkania_typy');
    expect(tablesOf(DatabaseService.planRestore(backup({ ...kinds, spotkania: [] }), NO_LOOKUPS))).toContain(
      'spotkania_typy',
    );
  });

  it('leaves the community link to city units alone when the backup has none', () => {
    const without = DatabaseService.planRestore(backup({ adresy: [adres(1, 'A', { zgnJednostkaId: 3 })] }), NO_LOOKUPS);
    expect(rows(without, 'adresy')![0]).not.toHaveProperty('zgn_jednostka_id');
    const withUnits = DatabaseService.planRestore(
      backup({ adresy: [adres(1, 'A', { zgnJednostkaId: 3 })], zgnJednostki: [{ id: 3, nazwa: 'ZGN', email: 'z@x.pl', createdAt: T }] }),
      NO_LOOKUPS,
    );
    expect(rows(withUnits, 'adresy')![0].zgn_jednostka_id).toBe(3);
  });

  it('keeps the "no city unit" mark, and reads an older backup without it as unmarked', () => {
    const plan = DatabaseService.planRestore(
      backup({ adresy: [adres(1, 'A', { bezZgn: true }), adres(2, 'B')] }),
      NO_LOOKUPS,
    );
    expect(rows(plan, 'adresy')!.map((r) => r.bez_zgn)).toEqual([true, false]);
  });

  it('keeps the areas, and reads an older backup without them as not entered', () => {
    const plan = DatabaseService.planRestore(
      backup({ adresy: [adres(1, 'A', { powierzchnie: { calkowita: 812.5, miasto: 0, pozytki: 14 } }), adres(2, 'B')] }),
      NO_LOOKUPS,
    );
    expect(rows(plan, 'adresy')!.map((r) => r.powierzchnie)).toEqual([
      { calkowita: 812.5, miasto: 0, pozytki: 14 },
      { calkowita: null, miasto: null, pozytki: null },
    ]);
  });

  it('links a version to its library statement, and brings back one only its copy has', () => {
    const kopia = (s: ReturnType<typeof statement>, sprawozdanieId?: number) => ({ dane: s, plikNazwa: 'p.pdf', sprawozdanieId, dodano: T, dodal: '' });
    const plan = DatabaseService.planRestore(
      backup({
        zebraniaSprawozdania: [{ id: 30, ...statement(1, 2025), dane: statement(1, 2025), plikNazwa: 'a.pdf', importedAt: T }],
        zebrania: [
          {
            id: 1,
            nazwa: 'Z',
            createdAt: T,
            wersje: [
              { id: 10, major: 1, minor: 0, createdAt: T, materialy: [], sprawozdanie: kopia(statement(1, 2025), 55) },
              // Only in the copy: back under its own id.
              { id: 11, major: 1, minor: 1, createdAt: T, materialy: [], sprawozdanie: kopia(statement(2, 2025), 31) },
              // Only in the copy, its id taken by another library row: a new one.
              { id: 12, major: 1, minor: 2, createdAt: T, materialy: [], sprawozdanie: kopia(statement(3, 2025), 30) },
            ],
          },
        ],
      }),
      NO_LOOKUPS,
    );
    expect(rows(plan, 'zebrania_wersje')!.map((r) => [r.id, r.sprawozdanie_id])).toEqual([
      [10, 30],
      [11, 31],
      [12, 32],
    ]);
    expect(rows(plan, 'zebrania_sprawozdania')!.map((r) => [r.id, r.nr_wsp])).toEqual([
      [30, 1],
      [31, 2],
      [32, 3],
    ]);
    expect(plan.bezUsuwania).toEqual([]);
  });

  it('adds to the live library, without replacing it, for a backup that has none of its own', () => {
    const plan = DatabaseService.planRestore(
      backup({
        zebrania: [
          {
            id: 1,
            nazwa: 'Z',
            createdAt: T,
            wersje: [
              { id: 10, major: 1, minor: 0, createdAt: T, materialy: [], sprawozdanie: { dane: statement(1, 2025), plikNazwa: '' } },
              { id: 11, major: 1, minor: 1, createdAt: T, materialy: [], sprawozdanie: { dane: statement(2, 2025), plikNazwa: '' } },
            ],
          },
        ],
      }),
      { now: T, szablonIdByNazwa: null, sprawozdania: { idByKey: new Map([['1|2025-01-01|2025-12-31', 400]]), maxId: 400 } },
    );
    expect(rows(plan, 'zebrania_wersje')!.map((r) => r.sprawozdanie_id)).toEqual([400, 401]);
    expect(rows(plan, 'zebrania_sprawozdania')!.map((r) => r.id)).toEqual([401]);
    expect(plan.bezUsuwania).toEqual(['zebrania_sprawozdania']);
  });

  it('gives every row of a table the same columns (a bulk insert would null a missing one)', () => {
    const plan = DatabaseService.planRestore(
      backup({
        banks: [{ id: 1, name: 'PKO', converterId: 'a', createdAt: T }],
        kontoTypy: [
          { id: 1, name: 'E', bankAccountSymbol: '131-1', apartmentPrefix: '204', isDefault: true, createdAt: T },
          { id: 2, name: 'F', bankAccountSymbol: '131-2', apartmentPrefix: '205', isDefault: true, createdAt: T },
        ],
        ksiegowaniaKonwersje: [
          { id: 1, fileName: 'a', bankName: 'b', converterName: 'c', status: 'success', inputPath: '/', outputPath: '/', convertedAt: T, manual: true },
          { id: 2, fileName: 'a', bankName: 'b', converterName: 'c', status: 'success', inputPath: '/', outputPath: '/', convertedAt: T },
        ],
        appUserNames: [
          { email: 'Anna@X.pl', firstName: ' Anna ', lastName: '', color: '#ABCDEF' },
          { email: 'jan@x.pl', firstName: 'Jan', lastName: null },
        ],
        zebraniaUstawienia: null,
      }),
      NO_LOOKUPS,
    );
    for (const { tabela, wiersze } of plan.tables) {
      if (tabela === 'app_users') continue;
      const shapes = new Set(wiersze.map((w) => Object.keys(w).sort().join(',')));
      expect(shapes.size, tabela).toBeLessThanOrEqual(1);
    }
    // One default only — the backup's first.
    expect(rows(plan, 'konto_typy')!.map((r) => r.is_default)).toEqual([true, false]);
    expect(rows(plan, 'ksiegowania_konwersje')!.map((r) => r.recznie)).toEqual([true, false]);
    // Names only; the colour only where the backup has one.
    expect(rows(plan, 'app_users')).toEqual([
      { email: 'anna@x.pl', first_name: 'Anna', last_name: null, color: '#abcdef' },
      { email: 'jan@x.pl', first_name: 'Jan', last_name: null },
    ]);
    // A section the backup carries as "none" empties its table.
    expect(rows(plan, 'zebrania_ustawienia')).toEqual([]);
  });

  it('gives a row an old backup wrote without an id the next one free', () => {
    const plan = DatabaseService.planRestore(
      backup({ kontrahenci: [{ id: 5, nazwa: 'A', kontoKontrahenta: '1' }, { nazwa: 'B', kontoKontrahenta: '2' }] }),
      NO_LOOKUPS,
    );
    expect(rows(plan, 'kontrahenci')!.map((r) => r.id)).toEqual([5, 6]);
  });

  it('restores Pozwy sądowe by community name and the rate periods once per start day', () => {
    const plan = DatabaseService.planRestore(
      backup({
        pozwySadowe: [
          { id: 3, adresNazwa: 'Lipowa 1', dane: { dluznik: { imieNazwisko: 'Jan Testowy' } }, createdAt: T, createdBy: 'a', updatedAt: T, updatedBy: 'a' },
          { id: 4, adresNazwa: '', dane: {}, createdAt: T, createdBy: '', updatedAt: T, updatedBy: '' },
        ],
        pozwyStawki: [
          { id: 1, obowiazujeOd: '2016-01-01', stopaReferencyjna: 1.5, stawka: 7, zrodlo: 'nbp', pobranoAt: T, sprawdzonoAt: T },
          { id: 2, obowiazujeOd: '2016-01-01', stopaReferencyjna: 1.5, stawka: 7, zrodlo: 'nbp', pobranoAt: T, sprawdzonoAt: T },
        ],
      }),
      NO_LOOKUPS,
    );
    const pozwy = rows(plan, 'pozwy_sadowe')!;
    expect(pozwy.map((r) => [r.id, r.adres_nazwa])).toEqual([[3, 'Lipowa 1']]);
    expect((pozwy[0].dane as { dluznik: { imieNazwisko: string; pesele: string[] } }).dluznik).toMatchObject({ imieNazwisko: 'Jan Testowy', pesele: [''] });
    expect(rows(plan, 'pozwy_stawki')!.map((r) => [r.id, r.obowiazuje_od])).toEqual([[2, '2016-01-01']]);
  });

  it('restores the cloud-copy rows once per place and content, and drops a row that names no valid object', () => {
    const sha = 'a'.repeat(64);
    const plik = (id: number, extra: Record<string, unknown> = {}) => ({
      id,
      zrodlo: 'konwersja',
      wpis: 'w-1',
      wpisAt: T,
      rola: 'wyciag',
      nazwa: 'wyciag.txt',
      sciezka: 'C:\\Wyciagi\\wyciag.txt',
      klucz: 'c:/wyciagi/wyciag.txt',
      sha256: sha,
      obiekt: `${sha}.txt.gz`,
      rozmiar: 120,
      rozmiarOryginalu: 900,
      gzip: true,
      adresNazwa: null,
      dodanyBy: 'a',
      dodanyAt: T,
      ...extra,
    });
    const plan = DatabaseService.planRestore(
      backup({
        archiwumPliki: [
          plik(1),
          plik(2, { wpis: 'w-2' }),
          plik(3, { klucz: 'skan:2026/wyciag.pdf', obiekt: '../escape.pdf' }),
          plik(4, { zrodlo: 'medykamenty', klucz: 'x' }),
        ],
      }),
      NO_LOOKUPS,
    );
    const archiwum = rows(plan, 'archiwum_pliki')!;
    expect(archiwum.map((r) => [r.id, r.wpis, r.gzip])).toEqual([[2, 'w-2', true]]);
    expect(tablesOf(DatabaseService.planRestore(backup({}), NO_LOOKUPS))).not.toContain('archiwum_pliki');
  });

  it('links a community document by id, then by name, and drops one without its community', () => {
    const doc = (id: number, extra: Record<string, unknown> = {}) => ({
      id,
      adresId: 11,
      adresNazwa: 'Lipowa 1',
      rodzaj: 'uchwala_zarzad',
      nazwa: `Uchwała ${id}.pdf`,
      numer: ` ${id}/2020 `,
      dataDokumentu: '2020-02-30',
      obiekt: `0000000${id}-0000-4000-8000-000000000000.pdf`,
      rozmiar: 1000,
      dodanyBy: 'a@example.pl',
      dodanyAt: T,
      ...extra,
    });
    const plan = DatabaseService.planRestore(
      backup({
        adresy: [adres(11, 'Lipowa 1'), adres(12, 'Brzozowa 2')],
        adresyDokumenty: [
          // The community renamed since: the id still finds it, and the row takes its name.
          doc(1, { adresNazwa: 'Lipowa 1 (stara nazwa)', dataDokumentu: '2020-03-01' }),
          // An id the backup does not carry: the name does.
          doc(2, { adresId: 99, adresNazwa: 'brzozowa 2' }),
          // Neither: the document has no community to belong to.
          doc(3, { adresId: 98, adresNazwa: 'Nie ma takiej' }),
          // Not a key the app makes.
          doc(4, { obiekt: '../escape.pdf' }),
          doc(5, { rodzaj: 'faktura' }),
        ],
      }),
      NO_LOOKUPS,
    );
    expect(
      rows(plan, 'adresy_dokumenty')!.map((r) => [r.id, r.adres_id, r.adres_nazwa, r.numer, r.data_dokumentu]),
    ).toEqual([
      [1, 11, 'Lipowa 1', '1/2020', '2020-03-01'],
      // 30 February is no day: the date goes, the document stays.
      [2, 12, 'Brzozowa 2', '2/2020', null],
    ]);
    expect(tablesOf(DatabaseService.planRestore(backup({}), NO_LOOKUPS))).not.toContain('adresy_dokumenty');
  });

  it('restores the inspections: kinds folded by name, rows linked by community, orphans dropped', () => {
    const typ = (id: number, nazwa: string) => ({ id, nazwa, okresMiesiace: 12, dniOstrzezenia: 30, opis: '', kolejnosc: id, createdBy: '', createdAt: T });
    const przeglad = (id: number, extra: Record<string, unknown> = {}) => ({
      id,
      typId: 1,
      adresId: 11,
      adresNazwa: 'Lipowa 1',
      dataPrzegladu: '2026-03-01',
      terminNastepnego: '2027-03-01',
      wykonawca: 'Firma Test',
      opis: '',
      dodanyBy: '',
      dodanyAt: T,
      zmienionyBy: '',
      zmienionyAt: T,
      ...extra,
    });
    const plan = DatabaseService.planRestore(
      backup({
        adresy: [adres(11, 'Lipowa 1'), adres(12, 'Brzozowa 2')],
        // The same name twice: written once, the second's rows follow the first.
        przegladyTypy: [typ(1, 'Kominiarski'), typ(2, 'kominiarski '), typ(3, 'Gazowy')],
        przeglady: [
          przeglad(1),
          przeglad(2, { typId: 2, adresId: 99, adresNazwa: 'brzozowa 2' }),
          // Neither its community nor its kind is in the backup.
          przeglad(3, { adresId: 98, adresNazwa: 'Nie ma takiej' }),
          przeglad(4, { typId: 77 }),
          // No real day.
          przeglad(5, { dataPrzegladu: '2026-02-30' }),
        ],
        przegladyZalaczniki: [
          { id: 1, przegladId: 1, nazwa: 'protokol.pdf', obiekt: '00000001-0000-4000-8000-000000000000.pdf', rozmiar: 10, dodanyBy: '', dodanyAt: T },
          { id: 2, przegladId: 3, nazwa: 'x.pdf', obiekt: '00000002-0000-4000-8000-000000000000.pdf', rozmiar: 10, dodanyBy: '', dodanyAt: T },
          { id: 3, przegladId: 1, nazwa: 'y.pdf', obiekt: '../escape.pdf', rozmiar: 10, dodanyBy: '', dodanyAt: T },
        ],
        przegladyWspolnoty: [
          { id: 1, typId: 3, adresId: 12, adresNazwa: 'Brzozowa 2', nieDotyczy: true, terminReczny: 'jutro', zmienionyBy: '', zmienionyAt: T },
        ],
      }),
      NO_LOOKUPS,
    );
    expect(rows(plan, 'przeglady_typy')!.map((r) => [r.id, r.nazwa])).toEqual([
      [1, 'Kominiarski'],
      [3, 'Gazowy'],
    ]);
    expect(rows(plan, 'przeglady')!.map((r) => [r.id, r.typ_id, r.adres_id, r.adres_nazwa])).toEqual([
      [1, 1, 11, 'Lipowa 1'],
      [2, 1, 12, 'Brzozowa 2'],
    ]);
    expect(rows(plan, 'przeglady_zalaczniki')!.map((r) => r.id)).toEqual([1]);
    expect(rows(plan, 'przeglady_wspolnoty')).toEqual([
      expect.objectContaining({ typ_id: 3, adres_id: 12, nie_dotyczy: true, termin_reczny: null }),
    ]);
    expect(tablesOf(DatabaseService.planRestore(backup({}), NO_LOOKUPS))).not.toContain('przeglady');
  });

  it('restores the assistant: conversations with their messages, usage, and the limit', () => {
    const msg = (id: number, rola: string, extra: Record<string, unknown> = {}) => ({
      id,
      rozmowaId: 0,
      rola,
      tresc: `t${id}`,
      sprawdzenia: [],
      nieWiem: false,
      ocena: null,
      ocenaKomentarz: '',
      model: null,
      kosztUsd: 0,
      createdAt: T,
      ...extra,
    });
    const plan = DatabaseService.planRestore(
      backup({
        asystentRozmowy: [
          {
            id: 5,
            autorEmail: 'a@example.pl',
            tytul: 'Pytanie',
            createdAt: T,
            updatedAt: T,
            wiadomosci: [msg(10, 'user'), msg(11, 'assistant', { ocena: -1, ocenaKomentarz: 'źle', kosztUsd: 0.0042 })],
          },
        ],
        asystentZuzycie: [
          {
            id: 3,
            autorEmail: 'a@example.pl',
            model: 'claude-haiku-5-5',
            inputTokens: 1,
            outputTokens: 2,
            cacheReadTokens: 3,
            cacheWriteTokens: 4,
            kosztUsd: 0.0042,
            createdAt: T,
          },
        ],
        asystentUstawienia: { limitUsd: 35.5, model: 'claude-sonnet-5-5', updatedAt: T, updatedBy: 'admin@example.pl' },
      }),
      NO_LOOKUPS,
    );
    expect(rows(plan, 'asystent_rozmowy')!.map((r) => [r.id, r.autor_email])).toEqual([[5, 'a@example.pl']]);
    // Messages follow their conversation's id, whatever the backup wrote in them.
    expect(rows(plan, 'asystent_wiadomosci')!.map((r) => [r.id, r.rozmowa_id, r.rola, r.ocena])).toEqual([
      [10, 5, 'user', null],
      [11, 5, 'assistant', -1],
    ]);
    // No mark in the backup: the columns are not named, so it restores into a database without them.
    expect(rows(plan, 'asystent_wiadomosci')!.some((r) => 'poprawione_at' in r)).toBe(false);
    const zeZnakiem = DatabaseService.planRestore(
      backup({
        asystentRozmowy: [
          {
            id: 5,
            autorEmail: 'a@example.pl',
            tytul: 'Pytanie',
            createdAt: T,
            updatedAt: T,
            wiadomosci: [
              msg(10, 'user'),
              msg(11, 'assistant', { nieWiem: true, poprawioneAt: T, poprawioneBy: 'admin@example.pl' }),
            ],
          },
        ],
      }),
      NO_LOOKUPS,
    );
    expect(rows(zeZnakiem, 'asystent_wiadomosci')!.map((r) => [r.poprawione_at, r.poprawione_by])).toEqual([
      [null, ''],
      [T, 'admin@example.pl'],
    ]);
    // The usage ledger is never restored: the monthly limit counts from it.
    expect(rows(plan, 'asystent_zuzycie')).toBeUndefined();
    expect(rows(plan, 'asystent_ustawienia')!.map((r) => [r.id, r.limit_usd, r.model])).toEqual([[1, 35.5, 'claude-sonnet-5-5']]);
    // An older backup leaves the live tables alone.
    const old = tablesOf(DatabaseService.planRestore(backup({}), NO_LOOKUPS));
    expect(old.filter((t) => t.startsWith('asystent_'))).toEqual([]);
  });

  it('writes only columns the SQL declares, and every NOT NULL column without a default (new tables)', () => {
    const sqlDir = path.resolve(__dirname, '../../supabase');
    const sql = fs
      .readdirSync(sqlDir)
      .filter((f) => f.endsWith('.sql'))
      .map((f) => fs.readFileSync(path.join(sqlDir, f), 'utf8').replace(/--.*$/gm, ''))
      .join('\n');
    // table -> column -> "must be written" (NOT NULL, no default, not an identity/serial id).
    const columns = new Map<string, Map<string, boolean>>();
    const column = (tabela: string, name: string, def: string) => {
      const cols = columns.get(tabela) ?? new Map<string, boolean>();
      const required = /\bnot null\b/i.test(def) && !/\bdefault\b|\bgenerated\b|\bbigserial\b|\bserial\b/i.test(def);
      cols.set(name, required);
      columns.set(tabela, cols);
    };
    for (const m of sql.matchAll(/create table (?:if not exists )?public\.(\w+)\s*\(([\s\S]*?)\n\);/gi)) {
      for (const line of m[2].split('\n')) {
        const c = /^\s*([a-z_][a-z0-9_]*)\s+(\S.*)$/i.exec(line);
        if (c && !/^(constraint|unique|primary|check|foreign)$/i.test(c[1])) column(m[1], c[1], c[2]);
      }
    }
    for (const m of sql.matchAll(/alter table (?:only )?public\.(\w+)\s+([^;]*);/gi)) {
      for (const a of m[2].matchAll(/add column (?:if not exists )?([a-z_][a-z0-9_]*)\s+([^,]*)/gi)) column(m[1], a[1], a[2]);
    }

    const sha = 'b'.repeat(64);
    const plan = DatabaseService.planRestore(
      backup({
        adresy: [adres(11, 'Lipowa 1', { bezZgn: true, powierzchnie: { calkowita: 100 } })],
        pozwySadowe: [{ id: 3, adresNazwa: 'Lipowa 1', dane: {}, createdAt: T, createdBy: 'a', updatedAt: T, updatedBy: 'a' }],
        pozwyStawki: [{ id: 1, obowiazujeOd: '2016-01-01', stopaReferencyjna: 1.5, stawka: 7, zrodlo: 'nbp', pobranoAt: T, sprawdzonoAt: T }],
        archiwumPliki: [
          {
            id: 1, zrodlo: 'konwersja', wpis: 'w', wpisAt: T, rola: 'wyciag', nazwa: 'a.txt', sciezka: '/a.txt', klucz: '/a.txt',
            sha256: sha, obiekt: `${sha}.txt.gz`, rozmiar: 1, rozmiarOryginalu: 2, gzip: true, adresNazwa: null, dodanyBy: 'a', dodanyAt: T,
          },
        ],
        adresyDokumenty: [
          { id: 1, adresId: 11, adresNazwa: 'Lipowa 1', rodzaj: 'uchwala_zarzad', nazwa: 'u.pdf', numer: '1', dataDokumentu: '2020-01-01',
            obiekt: '00000001-0000-4000-8000-000000000000.pdf', rozmiar: 1, dodanyBy: 'a', dodanyAt: T },
        ],
        asystentRozmowy: [
          { id: 5, autorEmail: 'a@example.pl', tytul: 't', createdAt: T, updatedAt: T,
            wiadomosci: [{ id: 10, rozmowaId: 5, rola: 'user', tresc: 'x', sprawdzenia: [], nieWiem: false, ocena: null, ocenaKomentarz: '', model: null, kosztUsd: 0, createdAt: T }] },
        ],
        asystentZuzycie: [
          { id: 3, autorEmail: 'a@example.pl', model: 'claude-haiku-5-5', inputTokens: 1, outputTokens: 2, cacheReadTokens: 3, cacheWriteTokens: 4, kosztUsd: 0.1, createdAt: T },
        ],
        asystentUstawienia: { limitUsd: 20, model: 'claude-haiku-5-5', updatedAt: T, updatedBy: 'a' },
        czatWiadomosci: [{ id: 1, autorEmail: 'a@example.pl', tresc: 'hej 🙂', mentions: ['b@example.pl'], zalaczniki: [], createdAt: T }],
        pulpitUstawienia: { todoDni: 14, inProgressDni: 7, updatedAt: T, updatedBy: 'a' },
        ksiegowaniaNieksiegowalne: [{ id: 1, monthKey: '2026-01', adresNazwa: 'Lipowa 1', createdBy: 'a', createdAt: T }],
        ksiegowaniaKontrole: [
          {
            id: 1, email: 'a@example.pl', okres: '1–5 stycznia 2026', nazwa: 'kontrola.pdf', rozmiar: 1,
            obiekt: '00000001-0000-4000-8000-000000000000.pdf', dodanyAt: T, zrobioneAt: null, zrobioneBy: '',
            przypisanyEmail: 'b@example.pl',
          },
          { id: 2, email: 'a@example.pl', okres: 'x', nazwa: 'x.pdf', rozmiar: 1, obiekt: '../escape.pdf', dodanyAt: T, zrobioneAt: null, zrobioneBy: '' },
        ],
        podatkiZus: [{ id: 1, nip: '1234563218', dane: {}, createdAt: T, createdBy: 'a', updatedAt: T, updatedBy: 'a' }],
        podatkiZusRozliczenia: [
          { id: 1, nip: '1234563218', okres: '2026-01', identyfikator: 1, dane: {}, createdAt: T, createdBy: 'a', updatedAt: T, updatedBy: 'a' },
        ],
        podatkiZusWysylki: [{ id: 1, nip: '1234563218', okres: '2026-01', dokument: 'DRA', srodowisko: 'test', at: T, identyfikator: 1 }],
      }),
      NO_LOOKUPS,
    );
    const checked = new Set<string>();
    // The PDF whose object is not a key of ours stays out.
    expect(rows(plan, 'ksiegowania_kontrole')!.map((r) => r.id)).toEqual([1]);
    for (const { tabela, wiersze } of plan.tables) {
      if (tabela === 'app_users' || wiersze.length === 0) continue;
      const cols = columns.get(tabela);
      if (!cols) continue; // a table created by schema.sql in a form this reader does not parse
      checked.add(tabela);
      const keys = new Set(Object.keys(wiersze[0]));
      for (const k of keys) expect(cols.has(k), `${tabela}.${k} is not a column in supabase/*.sql`).toBe(true);
      for (const [name, required] of cols) {
        if (required && name !== 'id') expect(keys.has(name), `${tabela}.${name} is NOT NULL without a default and is not written`).toBe(true);
      }
    }
    for (const t of [
      'adresy', 'pozwy_sadowe', 'pozwy_stawki', 'archiwum_pliki', 'adresy_dokumenty', 'asystent_rozmowy', 'asystent_wiadomosci',
      'asystent_ustawienia', 'ksiegowania_nieksiegowalne', 'ksiegowania_kontrole', 'podatki_zus', 'podatki_zus_rozliczenia', 'podatki_zus_wysylki',
      'pulpit_ustawienia', 'czat_wiadomosci',
    ]) {
      expect(checked.has(t), `${t} was not compared with its SQL`).toBe(true);
    }
  });

  it('restores mailbox messages without their text, dropping links the backup cannot back', () => {
    const mail = (id: number, extra: Record<string, unknown> = {}) => ({
      id,
      messageId: `<m${id}@example.test>`,
      uid: id,
      uidvalidity: 7,
      watekId: `<m${id}@example.test>`,
      odEmail: 'a@example.test',
      odNazwa: 'A',
      doAdresy: 'b@example.test',
      temat: `Temat ${id}`,
      dataWiadomosci: T,
      zalaczniki: [],
      rodzaj: 'zwykla',
      status: 'nowa',
      przypisanyEmail: null,
      przypisanaPrzez: null,
      przypisanaAt: null,
      zadanieId: null,
      adresId: 11,
      adresNazwa: 'Lipowa 1',
      zamknietaPrzez: null,
      zamknietaAt: null,
      aiStatus: 'gotowe',
      aiProby: 1,
      aiBlad: null,
      aiModel: 'm',
      aiAt: T,
      ai: null,
      maTresc: true,
      createdAt: T,
      updatedAt: T,
      ...extra,
    });
    const zadanie = { id: 3, tytul: 'x', status: 'todo', createdAt: T, updatedAt: T };
    const plan = DatabaseService.planRestore(
      backup({
        adresy: [adres(11, 'Lipowa 1')],
        zadania: [zadanie],
        pocztaWiadomosci: [
          mail(1, { status: 'zadanie', zadanieId: 3 }),
          // A task the backup does not carry: the mail stays, closed as handled.
          mail(2, { status: 'zadanie', zadanieId: 99 }),
          // A community the backup lacks, found by name or dropped.
          mail(3, { adresId: 98, adresNazwa: 'Nie ma takiej' }),
          // Not a status the app has: not restorable.
          mail(4, { status: 'dziwny' }),
          // The same Message-ID twice: written once.
          mail(5, { messageId: '<m1@example.test>' }),
          // The same Message-ID read from another mailbox is another mail: it keeps its mailbox.
          mail(6, { messageId: '<m1@example.test>', skrzynkaKlucz: 'os:a@example.test:x@example.test' }),
        ],
      }),
      NO_LOOKUPS,
    );
    const out = rows(plan, 'poczta_wiadomosci')!;
    expect(out.map((r) => [r.id, r.status, r.zadanie_id, r.adres_id])).toEqual([
      [5, 'nowa', null, 11],
      [2, 'zalatwiona', null, 11],
      [3, 'nowa', null, null],
      [6, 'nowa', null, 11],
    ]);
    expect(out.map((r) => r.skrzynka_klucz)).toEqual(['wspolna', 'wspolna', 'wspolna', 'os:a@example.test:x@example.test']);
    // The text is never part of a row, and neither is the generated column.
    expect(Object.keys(out[0])).not.toContain('tresc_tekst');
    expect(Object.keys(out[0])).not.toContain('ma_tresc');
    expect(tablesOf(DatabaseService.planRestore(backup({}), NO_LOOKUPS))).not.toContain('poczta_wiadomosci');
  });

  it('restores the comments under the mails that come back, and drops the rest', () => {
    const T = '2026-12-01T10:00:00.000Z';
    const mail = (id: number, messageId: string) =>
      ({
        id, messageId, uid: id, uidvalidity: 1, watekId: messageId, odEmail: 'a@example.test', odNazwa: 'A',
        doAdresy: '', temat: 't', dataWiadomosci: T, zalaczniki: [], rodzaj: 'zwykla', status: 'nowa',
        przypisanyEmail: null, przypisanaPrzez: null, przypisanaAt: null, zadanieId: null, adresId: null,
        adresNazwa: null, zamknietaPrzez: null, zamknietaAt: null, aiStatus: 'oczekuje', aiProby: 0, aiBlad: null,
        aiModel: null, aiAt: null, ai: null, maTresc: false, createdAt: T, updatedAt: T,
        skrzynkaKlucz: 'wspolna', skrzynkaNazwa: null, wlascicielEmail: null, przeniesionaPrzez: null, przeniesionaAt: null,
      }) as unknown as Parameters<typeof backup>[0]['pocztaWiadomosci'] extends (infer M)[] | undefined ? M : never;
    const komentarz = (id: number, wiadomoscId: number, tresc = 'ok') => ({
      id, wiadomoscId, autorEmail: 'a@example.test', tresc, mentions: ['B@example.test', 'nie-adres'], createdAt: T,
    });
    const plan = DatabaseService.planRestore(
      backup({
        pocztaWiadomosci: [mail(1, '<a@x>'), mail(2, '<b@x>')],
        pocztaKomentarze: [komentarz(10, 1), komentarz(11, 99), komentarz(12, 2, '   ')],
      }),
      NO_LOOKUPS,
    );
    const out = rows(plan, 'poczta_komentarze')!;
    // The one under a mail the backup lacks and the empty one are left out; tags are normalised.
    expect(out.map((r) => [r.id, r.wiadomosc_id])).toEqual([[10, 1]]);
    expect(out[0].mentions).toEqual(['b@example.test']);
  });
});
