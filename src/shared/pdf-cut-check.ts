/**
 * Reading in the PDF statement what the bank file cut off — browser-safe.
 *
 * When a payment's apartment number was read off the very end of a field the
 * bank cut at its length limit (`truncatedField`, see apartmentAtCut), the PDF
 * statement of the same account usually prints that field whole: PKO BP's MT940
 * keeps "…AL TESTOWA 103M4", its PDF "…AL TESTOWA 103M43 00-001 WARSZAWA". This
 * finds the payment in the PDF text and reads what follows the cut there. It
 * only proposes: the review card shows the result next to the PDF itself, and
 * the row is booked when the user says so.
 *
 * The layouts differ from bank to bank — PKO BP prints the name after the amount
 * and wraps at word boundaries, Pekao glues the amount to the date and wraps
 * every 35 characters mid-word, Bank Pocztowy prints the amount after the name
 * — so nothing here depends on a layout:
 *
 *  - the payment is found by its amount, written any of the ways these PDFs
 *    write one ("1 001,44", "765,8868 184,72" glued to the balance,
 *    "07/09/2026750,40" glued to the date, "7 082.00"), and only the lines
 *    around it are searched;
 *  - the cut field is matched with whitespace ignored, by its longest tail that
 *    occurs there (PKO BP's file moves the postal code before the street, its
 *    PDF after it, so the whole field is not always there in one piece), and,
 *    for a name field, only next to the payer's name;
 *  - a reading that depends on where the PDF broke a line, or on which of two
 *    payments with the same text it is, is reported as unclear, never guessed.
 */

export type PdfCutCheck =
  /** The PDF goes on where the file was cut: the apartment is `apartment`. */
  | { kind: 'longer'; apartment: string; pdfText: string }
  /**
   * The PDF ends the number where the file did. It shows nothing longer — which
   * does not prove the number whole: the payer's side may have cut it already.
   */
  | { kind: 'same'; apartment: string; pdfText: string }
  /** The field is there, but what follows the cut cannot be read with certainty. */
  | { kind: 'unclear'; pdfText: string };

/** Lines searched on each side of a line carrying the amount. */
const WINDOW = 8;
/** The shortest tail of the cut field (spaces aside) trusted to find it. */
const MIN_KEY = 8;
/** The longest tail tried; the start of a long field may be laid out differently. */
const MAX_KEY = 40;
/** How far before the matched tail the payer's name must appear, in characters. */
const NAME_REACH = 80;

/**
 * Upper case without diacritics, one character for one, so an index into the
 * folded text is an index into the original.
 */
export function fold(text: string): string {
  let out = '';
  for (const ch of text) {
    if (ch === 'ł' || ch === 'Ł') out += 'L';
    else if (ch === '\u00a0' || ch === '\t') out += ' ';
    else if (ch.length !== 1) out += ch;
    else {
      const base = ch.normalize('NFD')[0].toUpperCase();
      out += base.length === 1 ? base : ch;
    }
  }
  return out;
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** A line carrying the amount, however the PDF writes it. */
export function amountPattern(amount: number): RegExp {
  const [whole, cents] = Math.abs(amount).toFixed(2).split('.');
  const grouped = (sep: string) => whole.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
  const variants = new Set([
    `${whole},${cents}`, `${grouped(' ')},${cents}`, `${grouped('.')},${cents}`,
    `${whole}.${cents}`, `${grouped(' ')}.${cents}`, `${grouped(',')}.${cents}`,
  ]);
  const body = [...variants].map(escapeRegex).join('|');
  // Not the tail of a longer number — unless that number is a date the PDF
  // glued the amount to ("07/09/2026750,40").
  return new RegExp(`(?:(?<!\\d)|(?<=\\d{2}[./]\\d{2}[./]\\d{4}))[-+]?\\s?(?:${body})`);
}

type Reading = { kind: PdfCutCheck['kind']; apartment: string };

/**
 * What the PDF has right after the matched tail of the cut field.
 *
 * `after` is the folded window text from the end of the match on.
 */
function readContinuation(after: string, apartment: string): Reading {
  const plain = /^\d+$/.test(apartment);
  const lineEnd = after.match(/^[ ]*\n[ ]*/);
  if (lineEnd) {
    // The PDF broke the line right there. Whether the next line goes on with
    // the number depends on how this PDF wraps, which is not ours to guess —
    // unless it plainly starts something else.
    const next = after.slice(lineEnd[0].length);
    if (/^\d{2}-\d{3}/.test(next) || !/^[0-9A-Z]/.test(next)) return { kind: 'same', apartment };
    if (/^\d/.test(next) || /^[A-Z](?![0-9A-Z])/.test(next)) return { kind: 'unclear', apartment };
    return { kind: 'same', apartment };
  }
  // A postal code glued on ("…M2300-761"): what stands before it is the rest.
  const postal = after.match(/^(\d*?)\d{2}-\d{3}/);
  if (postal) {
    if (!postal[1]) return { kind: 'same', apartment };
    return plain ? { kind: 'longer', apartment: apartment + postal[1] } : { kind: 'unclear', apartment };
  }
  const more = after.match(/^(\d+[A-Z]?)(?![0-9A-Z])/);
  if (more) {
    return plain ? { kind: 'longer', apartment: apartment + more[1] } : { kind: 'unclear', apartment };
  }
  // One letter and the token ends: "4" + "A".
  const letter = after.match(/^([A-Z])(?![0-9A-Z])/);
  if (letter && plain) return { kind: 'longer', apartment: apartment + letter[1] };
  if (/^[0-9A-Z]/.test(after)) return { kind: 'unclear', apartment };
  return { kind: 'same', apartment };
}

/**
 * Look the cut field up in the PDF text and read what follows the cut.
 *
 * `cutField` is the field as the bank file has it, `apartment` the number read
 * off its end, `counterparty` the payer's name and address as the file has it
 * (its first word ties a name field to the right payment). Null when the
 * payment or the field is not found.
 */
export function checkCutInPdf(
  pdfLines: readonly string[],
  query: { amount: number; cutField: string; apartment: string; counterparty: string },
): PdfCutCheck | null {
  const apartment = query.apartment.trim().toUpperCase();
  const field = fold(query.cutField).replace(/\s+/g, '');
  if (!pdfLines.length || field.length < MIN_KEY || !/^\d+[A-Z]?$/.test(apartment)) return null;

  // The payer's first word, when the cut field is part of the payer's name and
  // address — a title is specific enough on its own.
  const counterparty = fold(query.counterparty);
  const inName = counterparty.replace(/\s+/g, '').includes(field);
  const nameWord = inName ? counterparty.match(/[A-Z]{3,}/)?.[0] : undefined;

  const amount = amountPattern(query.amount);
  const readings = new Map<string, Reading & { pdfText: string }>();
  let found = false;

  for (let i = 0; i < pdfLines.length; i++) {
    if (!amount.test(pdfLines[i])) continue;
    const original = pdfLines.slice(Math.max(0, i - WINDOW), i + WINDOW + 1).join('\n');
    const window = fold(original);
    if (nameWord && !window.includes(nameWord)) continue;

    for (let length = Math.min(MAX_KEY, field.length); length >= MIN_KEY; length--) {
      const key = new RegExp(field.slice(-length).split('').map(escapeRegex).join('\\s*'), 'g');
      const hits = [...window.matchAll(key)].filter((hit) => {
        if (!nameWord) return true;
        const from = Math.max(0, (hit.index ?? 0) - NAME_REACH);
        return window.slice(from, (hit.index ?? 0) + hit[0].length).includes(nameWord);
      });
      if (!hits.length) continue;
      found = true;
      for (const hit of hits) {
        const end = (hit.index ?? 0) + hit[0].length;
        const reading = readContinuation(window.slice(end), apartment);
        const token = window.slice(end).match(/^[0-9A-Z]*/)?.[0] ?? '';
        const shown = original
          .slice(Math.max(hit.index ?? 0, end - 30), end + token.length)
          .replace(/\s+/g, ' ')
          .trim();
        readings.set(`${reading.kind}:${reading.apartment}`, { ...reading, pdfText: shown });
      }
      break;
    }
  }

  if (!found) return null;
  const distinct = [...readings.values()];
  if (distinct.length !== 1 || distinct[0].kind === 'unclear') {
    return { kind: 'unclear', pdfText: distinct[0]?.pdfText ?? '' };
  }
  const [only] = distinct;
  return only.kind === 'longer'
    ? { kind: 'longer', apartment: only.apartment, pdfText: only.pdfText }
    : { kind: 'same', apartment: only.apartment, pdfText: only.pdfText };
}
