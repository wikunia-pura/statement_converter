import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import type { PocztaWiadomoscSzczegoly } from '../../shared/poczta';
import { sygnalOszustwa } from './oszustwo';
import { pierwszeStrony } from './skanPdf';

const mail = (over: Partial<PocztaWiadomoscSzczegoly>) =>
  ({ odEmail: 'jan@firma.test', odNazwa: 'Jan Test', temat: 'Pytanie', trescTekst: 'Dzień dobry', zalaczniki: [], ...over }) as PocztaWiadomoscSzczegoly;
const plik = [{ nazwa: 'faktura.pdf', rozmiar: 1, typ: 'application/pdf' }];

describe('sygnalOszustwa', () => {
  it('sees a name that shows another address, not one of the same company', () => {
    expect(sygnalOszustwa(mail({ odNazwa: 'faktury@energia.test' }))?.powod).toContain('energia.test');
    expect(sygnalOszustwa(mail({ odNazwa: 'jan@firma.test' }))).toBeNull();
    expect(sygnalOszustwa(mail({ odNazwa: 'jan@mail.firma.test' }))).toBeNull();
    // A person whose name shows their private address.
    expect(sygnalOszustwa(mail({ odNazwa: 'jan@gmail.com' }))).toBeNull();
  });
  it('sees an institution in a free mailbox, not a person in one', () => {
    expect(sygnalOszustwa(mail({ odEmail: 'x1@gmail.com', odNazwa: 'Urząd Skarbowy' }))?.powod).toContain('gmail.com');
    expect(sygnalOszustwa(mail({ odEmail: 'jan@gmail.com' }))).toBeNull();
  });
  it('sees a demand that does not say what for; one with its invoice is ordinary', () => {
    expect(sygnalOszustwa(mail({ temat: 'Zaległa płatność' }))).not.toBeNull();
    expect(sygnalOszustwa(mail({ temat: 'Zaległa płatność', zalaczniki: plik }))).toBeNull();
    expect(sygnalOszustwa(mail({ temat: 'Potwierdzenie płatności' }))).toBeNull();
  });
});

describe('pierwszeStrony', () => {
  it('cuts a long PDF, leaves a short one as it is, and gives up on a damaged one', async () => {
    const pdf = async (stron: number) => {
      const d = await PDFDocument.create();
      for (let i = 0; i < stron; i++) d.addPage();
      return Buffer.from(await d.save());
    };
    const dlugi = await pierwszeStrony(await pdf(7), 3);
    expect((await PDFDocument.load(dlugi!)).getPageCount()).toBe(3);
    const krotki = await pdf(2);
    expect(await pierwszeStrony(krotki, 3)).toEqual(krotki);
    expect(await pierwszeStrony(Buffer.from('to nie pdf'), 3)).toBeNull();
  });
});
