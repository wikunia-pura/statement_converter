/**
 * The KEDU import's treatment of the payer's DRA settings (accident rate, due day) — on invented data.
 */
import { afterEach, describe, expect, it } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { PodatekZusPlatnik, PodatekZusRozliczenie, pusteDaneRozliczenia, pusteDaneZusPlatnika } from '../../shared/podatki-zus';
import { czytajKedu, importujKedu } from './zusImport';

const NIP = '5260250995';

const dra = (okres: string, stopa: string, termin = '6') =>
  `<?xml version="1.0" encoding="UTF-8"?><KEDU><ZUSDRA>` +
  `<I><p1>${termin}</p1><p2><p1>1</p1><p2>${okres}</p2></p2></I>` +
  `<II><p1>${NIP}</p1><p2>123456789</p2><p3>Wspolnota Testowa</p3></II>` +
  `<III><p1>0</p1><p3>${stopa}</p3></III>` +
  `</ZUSDRA></KEDU>`;

const katalogi: string[] = [];
function plik(xml: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zus-import-'));
  katalogi.push(dir);
  const p = path.join(dir, 'kedu.xml');
  fs.writeFileSync(p, xml, 'utf8');
  return p;
}
afterEach(() => {
  while (katalogi.length) fs.rmSync(katalogi.pop()!, { recursive: true, force: true });
});

const platnik = (stopa: number | null, termin = '6'): PodatekZusPlatnik => ({
  id: 7,
  nip: NIP,
  dane: { ...pusteDaneZusPlatnika(), nazwaSkrocona: 'WSPOLNOTA', regon: '123456789', stopaWypadkowa: stopa, terminDra: termin },
  createdAt: '',
  createdBy: '',
  updatedAt: '',
  updatedBy: '',
});

const miesiac = (okres: string, identyfikator = 1): PodatekZusRozliczenie => ({
  id: 1,
  nip: NIP,
  okres,
  identyfikator,
  dane: pusteDaneRozliczenia(),
  createdAt: '',
  createdBy: '',
  updatedAt: '',
  updatedBy: '',
});

describe('KEDU import — DRA settings of the payer', () => {
  it('reads a damaged accident rate as missing, never as NaN', () => {
    const o = czytajKedu(dra('2026-10', 'abc'));
    expect(o.zestawy[0].dra?.stopa).toBeNull();
    expect(czytajKedu(dra('2026-10', '1,80')).zestawy[0].dra?.stopa).toBe(1.8);
  });

  it('an older month does not overwrite the rate and due day of a payer that already has newer months', async () => {
    const w = await importujKedu([plik(dra('2025-01', '1.20', '5'))], [platnik(1.67, '6')], [miesiac('2026-10')]);
    expect(w.rozliczenia).toHaveLength(1);
    expect(w.zmienieniPlatnicy).toHaveLength(0);
  });

  it('a month newer than every known one sets them', async () => {
    const w = await importujKedu([plik(dra('2026-11', '1.20', '5'))], [platnik(1.67, '6')], [miesiac('2026-10')]);
    expect(w.zmienieniPlatnicy).toHaveLength(1);
    expect(w.zmienieniPlatnicy[0].dane.stopaWypadkowa).toBe(1.2);
    expect(w.zmienieniPlatnicy[0].dane.terminDra).toBe('5');
  });

  it('an older month still fills a rate the register lacks', async () => {
    const w = await importujKedu([plik(dra('2025-01', '1.20'))], [platnik(null)], [miesiac('2026-10')]);
    expect(w.zmienieniPlatnicy[0].dane.stopaWypadkowa).toBe(1.2);
  });

  it('with several months in one import the newest wins, whatever the file order', async () => {
    const pliki = [plik(dra('2026-03', '1.40')), plik(dra('2026-01', '1.10')), plik(dra('2026-02', '1.30'))];
    const w = await importujKedu(pliki, [platnik(1.67)], []);
    expect(w.zmienieniPlatnicy[0].dane.stopaWypadkowa).toBe(1.4);
  });
});
