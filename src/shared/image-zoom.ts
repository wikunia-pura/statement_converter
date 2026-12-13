/**
 * The arithmetic of the in-app image viewer: how far a picture is zoomed and
 * moved inside its frame. Pure, so the renderer stays a thin shell around it.
 *
 * The picture is drawn centred in the frame and then moved by `x`/`y` (pixels,
 * from the frame's centre to the picture's centre) and scaled by `scale`
 * (1 = one image pixel per CSS pixel).
 */
export interface ZoomView {
  scale: number;
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

/** The deepest zoom, in image pixels per CSS pixel. */
export const MAX_ZOOM = 8;

/**
 * The scale at which the whole picture fits the frame. Never above 1: a small
 * picture is shown at its own size, not blown up into a blur.
 */
export function fitScale(image: Size, frame: Size): number {
  if (image.width <= 0 || image.height <= 0 || frame.width <= 0 || frame.height <= 0) return 1;
  return Math.min(1, frame.width / image.width, frame.height / image.height);
}

/** The zoom limits for a picture in a frame: from "fits" down to nothing smaller, up to MAX_ZOOM. */
export function zoomLimits(image: Size, frame: Size): { min: number; max: number } {
  const min = fitScale(image, frame);
  return { min, max: Math.max(min, MAX_ZOOM) };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Keep the picture over the frame: along an axis where it is larger than the
 * frame it may move until its edge meets the frame's edge, never further; along
 * an axis where it is smaller it stays centred.
 */
export function clampPan(view: ZoomView, image: Size, frame: Size): ZoomView {
  const maxX = Math.max(0, (image.width * view.scale - frame.width) / 2);
  const maxY = Math.max(0, (image.height * view.scale - frame.height) / 2);
  return {
    scale: view.scale,
    x: maxX === 0 ? 0 : clamp(view.x, -maxX, maxX),
    y: maxY === 0 ? 0 : clamp(view.y, -maxY, maxY),
  };
}

/** The picture fitted and centred. */
export function fitView(image: Size, frame: Size): ZoomView {
  return { scale: fitScale(image, frame), x: 0, y: 0 };
}

/**
 * Zoom by `factor` keeping the image point under `at` (pixels from the frame's
 * centre) where it is — the point under the mouse wheel stays under the mouse.
 * The scale is held within the limits, and the result is panned back over the frame.
 */
export function zoomAt(
  view: ZoomView,
  factor: number,
  at: { x: number; y: number },
  image: Size,
  frame: Size,
): ZoomView {
  const { min, max } = zoomLimits(image, frame);
  const scale = clamp(view.scale * factor, min, max);
  const ratio = scale / view.scale;
  return clampPan(
    { scale, x: at.x - (at.x - view.x) * ratio, y: at.y - (at.y - view.y) * ratio },
    image,
    frame,
  );
}

/** Move the picture by a drag of (dx, dy) pixels, kept over the frame. */
export function panBy(view: ZoomView, dx: number, dy: number, image: Size, frame: Size): ZoomView {
  return clampPan({ scale: view.scale, x: view.x + dx, y: view.y + dy }, image, frame);
}
