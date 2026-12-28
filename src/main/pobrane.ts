import { createHash } from 'crypto';
import fs from 'fs';
import path from 'path';

/**
 * Cloud copies in the person's Downloads folder: "Otwórz" on a file this
 * computer does not have leaves it where people look for a downloaded file.
 */

/** `name.ext`, `name-1.ext`, `name-2.ext`… — the way the app names every second copy. */
function kandydat(folder: string, nazwa: string, i: number): string {
  const ext = path.extname(nazwa);
  return path.join(folder, i === 0 ? nazwa : `${path.basename(nazwa, ext)}-${i}${ext}`);
}

async function shaPliku(sciezka: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const kawalek of fs.createReadStream(sciezka)) hash.update(kawalek as Buffer);
  return hash.digest('hex');
}

/**
 * The same file downloaded before, still there and unchanged — opened again
 * instead of a second copy with every click. Null when there is none. Never throws.
 */
export async function znajdzWPobranych(folder: string, nazwa: string, sha256: string): Promise<string | null> {
  for (let i = 0; ; i++) {
    const sciezka = kandydat(folder, nazwa, i);
    try {
      if (!(await fs.promises.stat(sciezka)).isFile()) continue;
    } catch {
      return null;
    }
    // One that cannot be read (locked by another program) is not a match.
    if ((await shaPliku(sciezka).catch(() => null)) === sha256) return sciezka;
  }
}

/** Copy a finished download into the folder under the first free name; never over a file already there. */
export async function zapiszWPobranych(zrodlo: string, folder: string, nazwa: string): Promise<string> {
  await fs.promises.mkdir(folder, { recursive: true });
  for (let i = 0; ; i++) {
    const cel = kandydat(folder, nazwa, i);
    try {
      await fs.promises.copyFile(zrodlo, cel, fs.constants.COPYFILE_EXCL);
      return cel;
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
  }
}
