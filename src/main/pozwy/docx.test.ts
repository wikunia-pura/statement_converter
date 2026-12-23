/**
 * The card's DOCX and the reading of accounting files — on invented data.
 */
import { describe, expect, it } from 'vitest';
import AdmZip from 'adm-zip';
import { parseStringPromise } from 'xml2js';
import { kartaDocx, kartaDocumentXml } from './docx';
import { przelewyZPliku } from './ksiegowania';
import { kartaPozwu } from '../../shared/pozwy-karta';
import { PozewStawkiZrodlo, PozewWierszXls, obliczPozew, pustyPozew } from '../../shared/pozwy';

const r2 = (x: number) => Math.round(x * 100) / 100;

function dane() {
  const d = pustyPozew('2026-10-10');
  let nar = 0;
  const wiersze: PozewWierszXls[] = Array.from({ length: 13 }, (_, mies) => {
    const wn = mies === 0 ? 900 : 300;
    const ma = mies === 2 ? 500 : 0;
    const wnR = mies === 6 ? 120.5 : 0;
    const saldo = r2(wn + wnR - ma);
    nar = r2(nar + saldo);
    return { mies, wn, wnR, ma, saldo, saldoNar: nar };
  });
  d.pliki = [{ nazwa: 'lokinfo_001_20261208_000000.xls', rok: 2026, wiersze, podsumowanie: null, wczytano: '', wczytal: '' }];
  d.dluznik = { imieNazwisko: 'Jan Testowy & <Syn>', pesele: ['90010112349'], lokal: '7', adres: 'ul. Przykładowa 1/7\n00-001 Warszawa' };
  d.wierzyciel = { nazwa: 'Wspólnota Mieszkaniowa Przykładowa 1', adres: 'ul. Przykładowa 1, 00-001 Warszawa', nip: '1234567890', regon: '' };
  d.uchwaly = { 'czynsz:30000': 'Uchwała nr 1/2026' };
  d.postepowanie.notatki = 'Wezwanie wysłane.\nBrak odpowiedzi.';
  return d;
}

const STAWKI = [
  { obowiazujeOd: '2016-01-01', stopaReferencyjna: 1.5, stawka: 7 },
  { obowiazujeOd: '2026-03-05', stopaReferencyjna: 3.75, stawka: 9.25 },
];

describe('kartaDocx', () => {
  it('writes a well-formed package whose text carries the figures', async () => {
    const d = dane();
    const wynik = obliczPozew({ ...d, stawki: STAWKI });
    expect(wynik.gotowy).toBe(true);
    const model = kartaPozwu({ adresNazwa: 'Przykładowa 1', dane: d, wynik, stawkiZrodlo: null, teraz: '2026-12-08T10:00:00.000Z' });
    const zip = new AdmZip(kartaDocx(model, '2026-12-08T10:00:00.000Z'));
    const names = zip.getEntries().map((e) => e.entryName).sort();
    expect(names).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'docProps/app.xml',
      'docProps/core.xml',
      'word/_rels/document.xml.rels',
      'word/document.xml',
      'word/footer1.xml',
      'word/settings.xml',
      'word/styles.xml',
    ]);
    for (const name of names) await expect(parseStringPromise(zip.readAsText(name))).resolves.toBeTruthy();
    // Word asks about updating fields on every opening when the settings say so.
    expect(zip.readAsText('word/settings.xml')).not.toContain('updateFields');
    const xml = kartaDocumentXml(model);
    expect(xml).toContain('Jan Testowy &amp; &lt;Syn&gt;');
    expect(xml).toContain('Uchwała nr 1/2026');
    expect(xml).toContain('<w:br/>');
    // 900 opening − 500 paid = 400 left of last year, then twelve rents and the utilities.
    expect(wynik.naleznoscGlowna).toBe(40000 + 12 * 30000 + 12050);
    expect(xml).toContain('4 120,50 zł');
  });
});

describe('przelewyZPliku', () => {
  const PLIK = [
    'nr_dok\tnr_poz\tdata_p\ttresc\tkwota\tk_wn\tk_ma',
    'BNK/0003\t1\t5.03.2026\tCZYNSZ ZA LUTY LOK 7\t300,00\t131-1\t   -',
    'BNK/0003\t2\t5.03.2026\tCZYNSZ ZA LUTY LOK 7\t300,00\t   -\t204-000007',
    'BNK/0003\t3\t6.03.2026\tczynsz lok 17\t250,00\t   -\t204-000017',
    'BNK/0003\t4\t7.03.2026\tlokal 7A\t100,00\t   -\t204-00007A',
    'BNK/0003\t5\t8.03.2026\tNIEROZPOZNANE #4 x\t20,00\t131-1\t   -',
  ].join('\n');

  it('takes the lines crediting the flat\'s account, never another flat\'s', () => {
    expect(przelewyZPliku(PLIK, '7', 'a.txt')).toEqual([
      { data: '2026-03-05', kwota: 300, tytul: 'CZYNSZ ZA LUTY LOK 7', konto: '204-000007', plik: 'a.txt' },
    ]);
    expect(przelewyZPliku(PLIK, '07', 'a.txt')).toHaveLength(1);
    expect(przelewyZPliku(PLIK, '7a', 'a.txt').map((p) => p.konto)).toEqual(['204-00007A']);
  });

  it("never reads the bank's symbol or an income account as a flat's account", () => {
    const plik = [
      'nr_dok\tnr_poz\tdata_p\ttresc\tkwota\tk_wn\tk_ma',
      'BNK/0003\t1\t5.03.2026\tPRAD\t120,00\t201-0015\t131-1',
      'BNK/0003\t2\t5.03.2026\tNIEROZPOZNANY KONTRAHENT #1 x\t80,00\t   -\t142-2',
      'BNK/0003\t3\t6.03.2026\tnajem\t50,00\t   -\t750-1',
      'BNK/0003\t4\t7.03.2026\tczynsz lok 1\t300,00\t   -\t204-000001',
      'BNK/0003\t5\t8.03.2026\tczynsz lok 2\t310,00\t   -\t205-000002',
    ].join('\n');
    expect(przelewyZPliku(plik, '1', 'a.txt').map((p) => p.konto)).toEqual(['204-000001']);
    // Only the default type's prefix unless the account types say otherwise.
    expect(przelewyZPliku(plik, '2', 'a.txt')).toEqual([]);
    const konta = { prefiksy: ['204', '205'], bankowe: ['131-1', '142-2'] };
    expect(przelewyZPliku(plik, '2', 'a.txt', konta).map((p) => p.konto)).toEqual(['205-000002']);
  });
});

describe('kartaPozwu dates', () => {
  it('prints the local day of an instant, not its UTC day', () => {
    const d = dane();
    const wynik = obliczPozew({ ...d, stawki: STAWKI });
    // 00:30 local time on 8 December — in any zone east of Greenwich its UTC
    // instant is still 7 December, which `iso.slice(0, 10)` would print.
    const lokalnie = new Date(2026, 11, 8, 0, 30).toISOString();
    const karta = (stawkiZrodlo: PozewStawkiZrodlo) =>
      JSON.stringify(kartaPozwu({ adresNazwa: 'Przykładowa 1', dane: d, wynik, stawkiZrodlo, teraz: lokalnie }));
    const model = kartaPozwu({ adresNazwa: 'Przykładowa 1', dane: d, wynik, stawkiZrodlo: null, teraz: lokalnie });
    expect(model.stopka).toContain('wygenerowano 08.12.2026');
    expect(karta({ rodzaj: 'nbp', sprawdzono: null, at: lokalnie })).toContain('(static.nbp.pl) 08.12.2026.');
    expect(karta({ rodzaj: 'zapisane', sprawdzono: lokalnie, at: lokalnie })).toContain('ostatnio potwierdzonej 08.12.2026');
  });
});
