/**
 * One answer of the assistant: the request to Claude, streamed, with the tool
 * calls in between, until the model has nothing more to look up.
 *
 * Free of Electron and of the database — the panel's handler (silnik.ts) and
 * the eval script (scripts/assistant-eval.ts) run the very same loop, so what
 * the eval measures is what the office gets.
 *
 * The stream is read raw, not through the SDK's MessageStream: SDK 0.32 drops
 * `thinking_delta` and `signature_delta`, and a thinking block passed back
 * without its signature is refused in the middle of a tool loop. Here every
 * block keeps what the API sent, and goes back unchanged.
 */

import Anthropic from '@anthropic-ai/sdk';
import { AsystentModel, ZuzycieTokenow, kosztZapytania } from '../../shared/asystent/modele';
import type { AsystentEkran, AsystentSprawdzenie } from '../../shared/asystent/typy';
import { NARZEDZIA, wykonajNarzedzie, type WynikNarzedzia, type ZrodlaDanych } from './narzedzia';

/** A model that keeps calling tools is stopped here; it answers with what it has. */
const MAX_KROKOW = 8;
/** Streamed, so the ceiling costs nothing unless used; it covers high-effort thinking and a long answer. */
const MAX_TOKENS = 32_000;

export interface WynikOdpowiedzi {
  tekst: string;
  sprawdzenia: AsystentSprawdzenie[];
  nieWiem: boolean;
  /** Summed over every request of the answer. */
  usage: Required<{ [K in keyof ZuzycieTokenow]: number }>;
  kosztUsd: number;
  /** How the last request ended: `end_turn`, `max_tokens`, `refusal`, `aborted` … */
  koniec: string;
  /** Requests made (1 + one per round of tool calls). */
  kroki: number;
}

export interface PetlaOpcje {
  client: Anthropic;
  model: AsystentModel;
  system: Anthropic.TextBlockParam[];
  messages: Anthropic.MessageParam[];
  zrodla: ZrodlaDanych;
  ekran: AsystentEkran | null | undefined;
  signal?: AbortSignal;
  onTekst?: (delta: string) => void;
  onSprawdzenie?: (s: AsystentSprawdzenie) => void;
  /** Each request's tokens and cost as it ends — also one stopped half-way, which is billed too. */
  onZuzycie?: (usage: ZuzycieTokenow, kosztUsd: number) => void;
}

type Blok = Record<string, unknown> & { type: string };

/** A raw stream event — as much of it as the loop reads. */
interface ZdarzenieStrumienia {
  type: string;
  index: number;
  message?: { usage?: ZuzycieTokenow };
  content_block?: Blok;
  delta?: {
    type?: string;
    text?: string;
    thinking?: string;
    signature?: string;
    partial_json?: string;
    stop_reason?: string;
  };
  usage?: Record<string, unknown>;
}

/** The message list with ONE cache breakpoint, on the last block — the system prompt carries its own two. */
function zPunktemCache(messages: Anthropic.MessageParam[]): Anthropic.MessageParam[] {
  return messages.map((m, i) => {
    if (i !== messages.length - 1) return m;
    const content: Blok[] =
      typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : (m.content as unknown as Blok[]).map((b) => ({ ...b }));
    const last = content[content.length - 1];
    if (last && (last.type === 'text' || last.type === 'tool_result')) {
      content[content.length - 1] = { ...last, cache_control: { type: 'ephemeral' } };
    }
    return { role: m.role, content } as unknown as Anthropic.MessageParam;
  });
}

/** A tool's answer for the model: plain text, or text followed by the files it opened (each preceded by what it is). */
export function trescWyniku(wynik: WynikNarzedzia): string | Anthropic.ToolResultBlockParam['content'] {
  if (!wynik.pliki?.length) return wynik.tresc;
  // The API takes a document block inside a tool result; this SDK version's typings only list text and image.
  const bloki: unknown[] = [{ type: 'text', text: wynik.tresc }];
  for (const plik of wynik.pliki) {
    bloki.push({ type: 'text', text: plik.opis });
    bloki.push(
      plik.rodzaj === 'pdf'
        ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: plik.dane } }
        : {
            type: 'image',
            source: { type: 'base64', media_type: plik.mime as 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif', data: plik.dane },
          },
    );
  }
  return bloki as Anthropic.ToolResultBlockParam['content'];
}

function bezPustych<T extends Blok>(bloki: T[]): T[] {
  // A text block the model opened and left empty is refused when sent back.
  return bloki.filter((b) => !(b.type === 'text' && !String(b.text ?? '')));
}

export async function odpowiedzModelu(o: PetlaOpcje): Promise<WynikOdpowiedzi> {
  const messages = [...o.messages];
  const sprawdzenia: AsystentSprawdzenie[] = [];
  const usage = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
  let kosztUsd = 0;
  let tekst = '';
  let nieWiem = false;
  let koniec = 'end_turn';
  let kroki = 0;

  const dopisz = (delta: string) => {
    tekst += delta;
    o.onTekst?.(delta);
  };

  for (; kroki < MAX_KROKOW; ) {
    kroki++;
    // The last allowed request may not ask for more tools: the model answers from what it has read.
    const ostatni = kroki === MAX_KROKOW;
    const body = {
      model: o.model.id,
      max_tokens: MAX_TOKENS,
      system: o.system,
      messages: zPunktemCache(messages),
      tools: NARZEDZIA,
      tool_choice: { type: ostatni ? 'none' : 'auto' },
      output_config: { effort: o.model.effort },
      stream: true,
    };
    const stream = (await o.client.messages.create(body as unknown as Anthropic.MessageCreateParamsStreaming, {
      signal: o.signal,
    })) as unknown as AsyncIterable<ZdarzenieStrumienia>;

    const bloki: Blok[] = [];
    const json: Record<number, string> = {};
    const zuzycie: ZuzycieTokenow = {};
    let stop = '';
    // Characters streamed in this request — the output estimate when it is stopped before message_delta.
    let wygenerowane = 0;
    let koncoweZuzycie = false;
    try {
      for await (const ev of stream) {
        switch (ev.type) {
          case 'message_start':
            Object.assign(zuzycie, ev.message?.usage ?? {});
            break;
          case 'content_block_start': {
            const blok = { ...(ev.content_block as Blok) };
            bloki[ev.index] = blok;
            if (blok.type === 'tool_use') json[ev.index] = '';
            if (blok.type === 'text') {
              // A new paragraph of the answer — after text from an earlier block or request.
              const start = String(blok.text ?? '');
              blok.text = '';
              if (tekst && !tekst.endsWith('\n\n')) dopisz('\n\n');
              if (start) {
                blok.text = start;
                dopisz(start);
              }
            }
            break;
          }
          case 'content_block_delta': {
            const blok = bloki[ev.index];
            const d = ev.delta ?? {};
            if (!blok) break;
            if (d.type === 'text_delta') {
              const kawalek = d.text ?? '';
              blok.text = String(blok.text ?? '') + kawalek;
              wygenerowane += kawalek.length;
              dopisz(kawalek);
            } else if (d.type === 'thinking_delta') {
              blok.thinking = String(blok.thinking ?? '') + (d.thinking ?? '');
              wygenerowane += (d.thinking ?? '').length;
            } else if (d.type === 'signature_delta') {
              blok.signature = String(blok.signature ?? '') + (d.signature ?? '');
            } else if (d.type === 'input_json_delta') {
              json[ev.index] = (json[ev.index] ?? '') + (d.partial_json ?? '');
              wygenerowane += (d.partial_json ?? '').length;
            }
            break;
          }
          case 'content_block_stop': {
            const blok = bloki[ev.index];
            if (blok?.type === 'tool_use') {
              try {
                blok.input = json[ev.index] ? JSON.parse(json[ev.index]) : {};
              } catch {
                blok.input = {};
                blok._zlyJson = true;
              }
            }
            break;
          }
          case 'message_delta':
            stop = ev.delta?.stop_reason ?? stop;
            if (ev.usage) {
              koncoweZuzycie = true;
              for (const [k, v] of Object.entries(ev.usage)) if (typeof v === 'number') (zuzycie as Record<string, number>)[k] = v;
            }
            break;
        }
      }
    } finally {
      // Billed whether the request finished or was stopped half-way. A stopped stream never gets the
      // final output count, so the streamed characters stand in for it (~3 characters per token).
      if (!koncoweZuzycie) {
        zuzycie.output_tokens = Math.max(zuzycie.output_tokens ?? 0, Math.ceil(wygenerowane / 3));
      }
      usage.input_tokens += zuzycie.input_tokens ?? 0;
      usage.output_tokens += zuzycie.output_tokens ?? 0;
      usage.cache_read_input_tokens += zuzycie.cache_read_input_tokens ?? 0;
      usage.cache_creation_input_tokens += zuzycie.cache_creation_input_tokens ?? 0;
      const koszt = kosztZapytania(o.model, zuzycie);
      kosztUsd += koszt;
      o.onZuzycie?.(zuzycie, koszt);
    }
    koniec = stop || 'end_turn';

    const wywolania = bloki.filter((b) => b?.type === 'tool_use');
    if (koniec !== 'tool_use' || wywolania.length === 0) break;

    // The assistant turn goes back exactly as it came — thinking blocks and their signatures included.
    const doWyslania = bezPustych(bloki.filter(Boolean)).map(({ _zlyJson, ...b }) => b);
    messages.push({ role: 'assistant', content: doWyslania as unknown as Anthropic.MessageParam['content'] });
    const wyniki = await Promise.all(
      wywolania.map(async (w) => {
        if (w._zlyJson) {
          return { type: 'tool_result', tool_use_id: w.id, content: 'Niepoprawne argumenty (JSON) — wywołaj ponownie.', is_error: true };
        }
        try {
          const wynik = await wykonajNarzedzie(String(w.name), (w.input ?? {}) as Record<string, unknown>, o.zrodla, o.ekran);
          if (wynik.nieWiem) nieWiem = true;
          if (wynik.sprawdzenie && !sprawdzenia.some((s) => s.opis === wynik.sprawdzenie!.opis)) {
            sprawdzenia.push(wynik.sprawdzenie);
            o.onSprawdzenie?.(wynik.sprawdzenie);
          }
          return { type: 'tool_result', tool_use_id: w.id, content: trescWyniku(wynik) };
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          return { type: 'tool_result', tool_use_id: w.id, content: `Nie udało się odczytać danych: ${message}`, is_error: true };
        }
      }),
    );
    messages.push({ role: 'user', content: wyniki as unknown as Anthropic.ToolResultBlockParam[] });
  }

  return { tekst: tekst.trim(), sprawdzenia, nieWiem, usage, kosztUsd, koniec, kroki };
}
