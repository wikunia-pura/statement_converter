import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import log from 'electron-log';
import { app } from 'electron';
import { getSupabase } from './supabaseClient';
import { ZadanieZalacznik } from '../shared/types';
import {
  ZADANIE_ATTACHMENT_MAX_BYTES,
  ZADANIE_STORAGE_KEY,
  ZADANIE_THUMB_MAX_BYTES,
  isWebp,
  zadanieThumbnailKey,
} from '../shared/zadania';
import { CZAT_STORAGE_KEY, czatMiniaturaKey } from '../shared/czat';
import { AppError } from '../shared/app-errors';

/** Private bucket created by supabase/zadania-termin-zalaczniki.sql. */
export const ZADANIA_BUCKET = 'zadania-zalaczniki';
/** Private bucket created by supabase/czat.sql. */
export const CZAT_BUCKET = 'czat-zalaczniki';

/**
 * Where an attachment's object is, told by the shape of its key: a chat file
 * sits in its conversation's folder, a task's file has no folder. null for
 * anything this app did not mint.
 */
function location(sciezka: string): { bucket: string; thumbKey: string | null } | null {
  if (ZADANIE_STORAGE_KEY.test(sciezka)) return { bucket: ZADANIA_BUCKET, thumbKey: zadanieThumbnailKey(sciezka) };
  if (CZAT_STORAGE_KEY.test(sciezka)) return { bucket: CZAT_BUCKET, thumbKey: czatMiniaturaKey(sciezka) };
  return null;
}

/** Why a file was refused, as a code the renderer words in the user's language. */
export type AttachmentRefusal = 'too_large' | 'not_a_file' | 'unreadable';

/** Size and kind check, shared by the picker (cheap, before any read) and the upload. */
export async function checkAttachmentFile(
  filePath: string,
): Promise<{ ok: true; size: number } | { ok: false; error: AttachmentRefusal }> {
  try {
    const stat = await fs.promises.stat(filePath);
    if (!stat.isFile()) return { ok: false, error: 'not_a_file' };
    if (stat.size > ZADANIE_ATTACHMENT_MAX_BYTES) return { ok: false, error: 'too_large' };
    return { ok: true, size: stat.size };
  } catch {
    return { ok: false, error: 'unreadable' };
  }
}

/**
 * Put a file in the bucket and describe it.
 *
 * The object key is a fresh uuid plus the file's extension, never its name: a
 * name can carry characters storage rejects (Polish letters, brackets), and two
 * people attaching "scan.pdf" must not overwrite each other. The real name rides
 * along in the description and is what the user sees and saves under.
 */
export async function uploadAttachment(filePath: string, who: string): Promise<ZadanieZalacznik> {
  const checked = await checkAttachmentFile(filePath);
  if (!checked.ok) throw new Error(checked.error);

  const buffer = await fs.promises.readFile(filePath);
  return uploadAttachmentBytes(path.basename(filePath), buffer, who);
}

/** The same upload for bytes already in memory (a file of an incoming mail). */
export async function uploadAttachmentBytes(nazwa: string, buffer: Uint8Array, who: string): Promise<ZadanieZalacznik> {
  return upload(ZADANIA_BUCKET, '', nazwa, buffer, who);
}

/** A file of a chat message, into its conversation's folder. */
export async function uploadChatFile(
  rozmowaId: number,
  nazwa: string,
  buffer: Uint8Array,
  who: string,
): Promise<ZadanieZalacznik> {
  return upload(CZAT_BUCKET, `${rozmowaId}/`, nazwa, buffer, who);
}

async function upload(
  bucket: string,
  folder: string,
  nazwa: string,
  buffer: Uint8Array,
  who: string,
): Promise<ZadanieZalacznik> {
  // Checked on the bytes actually read: the file could have grown since the stat.
  if (buffer.length > ZADANIE_ATTACHMENT_MAX_BYTES) throw new Error('too_large');

  const ext = path.extname(nazwa).toLowerCase();
  const id = randomUUID();
  const sciezka = folder + (/^\.[a-z0-9]{1,16}$/.test(ext) ? `${id}${ext}` : id);

  const { error } = await getSupabase()
    .storage.from(bucket)
    .upload(sciezka, buffer, { contentType: 'application/octet-stream', upsert: false });
  if (error) throw new Error(`uploadAttachment: ${error.message}`);

  return {
    id,
    nazwa,
    rozmiar: buffer.length,
    sciezka,
    dodanyBy: who,
    dodanyAt: new Date().toISOString(),
  };
}

export async function downloadAttachment(sciezka: string): Promise<Buffer> {
  const where = location(sciezka);
  if (!where) throw new AppError('zalacznikInvalid');
  const { data, error } = await getSupabase().storage.from(where.bucket).download(sciezka);
  if (error || !data) throw new Error(`downloadAttachment: ${error?.message ?? 'brak danych'}`);
  return Buffer.from(await data.arrayBuffer());
}

/**
 * Delete objects. Never throws: by the time this runs the row already says the
 * file is gone, and an object that could not be deleted is an orphan costing a
 * few kilobytes — not a reason to fail the user's save.
 */
export async function removeAttachments(paths: string[]): Promise<void> {
  const byBucket = new Map<string, string[]>();
  for (const sciezka of paths) {
    const where = location(sciezka);
    if (!where) continue;
    const keys = byBucket.get(where.bucket) ?? [];
    keys.push(sciezka);
    // A picture's thumbnail goes with it; one that was never made is simply not found.
    if (where.thumbKey) {
      keys.push(where.thumbKey);
      void fs.promises.rm(localThumbnailPath(where.thumbKey), { force: true }).catch(() => {});
    }
    byBucket.set(where.bucket, keys);
  }
  for (const [bucket, keys] of byBucket) {
    const { error } = await getSupabase().storage.from(bucket).remove(keys);
    if (error) log.warn(`[ZADANIA] could not remove attachments from ${bucket}: ${error.message}`);
  }
}

/*
 * Thumbnails of picture attachments. The first person to see a picture makes
 * its thumbnail (the renderer downsizes it) and it is stored in the bucket next
 * to the file, so everybody after reads a few kilobytes instead of the whole
 * original. Each machine also keeps the ones it has seen on disk: a storage key
 * never changes, so neither does its thumbnail, and the board opens without
 * asking the server again.
 */

function localThumbnailPath(thumbKey: string): string {
  return path.join(app.getPath('userData'), 'zadania-miniatury', path.basename(thumbKey));
}

async function keepLocally(thumbKey: string, bytes: Buffer): Promise<void> {
  const file = localThumbnailPath(thumbKey);
  try {
    await fs.promises.mkdir(path.dirname(file), { recursive: true });
    await fs.promises.writeFile(file, bytes);
  } catch (error: unknown) {
    log.warn(`[ZADANIA] thumbnail not cached on disk: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * A picture's thumbnail, from this machine or the bucket. null when there is
 * none yet (or the server cannot be reached): the renderer then makes one.
 */
export async function readThumbnail(sciezka: string): Promise<Buffer | null> {
  const where = location(sciezka);
  const key = where?.thumbKey;
  if (!where || !key) return null;
  try {
    const local = await fs.promises.readFile(localThumbnailPath(key));
    if (isWebp(local)) return local;
  } catch {
    // Not seen on this machine yet.
  }
  const { data, error } = await getSupabase().storage.from(where.bucket).download(key);
  if (error || !data) return null;
  const bytes = Buffer.from(await data.arrayBuffer());
  if (!isWebp(bytes)) return null;
  await keepLocally(key, bytes);
  return bytes;
}

/**
 * Keep a thumbnail the renderer made, on disk and in the bucket. Only WebP of
 * a thumbnail's size is taken. Never throws: without it the picture is merely
 * made again by the next person who looks.
 */
export async function storeThumbnail(sciezka: string, bytes: Buffer): Promise<boolean> {
  const where = location(sciezka);
  const key = where?.thumbKey;
  if (!where || !key || bytes.length === 0 || bytes.length > ZADANIE_THUMB_MAX_BYTES || !isWebp(bytes)) return false;
  await keepLocally(key, bytes);
  try {
    // The chat bucket has no update policy: a thumbnail is written once.
    const upsert = where.bucket === ZADANIA_BUCKET;
    const { error } = await getSupabase()
      .storage.from(where.bucket)
      .upload(key, bytes, { contentType: 'image/webp', upsert });
    if (error && (upsert || !/exists/i.test(error.message))) throw new Error(error.message);
    return true;
  } catch (error: unknown) {
    log.warn(`[ZADANIA] thumbnail not stored: ${error instanceof Error ? error.message : String(error)}`);
    return false;
  }
}
