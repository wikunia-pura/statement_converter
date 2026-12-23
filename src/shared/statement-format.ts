/**
 * Is this file the statement format its bank's converter reads?
 *
 * The converter is chosen by the bank of the community, never by the file, and
 * the parsers are lenient: an ELIXIR report fed to the MT940 converter, an
 * MT942 fed to PKO SA's EXP converter or a .docx parsed to zero transactions
 * without a word, and came out as a "converted", bookable statement. So the
 * file is judged first — when it is dropped into the Converter, and again when
 * it is converted — and refused when it is plainly not that bank's format.
 *
 * Only plain evidence refuses: a format another converter reads, or none of the
 * markers every statement of that format carries. The text judged is what the
 * converter itself would read (the PKO BP zip of daily reports unpacked).
 */

import { AppError } from './app-errors';
import { looksLikeElixir, sniffTextFormat } from './statement-scan';

const MT940 = ['pko_mt940', 'ing', 'alior', 'pocztowy'];
const CAMT = ['bnp_xml', 'bos_xml'];

/** The name of the format a converter reads, as the bank calls it. */
export function statementFormatName(converterId: string): string {
  if (MT940.includes(converterId)) return 'MT940';
  if (CAMT.includes(converterId)) return 'XML camt';
  if (converterId === 'santander_xml') return 'XML Santander';
  if (converterId === 'pko_sa') return 'EXP (PKO SA)';
  if (converterId === 'pko_biznes') return 'ELIXIR';
  return converterId;
}

/** The markers every statement of the format carries. */
function carriesOwnMarkers(text: string, converterId: string): boolean | null {
  if (MT940.includes(converterId)) return /:20:/.test(text) || /:61:/.test(text);
  if (converterId === 'pko_sa') return /#(DATA|SALDO|OPERACJA)#/.test(text);
  if (CAMT.includes(converterId) || converterId === 'santander_xml') return /<\?xml|<Document[\s>]|<statement[\s>]/i.test(text);
  return null; // a converter this module does not know: not judged
}

/** How much of the text is looked at: the head is where every format announces itself. */
const HEAD = 64 * 1024;

/**
 * Why `text` is not a statement `converterId` reads, as the error to show; null
 * when it is (or cannot be judged). A Buffer is a zip the converter unpacks
 * itself (PKO Biznes ELIXIR) — judged by its conversion, not here.
 */
export function statementFormatProblem(text: string | Buffer, converterId: string): AppError | null {
  if (typeof text !== 'string') return null;
  const head = text.slice(0, HEAD);
  if (head.trim() === '') return new AppError('fileEmpty');

  const expected = statementFormatName(converterId);
  if (converterId !== 'pko_biznes' && looksLikeElixir(head)) {
    return new AppError('statementWrongFormat', { expected, found: 'ELIXIR' });
  }
  const family = sniffTextFormat(head);
  if (family && !family.includes(converterId)) {
    return new AppError('statementWrongFormat', { expected, found: statementFormatName(family[0]) });
  }
  // The whole text here: a zip of daily reports may hold another file first.
  if (carriesOwnMarkers(text, converterId) === false) {
    return new AppError('statementUnknownFormat', { expected });
  }
  return null;
}
