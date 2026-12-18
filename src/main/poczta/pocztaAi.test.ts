import { describe, expect, it, vi } from 'vitest';
import type Anthropic from '@anthropic-ai/sdk';
import type { PocztaWiadomoscSzczegoly } from '../../shared/poczta';
import { analizujWiadomosc, jsonOdpowiedzi, kontekstTekst, pytanie } from './pocztaAi';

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

describe('pytanie', () => {
  it('hands over the new text only, with the attachment names and the thread', () => {
    const q = pytanie(mail(), [mail({ trescTekst: 'Wcześniej.', dataWiadomosci: '2026-12-10T09:00:00Z' })], '2026-12-18');
    expect(q).toContain('Today: 2026-12-18');
    expect(q).toContain('Proszę o korektę.');
    expect(q).not.toContain('stare');
    expect(q).toContain('Attachments (names only): faktura.pdf');
    expect(q).toContain('Earlier mails of the thread');
    expect(q).toContain('Wcześniej.');
  });
});

describe('kontekstTekst', () => {
  it('lists people and communities', () => {
    const t = kontekstTekst(kontekst);
    expect(t).toContain('Anna@example.test\tAnna\tfaktury');
    expect(t).toContain('5\tWspólnota Testowa 1\tzarzad@example.test');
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

  it('returns a checked card: unknown person and community become empty', async () => {
    const karta = await analizujWiadomosc(
      mail(),
      [],
      kontekst,
      'key',
      'claude-haiku-5-5',
      klient(JSON.stringify({ wymagaDzialania: true, adresId: 99, proponowanyEmail: 'obcy@example.test', priorytet: 'high', tytulZadania: 'Poprawić fakturę' })),
    );
    expect(karta).toMatchObject({ wymagaDzialania: true, adresId: null, proponowanyEmail: null, priorytet: 'high' });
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
