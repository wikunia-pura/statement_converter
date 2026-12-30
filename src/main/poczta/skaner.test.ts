import { describe, expect, it, vi } from 'vitest';
import {
  PocztaSkaner,
  kartaZWspolnej,
  kontekstAiZDanych,
  nazwaSkrzynki,
  type SkanerBaza,
  type SkanerZaleznosci,
  type SkrzynkaOsobistaLokalna,
} from './skaner';
import { POCZTA_SKANY_NA_PRZEBIEG } from '../../shared/poczta';
import type { PocztaAiKarta, PocztaNowaWiadomosc, PocztaSkanStan, PocztaSkrzynkaStan, PocztaWiadomosc, PocztaWiadomoscSzczegoly } from '../../shared/poczta';

const PUSTY_SKAN: PocztaSkanStan = {
  skrzynka: null, dzierzawaKlucz: null, dzierzawaOsoba: null, dzierzawaKomputer: null, dzierzawaDo: null,
  uidvalidity: null, ostatniUid: null, postepZrobione: 0, postepRazem: 0, ostatniSkanAt: null,
  ostatniSkanOsoba: null, ostatniSkanKomputer: null, ostatniBlad: null, ostatniBladAt: null, porzadkiAt: null,
};

function mail(uid: number): PocztaNowaWiadomosc {
  return {
    messageId: `<m${uid}@example.test>`, uid, uidvalidity: 7, watekId: `w${uid}`, odEmail: 'klient@example.test',
    odNazwa: 'Klient', doAdresy: 'biuro@example.test', temat: `Temat ${uid}`, dataWiadomosci: '2026-12-18T08:00:00.000Z',
    trescTekst: 'Prosze o odpowiedz', zalaczniki: [], rodzaj: 'zwykla',
  };
}

const KARTA: PocztaAiKarta = {
  wymagaDzialania: true, pewnosc: 'wysoka', kategoria: 'pytanie', streszczenie: 's', adresId: null,
  proponowanyEmail: null, uzasadnienie: 'u', priorytet: 'normal', termin: null, tytulZadania: 't', opisZadania: 'o', kroki: [],
};

function przygotuj(over: { skan?: Partial<PocztaSkanStan>; partie?: unknown[]; apiKey?: string | null; wlaczone?: boolean; osobiste?: SkrzynkaOsobistaLokalna[]; stanOsobistej?: Partial<PocztaSkrzynkaStan> | null; przejmijOsobista?: boolean } = {}) {
  const zapisy: Array<Partial<Record<keyof PocztaSkanStan, unknown>>> = [];
  const zapisyOsobiste: Array<Partial<Record<keyof PocztaSkanStan, unknown>>> = [];
  const dodane: PocztaNowaWiadomosc[] = [];
  const baza = {
    getPocztaSkan: vi.fn(async () => ({ ...PUSTY_SKAN, ...over.skan })),
    przejmijSkanPoczty: vi.fn(async () => true),
    zwolnijSkanPoczty: vi.fn(async () => undefined),
    zapiszSkanPoczty: vi.fn(async (p: Partial<Record<keyof PocztaSkanStan, unknown>>) => { zapisy.push(p); }),
    addPocztaWiadomosc: vi.fn(async (m: PocztaNowaWiadomosc) => {
      if (dodane.some((x) => x.messageId === m.messageId)) return null;
      dodane.push(m);
      return { id: dodane.length, ...m } as unknown as PocztaWiadomosc;
    }),
    getPocztaDoAnalizy: vi.fn(async (_limit: number, klucz?: string) =>
      dodane
        .map((m, i) => ({ id: i + 1, messageId: m.messageId, watekId: m.watekId, skrzynkaKlucz: m.skrzynkaKlucz ?? 'wspolna', wlascicielEmail: m.wlascicielEmail ?? null }) as PocztaWiadomoscSzczegoly)
        .filter((w) => w.skrzynkaKlucz === (klucz ?? 'wspolna')),
    ),
    getPocztaWatek: vi.fn(async () => []),
    getPocztaKartaWspolna: vi.fn(async (_messageId: string): Promise<{ ai: PocztaAiKarta; aiModel: string | null } | null> => null),
    zapewnijPocztaSkrzynkeOsobista: vi.fn(async () => undefined),
    przejmijSkrzynkeOsobista: vi.fn(async () => over.przejmijOsobista ?? true),
    zwolnijSkrzynkeOsobista: vi.fn(async () => undefined),
    getPocztaSkrzynkaOsobista: vi.fn(async () =>
      over.stanOsobistej === null || over.stanOsobistej === undefined ? null : ({ ...over.stanOsobistej } as PocztaSkrzynkaStan),
    ),
    zapiszPocztaSkrzynkeOsobista: vi.fn(async (_k: string, p: Partial<Record<keyof PocztaSkanStan, unknown>>) => { zapisyOsobiste.push(p); }),
    setPocztaAnaliza: vi.fn(async () => undefined),
    setPocztaAnalizaBlad: vi.fn(async () => undefined),
    usunTrescStarejPoczty: vi.fn(async () => 0),
    oproznijStaryKosz: vi.fn(async () => 0),
    getAppUsers: vi.fn(async () => []),
    getAllAdresy: vi.fn(async () => []),
  } satisfies SkanerBaza;
  const partie = [...(over.partie ?? [])];
  const deps: SkanerZaleznosci = {
    baza,
    skanujSkrzynke: vi.fn(async () => partie.shift() as never),
    analizuj: vi.fn(async () => KARTA),
    polaczenie: () => ({
      wlaczone: over.wlaczone ?? true,
      konfig: { host: 'poczta.example.test', port: 993, secure: true, user: 'biuro@example.test', pass: 'x' },
      wlasneAdresy: ['biuro@example.test'],
    }),
    skrzynkiOsobiste: () => over.osobiste ?? [],
    email: async () => 'ja@example.test',
    komputer: 'KOMPUTER-1',
    apiKey: () => (over.apiKey === undefined ? 'klucz' : over.apiKey),
    model: () => 'claude-haiku-5-5',
    teraz: () => new Date('2026-12-18T09:00:00.000Z'),
    naZmiane: vi.fn(),
    czyBrakSieci: (m) => /ENOTFOUND|ETIMEDOUT/.test(m),
  };
  return { skaner: new PocztaSkaner(deps), deps, baza, zapisy, zapisyOsobiste, dodane };
}

describe('nazwaSkrzynki / kontekstAiZDanych', () => {
  it('an address login is the identity; a bare login gets the host', () => {
    expect(nazwaSkrzynki(' Biuro@Example.test ', 'poczta.home.pl')).toBe('biuro@example.test');
    expect(nazwaSkrzynki('biuro', 'Poczta.Home.pl')).toBe('biuro@poczta.home.pl');
  });

  it('hands the AI persons and communities, board mailboxes included', () => {
    const k = kontekstAiZDanych(
      [{ id: 'u1', email: 'a@example.test', firstName: 'Ala', lastName: 'Nowak', zakres: ' faktury ' } as never],
      [{ id: 3, nazwa: 'Wspolnota A', zarzad: [{ id: 'z', imieNazwisko: 'X', email: 'z@example.test' }, { id: 'y', imieNazwisko: 'Y', email: '' }] } as never],
    );
    expect(k.osoby).toEqual([{ email: 'a@example.test', imie: 'Ala Nowak', zakres: 'faktury' }]);
    expect(k.adresy).toEqual([{ id: 3, nazwa: 'Wspolnota A', zarzadEmaile: ['z@example.test'], alternatywneNazwy: [], konta: [] }]);
  });

  it('leaves out a person who takes no mail, and carries the other names and accounts of a community', () => {
    const k = kontekstAiZDanych(
      [
        { id: 'u1', email: 'a@example.test', zakres: 'Księgowość' } as never,
        { id: 'u2', email: 'dev@example.test', zakres: 'Buduje apkę', pocztaWylaczona: true } as never,
        { id: 'u3', email: 'b@example.test', zakres: 'Nie przydzielać mi poczty — sam tekst nie wyłącza', pocztaWylaczona: false } as never,
      ],
      [{ id: 3, nazwa: 'Testowa 57', alternativeNames: [' Zmyślna ', ''], accountNumbers: ['38102010260000111122223333'] } as never],
    );
    expect(k.osoby.map((o) => o.email)).toEqual(['a@example.test', 'b@example.test']);
    expect(k.adresy[0]).toMatchObject({ alternatywneNazwy: ['Zmyślna'], konta: ['38102010260000111122223333'] });
  });
});

describe('PocztaSkaner', () => {
  it('stores a backlog batch by batch, moves the watermark, analyses and releases the lease', async () => {
    const { skaner, baza, zapisy, deps } = przygotuj({
      partie: [
        { ok: true, uidvalidity: 7, wiadomosci: [mail(1), mail(2)], pozostalo: 1, ostatniUid: 2, odNowa: true },
        { ok: true, uidvalidity: 7, wiadomosci: [mail(3)], pozostalo: 0, ostatniUid: 3, odNowa: false },
      ],
    });
    const wynik = await skaner.skanujTeraz();
    expect(wynik).toEqual({ wynik: 'zeskanowano', nowe: 3 });
    expect(zapisy[0]).toEqual({ skrzynka: 'biuro@example.test' });
    expect(zapisy[1]).toMatchObject({ uidvalidity: 7, ostatniUid: 2, postepZrobione: 2, postepRazem: 3 });
    expect(zapisy[2]).toMatchObject({ ostatniUid: 3, postepZrobione: 0, postepRazem: 0 });
    // The second batch continues from the watermark of the first.
    const drugie = vi.mocked(deps.skanujSkrzynke).mock.calls[1][0];
    expect(drugie).toMatchObject({ uidvalidityZnane: 7, ostatniUid: 2 });
    expect(baza.setPocztaAnaliza).toHaveBeenCalledTimes(3);
    expect(baza.zwolnijSkanPoczty).toHaveBeenCalledTimes(1);
    expect(zapisy.at(-1)).toMatchObject({ ostatniSkanOsoba: 'ja@example.test', ostatniSkanKomputer: 'KOMPUTER-1', ostatniBlad: null });
    expect(deps.naZmiane).toHaveBeenCalledTimes(1);
  });

  it('a mail another computer already stored is not counted or analysed twice', async () => {
    const { skaner, baza } = przygotuj({
      partie: [{ ok: true, uidvalidity: 7, wiadomosci: [mail(1), mail(1)], pozostalo: 0, ostatniUid: 1, odNowa: true }],
    });
    expect((await skaner.skanujTeraz()).nowe).toBe(1);
    expect(baza.setPocztaAnaliza).toHaveBeenCalledTimes(1);
  });

  it('does nothing when switched off, when another computer holds the lease, or for another mailbox', async () => {
    const wylaczony = przygotuj({ wlaczone: false });
    expect((await wylaczony.skaner.skanujTeraz()).wynik).toBe('wylaczony');
    expect(wylaczony.baza.przejmijSkanPoczty).not.toHaveBeenCalled();

    const cudza = przygotuj({ skan: { dzierzawaKlucz: 'inny', dzierzawaDo: '2026-12-18T09:05:00.000Z' } });
    expect((await cudza.skaner.skanujTeraz()).wynik).toBe('zajety');
    expect(cudza.baza.przejmijSkanPoczty).not.toHaveBeenCalled();

    const inna = przygotuj({ skan: { skrzynka: 'ktos@example.test' } });
    expect((await inna.skaner.skanujTeraz()).wynik).toBe('inna-skrzynka');
  });

  it('takes over an expired lease, and loses the race gracefully', async () => {
    const wygasla = przygotuj({
      skan: { dzierzawaKlucz: 'inny', dzierzawaDo: '2026-12-18T08:00:00.000Z' },
      partie: [{ ok: true, uidvalidity: 7, wiadomosci: [], pozostalo: 0, ostatniUid: null, odNowa: false }],
    });
    expect((await wygasla.skaner.skanujTeraz()).wynik).toBe('zeskanowano');

    const przegrana = przygotuj();
    przegrana.baza.przejmijSkanPoczty.mockResolvedValueOnce(false);
    expect((await przegrana.skaner.skanujTeraz()).wynik).toBe('zajety');
    expect(przegrana.baza.zwolnijSkanPoczty).not.toHaveBeenCalled();
  });

  it('a network blip is a quiet note; a wrong password is recorded for the team', async () => {
    const siec = przygotuj({ partie: [{ ok: false, kod: 'siec', blad: 'ETIMEDOUT' }] });
    expect((await siec.skaner.skanujTeraz()).wynik).toBe('blad');
    expect(siec.zapisy.some((z) => 'ostatniBlad' in z)).toBe(false);
    expect(siec.baza.zwolnijSkanPoczty).toHaveBeenCalled();

    const auth = przygotuj({ partie: [{ ok: false, kod: 'auth', blad: 'Invalid credentials' }] });
    expect((await auth.skaner.skanujTeraz()).wynik).toBe('blad');
    expect(auth.zapisy.some((z) => z.ostatniBlad === 'Invalid credentials')).toBe(true);
  });

  it('keeps the mails when the AI is missing or fails; gives up after three failures in a row', async () => {
    const bezKlucza = przygotuj({
      apiKey: null,
      partie: [{ ok: true, uidvalidity: 7, wiadomosci: [mail(1)], pozostalo: 0, ostatniUid: 1, odNowa: true }],
    });
    expect((await bezKlucza.skaner.skanujTeraz()).nowe).toBe(1);
    expect(bezKlucza.deps.analizuj).not.toHaveBeenCalled();

    const zepsuta = przygotuj({
      partie: [{ ok: true, uidvalidity: 7, wiadomosci: [mail(1), mail(2), mail(3), mail(4), mail(5)], pozostalo: 0, ostatniUid: 5, odNowa: true }],
    });
    vi.mocked(zepsuta.deps.analizuj).mockRejectedValue(new Error('overloaded'));
    expect((await zepsuta.skaner.skanujTeraz()).wynik).toBe('zeskanowano');
    expect(zepsuta.deps.analizuj).toHaveBeenCalledTimes(3);
    expect(zepsuta.baza.setPocztaAnalizaBlad).toHaveBeenCalledTimes(3);
  });

  it('runs the retention clean-up at most once a day', async () => {
    const swieze = przygotuj({
      skan: { porzadkiAt: '2026-12-18T01:00:00.000Z' },
      partie: [{ ok: true, uidvalidity: 7, wiadomosci: [], pozostalo: 0, ostatniUid: null, odNowa: false }],
    });
    await swieze.skaner.skanujTeraz();
    expect(swieze.baza.usunTrescStarejPoczty).not.toHaveBeenCalled();

    const stare = przygotuj({
      skan: { porzadkiAt: '2026-12-16T01:00:00.000Z' },
      partie: [{ ok: true, uidvalidity: 7, wiadomosci: [], pozostalo: 0, ostatniUid: null, odNowa: false }],
    });
    await stare.skaner.skanujTeraz();
    expect(stare.baza.usunTrescStarejPoczty).toHaveBeenCalledTimes(1);
    expect(stare.baza.oproznijStaryKosz).toHaveBeenCalledTimes(1);
  });

  describe('personal mailboxes', () => {
    const KONTO: SkrzynkaOsobistaLokalna = {
      klucz: 'os:ja@example.test:ania@example.test',
      nazwa: 'Ania',
      adres: 'ania@example.test',
      wlaczona: true,
      konfig: { host: 'poczta.example.test', port: 993, secure: true, user: 'ania@example.test', pass: 'y' },
    };
    const PUSTA = { ok: true, uidvalidity: 3, wiadomosci: [], pozostalo: 0, ostatniUid: null, odNowa: false };

    it('reads the shared mailbox first, then each personal one, marking their mails as private to the owner', async () => {
      const { skaner, deps, dodane, zapisyOsobiste, baza } = przygotuj({
        osobiste: [KONTO],
        partie: [
          { ok: true, uidvalidity: 7, wiadomosci: [mail(1)], pozostalo: 0, ostatniUid: 1, odNowa: true },
          { ok: true, uidvalidity: 3, wiadomosci: [mail(50), mail(51)], pozostalo: 0, ostatniUid: 51, odNowa: true },
        ],
      });
      const wynik = await skaner.skanujTeraz();
      expect(wynik).toEqual({ wynik: 'zeskanowano', nowe: 3 });
      expect(dodane[0].skrzynkaKlucz).toBeUndefined();
      expect(dodane[1]).toMatchObject({ skrzynkaKlucz: KONTO.klucz, skrzynkaNazwa: 'Ania', wlascicielEmail: 'ja@example.test' });
      expect(dodane[2]).toMatchObject({ skrzynkaKlucz: KONTO.klucz, wlascicielEmail: 'ja@example.test' });
      // The personal watermark goes to the personal row, the shared one is left alone.
      expect(zapisyOsobiste[0]).toMatchObject({ uidvalidity: 3, ostatniUid: 51 });
      expect(zapisyOsobiste.at(-1)).toMatchObject({ ostatniSkanKomputer: 'KOMPUTER-1', ostatniBlad: null });
      expect(baza.zapewnijPocztaSkrzynkeOsobista).toHaveBeenCalledWith(KONTO.klucz, 'ja@example.test', 'ania@example.test', 'Ania');
      // The personal scan is not under the shared lease and never renews it.
      expect(baza.przejmijSkanPoczty).toHaveBeenCalledTimes(1);
      // The AI is told which mails are private (it adds the "fit for the shared view" verdict for them).
      const prywatne = vi.mocked(deps.analizuj).mock.calls.filter((c) => c[5]?.prywatna === true);
      expect(prywatne).toHaveLength(2);
    });

    it('continues from the watermark kept in the cloud, so a second computer of the owner carries on', async () => {
      const { skaner, deps } = przygotuj({
        wlaczone: false,
        osobiste: [KONTO],
        stanOsobistej: { uidvalidity: 3, ostatniUid: 40 },
        partie: [PUSTA],
      });
      await skaner.skanujTeraz();
      expect(vi.mocked(deps.skanujSkrzynke).mock.calls[0][0]).toMatchObject({ uidvalidityZnane: 3, ostatniUid: 40 });
    });

    it('scans personal mailboxes although the shared one is off, and skips switched-off ones', async () => {
      const { skaner, deps } = przygotuj({
        wlaczone: false,
        osobiste: [KONTO, { ...KONTO, klucz: 'os:ja@example.test:b@example.test', nazwa: 'B', wlaczona: false }],
        partie: [{ ...PUSTA, wiadomosci: [mail(9)], ostatniUid: 9 }],
      });
      const wynik = await skaner.skanujTeraz();
      expect(wynik).toEqual({ wynik: 'zeskanowano', nowe: 1 });
      expect(deps.skanujSkrzynke).toHaveBeenCalledTimes(1);
    });

    it('"check now" on one personal mailbox reads only that one', async () => {
      const { skaner, deps, baza } = przygotuj({ osobiste: [KONTO], partie: [PUSTA] });
      const wynik = await skaner.skanujTeraz(KONTO.klucz);
      expect(wynik.wynik).toBe('zeskanowano');
      expect(deps.skanujSkrzynke).toHaveBeenCalledTimes(1);
      expect(baza.getPocztaSkan).not.toHaveBeenCalled();
      expect((await skaner.skanujTeraz('os:ja@example.test:nie-ma@example.test')).wynik).toBe('nieskonfigurowany');
    });

    it('a failing personal mailbox is recorded on its own row and does not stop the others or the shared one', async () => {
      const { skaner, zapisyOsobiste, zapisy } = przygotuj({
        osobiste: [KONTO],
        partie: [PUSTA, { ok: false, kod: 'auth', blad: 'Invalid credentials' }],
      });
      const wynik = await skaner.skanujTeraz();
      expect(wynik.wynik).toBe('zeskanowano');
      expect(wynik.komunikat).toBe('Invalid credentials');
      expect(zapisyOsobiste.some((z) => z.ostatniBlad === 'Invalid credentials')).toBe(true);
      expect(zapisy.some((z) => z.ostatniBlad === 'Invalid credentials')).toBe(false);
    });

    it('a network blip on a personal mailbox is a quiet note, not a recorded error', async () => {
      const { skaner, zapisyOsobiste } = przygotuj({
        osobiste: [KONTO],
        partie: [PUSTA, { ok: false, kod: 'siec', blad: 'ETIMEDOUT' }],
      });
      await skaner.skanujTeraz();
      expect(zapisyOsobiste.some((z) => z.ostatniBlad)).toBe(false);
    });

    it('takes the lease of a personal mailbox before reading and releases it afterwards', async () => {
      const { skaner, baza, deps } = przygotuj({ wlaczone: false, osobiste: [KONTO], partie: [PUSTA] });
      await skaner.skanujTeraz();
      expect(baza.przejmijSkrzynkeOsobista).toHaveBeenCalledWith(KONTO.klucz, expect.any(String), 'KOMPUTER-1', expect.any(Number));
      expect(baza.zwolnijSkrzynkeOsobista).toHaveBeenCalledWith(KONTO.klucz, expect.any(String));
      const przejecie = vi.mocked(baza.przejmijSkrzynkeOsobista).mock.invocationCallOrder[0];
      expect(przejecie).toBeLessThan(vi.mocked(deps.skanujSkrzynke).mock.invocationCallOrder[0]);
    });

    it('releases the lease also when reading fails', async () => {
      const { skaner, baza } = przygotuj({
        wlaczone: false,
        osobiste: [KONTO],
        partie: [{ ok: false, kod: 'auth', blad: 'Invalid credentials' }],
      });
      await skaner.skanujTeraz();
      expect(baza.zwolnijSkrzynkeOsobista).toHaveBeenCalledTimes(1);
    });

    it('leaves a mailbox alone while another computer of the owner holds its lease', async () => {
      const { skaner, baza, deps } = przygotuj({
        wlaczone: false,
        osobiste: [KONTO],
        stanOsobistej: { dzierzawaKlucz: 'inny-komputer', dzierzawaKomputer: 'KOMPUTER-2', dzierzawaDo: '2026-12-18T09:05:00.000Z' },
      });
      const wynik = await skaner.skanujTeraz(KONTO.klucz);
      expect(wynik.wynik).toBe('zajety');
      expect(deps.skanujSkrzynke).not.toHaveBeenCalled();
      expect(baza.przejmijSkrzynkeOsobista).not.toHaveBeenCalled();
      expect(baza.zwolnijSkrzynkeOsobista).not.toHaveBeenCalled();
    });

    it('takes over a mailbox whose foreign lease has expired', async () => {
      const { skaner, deps } = przygotuj({
        wlaczone: false,
        osobiste: [KONTO],
        stanOsobistej: { dzierzawaKlucz: 'inny-komputer', dzierzawaKomputer: 'KOMPUTER-2', dzierzawaDo: '2026-12-18T08:00:00.000Z' },
        partie: [PUSTA],
      });
      expect((await skaner.skanujTeraz(KONTO.klucz)).wynik).toBe('zeskanowano');
      expect(deps.skanujSkrzynke).toHaveBeenCalledTimes(1);
    });

    it('does not read when the server refuses the lease (another computer won the race)', async () => {
      const { skaner, baza, deps } = przygotuj({ wlaczone: false, osobiste: [KONTO], przejmijOsobista: false, partie: [PUSTA] });
      const wynik = await skaner.skanujTeraz(KONTO.klucz);
      expect(wynik.wynik).toBe('zajety');
      expect(deps.skanujSkrzynke).not.toHaveBeenCalled();
      expect(baza.zwolnijSkrzynkeOsobista).not.toHaveBeenCalled();
    });

    it('a lease lost during a long catch-up stops the read and is not released', async () => {
      const { skaner, baza, deps } = przygotuj({
        wlaczone: false,
        osobiste: [KONTO],
        partie: [
          { ...PUSTA, wiadomosci: [mail(1)], ostatniUid: 1, pozostalo: 5 },
          { ...PUSTA, wiadomosci: [mail(2)], ostatniUid: 2 },
        ],
      });
      vi.mocked(baza.przejmijSkrzynkeOsobista).mockResolvedValueOnce(true).mockResolvedValue(false);
      const wynik = await skaner.skanujTeraz(KONTO.klucz);
      expect(wynik.wynik).toBe('zajety');
      expect(deps.skanujSkrzynke).toHaveBeenCalledTimes(1);
      expect(baza.zwolnijSkrzynkeOsobista).not.toHaveBeenCalled();
    });

    it('the AI of a personal mailbox looks only at that mailbox', async () => {
      const { skaner, baza } = przygotuj({
        osobiste: [KONTO],
        partie: [PUSTA, { ...PUSTA, wiadomosci: [mail(5)], ostatniUid: 5 }],
      });
      await skaner.skanujTeraz();
      expect(baza.getPocztaDoAnalizy).toHaveBeenCalledWith(25, KONTO.klucz);
      expect(baza.getPocztaDoAnalizy).toHaveBeenCalledWith(25, 'wspolna');
    });

    it('a personal mail the shared mailbox already analysed takes that card instead of a second analysis', async () => {
      const { skaner, baza, deps } = przygotuj({
        osobiste: [KONTO],
        partie: [PUSTA, { ...PUSTA, wiadomosci: [mail(5), mail(6)], ostatniUid: 6 }],
      });
      const wspolna = { ...KARTA, adresId: 3, kategoria: 'faktura', proponowanyEmail: 'ola@firma.test' };
      baza.getPocztaKartaWspolna.mockImplementation(async (id: string) =>
        id === '<m5@example.test>' ? { ai: wspolna, aiModel: 'claude-sonnet-5-5' } : null,
      );
      await skaner.skanujTeraz();
      // Only mail 6 is paid for.
      expect(deps.analizuj).toHaveBeenCalledTimes(1);
      expect(baza.setPocztaAnaliza).toHaveBeenCalledWith(1, kartaZWspolnej(wspolna), 'claude-sonnet-5-5', null, null);
      expect(kartaZWspolnej(wspolna)).toMatchObject({ dlaZespolu: false, adresId: 3, kategoria: 'faktura', proponowanyEmail: null });
    });

    describe('asked again for a mail that has a card', () => {
      const KTO = [{ email: 'ola@firma.test', imie: 'Ola' }, { email: 'jan@firma.test', imie: 'Jan' }] as never;
      const HISTORIA = [{ przypisanyEmail: 'jan@firma.test', kategoria: 'faktura' }] as never;
      const znowu = async (w: Partial<PocztaWiadomoscSzczegoly>) => {
        const p = przygotuj();
        const baza = p.baza as typeof p.baza & Partial<SkanerBaza>;
        baza.getPocztaDoAnalizy.mockResolvedValue([
          { id: 9, messageId: '<m@x.test>', watekId: '<m@x.test>', odEmail: 'k@x.test', status: 'nowa', adresId: 3, wlascicielEmail: null, ...w } as PocztaWiadomoscSzczegoly,
        ]);
        baza.getAppUsers.mockResolvedValue(KTO);
        baza.getPocztaObciazenie = vi.fn(async () => ({ 'ola@firma.test': 2, 'jan@firma.test': 1 }));
        baza.getPocztaHistoriaNadawcy = vi.fn(async () => HISTORIA);
        baza.getPocztaKartaWspolna.mockResolvedValue({ ai: KARTA, aiModel: 'm' });
        let obciazenie: Record<string, number> | undefined;
        vi.mocked(p.deps.analizuj).mockImplementation(async (_w, _watek, k) => {
          obciazenie = k.obciazenie && { ...k.obciazenie };
          return KARTA;
        });
        await p.skaner.analizujOczekujace('ola@firma.test', w.skrzynkaKlucz ?? 'wspolna');
        const poprzedni = (baza.setPocztaAnaliza.mock.calls as unknown[][])[0]?.[4];
        return { ...p, obciazenie, poprzedni, wywolanie: vi.mocked(p.deps.analizuj).mock.calls[0] };
      };
      const ai = { ...KARTA, adresId: 3, proponowanyEmail: 'ola@firma.test' };

      it('may replace the community the AI filled in, never one a person chose', async () => {
        expect((await znowu({ ai })).poprzedni).toBe(3);
        expect((await znowu({ ai, adresId: 4 })).poprzedni).toBeNull();
      });
      it('does not count its own old proposal, and hands over what the sender was before', async () => {
        const { obciazenie, wywolanie } = await znowu({ ai });
        expect(obciazenie).toMatchObject({ 'ola@firma.test': 1, 'jan@firma.test': 1 });
        expect(wywolanie[5]?.historia).toBe(HISTORIA);
      });
      it('reads a personal mail anew instead of copying the shared card again', async () => {
        const { baza, wywolanie } = await znowu({ ai, skrzynkaKlucz: KONTO.klucz, wlascicielEmail: 'ola@firma.test' });
        expect(baza.getPocztaKartaWspolna).not.toHaveBeenCalled();
        expect(wywolanie[5]?.prywatna).toBe(true);
      });
      it('treats a mail moved to the shared mailbox as the shared one', async () => {
        const { obciazenie, wywolanie } = await znowu({ ai: null, skrzynkaKlucz: KONTO.klucz });
        expect(wywolanie[5]?.prywatna).toBe(false);
        expect(obciazenie).toBeDefined();
      });
    });

    it('reads a scan only where the mail says nothing, a few in a run, and copes without it', async () => {
      const { skaner, deps, baza } = przygotuj();
      const skan = (id: number, over = {}) =>
        ({ id, messageId: `<${id}@x.test>`, watekId: `<${id}@x.test>`, odEmail: 'k@x.test', status: 'nowa', adresId: null, wlascicielEmail: null,
          trescTekst: 'W załączeniu.', zalaczniki: [{ nazwa: 'skan.pdf', rozmiar: 1000, typ: 'application/pdf' }], ...over }) as never as PocztaWiadomoscSzczegoly;
      baza.getPocztaDoAnalizy.mockResolvedValueOnce([
        skan(100, { zalacznikiTekst: 'Faktura nr 1 za przegląd' }),
        ...Array.from({ length: POCZTA_SKANY_NA_PRZEBIEG + 2 }, (_, i) => skan(i + 1)),
      ]);
      deps.skanPdf = vi.fn(async (w) => { if (w.id === 1) throw new Error('IMAP'); return Buffer.from('%PDF'); });
      await skaner.analizujOczekujace('ola@firma.test', 'wspolna');
      expect(deps.skanPdf).toHaveBeenCalledTimes(POCZTA_SKANY_NA_PRZEBIEG);
      const skany = vi.mocked(deps.analizuj).mock.calls.map((c) => c[5]?.skanPdf?.nazwa ?? null);
      expect(skany.slice(0, 3)).toEqual([null, null, 'skan.pdf']);
      expect(skany.filter(Boolean)).toHaveLength(POCZTA_SKANY_NA_PRZEBIEG - 1);
    });

    it('the shared mailbox never looks for a card to copy', async () => {
      const { skaner, baza } = przygotuj({ partie: [{ ...PUSTA, wiadomosci: [mail(5)], ostatniUid: 5 }] });
      await skaner.skanujTeraz();
      expect(baza.getPocztaKartaWspolna).not.toHaveBeenCalled();
    });
  });
});
