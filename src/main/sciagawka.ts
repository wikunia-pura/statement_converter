import fs from 'fs';
import path from 'path';
import { createHash } from 'crypto';
import log from 'electron-log';
import { app } from 'electron';
import { getSupabase } from './supabaseClient';
import { AppError } from '../shared/app-errors';
import { KONTROLE_BUCKET, SCIAGAWKA_OBIEKT } from '../shared/ksiegowania-kontrole';

/**
 * "Ściągawka" (Księgowania → the month banner): the office's one list of payers
 * to watch. Unlike the booking-check PDFs it is ONE object replaced in place, so
 * it is downloaded on every open. The copy is named after its content: a new
 * version never writes over a file the preview still has open.
 */
export async function sciagawkaCopy(): Promise<string> {
  const { data, error } = await getSupabase().storage.from(KONTROLE_BUCKET).download(SCIAGAWKA_OBIEKT);
  if (error || !data) {
    log.warn(`[KONTROLE] sciagawka: ${error?.message ?? 'no data'}`);
    throw new AppError(/not.?found/i.test(error?.message ?? '') ? 'ksSciagawkaNieMa' : 'ksSciagawkaPobieranie');
  }
  const bytes = Buffer.from(await data.arrayBuffer());
  const dir = path.join(app.getPath('temp'), 'filefunky-dokumenty');
  const file = path.join(dir, `sciagawka-${createHash('sha256').update(bytes).digest('hex').slice(0, 16)}.pdf`);
  const stat = await fs.promises.stat(file).catch(() => null);
  if (stat?.isFile() && stat.size === bytes.length) return file;
  await fs.promises.mkdir(dir, { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.promises.writeFile(tmp, bytes);
  await fs.promises.rename(tmp, file);
  return file;
}
