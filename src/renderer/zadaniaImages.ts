/**
 * Pictures attached to tasks, as the renderer shows them: a small thumbnail on
 * the card and the full picture in the viewer.
 *
 * Thumbnails are stored (in the bucket, and on this machine's disk): the first
 * person to see a picture downloads the original once, downsizes it here and
 * hands the result back to be kept; everybody after reads a few kilobytes.
 * Originals come down only for that, and when the viewer opens one.
 *
 * A storage key is a fresh uuid per upload and never changes, so what is cached
 * here never goes stale and lives for the whole session:
 * - thumbnails — a few kilobytes each, kept for every picture seen;
 * - full pictures — a handful at a time (the last ones looked at), the oldest
 *   one's blob URL revoked when a newer one pushes it out, never one on screen.
 */
import { ZADANIE_THUMB_MAX_BYTES, imageMimeType } from '../shared/zadania';

/** The thumbnail's shorter side, in pixels: a 96 px tile on a 2× display, with room to spare. */
const THUMB_EDGE = 240;
/**
 * …and its longer side at most: a long scan or a panorama stays a few dozen
 * kilobytes (the tile crops to a square anyway), so it is always small enough to keep.
 */
const THUMB_LONG_EDGE = 720;
/** Originals fetched at once for thumbnails: a board must not ask for thirty files together. */
const MAX_PARALLEL = 3;
/** Full pictures kept: the one on screen, its neighbours, and what was just looked at. */
const FULL_KEEP = 6;

// --- Downloads of originals: a small queue the viewer can jump --------------

/** Slots in use. A finished download hands its slot straight to the next in line. */
let active = 0;
const waiting: (() => void)[] = [];

function releaseSlot(): void {
  const next = waiting.shift();
  if (next) next();
  else active--;
}

interface Pending {
  promise: Promise<Blob | null>;
  /** Start now, outside the queue — the viewer wants this one. */
  promote: () => void;
}

/** Originals on their way, so a second ask for one joins the first instead of downloading it again. */
const inflight = new Map<string, Pending>();

/**
 * The picture's bytes as a typed blob, or null when it cannot come down.
 * `urgent` (the viewer) skips the queue, and promotes a queued download of the
 * same picture, so a click is never stuck behind a board's worth of thumbnails.
 */
function fetchBlob(sciezka: string, urgent: boolean): Promise<Blob | null> {
  const existing = inflight.get(sciezka);
  if (existing) {
    if (urgent) existing.promote();
    return existing.promise;
  }
  const type = imageMimeType(sciezka);
  if (!type) return Promise.resolve(null);

  let begin!: (withSlot: boolean) => void;
  const started = new Promise<boolean>((resolve) => {
    begin = resolve;
  });
  let queued: (() => void) | null = null;
  if (urgent) begin(false);
  else if (active < MAX_PARALLEL) {
    active++;
    begin(true);
  } else {
    queued = () => begin(true);
    waiting.push(queued);
  }

  const promise = started.then(async (withSlot) => {
    try {
      const result = await window.electronAPI.zadaniaAttachmentImage(sciezka);
      return result.ok ? new Blob([result.bytes as BlobPart], { type }) : null;
    } catch {
      return null;
    } finally {
      if (withSlot) releaseSlot();
    }
  });
  const entry: Pending = {
    promise,
    promote: () => {
      if (!queued) return;
      const at = waiting.indexOf(queued);
      queued = null;
      if (at >= 0) {
        waiting.splice(at, 1);
        begin(false);
      }
    },
  };
  inflight.set(sciezka, entry);
  void promise.then(() => {
    if (inflight.get(sciezka) === entry) inflight.delete(sciezka);
  });
  return promise;
}

// --- Full pictures: a small LRU of blob URLs -------------------------------

const full = new Map<string, Promise<string | null>>();
const pinned = new Map<string, number>();

function touch(sciezka: string, entry: Promise<string | null>): void {
  full.delete(sciezka);
  full.set(sciezka, entry);
  // Map keeps insertion order: the first keys are the ones looked at longest ago.
  for (const [key, old] of full) {
    if (full.size <= FULL_KEEP) break;
    if (pinned.has(key)) continue;
    full.delete(key);
    void old.then((url) => url && URL.revokeObjectURL(url));
  }
}

function rememberFull(sciezka: string, blob: Blob): void {
  if (full.has(sciezka)) return;
  touch(sciezka, Promise.resolve(URL.createObjectURL(blob)));
}

/**
 * The full picture's URL, or null when it cannot be had. Failures are not
 * kept, so a later look retries. `urgent` for the picture on screen;
 * neighbours warmed up in the background wait their turn.
 */
export function loadFullImage(sciezka: string, urgent = true): Promise<string | null> {
  const cached = full.get(sciezka);
  if (cached) {
    touch(sciezka, cached);
    return cached;
  }
  const entry = fetchBlob(sciezka, urgent).then((blob) => (blob ? URL.createObjectURL(blob) : null));
  touch(sciezka, entry);
  void entry.then((url) => {
    if (url === null && full.get(sciezka) === entry) full.delete(sciezka);
  });
  return entry;
}

/** Keep a picture's URL alive while it is on screen. Returns the release. */
export function pinFullImage(sciezka: string): () => void {
  pinned.set(sciezka, (pinned.get(sciezka) ?? 0) + 1);
  return () => {
    const left = (pinned.get(sciezka) ?? 1) - 1;
    if (left > 0) pinned.set(sciezka, left);
    else pinned.delete(sciezka);
  };
}

// --- Thumbnails ------------------------------------------------------------

const thumbs = new Map<string, Promise<string | null>>();

/**
 * A downscaled WebP copy (WebP keeps a PNG's transparency, JPEG would turn it
 * black). A picture already small is re-encoded at its own size, so what is
 * stored is always a WebP.
 */
async function makeThumbnail(blob: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(blob);
  try {
    const ratio = Math.min(
      1,
      THUMB_EDGE / Math.min(bitmap.width, bitmap.height),
      THUMB_LONG_EDGE / Math.max(bitmap.width, bitmap.height),
    );
    const width = Math.max(1, Math.round(bitmap.width * ratio));
    const height = Math.max(1, Math.round(bitmap.height * ratio));
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no 2d context');
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, width, height);
    return await canvas.convertToBlob({ type: 'image/webp', quality: 0.82 });
  } finally {
    bitmap.close();
  }
}

/** Hand a thumbnail made here over to be kept. Best effort: without it the next viewer makes it again. */
async function keepThumbnail(sciezka: string, thumb: Blob): Promise<void> {
  if (thumb.type !== 'image/webp' || thumb.size > ZADANIE_THUMB_MAX_BYTES) return;
  try {
    await window.electronAPI.zadaniaStoreAttachmentThumb(sciezka, new Uint8Array(await thumb.arrayBuffer()));
  } catch {
    // Kept next time.
  }
}

/**
 * The thumbnail's URL, or null when the picture cannot be fetched or decoded.
 * A stored thumbnail first; failing that, the original is fetched (in the
 * queue), downsized and kept — and also seeds the full-picture cache, so the
 * click that usually follows opens the viewer without a second download.
 */
export function loadThumbnail(sciezka: string): Promise<string | null> {
  const cached = thumbs.get(sciezka);
  if (cached) return cached;
  const entry = (async () => {
    try {
      const stored = await window.electronAPI.zadaniaAttachmentThumb(sciezka);
      if (stored.ok) return URL.createObjectURL(new Blob([stored.bytes as BlobPart], { type: 'image/webp' }));
    } catch {
      // Made here instead.
    }
    const blob = await fetchBlob(sciezka, false);
    if (!blob) return null;
    try {
      const small = await makeThumbnail(blob);
      rememberFull(sciezka, blob);
      void keepThumbnail(sciezka, small);
      return URL.createObjectURL(small);
    } catch {
      // Not decodable after all (a renamed file, a broken upload): a plain file it stays.
      return null;
    }
  })();
  thumbs.set(sciezka, entry);
  void entry.then((url) => {
    if (url === null && thumbs.get(sciezka) === entry) thumbs.delete(sciezka);
  });
  return entry;
}
