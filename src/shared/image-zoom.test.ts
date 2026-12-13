import { describe, expect, it } from 'vitest';
import { clampPan, fitScale, fitView, MAX_ZOOM, panBy, zoomAt, zoomLimits } from './image-zoom';
import { imageMimeType, isImageAttachment, isWebp, zadanieThumbnailKey } from './zadania';

const frame = { width: 800, height: 600 };

describe('fitScale', () => {
  it('shrinks a large picture to fit the tighter side', () => {
    expect(fitScale({ width: 1600, height: 900 }, frame)).toBe(0.5);
    expect(fitScale({ width: 1000, height: 1200 }, frame)).toBe(0.5);
  });

  it('never blows up a small picture', () => {
    expect(fitScale({ width: 200, height: 100 }, frame)).toBe(1);
  });

  it('is 1 for an unknown size', () => {
    expect(fitScale({ width: 0, height: 0 }, frame)).toBe(1);
    expect(fitScale({ width: 100, height: 100 }, { width: 0, height: 0 })).toBe(1);
  });
});

describe('zoomLimits', () => {
  it('runs from fitting to MAX_ZOOM', () => {
    expect(zoomLimits({ width: 1600, height: 1200 }, frame)).toEqual({ min: 0.5, max: MAX_ZOOM });
  });
});

describe('clampPan', () => {
  it('keeps a picture smaller than the frame centred', () => {
    expect(clampPan({ scale: 1, x: 50, y: -40 }, { width: 400, height: 300 }, frame)).toEqual({
      scale: 1,
      x: 0,
      y: 0,
    });
  });

  it('lets a larger picture move only until its edge meets the frame', () => {
    // 2000x600 at 1: 600px of overhang left and right, none up or down.
    expect(clampPan({ scale: 1, x: 900, y: 30 }, { width: 2000, height: 600 }, frame)).toEqual({
      scale: 1,
      x: 600,
      y: 0,
    });
  });
});

describe('zoomAt', () => {
  const image = { width: 1600, height: 1200 };

  it('keeps the point under the cursor in place', () => {
    const start = fitView(image, frame); // scale 0.5
    const at = { x: 200, y: 100 };
    const next = zoomAt(start, 2, at, image, frame);
    expect(next.scale).toBe(1);
    // The image point under `at` before: (at - x) / scale = (400, 200); after it maps back to `at`.
    expect(next.x + 400 * next.scale).toBeCloseTo(at.x);
    expect(next.y + 200 * next.scale).toBeCloseTo(at.y);
  });

  it('stops at the limits', () => {
    const start = fitView(image, frame);
    expect(zoomAt(start, 0.1, { x: 0, y: 0 }, image, frame).scale).toBe(0.5);
    expect(zoomAt({ scale: 7, x: 0, y: 0 }, 4, { x: 0, y: 0 }, image, frame).scale).toBe(MAX_ZOOM);
  });

  it('recentres when zooming back out to fit', () => {
    const zoomed = { scale: 2, x: 300, y: -200 };
    expect(zoomAt(zoomed, 0.01, { x: 100, y: 100 }, image, frame)).toEqual({ scale: 0.5, x: 0, y: 0 });
  });
});

describe('panBy', () => {
  it('moves a zoomed picture and stops at its edge', () => {
    const image = { width: 1600, height: 1200 };
    const view = { scale: 1, x: 0, y: 0 };
    expect(panBy(view, 100, -50, image, frame)).toEqual({ scale: 1, x: 100, y: -50 });
    expect(panBy(view, 5000, 5000, image, frame)).toEqual({ scale: 1, x: 400, y: 300 });
  });
});

describe('image attachments', () => {
  it('knows the formats shown in place, by extension, any case', () => {
    expect(imageMimeType('scan.JPG')).toBe('image/jpeg');
    expect(imageMimeType('a.b.png')).toBe('image/png');
    expect(imageMimeType('x.webp')).toBe('image/webp');
    expect(imageMimeType('photo.heic')).toBeNull();
    expect(imageMimeType('logo.svg')).toBeNull();
    expect(imageMimeType('doc.pdf')).toBeNull();
    expect(imageMimeType('noext')).toBeNull();
    expect(imageMimeType('')).toBeNull();
  });

  it('needs both the name and the storage key to say image', () => {
    const key = '0b6b1c3e-2f4a-4c1d-9a7e-1234567890ab';
    expect(isImageAttachment({ nazwa: 'Zdjęcie.jpg', sciezka: `${key}.jpg` })).toBe(true);
    expect(isImageAttachment({ nazwa: 'Zdjęcie.jpg', sciezka: key })).toBe(false);
    expect(isImageAttachment({ nazwa: 'raport.pdf', sciezka: `${key}.pdf` })).toBe(false);
  });
});

describe('thumbnails', () => {
  const key = '0b6b1c3e-2f4a-4c1d-9a7e-1234567890ab';

  it('has a key only for a picture with a valid storage key', () => {
    expect(zadanieThumbnailKey(`${key}.jpg`)).toBe(`miniatury/${key}.webp`);
    expect(zadanieThumbnailKey(`${key}.pdf`)).toBeNull();
    expect(zadanieThumbnailKey(key)).toBeNull();
    expect(zadanieThumbnailKey(`../${key}.jpg`)).toBeNull();
    expect(zadanieThumbnailKey(`miniatury/${key}.webp`)).toBeNull();
  });

  it('recognises WebP bytes', () => {
    const webp = new Uint8Array([82, 73, 70, 70, 1, 2, 3, 4, 87, 69, 66, 80, 0]);
    expect(isWebp(webp)).toBe(true);
    expect(isWebp(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe(false);
    expect(isWebp(new Uint8Array([82, 73, 70, 70]))).toBe(false);
  });
});
