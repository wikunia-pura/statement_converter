/**
 * Reading a bank account history (PDF) for a pozew: the model lists the incoming
 * transfers, and only those the PDF's own text confirms are kept
 * (`shared/pozwy-historia`). The PDF goes to the model whole; its text, read
 * here, is the check.
 */

import fs from 'fs';
import path from 'path';
import Anthropic from '@anthropic-ai/sdk';
import logger from '../../shared/logger';
import { AppError } from '../../shared/app-errors';
import { maxTokensFor, modelRequestFields } from '../../shared/ai-models';
import { PozewHistoria, PozwyHistoriaPostep } from '../../shared/pozwy';
import { HISTORIA_MAX_STRON, odczytajOdpowiedz, przelewyZHistorii } from '../../shared/pozwy-historia';

/** Room for the answer: some 25 tokens a transfer, so several hundred transfers. */
const ANSWER_TOKENS = 16000;

const PROMPT = `This PDF is a Polish bank account history ("historia rachunku", "zestawienie operacji") exported from online banking.

List every INCOMING transfer — money credited to the account ("uznanie", "wpływ", "przelew przychodzący", a positive amount). Leave out:
- outgoing transfers and payments (debits, "obciążenie", negative amounts),
- the bank's own entries: interest, fees, commissions, capitalisation.

For each transfer give:
1. the booking date ("data księgowania"; when the PDF shows one date only, that one) as YYYY-MM-DD,
2. the amount in złoty as a positive number with 2 decimals,
3. the transfer's title ("tytuł", "tytuł przelewu", "opis") EXACTLY as printed — same words, spelling, digits and punctuation; when it wraps onto several lines, join the lines with one space. Do not correct, translate, shorten or explain it. Leave out the sender's name, address and account number unless the PDF prints them inside the title itself. No title printed: "".

Never invent, merge or split transfers; one row of the PDF is one transfer.

Answer with JSON only, no prose and no code fence:
{"przelewy":[["2026-03-12",450.00,"CZYNSZ ZA 03/2026 LOK 7"]]}
No incoming transfers: {"przelewy":[]}`;

interface PdfTekst {
  text?: string;
  numpages?: number;
}

async function tekstPdf(dane: Buffer): Promise<PdfTekst> {
  // Lazy, like the other readers: pdf-parse touches browser globals at load time.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const pdfParse = require('pdf-parse');
  // A Uint8Array copy owns its memory (a small Buffer is a slice of Node's shared pool, which pdf.js misreads).
  return (await pdfParse(new Uint8Array(dane))) as PdfTekst;
}

/** The history in `sciezka` as the pozew keeps it. Throws with a reason the user can act on. */
export async function czytajHistorie(
  sciezka: string,
  apiKey: string,
  model: string,
  kto: string,
  postep: (etap: PozwyHistoriaPostep['etap']) => void = () => undefined,
): Promise<PozewHistoria> {
  const plik = path.basename(sciezka);
  postep('tekst');
  const dane = fs.readFileSync(sciezka);
  const pdf = await tekstPdf(dane);
  const strony = pdf.numpages ?? 0;
  if (strony > HISTORIA_MAX_STRON) throw new AppError('pozwyHistoriaZaDuza', { pages: strony, max: HISTORIA_MAX_STRON });
  const tekst = pdf.text ?? '';
  // A scan has no text: nothing the model reads could be checked.
  if (!/\d/.test(tekst) || tekst.replace(/\s/g, '').length < 50) throw new AppError('pozwyHistoriaBezTekstu');

  postep('ai');
  const client = new Anthropic({ apiKey, maxRetries: 3 });
  const message = await client.messages.create({
    model,
    max_tokens: maxTokensFor(model, ANSWER_TOKENS),
    ...modelRequestFields(model, { deterministic: true }),
    // `document` blocks (native PDF) are not typed in SDK v0.32.
    messages: [
      {
        role: 'user',
        content: [
          { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: dane.toString('base64') } },
          { type: 'text', text: PROMPT },
        ],
      },
    ] as unknown as Anthropic.MessageCreateParamsNonStreaming['messages'],
  });
  if (message.stop_reason === 'max_tokens') throw new AppError('pozwyHistoriaUcieta');
  const odpowiedz = message.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
  const odczytane = odczytajOdpowiedz(odpowiedz);
  if (!odczytane) throw new AppError('aiBadFormat');
  if (odczytane.length === 0) throw new AppError('pozwyHistoriaPusta');

  postep('sprawdzanie');
  const { przelewy, pominiete } = przelewyZHistorii(tekst, odczytane, plik);
  // Counts only: the titles carry the payers' names.
  logger.info(`[POZWY] History ${plik} (${strony} pages) by ${model}: ${przelewy.length} transfers confirmed, ${pominiete} left out`);
  return { plik, wczytano: new Date().toISOString(), wczytal: kto, przelewy, pominiete };
}
