import { describe, expect, it, vi } from 'vitest';
import type Anthropic from '@anthropic-ai/sdk';
import { resolveAsystentModel } from '../../shared/asystent/modele';
import { odpowiedzModelu, trescWyniku } from './petla';
import type { ZrodlaDanych } from './narzedzia';
import type { Kontrahent } from '../../shared/types';

type Ev = Record<string, unknown>;

/** A client whose every request streams the next scripted list of events. */
function klient(skrypty: Ev[][]) {
  const zadania: Record<string, unknown>[] = [];
  const create = vi.fn(async (body: Record<string, unknown>) => {
    zadania.push(JSON.parse(JSON.stringify(body)) as Record<string, unknown>);
    const zdarzenia = skrypty.shift() ?? [];
    return (async function* () {
      for (const e of zdarzenia) yield e;
    })();
  });
  return { client: { messages: { create } } as unknown as Anthropic, zadania };
}

const start = (input: number): Ev => ({ type: 'message_start', message: { usage: { input_tokens: input, output_tokens: 1 } } });
const koniec = (stop: string, output: number): Ev => ({ type: 'message_delta', delta: { stop_reason: stop }, usage: { output_tokens: output } });
const tekst = (index: number, ...kawalki: string[]): Ev[] => [
  { type: 'content_block_start', index, content_block: { type: 'text', text: '' } },
  ...kawalki.map((t) => ({ type: 'content_block_delta', index, delta: { type: 'text_delta', text: t } })),
  { type: 'content_block_stop', index },
];
const myslenie = (index: number): Ev[] => [
  { type: 'content_block_start', index, content_block: { type: 'thinking', thinking: '' } },
  { type: 'content_block_delta', index, delta: { type: 'thinking_delta', thinking: 'hmm' } },
  { type: 'content_block_delta', index, delta: { type: 'signature_delta', signature: 'SIG' } },
  { type: 'content_block_stop', index },
];
const narzedzie = (index: number, id: string, name: string, json: string): Ev[] => [
  { type: 'content_block_start', index, content_block: { type: 'tool_use', id, name, input: {} } },
  { type: 'content_block_delta', index, delta: { type: 'input_json_delta', partial_json: json.slice(0, 5) } },
  { type: 'content_block_delta', index, delta: { type: 'input_json_delta', partial_json: json.slice(5) } },
  { type: 'content_block_stop', index },
];

const zrodla: ZrodlaDanych = {
  kontrahenci: async () => [{ id: 1, nazwa: 'Energia Testowa SA', kontoKontrahenta: '202-1', typy: ['Kontrahent'] } as unknown as Kontrahent],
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

const haiku = resolveAsystentModel('claude-haiku-5-5');

describe('trescWyniku', () => {
  it('stays plain text without files, and puts each file after a line saying what it is', () => {
    expect(trescWyniku({ tresc: 'ok', sprawdzenie: null })).toBe('ok');
    const bloki = trescWyniku({
      tresc: 'ok',
      sprawdzenie: null,
      pliki: [
        { opis: 'Zdjęcie', rodzaj: 'obraz', mime: 'image/png', dane: 'AAA' },
        { opis: 'Umowa', rodzaj: 'pdf', mime: 'application/pdf', dane: 'BBB' },
      ],
    });
    expect(bloki).toEqual([
      { type: 'text', text: 'ok' },
      { type: 'text', text: 'Zdjęcie' },
      { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAA' } },
      { type: 'text', text: 'Umowa' },
      { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: 'BBB' } },
    ]);
  });
});

describe('odpowiedzModelu', () => {
  it('streams the text and bills the request', async () => {
    const { client } = klient([[start(1000), ...tekst(0, 'Hej', ' tam'), koniec('end_turn', 50)]]);
    const kawalki: string[] = [];
    const zuzycie = vi.fn();
    const w = await odpowiedzModelu({
      client,
      model: haiku,
      system: [],
      messages: [{ role: 'user', content: 'pytanie' }],
      zrodla,
      ekran: null,
      onTekst: (d) => kawalki.push(d),
      onZuzycie: zuzycie,
    });
    expect(w.tekst).toBe('Hej tam');
    expect(kawalki.join('')).toBe('Hej tam');
    expect(w.kroki).toBe(1);
    expect(w.usage).toMatchObject({ input_tokens: 1000, output_tokens: 50 });
    expect(w.kosztUsd).toBeCloseTo((1000 * 0.1 + 50 * 0.5) / 1e6, 10);
    expect(zuzycie).toHaveBeenCalledTimes(1);
  });

  it('runs a tool and sends the turn back with its thinking and signature', async () => {
    const { client, zadania } = klient([
      [start(1200), ...myslenie(0), ...narzedzie(1, 'tu1', 'kontrahenci', '{"fraza":"energia"}'), koniec('tool_use', 80)],
      [start(1500), ...tekst(0, 'Konto 202-1.'), koniec('end_turn', 30)],
    ]);
    const sprawdzenia: string[] = [];
    const w = await odpowiedzModelu({
      client,
      model: haiku,
      system: [],
      messages: [{ role: 'user', content: 'jakie konto?' }],
      zrodla,
      ekran: null,
      onSprawdzenie: (s) => sprawdzenia.push(s.opis),
    });
    expect(w.tekst).toBe('Konto 202-1.');
    expect(w.kroki).toBe(2);
    expect(sprawdzenia).toEqual(['Kontrahenci: „energia”']);
    expect(w.usage.input_tokens).toBe(2700);

    const drugie = zadania[1].messages as { role: string; content: Record<string, unknown>[] }[];
    const asystent = drugie[1];
    expect(asystent.role).toBe('assistant');
    expect(asystent.content[0]).toEqual({ type: 'thinking', thinking: 'hmm', signature: 'SIG' });
    expect(asystent.content[1]).toMatchObject({ type: 'tool_use', id: 'tu1', name: 'kontrahenci', input: { fraza: 'energia' } });
    const wynik = drugie[2].content[0];
    expect(wynik).toMatchObject({ type: 'tool_result', tool_use_id: 'tu1' });
    expect(String(wynik.content)).toContain('202-1');
    // One cache breakpoint, on the newest block.
    expect(wynik.cache_control).toEqual({ type: 'ephemeral' });
    expect((asystent.content[1] as Record<string, unknown>).cache_control).toBeUndefined();
  });

  it('answers a broken tool call with an error result instead of failing', async () => {
    const { client, zadania } = klient([
      [start(100), ...narzedzie(0, 'tu1', 'kontrahenci', '{"fraza": nope'), koniec('tool_use', 10)],
      [start(100), ...tekst(0, 'OK'), koniec('end_turn', 5)],
    ]);
    const w = await odpowiedzModelu({ client, model: haiku, system: [], messages: [{ role: 'user', content: 'x' }], zrodla, ekran: null });
    expect(w.tekst).toBe('OK');
    const wynik = (zadania[1].messages as { content: Record<string, unknown>[] }[])[2].content[0];
    expect(wynik).toMatchObject({ is_error: true });
  });

  it('marks "I don\'t know" and drops an empty text block from the turn it sends back', async () => {
    const { client, zadania } = klient([
      [start(100), ...tekst(0), ...narzedzie(1, 'tu1', 'oznacz_brak_wiedzy', '{"powod":"brak"}'), koniec('tool_use', 10)],
      [start(100), ...tekst(0, 'Nie wiem.'), koniec('end_turn', 5)],
    ]);
    const w = await odpowiedzModelu({ client, model: haiku, system: [], messages: [{ role: 'user', content: 'x' }], zrodla, ekran: null });
    expect(w.nieWiem).toBe(true);
    const asystent = (zadania[1].messages as { content: Record<string, unknown>[] }[])[1];
    expect(asystent.content.map((b) => b.type)).toEqual(['tool_use']);
  });

  it('bills a request stopped half-way', async () => {
    const zuzycie = vi.fn();
    const create = vi.fn(async () =>
      (async function* () {
        yield start(800);
        yield* tekst(0, 'Najpierw');
        const e = new Error('aborted');
        e.name = 'APIUserAbortError';
        throw e;
      })(),
    );
    const client = { messages: { create } } as unknown as Anthropic;
    await expect(
      odpowiedzModelu({ client, model: haiku, system: [], messages: [{ role: 'user', content: 'x' }], zrodla, ekran: null, onZuzycie: zuzycie }),
    ).rejects.toThrow('aborted');
    expect(zuzycie).toHaveBeenCalledWith(expect.objectContaining({ input_tokens: 800 }), expect.any(Number));
  });

  it('makes the last allowed request without tools, so a long hunt still ends in an answer', async () => {
    const szukaj = [start(100), ...narzedzie(0, 'tu', 'kontrahenci', '{"fraza":"energia"}'), koniec('tool_use', 10)];
    const { client, zadania } = klient([...Array.from({ length: 7 }, () => szukaj), [start(100), ...tekst(0, 'Podsumowanie.'), koniec('end_turn', 5)]]);
    const w = await odpowiedzModelu({ client, model: haiku, system: [], messages: [{ role: 'user', content: 'x' }], zrodla, ekran: null });
    expect(w.kroki).toBe(8);
    expect(w.tekst).toBe('Podsumowanie.');
    expect(zadania.slice(0, 7).every((z) => (z.tool_choice as { type: string }).type === 'auto')).toBe(true);
    expect(zadania[7].tool_choice).toEqual({ type: 'none' });
  });

  it('bills the output streamed before a stop, which message_delta never reports', async () => {
    const zuzycie = vi.fn();
    const create = vi.fn(async () =>
      (async function* () {
        yield start(800);
        yield* tekst(0, 'x'.repeat(300));
        const e = new Error('aborted');
        e.name = 'APIUserAbortError';
        throw e;
      })(),
    );
    const client = { messages: { create } } as unknown as Anthropic;
    await expect(
      odpowiedzModelu({ client, model: haiku, system: [], messages: [{ role: 'user', content: 'x' }], zrodla, ekran: null, onZuzycie: zuzycie }),
    ).rejects.toThrow('aborted');
    expect(zuzycie).toHaveBeenCalledWith(expect.objectContaining({ output_tokens: 100 }), expect.any(Number));
  });
});
