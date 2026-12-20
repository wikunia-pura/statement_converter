import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import log from 'electron-log';
import { app } from 'electron';
import { getSupabase } from '../supabaseClient';
import { dokumentRozszerzenie, dokumentZgodnyZTypem } from '../../shared/adres-dokumenty';
import {
  PRZEGLADY_BUCKET,
  PRZEGLAD_ZALACZNIK_MAX_BYTES,
  PRZEGLAD_ZALACZNIK_OBIEKT,
  type PrzegladZalacznikOdmowa,
} from '../../shared/przeglady';
import { AppError } from '../../shared/app-errors';

/*
 * The attachments of inspections (protocols, photos), in the private bucket
 * `przeglady-zalaczniki`. The rows describing them are DatabaseService's
 * (`przeglady_zalaczniki`). The bucket holds the only copy — like the
 * community documents — so nothing here deletes a file except on a person's
 * delete of the attachment, its inspection, its kind or its community.
 */

const CONTENT_TYPE: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
};

/** Kind and size check, for the picker (before any read) and again on upload. */
export async function checkZalacznik(
  filePath: string,
): Promise<{ ok: true; size: number } | { ok: false; error: PrzegladZalacznikOdmowa }> {
  if (!dokumentRozszerzenie(path.basename(filePath))) return { ok: false, error: 'wrong_type' };
  try {
    const stat = await fs.promises.stat(filePath);
    if (!stat.isFile()) return { ok: false, error: 'not_a_file' };
    if (stat.size === 0) return { ok: false, error: 'unreadable' };
    if (stat.size > PRZEGLAD_ZALACZNIK_MAX_BYTES) return { ok: false, error: 'too_large' };
    return { ok: true, size: stat.size };
  } catch {
    return { ok: false, error: 'unreadable' };
  }
}

/**
 * Put a file in the bucket under a fresh uuid plus its extension, never its
 * name (Storage refuses Polish letters; two "protokol.pdf" must not collide).
 * Throws `Error(<refusal code>)` for a file it does not take.
 */
export async function uploadZalacznik(filePath: string): Promise<{ obiekt: string; nazwa: string; rozmiar: number }> {
  const checked = await checkZalacznik(filePath);
  if (!checked.ok) throw new Error(checked.error);
  const nazwa = path.basename(filePath);
  const ext = dokumentRozszerzenie(nazwa)!;
  const buffer = await fs.promises.readFile(filePath);
  // Again on the bytes actually read: the file could have changed since the pick.
  if (buffer.length > PRZEGLAD_ZALACZNIK_MAX_BYTES) throw new Error('too_large');
  if (!dokumentZgodnyZTypem(ext, buffer)) throw new Error('wrong_type');

  const obiekt = `${randomUUID()}${ext}`;
  const { error } = await getSupabase()
    .storage.from(PRZEGLADY_BUCKET)
    .upload(obiekt, buffer, { contentType: CONTENT_TYPE[ext], upsert: false });
  if (error) throw new Error(`uploadZalacznik: ${error.message}`);
  return { obiekt, nazwa, rozmiar: buffer.length };
}

export async function downloadZalacznik(obiekt: string): Promise<Buffer> {
  if (!PRZEGLAD_ZALACZNIK_OBIEKT.test(obiekt)) throw new AppError('zalacznikInvalid');
  const { data, error } = await getSupabase().storage.from(PRZEGLADY_BUCKET).download(obiekt);
  if (error || !data) {
    log.warn(`[PRZEGLADY] attachment download failed: ${error?.message ?? 'no data'}`);
    throw new AppError('przegladZalacznikPobieranie');
  }
  return Buffer.from(await data.arrayBuffer());
}

/**
 * A copy on this computer to show, in the system's temp folder under the
 * object's key. A key never changes its bytes, so a copy already there is
 * shown again without asking the server.
 */
export async function localZalacznikCopy(obiekt: string): Promise<string> {
  if (!PRZEGLAD_ZALACZNIK_OBIEKT.test(obiekt)) throw new AppError('zalacznikInvalid');
  const dir = path.join(app.getPath('temp'), 'filefunky-przeglady');
  const file = path.join(dir, obiekt);
  const stat = await fs.promises.stat(file).catch(() => null);
  if (stat?.isFile() && stat.size > 0) return file;
  const bytes = await downloadZalacznik(obiekt);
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
export async function removeZalaczniki(obiekty: string[]): Promise<void> {
  const keys = obiekty.filter((o) => PRZEGLAD_ZALACZNIK_OBIEKT.test(o));
  if (keys.length === 0) return;
  try {
    for (let i = 0; i < keys.length; i += 500) {
      const { error } = await getSupabase().storage.from(PRZEGLADY_BUCKET).remove(keys.slice(i, i + 500));
      if (error) throw new Error(error.message);
    }
  } catch (error: unknown) {
    log.warn(
      `[PRZEGLADY] could not remove ${keys.length} attachment file(s): ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}
