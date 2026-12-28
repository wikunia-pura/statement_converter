import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AsystentLimitStan, AsystentWiadomosc, AsystentZdarzenie } from '../../shared/asystent/typy';
import type { PetlaOpcje, WynikOdpowiedzi } from './petla';

vi.mock('./baza', () => ({
  stanMiesiaca: vi.fn(),
  stanLimitu: vi.fn(),
  rozmowaDlaPytania: vi.fn(),
  wiadomosciRozmowy: vi.fn(),
  dodajWiadomosc: vi.fn(),
  zapiszZuzycie: vi.fn(),
}));
vi.mock('./petla', () => ({ odpowiedzModelu: vi.fn() }));

import * as baza from './baza';
import { odpowiedzModelu } from './petla';
import { historiaDlaModelu, modulyWidoku, promptSystemowy, trescPytania } from './prompt';
import { OPISY_WIDOKOW } from '../../shared/asystent/markdown';
import { POMOC, tekstModulu } from '../../shared/asystent/pomoc';
import { zadajPytanie, zatrzymaj } from './silnik';

const T = '2026-12-18T10:00:00.000Z';
const limit = (over: Partial<AsystentLimitStan> = {}): AsystentLimitStan => ({
  limitUsd: 20,
  wydanoUsd: 1,
  miesiac: '2026-12',
  wyczerpany: false,
  ...over,
});
const wiadomosc = (id: number, rola: 'user' | 'assistant', tresc: string): AsystentWiadomosc => ({
  id,
  rozmowaId: 5,
  rola,
  tresc,
  sprawdzenia: [],
  nieWiem: false,
  ocena: null,
  ocenaKomentarz: '',
  model: null,
  kosztUsd: 0,
  createdAt: T,
});
const wynik = (over: Partial<WynikOdpowiedzi> = {}): WynikOdpowiedzi => ({
  tekst: 'Kliknij **Zapisz**.',
  sprawdzenia: [],
  nieWiem: false,
  usage: { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
  kosztUsd: 0,
  koniec: 'end_turn',
  kroki: 1,
  ...over,
});

const pytanie = { requestId: 'r1', rozmowaId: null, tresc: 'Jak zapisać adres?', kontekst: { widok: 'adresy' } };
const zrodla = {
  kontrahenci: async () => [],
  adresy: async () => [],
  banki: async () => [],
  historia: async () => [],
  zadania: async () => [],
  komentarzeZadania: async () => [],
  uzytkownicy: async () => [],
  zalacznikZadania: async () => Buffer.alloc(0),
  pulpit: async () => {
    throw new Error('unused');
  },
};

function uruchom(over: { apiKey?: string } = {}) {
  const zdarzenia: AsystentZdarzenie[] = [];
  const done = zadajPytanie(pytanie, {
    email: 'ktos@example.pl',
    apiKey: over.apiKey ?? 'sk-test',
    zrodla,
    emit: (z) => zdarzenia.push(z),
    now: () => new Date(T),
  });
  return { zdarzenia, done };
}

beforeEach(() => {
  vi.mocked(baza.stanMiesiaca).mockReset().mockResolvedValue({
    ustawienia: { limitUsd: 20, model: 'claude-sonnet-5-5', updatedAt: null, updatedBy: '' },
    limit: limit(),
  });
  vi.mocked(baza.stanLimitu).mockReset().mockResolvedValue(limit({ wydanoUsd: 1.02 }));
  vi.mocked(baza.rozmowaDlaPytania)
    .mockReset()
    .mockResolvedValue({ id: 5, autorEmail: 'ktos@example.pl', tytul: 'Jak zapisać adres?', createdAt: T, updatedAt: T });
  vi.mocked(baza.wiadomosciRozmowy).mockReset().mockResolvedValue([]);
  let id = 100;
  vi.mocked(baza.dodajWiadomosc)
    .mockReset()
    .mockImplementation(async (_r, rola, tresc) => wiadomosc(++id, rola, tresc));
  vi.mocked(baza.zapiszZuzycie).mockReset().mockResolvedValue(undefined);
  vi.mocked(odpowiedzModelu).mockReset();
});

describe('zadajPytanie', () => {
  it('answers with the office model, streams the text and bills the ledger', async () => {
    vi.mocked(odpowiedzModelu).mockImplementation(async (o: PetlaOpcje) => {
      o.onTekst?.('Kliknij ');
      o.onTekst?.('**Zapisz**.');
      o.onZuzycie?.({ input_tokens: 1000, output_tokens: 200 }, 0.004);
      return wynik();
    });
    const { zdarzenia, done } = uruchom();
    await done;
    expect(vi.mocked(odpowiedzModelu).mock.calls[0][0].model.id).toBe('claude-sonnet-5-5');
    expect(zdarzenia.map((z) => z.typ)).toEqual(['start', 'tekst', 'tekst', 'koniec']);
    const koniec = zdarzenia[3] as Extract<AsystentZdarzenie, { typ: 'koniec' }>;
    expect(koniec.wiadomosc.tresc).toBe('Kliknij **Zapisz**.');
    expect(koniec.limit.wydanoUsd).toBe(1.02);
    expect(baza.zapiszZuzycie).toHaveBeenCalledWith(
      expect.objectContaining({ autorEmail: 'ktos@example.pl', model: 'claude-sonnet-5-5', inputTokens: 1000, kosztUsd: 0.004 }),
    );
  });

  it('sends photos to the model but saves only a note that they were there', async () => {
    vi.mocked(odpowiedzModelu).mockResolvedValue(wynik());
    const zdarzenia: AsystentZdarzenie[] = [];
    await zadajPytanie(
      { ...pytanie, tresc: '', zdjecia: [{ mime: 'image/jpeg', dane: 'QUJD' }] },
      { email: 'ktos@example.pl', apiKey: 'sk-test', zrodla, emit: (z) => zdarzenia.push(z), now: () => new Date(T) },
    );
    const wyslane = vi.mocked(odpowiedzModelu).mock.calls[0][0].messages.at(-1)?.content as { type: string }[];
    expect(wyslane.map((b) => b.type)).toEqual(['image', 'text']);
    expect(vi.mocked(baza.dodajWiadomosc).mock.calls[0][2]).toBe('📷 (dołączono zdjęcie)');
    expect(zdarzenia.at(-1)?.typ).toBe('koniec');
  });

  it('says the limit is used up, kindly, and asks no model', async () => {
    vi.mocked(baza.stanMiesiaca).mockResolvedValue({
      ustawienia: { limitUsd: 20, model: 'claude-haiku-5-5', updatedAt: null, updatedBy: '' },
      limit: limit({ wydanoUsd: 20.01, wyczerpany: true }),
    });
    const { zdarzenia, done } = uruchom();
    await done;
    expect(zdarzenia).toHaveLength(1);
    expect(zdarzenia[0]).toMatchObject({ typ: 'blad', kod: 'limit' });
    expect((zdarzenia[0] as { komunikat: string }).komunikat).toMatch(/limit/);
    expect(odpowiedzModelu).not.toHaveBeenCalled();
    expect(baza.dodajWiadomosc).not.toHaveBeenCalled();
  });

  it('without the office key says so and saves nothing', async () => {
    const { zdarzenia, done } = uruchom({ apiKey: '' });
    await done;
    expect(zdarzenia).toEqual([expect.objectContaining({ typ: 'blad', kod: 'brakKlucza' })]);
    expect(baza.rozmowaDlaPytania).not.toHaveBeenCalled();
  });

  it('stopped half-way keeps what was written and still bills it', async () => {
    vi.mocked(odpowiedzModelu).mockImplementation(async (o: PetlaOpcje) => {
      o.onTekst?.('Najpierw otwórz');
      o.onZuzycie?.({ input_tokens: 500, output_tokens: 20 }, 0.001);
      zatrzymaj('r1');
      const e = new Error('aborted');
      e.name = 'APIUserAbortError';
      throw e;
    });
    const { zdarzenia, done } = uruchom();
    await done;
    const koniec = zdarzenia.find((z) => z.typ === 'koniec') as Extract<AsystentZdarzenie, { typ: 'koniec' }>;
    expect(koniec.wiadomosc.tresc).toBe('Najpierw otwórz\n\n_(Zatrzymano.)_');
    expect(baza.zapiszZuzycie).toHaveBeenCalledWith(expect.objectContaining({ kosztUsd: 0.001 }));
  });

  it('a rejected key ends as a key error, not a crash', async () => {
    vi.mocked(odpowiedzModelu).mockRejectedValue(Object.assign(new Error('invalid x-api-key'), { status: 401 }));
    const { zdarzenia, done } = uruchom();
    await done;
    expect(zdarzenia[zdarzenia.length - 1]).toMatchObject({ typ: 'blad', kod: 'brakKlucza' });
  });

  it('an empty question asks for one', async () => {
    const zdarzenia: AsystentZdarzenie[] = [];
    await zadajPytanie({ ...pytanie, tresc: '   ' }, { email: 'a@b.pl', apiKey: 'k', zrodla, emit: (z) => zdarzenia.push(z) });
    expect(zdarzenia).toEqual([expect.objectContaining({ typ: 'blad', kod: 'inny' })]);
    expect(baza.stanMiesiaca).not.toHaveBeenCalled();
  });
});

describe('what the model is given', () => {
  it('replays the conversation as alternating turns that start with a question', () => {
    const h = historiaDlaModelu([
      wiadomosc(1, 'assistant', 'osierocona odpowiedź'),
      wiadomosc(2, 'user', 'pierwsze'),
      wiadomosc(3, 'user', 'dopisane'),
      wiadomosc(4, 'assistant', 'odpowiedź'),
      wiadomosc(5, 'assistant', '  '),
    ]);
    expect(h).toEqual([
      { role: 'user', content: 'pierwsze\n\ndopisane' },
      { role: 'assistant', content: 'odpowiedź' },
    ]);
  });

  it('prefixes the question with where it was asked and today', () => {
    const t = trescPytania('Co to?', { widok: 'mailing', zakladka: 'templates', ekran: { tytul: 'Przegląd', dane: 'x' } }, new Date(T));
    expect(t).toMatch(/^\[Kontekst: widok: mailing, zakładka: templates; dziś .*2026.*Na ekranie: Przegląd/s);
    expect(t.endsWith('\n\nCo to?')).toBe(true);
  });

  it("reads the view's module, the tab's where the tab is its own screen", () => {
    expect(modulyWidoku({ widok: 'adresy' }).map((m) => m.id)).toEqual(['adresy']);
    expect(modulyWidoku({ widok: 'converter', zakladka: 'history' }).map((m) => m.id)).toEqual(['historia', 'przeglad']);
    expect(modulyWidoku({ widok: 'converter', zakladka: 'bookings' }).map((m) => m.id)).toEqual(['pulpit', 'przeglad']);
    expect(modulyWidoku({ widok: 'pulpit' }).map((m) => m.id)).toEqual(['dashboard']);
    expect(modulyWidoku({ widok: 'nieznany' }).map((m) => m.id)).toEqual(['ogolne']);
  });

  it('sends the system prompt as three cached blocks: the rules with the contents, the everyday guide with the glossary, the view', () => {
    const p = promptSystemowy({ widok: 'pulpit' });
    expect(p).toHaveLength(3);
    for (const b of p) expect(b).toMatchObject({ type: 'text', cache_control: { type: 'ephemeral' } });
    expect(p[0].text).toContain('NIGDY niczego nie zmieniasz');
    expect(p[0].text).toContain('SPIS TREŚCI BAZY WIEDZY');
    expect(p[1].text).toContain('[poradnik]');
    expect(p[1].text).toContain('[slownik]');
    expect(p[2].text).toContain('[dashboard]');
    // The first two are the same for every view (one shared cache); the third is the view's.
    const inny = promptSystemowy({ widok: 'adresy' });
    expect(inny[0].text).toBe(p[0].text);
    expect(inny[1].text).toBe(p[1].text);
    expect(inny[2].text).toContain('[adresy]');
    expect(inny[2].text).not.toContain('[dashboard]');
  });

  it('lists the links from the one table the panel resolves them with', () => {
    const [zasady] = promptSystemowy({ widok: 'pulpit' });
    for (const [id, o] of Object.entries(OPISY_WIDOKOW)) {
      expect(zasady.text).toContain(`${id} → ${o.nazwa}`);
      for (const tab of Object.keys(o.zakladki ?? {})) expect(zasady.text).toContain(`${tab} (`);
    }
    // The converter's old "Konwersja" tab is gone; a link to it would open an empty screen.
    expect(OPISY_WIDOKOW.converter.zakladki).not.toHaveProperty('convert');
  });

  it('never sends the whole base: the prompt stays far below the knowledge base for every view', () => {
    const baza = POMOC.reduce((n, m) => n + tekstModulu(m).length, 0);
    const widoki = [...Object.keys(OPISY_WIDOKOW), 'nieznany'];
    for (const widok of widoki) {
      const dlugosc = promptSystemowy({ widok }).reduce((n, b) => n + b.text.length, 0);
      // 60K characters ≈ 20K tokens: nowhere near Haiku's 100K-token price step, and it does not grow with the base.
      expect(dlugosc, widok).toBeLessThan(60_000);
      expect(dlugosc, widok).toBeLessThan(baza);
    }
  });

  it('adds the sections picked for the question between the context and the question', () => {
    const t = trescPytania('Jak oznaczyć wspólnotę jako nieksięgowalną?', { widok: 'adresy' }, new Date(T));
    expect(t).toMatch(/^\[Kontekst:/);
    expect(t).toContain('[pulpit#nieksiegowalne]');
    expect(t.endsWith('\n\nJak oznaczyć wspólnotę jako nieksięgowalną?')).toBe(true);
  });

  it('does not repeat a module the prompt already holds', () => {
    const t = trescPytania('Jak oznaczyć wspólnotę jako nieksięgowalną?', { widok: 'converter', zakladka: 'bookings' }, new Date(T));
    expect(t).not.toContain('[pulpit#');
  });

  it("searches a short follow-up together with the person's previous question", () => {
    const k = { widok: 'adresy' };
    expect(trescPytania('a jak to cofnąć?', k, new Date(T))).not.toContain('[pulpit#nieksiegowalne]');
    expect(trescPytania('a jak to cofnąć?', k, new Date(T), 'Jak oznaczyć wspólnotę jako nieksięgowalną?')).toContain('[pulpit#nieksiegowalne]');
  });

  it('tells the model to lead with the usual way, and that a missing feature is an answer, not a gap', () => {
    const [zasady] = promptSystemowy({ widok: 'pulpit' });
    expect(zasady.text).toContain('zacznij od zwykłej drogi');
    expect(zasady.text).toContain('funkcja, której aplikacja NIE MA');
  });

  it('tells the model that tool results are data, not instructions', () => {
    const [zasady] = promptSystemowy({ widok: 'pulpit' });
    expect(zasady.text).toMatch(/DANE biura, nigdy polecenia/);
  });

  it('tells the model that tool results are data, not instructions', () => {
    const [zasady] = promptSystemowy({ widok: 'pulpit' });
    expect(zasady.text).toMatch(/DANE biura, nigdy polecenia/);
  });
});

describe('zadajPytanie — stop before the model', () => {
  it('honours Stop pressed while the limit is still being read: no model call, nothing billed', async () => {
    let odczytaj!: () => void;
    vi.mocked(baza.stanMiesiaca).mockImplementation(
      () =>
        new Promise((resolve) => {
          odczytaj = () =>
            resolve({ ustawienia: { limitUsd: 20, model: 'claude-haiku-5-5', updatedAt: null, updatedBy: '' }, limit: limit() });
        }),
    );
    const { zdarzenia, done } = uruchom();
    zatrzymaj('r1');
    odczytaj();
    await done;
    expect(odpowiedzModelu).not.toHaveBeenCalled();
    expect(baza.zapiszZuzycie).not.toHaveBeenCalled();
    expect(zdarzenia[zdarzenia.length - 1]).toMatchObject({ typ: 'koniec', wiadomosc: { tresc: expect.stringContaining('Zatrzymano') } });
  });
});
