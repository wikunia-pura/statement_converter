/**
 * The assistant's answer to one question, from the panel's ask to the saved
 * reply: the month's limit first, then the conversation, then the model (the
 * loop in petla.ts) with its events streamed to the panel, and the cost on the
 * shared ledger at the end.
 *
 * What the model gets is built in prompt.ts. Everything beyond the current
 * view's module (another module, the office's data, the screen) it fetches with
 * a tool, so a question about a button sends none of the office's data.
 */

import Anthropic from '@anthropic-ai/sdk';
import { AppError } from '../../shared/app-errors';
import { resolveAsystentModel, type AsystentModel, type ZuzycieTokenow } from '../../shared/asystent/modele';
import {
  MAX_KOSZT_PYTANIA_USD,
  MAX_PYTANIE,
  MAX_ZDJEC,
  znacznikZdjec,
  type AsystentLimitStan,
  type AsystentPytanie,
  type AsystentSprawdzenie,
  type AsystentZdarzenie,
  type AsystentZdjecie,
} from '../../shared/asystent/typy';
import * as baza from './baza';
import { odpowiedzModelu } from './petla';
import type { ZrodlaDanych } from './narzedzia';
import { historiaDlaModelu, promptSystemowy, trescPytania } from './prompt';

export interface SilnikZaleznosci {
  /** The signed-in account — the conversation's owner and the ledger's name. */
  email: string;
  /** Overrides the office's setting — the eval script's; the app leaves it out. */
  model?: AsystentModel;
  apiKey: string;
  zrodla: ZrodlaDanych;
  emit: (zdarzenie: AsystentZdarzenie) => void;
  now?: () => Date;
}

// ---------------------------------------------------------------------------
// Errors, as the panel shows them
// ---------------------------------------------------------------------------

type KodBledu = Extract<AsystentZdarzenie, { typ: 'blad' }>['kod'];

function rodzajBledu(error: unknown): { kod: KodBledu; komunikat: string } {
  const e = error as { status?: number; name?: string; message?: string; error?: { type?: string } };
  if (error instanceof Anthropic.APIConnectionError || e?.name === 'APIConnectionError') {
    return { kod: 'siec', komunikat: 'Nie mogę się teraz połączyć z AI — sprawdź internet i spróbuj za chwilę. Wyszukiwanie w pomocy działa dalej.' };
  }
  if (e?.status === 401 || e?.status === 403) {
    return { kod: 'brakKlucza', komunikat: 'Klucz AI biura nie działa — daj znać administratorowi. Wyszukiwanie w pomocy działa dalej.' };
  }
  // The app's own errors (the tables are missing, a conversation is gone) already say what to do.
  if (error instanceof AppError) return { kod: 'inny', komunikat: error.message };
  if (e?.status === 429 || e?.status === 529 || e?.error?.type === 'overloaded_error') {
    return { kod: 'siec', komunikat: 'Serwery AI są teraz przeciążone — spróbuj za minutę.' };
  }
  return { kod: 'inny', komunikat: e?.message ? `Coś poszło nie tak: ${e.message}` : 'Coś poszło nie tak przy odpowiedzi.' };
}

function czyPrzerwane(error: unknown, signal: AbortSignal): boolean {
  return signal.aborted || (error as { name?: string })?.name === 'APIUserAbortError';
}

// ---------------------------------------------------------------------------
// Asking
// ---------------------------------------------------------------------------

const aktywne = new Map<string, AbortController>();

/** The panel's "Zatrzymaj": the answer ends with what was written so far. */
export function zatrzymaj(requestId: string): void {
  aktywne.get(requestId)?.abort();
}

const KOMUNIKAT_LIMITU = (l: AsystentLimitStan) =>
  `Ups, na ten miesiąc wyczerpał się limit Pana Funky dla całego biura (${l.limitUsd.toFixed(2)} USD) 👾💤 ` +
  'Wracam pierwszego dnia nowego miesiąca — a do tego czasu działa wyszukiwanie w pomocy. ' +
  'Jeśli to pilne, administrator może podnieść limit w Ustawienia → Administracja.';

/** The question as the model gets it: the text alone, or the photos followed by the text. */
export function trescDlaModelu(tekst: string, zdjecia: AsystentZdjecie[]): Anthropic.MessageParam['content'] {
  if (zdjecia.length === 0) return tekst;
  return [
    ...zdjecia.map((z) => ({
      type: 'image' as const,
      source: { type: 'base64' as const, media_type: z.mime, data: z.dane },
    })),
    { type: 'text' as const, text: tekst },
  ];
}

/**
 * Answer one question. Never throws: everything that goes wrong reaches the
 * panel as a `blad` event, the limit as a friendly one.
 */
export async function zadajPytanie(p: AsystentPytanie, d: SilnikZaleznosci): Promise<void> {
  const now = d.now ?? (() => new Date());
  const { requestId } = p;
  const emit = (z: AsystentZdarzenie) => d.emit(z);
  const zdjecia = (p.zdjecia ?? []).slice(0, MAX_ZDJEC);
  const wpisana = p.tresc.trim().slice(0, MAX_PYTANIE);
  const tresc = wpisana || (zdjecia.length > 0 ? 'Spójrz na dołączone zdjęcie — co tu widać i co mam z tym zrobić?' : '');
  if (!tresc) {
    emit({ requestId, typ: 'blad', kod: 'inny', komunikat: 'Napisz pytanie — chętnie pomogę!' });
    return;
  }

  // Registered before the first await, so Stop pressed while the limit is still being read counts.
  const controller = new AbortController();
  aktywne.set(requestId, controller);
  // Only this question's own entry: a repeated requestId must not drop the newer question's Stop.
  const zwolnij = () => {
    if (aktywne.get(requestId) === controller) aktywne.delete(requestId);
  };

  let limit: AsystentLimitStan;
  let model: AsystentModel;
  try {
    const stan = await baza.stanMiesiaca(now());
    limit = stan.limit;
    model = d.model ?? resolveAsystentModel(stan.ustawienia.model);
  } catch (error) {
    zwolnij();
    emit({ requestId, typ: 'blad', ...rodzajBledu(error) });
    return;
  }
  if (limit.wyczerpany) {
    zwolnij();
    emit({ requestId, typ: 'blad', kod: 'limit', komunikat: KOMUNIKAT_LIMITU(limit), limit });
    return;
  }
  if (!d.apiKey) {
    zwolnij();
    emit({ requestId, typ: 'blad', kod: 'brakKlucza', komunikat: 'AI nie jest skonfigurowane w tym biurze (brak klucza) — daj znać administratorowi.' });
    return;
  }
  const usage: Required<{ [K in keyof ZuzycieTokenow]: number }> = {
    input_tokens: 0,
    output_tokens: 0,
    cache_read_input_tokens: 0,
    cache_creation_input_tokens: 0,
  };
  let kosztUsd = 0;
  // One question's ceiling: the per-question cap, or what is left of the month if that is less.
  const sufitUsd = Math.min(MAX_KOSZT_PYTANIA_USD, Math.max(0, limit.limitUsd - limit.wydanoUsd));
  let ponadSufit = false;
  let napisane = '';
  const sprawdzenia: AsystentSprawdzenie[] = [];
  let rozmowaId: number | null = null;

  try {
    const rozmowa = await baza.rozmowaDlaPytania(p.rozmowaId, d.email, tresc);
    rozmowaId = rozmowa.id;
    const wczesniej = p.rozmowaId != null ? await baza.wiadomosciRozmowy(rozmowa.id, d.email) : [];
    // The photos themselves are not kept — only a note that they were there.
    const pytanie = await baza.dodajWiadomosc(
      rozmowa.id,
      'user',
      zdjecia.length > 0 ? `${wpisana || ''}${wpisana ? '\n\n' : ''}${znacznikZdjec(zdjecia.length)}` : tresc,
    );
    emit({ requestId, typ: 'start', rozmowa, pytanie });

    // Stopped while the conversation was being saved: no request to the model, nothing billed.
    if (controller.signal.aborted) throw new Error('aborted');
    const client = new Anthropic({ apiKey: d.apiKey, maxRetries: 2 });
    const wynik = await odpowiedzModelu({
      client,
      model,
      system: promptSystemowy(p.kontekst),
      messages: [
        ...historiaDlaModelu(wczesniej),
        {
          role: 'user',
          content: trescDlaModelu(
            trescPytania(tresc, p.kontekst, now(), [...wczesniej].reverse().find((w) => w.rola === 'user')?.tresc),
            zdjecia,
          ),
        },
      ],
      zrodla: d.zrodla,
      ekran: p.kontekst.ekran,
      signal: controller.signal,
      onTekst: (delta) => {
        napisane += delta;
        emit({ requestId, typ: 'tekst', delta });
      },
      onSprawdzenie: (s) => {
        sprawdzenia.push(s);
        emit({ requestId, typ: 'sprawdzam', sprawdzenie: s });
      },
      onZuzycie: (u, koszt) => {
        usage.input_tokens += u.input_tokens ?? 0;
        usage.output_tokens += u.output_tokens ?? 0;
        usage.cache_read_input_tokens += u.cache_read_input_tokens ?? 0;
        usage.cache_creation_input_tokens += u.cache_creation_input_tokens ?? 0;
        kosztUsd += koszt;
        if (kosztUsd >= sufitUsd && !controller.signal.aborted) {
          ponadSufit = true;
          controller.abort();
        }
      },
    });

    let odpowiedz = wynik.tekst;
    if (!odpowiedz) {
      odpowiedz =
        wynik.koniec === 'refusal'
          ? 'Na to pytanie nie mogę odpowiedzieć — ale w sprawach FileFunky jestem do usług! 👾'
          : 'Hmm, nie udało mi się złożyć odpowiedzi 👾 Spróbuj zapytać trochę inaczej.';
    } else if (wynik.koniec === 'max_tokens') {
      odpowiedz += '\n\n_(Odpowiedź urwała się na limicie długości — dopytaj o resztę.)_';
    }
    const wiadomosc = await baza.dodajWiadomosc(rozmowa.id, 'assistant', odpowiedz, {
      sprawdzenia: wynik.sprawdzenia,
      nieWiem: wynik.nieWiem,
      model: model.id,
      kosztUsd,
    });
    await zapiszKoszt(d.email, model, usage, kosztUsd);
    emit({ requestId, typ: 'koniec', wiadomosc, limit: await stanPo(limit, kosztUsd, now()) });
  } catch (error) {
    const przerwane = czyPrzerwane(error, controller.signal);
    // What was spent is spent — the ledger gets it even when the answer did not arrive.
    await zapiszKoszt(d.email, model, usage, kosztUsd).catch(() => undefined);
    if (przerwane && rozmowaId != null) {
      // Stopped by the person: what was written stays in the conversation.
      const czesc = napisane.trim();
      try {
        const wiadomosc = await baza.dodajWiadomosc(
          rozmowaId,
          'assistant',
          ponadSufit
            ? `${czesc ? `${czesc}\n\n` : ''}_(Przerwałem — to pytanie kosztowało już tyle, ile może jedno pytanie. Zapytaj węziej, np. o jedną wspólnotę albo jeden miesiąc.)_`
            : czesc
              ? `${czesc}\n\n_(Zatrzymano.)_`
              : '_(Zatrzymano, zanim padła odpowiedź.)_',
          { sprawdzenia, model: model.id, kosztUsd },
        );
        emit({ requestId, typ: 'koniec', wiadomosc, limit: await stanPo(limit, kosztUsd, now()) });
        return;
      } catch (saveError) {
        emit({ requestId, typ: 'blad', ...rodzajBledu(saveError) });
        return;
      }
    }
    emit({ requestId, typ: 'blad', ...rodzajBledu(error) });
  } finally {
    zwolnij();
  }
}

async function zapiszKoszt(
  email: string,
  model: AsystentModel,
  usage: Required<{ [K in keyof ZuzycieTokenow]: number }>,
  kosztUsd: number,
) {
  if (kosztUsd <= 0 && usage.input_tokens === 0 && usage.output_tokens === 0) return;
  await baza.zapiszZuzycie({
    autorEmail: email,
    model: model.id,
    inputTokens: usage.input_tokens,
    outputTokens: usage.output_tokens,
    cacheReadTokens: usage.cache_read_input_tokens,
    cacheWriteTokens: usage.cache_creation_input_tokens,
    kosztUsd,
  });
}

/** The limit after this answer — read again, so answers from other desks count too; the estimate when the read fails. */
async function stanPo(przed: AsystentLimitStan, kosztUsd: number, now: Date): Promise<AsystentLimitStan> {
  try {
    return await baza.stanLimitu(now);
  } catch {
    const wydanoUsd = przed.wydanoUsd + kosztUsd;
    return { ...przed, wydanoUsd, wyczerpany: wydanoUsd >= przed.limitUsd };
  }
}
