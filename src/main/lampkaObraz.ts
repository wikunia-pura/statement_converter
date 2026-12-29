/**
 * The red dot itself, drawn into pixels: Windows and the tray take an image, and
 * the packaged app has no folder of them (see trayIcon.ts). Bitmaps are as
 * Electron's `createFromBitmap` wants them: BGRA, premultiplied, row by row.
 */

/** --danger of the light theme, the colour of the app's own unread counters. */
const CZERWONY = [0xc6, 0x2f, 0x37] as const;
const BIALY = [0xff, 0xff, 0xff] as const;

/** Paints a filled circle over the bitmap, with a soft edge one pixel wide. */
function kolo(
  bitmapa: Buffer,
  bok: number,
  { x, y, r }: { x: number; y: number; r: number },
  [czerwien, zielen, blekit]: readonly [number, number, number],
): void {
  for (let wiersz = 0; wiersz < bok; wiersz++) {
    for (let kolumna = 0; kolumna < bok; kolumna++) {
      const odleglosc = Math.hypot(kolumna + 0.5 - x, wiersz + 0.5 - y);
      const krycie = Math.min(1, Math.max(0, r - odleglosc + 0.5));
      if (krycie === 0) continue;
      const i = (wiersz * bok + kolumna) * 4;
      [blekit, zielen, czerwien, 0xff].forEach((kolor, k) => {
        bitmapa[i + k] = Math.round(kolor * krycie + bitmapa[i + k] * (1 - krycie));
      });
    }
  }
}

/** The dot alone, filling a square: what Windows lays over the taskbar button. */
export function obrazKropki(bok: number): Buffer {
  const bitmapa = Buffer.alloc(bok * bok * 4);
  const srodek = { x: bok / 2, y: bok / 2 };
  kolo(bitmapa, bok, { ...srodek, r: bok / 2 - 1 }, BIALY);
  kolo(bitmapa, bok, { ...srodek, r: bok / 2 - 1 - bok / 12 }, CZERWONY);
  return bitmapa;
}

/** A square icon with the dot in its bottom-right corner; the original is left as it was. */
export function obrazZKropka(ikona: Buffer, bok: number): Buffer {
  const bitmapa = Buffer.from(ikona);
  const r = bok * 0.28;
  const srodek = { x: bok - r, y: bok - r };
  kolo(bitmapa, bok, { ...srodek, r }, BIALY);
  kolo(bitmapa, bok, { ...srodek, r: r - bok / 16 }, CZERWONY);
  return bitmapa;
}
