/**
 * The card's PDF markup — on invented data. Chromium's printing is not run here;
 * what is checked is the document it would print.
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('../mailing/pdf', () => ({ renderHtmlToPdf: vi.fn() }));

import { kartaHtml } from './pdf';
import { KARTA_NAGLOWKI, kartaPozwu } from '../../shared/pozwy-karta';
import { PozewWierszXls, obliczPozew, pustyPozew } from '../../shared/pozwy';

const r2 = (x: number) => Math.round(x * 100) / 100;

function dane() {
  const d = pustyPozew('2026-10-10');
  let nar = 0;
  const wiersze: PozewWierszXls[] = Array.from({ length: 13 }, (_, mies) => {
    const wn = mies === 0 ? 900 : 300;
    const ma = mies === 2 ? 500 : 0;
    const saldo = r2(wn - ma);
    nar = r2(nar + saldo);
    return { mies, wn, wnR: 0, ma, saldo, saldoNar: nar };
  });
  d.pliki = [{ nazwa: 'lokinfo_001_20261208_000000.xls', rok: 2026, wiersze, podsumowanie: null, wczytano: '', wczytal: '' }];
  d.dluznik = { imieNazwisko: 'Jan Testowy & <Syn>', pesele: ['90010112349'], lokal: '7', adres: 'ul. Przykładowa 1/7' };
  d.wierzyciel = { nazwa: 'Wspólnota Mieszkaniowa Przykładowa 1', adres: 'ul. Przykładowa 1', nip: '', regon: '' };
  d.postepowanie.notatki = '<script>alert(1)</script>';
  return d;
}

describe('kartaHtml', () => {
  it('prints the model escaped, in one flow: the appendix follows on, the notes stay with their title', () => {
    const d = dane();
    const wynik = obliczPozew({ ...d, stawki: [{ obowiazujeOd: '2016-01-01', stopaReferencyjna: 1.5, stawka: 7 }] });
    const model = kartaPozwu({ adresNazwa: 'Przykładowa 1', dane: d, wynik, stawkiZrodlo: null, teraz: '2026-12-08T10:00:00.000Z' });
    const html = kartaHtml(model);
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html).toContain('Jan Testowy &amp; &lt;Syn&gt;');
    expect(html).not.toContain('<script>');
    expect(html).toContain(`<section class="section"><h3>${KARTA_NAGLOWKI.zalacznik}</h3>`);
    expect(html).not.toMatch(/break-before:\s*page/);
    expect(html).toContain(`<div class="notes-block"><h4>${KARTA_NAGLOWKI.notatki}</h4>`);
    for (const k of model.kwoty) expect(html).toContain(k.wartosc);
    // The period the claim covers: the opening balance still unpaid, to the last month the file charges.
    expect(model.fakty).toContainEqual(['Zaległość za okres', '12.2025 – 12.2026 r.']);
    expect(html).toContain('12.2025 – 12.2026 r.');
  });
});
