import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ZadanieZalacznik } from '../../shared/types';
import { formatBytes } from '../../shared/zadania';
import { clampPan, fitScale, fitView, panBy, zoomAt, type Size, type ZoomView } from '../../shared/image-zoom';
import { loadFullImage, loadThumbnail, pinFullImage } from '../zadaniaImages';
import type { translations } from '../translations';
import Icon from './Icon';
import ModalDismiss from './Modal';

type T = (typeof translations)['pl'];

/** One step of the zoom buttons and keys. */
const ZOOM_STEP = 1.25;

/** The view on screen: fitted to the frame, or the zoomed view kept over it (also after the window shrank). */
function viewOf(zoom: { fitted: boolean; view: ZoomView }, image: Size, frame: Size): ZoomView {
  return zoom.fitted ? fitView(image, frame) : clampPan(zoom.view, image, frame);
}

/** An app error or question (Notifications) is shown — it answers the keyboard, not the viewer. */
function isNoticeOpen(): boolean {
  return document.querySelector('.modal-overlay--notice') !== null;
}

/** True once the element has come near the visible part of the window — and stays true. */
function useSeen(ref: React.RefObject<Element | null>): boolean {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (seen || !element) return;
    if (typeof IntersectionObserver === 'undefined') {
      setSeen(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setSeen(true);
          observer.disconnect();
        }
      },
      { rootMargin: '200px' },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, seen]);
  return seen;
}

interface ThumbProps {
  zalacznik: ZadanieZalacznik;
  t: T;
  /** `sm` on a board card, `md` in a task's form and preview. */
  size: 'sm' | 'md';
  onOpen: () => void;
  /** Drawn over the picture — the "+3" of a card with more pictures than it shows. */
  overlay?: string;
  /** The hint, when it is not "Preview: name (size)". */
  tip?: string;
}

/**
 * A picture attachment as a small square tile. The picture is fetched only once
 * the tile comes into view; until then, and when it cannot be had (offline, a
 * file that is not really an image), the tile shows a picture icon — the click
 * still opens the viewer, which says what went wrong and offers the download.
 */
export const AttachmentThumb: React.FC<ThumbProps> = ({ zalacznik, t, size, onOpen, overlay, tip }) => {
  const ref = useRef<HTMLButtonElement>(null);
  const seen = useSeen(ref);
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!seen) return;
    let alive = true;
    // A tile reused for another picture must not show the previous one meanwhile.
    setUrl(null);
    setFailed(false);
    void loadThumbnail(zalacznik.sciezka).then((loaded) => {
      if (!alive) return;
      setUrl(loaded);
      setFailed(loaded === null);
    });
    return () => {
      alive = false;
    };
  }, [seen, zalacznik.sciezka]);

  const label = tip ?? `${t.zadImgOpen.replace('{name}', zalacznik.nazwa)} (${formatBytes(zalacznik.rozmiar)})`;
  return (
    <button
      ref={ref}
      type="button"
      className={`zad-thumb zad-thumb--${size}${url ? '' : failed ? ' is-failed' : ' is-loading'}`}
      data-tip={label}
      aria-label={label}
      // A card is draggable; neither the tile nor its picture may start a drag.
      draggable={false}
      onClick={onOpen}
    >
      {url && !failed ? (
        <img src={url} alt="" draggable={false} decoding="async" onError={() => setFailed(true)} />
      ) : (
        <Icon name="image" size={size === 'sm' ? 16 : 22} />
      )}
      {overlay && <span className="zad-thumb__more">{overlay}</span>}
    </button>
  );
};

/**
 * The pictures of a task as a row of tiles, `limit` at most: the last tile then
 * carries "+N" and opens the viewer on that picture, from where the arrows reach the rest.
 */
export const ImageStrip: React.FC<{
  images: ZadanieZalacznik[];
  t: T;
  size: 'sm' | 'md';
  limit?: number;
  onOpen: (index: number) => void;
}> = ({ images, t, size, limit, onOpen }) => {
  if (images.length === 0) return null;
  const cut = limit !== undefined && images.length > limit ? limit - 1 : images.length;
  const hidden = images.length - cut;
  return (
    <div className={`zad-thumbs zad-thumbs--${size}`}>
      {images.slice(0, cut).map((z, i) => (
        <AttachmentThumb key={z.id} zalacznik={z} t={t} size={size} onOpen={() => onOpen(i)} />
      ))}
      {cut < images.length && (
        <AttachmentThumb
          key={images[cut].id}
          zalacznik={images[cut]}
          t={t}
          size={size}
          overlay={`+${hidden}`}
          tip={t.zadImgMore.replace('{count}', String(hidden))}
          onOpen={() => onOpen(cut)}
        />
      )}
    </div>
  );
};

/**
 * A picture the viewer can show: a task attachment (fetched by its storage
 * path) or one already in memory (`url`, e.g. a photo sent to Pan Funky).
 */
export interface LightboxImage {
  id: string;
  nazwa: string;
  rozmiar: number;
  /** Storage path, fetched through the task picture cache. */
  sciezka?: string;
  /** A picture already at hand (data or blob URL) — shown as is, nothing is fetched. */
  url?: string;
}

interface LightboxProps<I extends LightboxImage> {
  images: I[];
  startIndex: number;
  t: T;
  onClose: () => void;
  /** Without it the viewer has no download button. */
  onDownload?: (z: I) => void;
  /** A download is under way — the button waits. */
  downloading?: boolean;
}

/**
 * A picture over the whole window, above any modal it was opened from.
 * Wheel or +/− zoom (towards the pointer), a drag moves a zoomed picture, a
 * double click toggles "fit" and "actual size", ←/→ go through the task's
 * pictures; Escape, the X or a click beside the picture close it.
 */
export function ImageLightbox<I extends LightboxImage>({
  images,
  startIndex,
  t,
  onClose,
  onDownload,
  downloading = false,
}: LightboxProps<I>): React.ReactElement | null {
  // The open picture is remembered by its id, so a list that changes under the
  // viewer (a reload, a file removed elsewhere) keeps showing — and downloading —
  // the same picture. Its last position is the fallback once it is gone.
  const [openId, setOpenId] = useState<string | undefined>(
    () => images[Math.min(Math.max(0, startIndex), images.length - 1)]?.id,
  );
  const lastIndex = useRef(Math.max(0, startIndex));
  const found = images.findIndex((z) => z.id === openId);
  const index = found >= 0 ? found : Math.min(lastIndex.current, images.length - 1);
  lastIndex.current = Math.max(0, index);
  const current: I | undefined = index >= 0 ? images[index] : undefined;
  /** undefined = loading, null = could not be had. */
  const [src, setSrc] = useState<string | null | undefined>(undefined);
  const [natural, setNatural] = useState<Size | null>(null);
  const [frame, setFrame] = useState<Size>({ width: 0, height: 0 });
  /**
   * Fitted follows the window as it is resized; a zoom or a drag leaves it.
   * One state, changed only through functional updates, so wheel events that
   * arrive faster than React renders each add their step.
   */
  const [zoom, setZoom] = useState<{ fitted: boolean; view: ZoomView }>({
    fitted: true,
    view: { scale: 1, x: 0, y: 0 },
  });
  const [dragging, setDragging] = useState(false);
  /** True for the first frame after the picture is measured: placed at once, not animated. */
  const [placing, setPlacing] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  /**
   * A press on a zoomed picture. It becomes a drag (pointer captured) only once
   * it has moved a few pixels, so a plain click or double click stays one.
   */
  const drag = useRef<{ x: number; y: number; moved: number; captured: boolean } | null>(null);
  /** A drag ends in a click on the stage; that click must not close the viewer. */
  const swallowClick = useRef(false);

  const shown: ZoomView | null = natural ? viewOf(zoom, natural, frame) : null;
  const minScale = natural ? fitScale(natural, frame) : 1;
  const canPan =
    !!natural &&
    !!shown &&
    (natural.width * shown.scale > frame.width + 0.5 || natural.height * shown.scale > frame.height + 0.5);

  // The latest values for the listeners attached once below.
  const live = useRef({ natural, frame, index, images });
  live.current = { natural, frame, index, images };

  // Stay on a picture that exists, close when none is left.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (images.length === 0) onCloseRef.current();
    else if (current && current.id !== openId) setOpenId(current.id);
  }, [images.length, current, openId]);

  const sciezka = current?.sciezka;
  const gotowy = current?.url;
  useEffect(() => {
    if (!sciezka && !gotowy) return;
    setNatural(null);
    setZoom({ fitted: true, view: { scale: 1, x: 0, y: 0 } });
    if (gotowy) {
      setSrc(gotowy);
      return;
    }
    if (!sciezka) return;
    let alive = true;
    setSrc(undefined);
    const release = pinFullImage(sciezka);
    void loadFullImage(sciezka).then((url) => {
      if (alive) setSrc(url);
    });
    return () => {
      alive = false;
      release();
    };
  }, [sciezka, gotowy]);

  // Animate zooms again once the first placement has been painted.
  // Two frames: the first one may run before the placed picture is styled at all.
  useEffect(() => {
    if (!placing) return;
    let frameId = requestAnimationFrame(() => {
      frameId = requestAnimationFrame(() => setPlacing(false));
    });
    return () => cancelAnimationFrame(frameId);
  }, [placing]);

  // The neighbours come down while this one is looked at, so the arrows are
  // instant — in the background queue, behind nothing the user is waiting for.
  useEffect(() => {
    if (images.length < 2 || src === undefined || index < 0) return;
    const next = images[(index + 1) % images.length];
    const prev = images[(index - 1 + images.length) % images.length];
    for (const z of [next, prev]) if (z.sciezka && z.sciezka !== sciezka) void loadFullImage(z.sciezka, false);
  }, [images, index, sciezka, src]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const measure = () => setFrame({ width: stage.clientWidth, height: stage.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  /** Zoom by a factor — or by one worked out from the scale on screen — towards `at`. */
  const applyZoom = (
    factor: number | ((scale: number) => number),
    at: { x: number; y: number } = { x: 0, y: 0 },
  ) => {
    const { natural: n, frame: f } = live.current;
    if (!n) return;
    setZoom((prev) => {
      const base = viewOf(prev, n, f);
      const next = zoomAt(base, typeof factor === 'number' ? factor : factor(base.scale), at, n, f);
      // Zoomed all the way out is "fitted" again, and follows the window from then on.
      return { fitted: next.scale <= fitScale(n, f) + 1e-6, view: next };
    });
  };
  const applyZoomRef = useRef(applyZoom);
  applyZoomRef.current = applyZoom;

  const pointFromCenter = (clientX: number, clientY: number) => {
    const rect = stageRef.current!.getBoundingClientRect();
    return { x: clientX - rect.left - rect.width / 2, y: clientY - rect.top - rect.height / 2 };
  };

  // React's own wheel handler is passive and cannot stop the page from scrolling.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      // A pinch on a trackpad arrives as a wheel with ctrl held, in small steps.
      const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
      const rect = stage.getBoundingClientRect();
      applyZoomRef.current(factor, {
        x: e.clientX - rect.left - rect.width / 2,
        y: e.clientY - rect.top - rect.height / 2,
      });
    };
    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onWheel);
  }, []);

  const go = (step: number) => {
    const { images: list, index: at } = live.current;
    if (list.length < 2 || at < 0) return;
    setOpenId(list[(at + step + list.length) % list.length].id);
  };
  const goRef = useRef(go);
  goRef.current = go;

  const toActualSize = () => applyZoom((scale) => 1 / scale);
  const toFit = () => setZoom((prev) => ({ ...prev, fitted: true }));
  const keyActions = useRef({ toActualSize, toFit });
  keyActions.current = { toActualSize, toFit };

  // Escape is ModalDismiss's (topmost first). The rest of the keys are the
  // viewer's while it is open; it takes the focus, so a text field of the form
  // under it does not get the arrows. An error or a question shown over the
  // viewer has the keyboard to itself.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    rootRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.metaKey || e.ctrlKey || isNoticeOpen()) return;
      let handled = true;
      if (e.key === 'ArrowLeft') goRef.current(-1);
      else if (e.key === 'ArrowRight') goRef.current(1);
      else if (e.key === '+' || e.key === '=') applyZoomRef.current(ZOOM_STEP);
      else if (e.key === '-' || e.key === '_') applyZoomRef.current(1 / ZOOM_STEP);
      else if (e.key === '0') keyActions.current.toFit();
      else if (e.key === '1') keyActions.current.toActualSize();
      else handled = false;
      if (handled) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (before && document.contains(before)) before.focus();
    };
  }, []);

  if (!current) return null;

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    swallowClick.current = false;
    if (e.button !== 0 || !canPan) return;
    drag.current = { x: e.clientX, y: e.clientY, moved: 0, captured: false };
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || !natural) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    d.x = e.clientX;
    d.y = e.clientY;
    d.moved += Math.abs(dx) + Math.abs(dy);
    if (!d.captured) {
      if (d.moved <= 3) return;
      d.captured = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragging(true);
    }
    // The drag starts from what is on screen, which may still be the fitted view.
    setZoom((prev) => ({ fitted: false, view: panBy(viewOf(prev, natural, frame), dx, dy, natural, frame) }));
  };
  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    // The click that ends a drag is not a click beside the picture.
    swallowClick.current = d.captured;
    drag.current = null;
    setDragging(false);
  };

  const counter = t.zadImgCounter
    .replace('{index}', String(index + 1))
    .replace('{total}', String(images.length));
  const percent = shown ? `${Math.round(shown.scale * 100)}%` : '—';
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();

  return createPortal(
    // Drawn on the page body but still a React child of whatever opened it: its
    // clicks must not reach that parent (a card opens on click, a modal's
    // backdrop closes it).
    <div
      ref={rootRef}
      className="img-lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={t.zadImgViewer}
      tabIndex={-1}
      onClick={(e) => {
        e.stopPropagation();
        // The margins around the picture are "beside it" too.
        if (e.target === e.currentTarget) onClose();
      }}
      onDoubleClick={stop}
      onMouseDown={stop}
      onPointerDown={stop}
      // No onKeyDown stop: React listens on the portal's container (body), so
      // stopping a key there keeps it from the document, where this viewer's own
      // keys and ModalDismiss's Escape are listened for.
      onContextMenu={stop}
      onDragStart={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <ModalDismiss onClose={onClose} />
      <div
        ref={stageRef}
        className={`img-lightbox__stage${canPan ? (dragging ? ' is-dragging' : ' can-pan') : ''}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onClick={(e) => {
          if (swallowClick.current) {
            swallowClick.current = false;
            return;
          }
          if (e.target === e.currentTarget) onClose();
        }}
      >
        {src === undefined && (
          <div className="img-lightbox__status" role="status" aria-live="polite">
            <Icon name="loader" size={18} className="icon-spin" />
            {t.zadImgLoading}
          </div>
        )}
        {src === null && (
          <div className="img-lightbox__status">
            <Icon name="image" size={28} />
            <span>{t.zadImgLoadError}</span>
            {onDownload && (
              <button
                type="button"
                className="button button-small button-primary"
                disabled={downloading}
                onClick={() => onDownload(current)}
              >
                <Icon name={downloading ? 'loader' : 'download'} size={13} className={downloading ? 'icon-spin' : undefined} />
                {t.zadAttachDownload}
              </button>
            )}
          </div>
        )}
        {src && (
          <img
            key={src}
            className={`img-lightbox__img${natural ? '' : ' is-pending'}${dragging ? ' is-dragging' : ''}${placing ? ' is-placing' : ''}`}
            src={src}
            alt={current.nazwa}
            draggable={false}
            onLoad={(e) => {
              setNatural({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight });
              setPlacing(true);
            }}
            onError={() => setSrc(null)}
            onDoubleClick={(e) => {
              if (!shown) return;
              if (!zoom.fitted) toFit();
              else applyZoom((scale) => Math.max(1, minScale * 2) / scale, pointFromCenter(e.clientX, e.clientY));
            }}
            style={
              natural && shown
                ? {
                    width: natural.width,
                    height: natural.height,
                    transform: `translate(-50%, -50%) translate(${shown.x}px, ${shown.y}px) scale(${shown.scale})`,
                  }
                : undefined
            }
          />
        )}
      </div>
      {images.length > 1 && (
        <>
          <button
            type="button"
            className="img-lightbox__nav img-lightbox__nav--prev"
            data-tip={t.zadImgPrev}
            aria-label={t.zadImgPrev}
            onClick={() => go(-1)}
          >
            <Icon name="chevron-left" size={26} />
          </button>
          <button
            type="button"
            className="img-lightbox__nav img-lightbox__nav--next"
            data-tip={t.zadImgNext}
            aria-label={t.zadImgNext}
            onClick={() => go(1)}
          >
            <Icon name="chevron-right" size={26} />
          </button>
        </>
      )}
      <div className="img-lightbox__bar">
        <div className="img-lightbox__caption">
          <span className="img-lightbox__name">{current.nazwa}</span>
          <span className="img-lightbox__meta">
            {images.length > 1 && <>{counter} · </>}
            {formatBytes(current.rozmiar)}
            {natural && ` · ${natural.width}×${natural.height}`}
          </span>
        </div>
        <div className="img-lightbox__tools">
          <button
            type="button"
            className="img-lightbox__tool"
            data-tip={t.zadImgZoomOut}
            aria-label={t.zadImgZoomOut}
            disabled={!shown || shown.scale <= minScale + 1e-6}
            onClick={() => applyZoom(1 / ZOOM_STEP)}
          >
            <Icon name="minus" size={16} />
          </button>
          <span className="img-lightbox__percent">{percent}</span>
          <button
            type="button"
            className="img-lightbox__tool"
            data-tip={t.zadImgZoomIn}
            aria-label={t.zadImgZoomIn}
            disabled={!shown}
            onClick={() => applyZoom(ZOOM_STEP)}
          >
            <Icon name="plus" size={16} />
          </button>
          <button
            type="button"
            className="img-lightbox__tool"
            data-tip={t.zadImgFit}
            aria-label={t.zadImgFit}
            disabled={!shown || zoom.fitted}
            onClick={toFit}
          >
            <Icon name="maximize" size={16} />
          </button>
          <button
            type="button"
            className="img-lightbox__tool img-lightbox__tool--text"
            data-tip={t.zadImgActual}
            aria-label={t.zadImgActual}
            disabled={!shown || Math.abs(shown.scale - 1) < 1e-6}
            onClick={toActualSize}
          >
            1:1
          </button>
          {onDownload && (
            <>
              <span className="img-lightbox__sep" />
              <button
                type="button"
                className="img-lightbox__tool"
                data-tip={t.zadAttachDownload}
                aria-label={`${t.zadAttachDownload}: ${current.nazwa}`}
                disabled={downloading}
                onClick={() => onDownload(current)}
              >
                <Icon name={downloading ? 'loader' : 'download'} size={16} className={downloading ? 'icon-spin' : undefined} />
              </button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
