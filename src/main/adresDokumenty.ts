import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import log from 'electron-log';
import { app } from 'electron';
import { getSupabase } from './supabaseClient';
import {
  ADRES_DOKUMENTY_BUCKET,
  ADRES_DOKUMENT_MAX_BYTES,
  ADRES_DOKUMENT_OBIEKT,
  dokumentRozszerzenie,
  dokumentZgodnyZTypem,
  type AdresDokumentOdmowa,
} from '../shared/adres-dokumenty';
import { AppError } from '../shared/app-errors';

/*
 * The files of a community's documents (Adresy → Zarząd → uchwały), in the
 * private bucket `adresy-dokumenty`. The rows describing them are
 * DatabaseService's (`adresy_dokumenty`). The bucket holds the only copy of a
 * scan — like the Zadania attachments, unlike `archiwum` — so nothing here
 * ever deletes a file except on a person's delete of its document or of its
 * community.
 */

const CONTENT_TYPE: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
};

/** Kind and size check, for the picker (before any read) and again on upload. */
export async function checkDokumentFile(
  filePath: string,
): Promise<{ ok: true; size: number } | { ok: false; error: AdresDokumentOdmowa }> {
  if (!dokumentRozszerzenie(path.basename(filePath))) return { ok: false, error: 'wrong_type' };
  try {
    const stat = await fs.promises.stat(filePath);
    if (!stat.isFile()) return { ok: false, error: 'not_a_file' };
    if (stat.size === 0) return { ok: false, error: 'unreadable' };
    if (stat.size > ADRES_DOKUMENT_MAX_BYTES) return { ok: false, error: 'too_large' };
    return { ok: true, size: stat.size };
  } catch {
    return { ok: false, error: 'unreadable' };
  }
}

/**
 * Put a file in the bucket. The object key is a fresh uuid plus the file's
 * extension, never its name: a name carries characters Storage refuses (Polish
 * letters), and two scans called "uchwała.pdf" must not overwrite each other.
 * Throws `Error(<refusal code>)` for a file it does not take.
 */
export async function uploadDokument(filePath: string): Promise<{ obiekt: string; nazwa: string; rozmiar: number }> {
  const checked = await checkDokumentFile(filePath);
  if (!checked.ok) throw new Error(checked.error);
  const nazwa = path.basename(filePath);
  const ext = dokumentRozszerzenie(nazwa)!;
  const buffer = await fs.promises.readFile(filePath);
  // Again on the bytes actually read: the file could have changed since the pick.
  if (buffer.length > ADRES_DOKUMENT_MAX_BYTES) throw new Error('too_large');
  if (!dokumentZgodnyZTypem(ext, buffer)) throw new Error('wrong_type');

  const obiekt = `${randomUUID()}${ext}`;
  const { error } = await getSupabase()
    .storage.from(ADRES_DOKUMENTY_BUCKET)
    .upload(obiekt, buffer, { contentType: CONTENT_TYPE[ext], upsert: false });
  if (error) throw new Error(`uploadDokument: ${error.message}`);
  return { obiekt, nazwa, rozmiar: buffer.length };
}

export async function downloadDokument(obiekt: string, bucket: string = ADRES_DOKUMENTY_BUCKET): Promise<Buffer> {
  if (!ADRES_DOKUMENT_OBIEKT.test(obiekt)) throw new AppError('zalacznikInvalid');
  const { data, error } = await getSupabase().storage.from(bucket).download(obiekt);
  if (error || !data) {
    log.warn(`[DOKUMENTY] download from ${bucket} failed: ${error?.message ?? 'no data'}`);
    throw new AppError('adresDokumentPobieranie');
  }
  return Buffer.from(await data.arrayBuffer());
}

/**
 * A copy on this computer to show: in the system's temp folder, under the
 * object's key. A key never changes its bytes, so a copy already there is
 * shown again without asking the server. Another bucket keyed the same way
 * (the booking audit's PDFs) uses it too.
 */
export async function localDokumentCopy(obiekt: string, bucket: string = ADRES_DOKUMENTY_BUCKET): Promise<string> {
  if (!ADRES_DOKUMENT_OBIEKT.test(obiekt)) throw new AppError('zalacznikInvalid');
  const dir = path.join(app.getPath('temp'), 'filefunky-dokumenty');
  const file = path.join(dir, obiekt);
  const stat = await fs.promises.stat(file).catch(() => null);
  if (stat?.isFile() && stat.size > 0) return file;
  const bytes = await downloadDokument(obiekt, bucket);
  await fs.promises.mkdir(dir, { recursive: true });
  // Through a temp name: a half-written copy must never be taken for a whole one.
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.promises.writeFile(tmp, bytes);
  await fs.promises.rename(tmp, file);
  return file;
}

/**
 * Delete objects. Never throws: by now the rows are gone, and a file left
 * behind costs a little space, not a failed delete for the person.
 */
export async function removeDokumenty(obiekty: string[]): Promise<void> {
  const keys = obiekty.filter((o) => ADRES_DOKUMENT_OBIEKT.test(o));
  if (keys.length === 0) return;
  try {
    const { error } = await getSupabase().storage.from(ADRES_DOKUMENTY_BUCKET).remove(keys);
    if (error) throw new Error(error.message);
  } catch (error: unknown) {
    log.warn(
      `[ADRESY] could not remove ${keys.length} document file(s): ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}
