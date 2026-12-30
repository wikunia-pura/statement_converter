/** Cuts a PDF down to its first pages before it is sent to the AI: each page of a scan costs tokens. */
import { PDFDocument } from 'pdf-lib';
import logger from '../../shared/logger';

/** The first `maxStron` pages as a PDF of their own; null when the file cannot be read (damaged, encrypted). */
export async function pierwszeStrony(dane: Uint8Array, maxStron: number): Promise<Buffer | null> {
  try {
    const zrodlo = await PDFDocument.load(dane, { updateMetadata: false });
    const stron = zrodlo.getPageCount();
    if (stron === 0) return null;
    if (stron <= maxStron) return Buffer.from(dane);
    const wynik = await PDFDocument.create();
    const strony = await wynik.copyPages(zrodlo, Array.from({ length: maxStron }, (_, i) => i));
    strony.forEach((s) => wynik.addPage(s));
    return Buffer.from(await wynik.save());
  } catch (error) {
    logger.info(`[POCZTA] the PDF was not read: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}
