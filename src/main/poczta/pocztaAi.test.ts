import { describe, expect, it, vi } from 'vitest';
import type Anthropic from '@anthropic-ai/sdk';
import type { PocztaWiadomoscSzczegoly } from '../../shared/poczta';
import {
  analizujWiadomosc,
  inneNazwy,
  jsonOdpowiedzi,
  kontaWTekscie,
  kontekstTekst,
  najmniejObciazony,
  pytanie,
  zuzycieTekst,
} from './pocztaAi';

const mail = (over: Partial<PocztaWiadomoscSzczegoly> = {}): PocztaWiadomoscSzczegoly =>
  ({
    odEmail: 'jan@example.test',
    odNazwa: 'Jan Test',
    doAdresy: 'biuro@example.test',
    temat: 'Faktura',
    dataWiadomosci: '2026-12-14T09:00:00.000Z',
    zalaczniki: [{ nazwa: 'faktura.pdf', rozmiar: 10, typ: 'application/pdf' }],
    trescTekst: 'Proszę o korektę.\n\nW dniu 1.12.2026 Anna napisała:\n> stare',
    ...over,
  }) as PocztaWiadomoscSzczegoly;

const kontekst = {
  osoby: [{ email: 'Anna@example.test', imie: 'Anna', zakres: 'faktury' }],
  adresy: [{ id: 5, nazwa: 'Wspólnota Testowa 1', zarzadEmaile: ['zarzad@example.test'] }],
};

describe('load balancing', () => {
  const dwoje = {
    osoby: [
      { email: 'Anna@example.test', imie: 'Anna', zakres: 'księgowość' },
      { email: 'Ola@example.test', imie: 'Ola', zakres: 'księgowość' },
    ],
    adresy: [],
  };
  it('names the person with the fewest open mails when nobody is chosen', () => {
    expect(najmniejObciazony({ ...dwoje, obciazenie: { 'anna@example.test': 4, 'ola@example.test': 1 } })).toBe('ola@example.test');
    expect(najmniejObciazony({ ...dwoje })).toBe('anna@example.test');
    expect(najmniejObciazony({ osoby: [], adresy: [] })).toBeNull();
  });
  it('puts the current load into the request, not into the cached block', () => {
    const obciazenie = { 'anna@example.test': 4, 'ola@example.test': 1 };
    expect(pytanie(mail(), [], '2026-12-18', obciazenie)).toContain('ola@example.test\t1');
    expect(kontekstTekst({ ...dwoje, obciazenie })).not.toContain('\t4');
    expect(pytanie(mail(), [], '2026-12-18')).not.toContain('Current load');
  });
});

describe('pytanie', () => {
  it('hands over the new text only, with the attachment names and the thread', () => {
    const dluga = mail({
      trescTekst: 'Proszę o korektę. Kwota na fakturze za listopad nie zgadza się z umową zawartą w marcu.\n\nW dniu 1.12.2026 Anna napisała:\n> stare',
    });
    const q = pytanie(dluga, [mail({ trescTekst: 'Wcześniej.', dataWiadomosci: '2026-12-10T09:00:00Z' })], '2026-12-18');
    expect(q).toContain('Today: 2026-12-18');
    expect(q).toContain('Proszę o korektę.');
    expect(q).not.toContain('stare');
    expect(q).toContain('Attachments (names only): faktura.pdf');
    expect(q).toContain('Earlier mails of the thread');
    expect(q).toContain('Wcześniej.');
  });

  it('brings the quoted question with a short reply that has nothing earlier in the mailbox', () => {
    const krotka = mail({ trescTekst: 'Tak\n\nW dniu 17.12.2026 Biuro napisał:\n> Czy zmienić liczbę osób od grudnia?' });
    const q = pytanie(krotka, [], '2026-12-18');
    expect(q).toContain('Quoted history under the new text');
    expect(q).toContain('Czy zmienić liczbę osób od grudnia?');
    // With the thread at hand and a full reply, the quote stays out.
    const pelna = mail({ trescTekst: `${'Proszę o korektę faktury za listopad, kwota się nie zgadza. '.repeat(2)}\n\nW dniu 1.12 Anna napisała:\n> stare` });
    expect(pytanie(pelna, [mail()], '2026-12-18')).not.toContain('stare');
  });

  it('hands a forward over as the forwarded text', () => {
    const q = pytanie(mail({ trescTekst: '---------- Forwarded message ---------\nOd: E.ON <e@example.test>\nBrak wpłaty 490,65 zł.' }), [], '2026-12-18');
    expect(q).toContain('[Forwarded or quoted without a word of the sender:]');
    expect(q).toContain('Brak wpłaty 490,65 zł.');
  });

  it('names a board member sender and a community account found in the mail, as checked hints', () => {
    const adresy = [{ id: 5, nazwa: 'Testowa 1', zarzadEmaile: ['Jan@example.test'], konta: ['49102010260000120201852748'] }];
    const q = pytanie(mail({ trescTekst: 'Wpłaciłem na PL 49 1020 1026 0000 1202 0185 2748.' }), [], '2026-12-18', undefined, adresy);
    expect(q).toContain("Hints from the office's records");
    expect(q).toContain('board member of: 5 Testowa 1');
    expect(q).toContain('…01852748 named in the mail belongs to community 5 Testowa 1');
    expect(pytanie(mail(), [], '2026-12-18', undefined, [{ id: 6, nazwa: 'Inna', zarzadEmaile: [] }])).not.toContain('Hints');
  });

  it('hands over the text the code read from the PDF attachments, and looks for accounts in it', () => {
    const adresy = [{ id: 5, nazwa: 'Testowa 1', zarzadEmaile: [], konta: ['49102010260000120201852748'] }];
    const q = pytanie(
      mail({ trescTekst: 'W załączniku faktura.', zalacznikiTekst: '[faktura.pdf]\nFaktura 12/2026, konto 49 1020 1026 0000 1202 0185 2748' }),
      [],
      '2026-12-18',
      undefined,
      adresy,
    );
    expect(q).toContain('[Text of the PDF attachments, read by the code:]');
    expect(q).toContain('Faktura 12/2026');
    expect(q).toContain('…01852748 named in the mail belongs to community 5 Testowa 1');
    expect(pytanie(mail(), [], '2026-12-18')).not.toContain('Text of the PDF attachments');
  });
});

describe('kontaWTekscie', () => {
  it('finds account numbers in any spacing, never inside a longer number', () => {
    expect(kontaWTekscie('konto 49 1020 1026 0000 1202 0185 2748 i 70124069601701082500108657')).toEqual([
      '49102010260000120201852748',
      '70124069601701082500108657',
    ]);
    expect(kontaWTekscie('nr 1234567890123456789012345678')).toEqual([]);
  });
});

describe('inneNazwy', () => {
  it('keeps one spelling of a telling name, drops a bare street another community also starts with', () => {
    const m = inneNazwy([
      { id: 1, nazwa: 'Śniardwy 6', zarzadEmaile: [], alternatywneNazwy: ['Śniardwy'] },
      { id: 2, nazwa: 'Śniardwy 8', zarzadEmaile: [] },
      { id: 3, nazwa: 'Bokserska 57', zarzadEmaile: [], alternatywneNazwy: ['Wyścigi', 'WYSCIGI', 'Bokserska'] },
      { id: 4, nazwa: 'Joliot Curie 4', zarzadEmaile: [], alternatywneNazwy: ['F J CURIE'] },
      { id: 5, nazwa: 'Joliot-Curie 3', zarzadEmaile: [], alternatywneNazwy: ['F J CURIE'] },
    ]);
    expect(m.get(1)).toEqual([]);
    expect(m.get(3)).toEqual(['Wyścigi']);
    expect(m.get(4)).toEqual([]);
  });
});

describe('zuzycieTekst', () => {
  it('logs the tokens and the price of a known model', () => {
    const t = zuzycieTekst('claude-haiku-5-5', { input_tokens: 1000, cache_read_input_tokens: 3000, output_tokens: 1000 });
    expect(t).toContain('in 1000 cache-read 3000 cache-write 0 out 1000');
    expect(t).toContain('$0.00063');
    expect(zuzycieTekst('inny-model', undefined)).not.toContain('$');
  });
});

describe('kontekstTekst', () => {
  it('lists people and communities', () => {
    const t = kontekstTekst(kontekst);
    expect(t).toContain('Anna@example.test\tAnna\tfaktury');
    expect(t).toContain('5\tWspólnota Testowa 1\t-\tzarzad@example.test');
  });
});

describe('jsonOdpowiedzi', () => {
  it('finds the object in a fenced reply and rejects the rest', () => {
    expect(jsonOdpowiedzi('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(() => jsonOdpowiedzi('brak')).toThrow();
    expect(() => jsonOdpowiedzi('{nie json}')).toThrow();
  });
});

describe('analizujWiadomosc', () => {
  const klient = (text: string) =>
    ({ messages: { create: vi.fn().mockResolvedValue({ stop_reason: 'end_turn', content: [{ type: 'text', text }] }) } }) as unknown as Anthropic;

  it('returns a checked card: an unknown person is replaced by the default one, an unknown community is empty', async () => {
    const karta = await analizujWiadomosc(
      mail(),
      [],
      kontekst,
      'key',
      'claude-haiku-5-5',
      klient(JSON.stringify({ wymagaDzialania: true, adresId: 99, proponowanyEmail: 'obcy@example.test', priorytet: 'high', tytulZadania: 'Poprawić fakturę' })),
    );
    expect(karta).toMatchObject({ wymagaDzialania: true, adresId: null, proponowanyEmail: 'anna@example.test', priorytet: 'high' });
  });

  it('keeps a known person, whatever the case of the address', async () => {
    const karta = await analizujWiadomosc(
      mail(),
      [],
      kontekst,
      'key',
      'claude-haiku-5-5',
      klient(JSON.stringify({ wymagaDzialania: true, adresId: 5, proponowanyEmail: 'ANNA@example.test' })),
    );
    expect(karta).toMatchObject({ adresId: 5, proponowanyEmail: 'anna@example.test' });
  });

  it('asks for the month of a financial question and keeps a valid one', async () => {
    const klientMiesiac = klient(JSON.stringify({ wymagaDzialania: true, kategoria: 'zapytanie', miesiac: '2026-11' }));
    const karta = await analizujWiadomosc(mail(), [], kontekst, 'key', 'claude-haiku-5-5', klientMiesiac);
    expect(karta.miesiac).toBe('2026-11');
    const system = (vi.mocked(klientMiesiac.messages.create).mock.calls[0][0] as { system: Array<{ text: string }> }).system[0].text;
    expect(system).toContain('miesiac');
    expect(system).toContain('"pismo urzędowe"');
    const zly = klient(JSON.stringify({ wymagaDzialania: true, miesiac: 'listopad' }));
    expect((await analizujWiadomosc(mail(), [], kontekst, 'key', 'claude-haiku-5-5', zly)).miesiac).toBeNull();
  });

  it('throws when the answer has no verdict', async () => {
    await expect(
      analizujWiadomosc(mail(), [], kontekst, 'key', 'claude-haiku-5-5', klient('{"streszczenie":"x"}')),
    ).rejects.toThrow();
  });

  it('asks whether a mail of a personal mailbox is fit for the shared view; a shared mail is not asked', async () => {
    const odp = JSON.stringify({ wymagaDzialania: false, dlaZespolu: false, dlaZespoluPowod: 'Prywatne finanse' });
    const prywatny = klient(odp);
    const karta = await analizujWiadomosc(mail(), [], kontekst, 'key', 'claude-haiku-5-5', prywatny, true);
    expect(karta).toMatchObject({ dlaZespolu: false, dlaZespoluPowod: 'Prywatne finanse' });
    const wyslane = vi.mocked(prywatny.messages.create).mock.calls[0][0] as { system: Array<{ text: string }> };
    expect(wyslane.system[0].text).toContain('dlaZespolu');
    expect(wyslane.system[0].text).toContain('When unsure, false');
    expect(wyslane.system[0].text).not.toContain('{PRIVATE');

    const wspolny = klient(JSON.stringify({ wymagaDzialania: false }));
    await analizujWiadomosc(mail(), [], kontekst, 'key', 'claude-haiku-5-5', wspolny);
    const system = (vi.mocked(wspolny.messages.create).mock.calls[0][0] as { system: Array<{ text: string }> }).system[0].text;
    expect(system).not.toContain('dlaZespolu');
    expect(system).not.toContain('{PRIVATE');
  });
});
