/**
 * Reading a camt file whole, whichever way the bank wrote it.
 *
 * BNP Paribas has two exports with one name and one extension:
 * - the monthly statement: one <Document> with one <Stmt> ("09/2026/M");
 * - the export of a date range: one complete <Document> per day with
 *   operations, newest first, glued one after another in a single file
 *   ("142/2026/BPL", "141/2026/BPL"…). That is not one XML document, and
 *   xml2js returns the first root and silently ignores the rest — in December
 *   2026 a range of two weeks was converted as its last day alone.
 *
 * So the text is cut into its documents first, each is parsed on its own, and
 * the entries read are counted against the <Ntry> in the text: a file that
 * cannot be read whole is refused, never converted in part.
 */

import { parseStringPromise, processors } from 'xml2js';
import { AppError } from '../../shared/app-errors';
import { textAt } from './camt';

/** The file's documents as text, in file order. What follows the last one counts too when it holds any element (a comment is none). */
export function splitCamtDocuments(xml: string): string[] {
  const pieces: string[] = [];
  let start = 0;
  for (const end of xml.matchAll(/<\/(?:[\w.-]+:)?Document\s*>/g)) {
    const next = end.index! + end[0].length;
    pieces.push(xml.slice(start, next));
    start = next;
  }
  const rest = xml.slice(start);
  const leftover = rest.replace(/<!--[\s\S]*?-->|<\?[\s\S]*?\?>/g, '');
  if (pieces.length === 0 || leftover.includes('<')) pieces.push(rest);
  return pieces.map((piece) => piece.slice(Math.max(piece.indexOf('<'), 0)).trim());
}

/**
 * Every <Document> of the file, parsed (tags lowercased, prefixes stripped).
 * With several, one that cannot be read refuses the file.
 */
export async function parseCamtDocuments(xml: string): Promise<any[]> {
  const pieces = splitCamtDocuments(xml);
  const documents: any[] = [];
  for (const piece of pieces) {
    try {
      const result = await parseStringPromise(piece, {
        explicitArray: false,
        trim: true,
        normalizeTags: true,
        tagNameProcessors: [processors.stripPrefix],
        attrkey: '$',
      });
      if (!result?.document) throw new Error('Missing <Document> root element');
      documents.push(result.document);
    } catch (error) {
      if (pieces.length === 1) throw error;
      throw new AppError('statementIncomplete');
    }
  }
  return documents;
}

/**
 * Statements oldest first. A file written newest first is turned round before
 * the (stable) sort, so several statements of one day keep their order too.
 * When any of them has no start, the file's own order is kept.
 */
export function chronological(stmts: any[]): any[] {
  const startOf = (stmt: any) => textAt(stmt, 'frtodt', 'frdttm');
  if (stmts.length < 2 || stmts.some((s) => !startOf(s))) return stmts;
  const ordered = startOf(stmts[0]) > startOf(stmts[stmts.length - 1]) ? [...stmts].reverse() : [...stmts];
  return ordered.sort((a, b) => (startOf(a) < startOf(b) ? -1 : startOf(a) > startOf(b) ? 1 : 0));
}

/** Refuse a file of which not every <Ntry> was read (`read` = transactions and dropped lines together). */
export function assertEveryEntryRead(xml: string, read: number): void {
  const written = xml.replace(/<!--[\s\S]*?-->/g, '').match(/<(?:[\w.-]+:)?Ntry[\s/>]/g)?.length ?? 0;
  if (written !== read) throw new AppError('statementIncomplete');
}
