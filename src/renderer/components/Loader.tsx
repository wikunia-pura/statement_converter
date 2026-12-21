import React, { createContext, useContext, useLayoutEffect, useRef, useState } from 'react';
import { translations } from '../translations';

interface LoaderText {
  loading: string;
}

/**
 * The loaders' words in the app's language. App provides its translations
 * around every screen, so the 40-odd loaders need not be passed a language one
 * by one. Polish outside a provider.
 */
export const LoaderTextContext = createContext<LoaderText>(translations.pl);

/**
 * The one spinner of the app: an accent arc running round a faint ring. Every
 * busy state that spins uses it — the loading card, a file being processed, an
 * upload — so they all turn alike. `className` adds a size modifier.
 */
export const Spinner: React.FC<{ className?: string }> = ({ className }) => (
  <span className={className ? `loader-spinner ${className}` : 'loader-spinner'} aria-hidden="true" />
);

/** Varied, fixed bar widths, so the placeholder reads like data rather than a striped grid. */
const WIDTHS = [78, 46, 62, 38, 70, 52, 34, 58];

/** Shimmering placeholder rows: a long first bar like a name, shorter values after it. */
const SkeletonLines: React.FC<{ rows: number; cells: number }> = ({ rows, cells }) => (
  <>
    {Array.from({ length: rows }, (_, r) => (
      <div key={r} className="skeleton-row">
        {Array.from({ length: cells }, (_, c) => (
          <span
            key={c}
            className="skeleton-bar"
            style={{ width: `${c === 0 ? 60 + ((r * 7) % 30) : WIDTHS[(r + c) % WIDTHS.length]}%` }}
          />
        ))}
      </div>
    ))}
  </>
);

interface LoaderProps {
  /** What is being loaded: read out to screen readers, and shown beside the spinner when `inline`. */
  label?: string;
  /** Draw inside the surrounding box (a modal, a section) instead of in place of the view. */
  inline?: boolean;
}

/** How long the placeholder takes to dissolve into the view — as long as the view takes to fade in. */
const DISSOLVE_MS = 180;

/** The copy of the last placeholder still dissolving over the view, if any. */
let ghost: HTMLElement | null = null;

/**
 * The placeholder is leaving: leave a copy of it where it stood, at the
 * opacity it had reached, and dissolve it while the view fades in under it —
 * so loading and the content arriving read as one movement, never a cut.
 */
function dissolve(node: HTMLElement) {
  if (!node.isConnected || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const opacity = parseFloat(getComputedStyle(node).opacity);
  if (!(opacity > 0.02)) return;
  const rect = node.getBoundingClientRect();
  const copy = node.cloneNode(true) as HTMLElement;
  copy.removeAttribute('role');
  copy.removeAttribute('aria-live');
  copy.setAttribute('aria-hidden', 'true');
  copy.classList.add('view-skeleton--ghost');
  Object.assign(copy.style, {
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
    opacity: String(opacity),
  });
  ghost?.remove();
  ghost = copy;
  document.body.appendChild(copy);
  const fade = copy.animate([{ opacity }, { opacity: 0 }], {
    duration: DISSOLVE_MS,
    easing: 'ease-in-out',
    fill: 'forwards',
  });
  fade.onfinish = () => {
    copy.remove();
    if (ghost === copy) ghost = null;
  };
}

/** The view-sized placeholder; see Loader. */
const ViewSkeleton: React.FC<{ caption: string }> = ({ caption }) => {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = ref.current;
    // A placeholder that follows another straight away (the view's code
    // arrived, now its data loads) carries on where that one was instead of
    // fading in again from nothing.
    if (ghost && node) {
      ghost.remove();
      ghost = null;
      node.classList.add('view-skeleton--continued');
    }
    return () => {
      if (node) dissolve(node);
    };
  }, []);
  return (
    <div ref={ref} className="view-skeleton" role="status" aria-live="polite">
      {/* What screen readers hear; the shimmer is only for the eye. */}
      <span className="loader-sr">{caption}</span>
      <div className="view-skeleton__section" aria-hidden="true">
        <div className="view-skeleton__header">
          <span className="skeleton-block view-skeleton__icon" />
          <div className="view-skeleton__heading">
            <span className="skeleton-block skeleton-line-lg" />
            <span className="skeleton-block skeleton-line-sm" />
          </div>
        </div>
        <div className="view-skeleton__rows">
          {/* Enough rows for a tall window; the section cuts off what falls below the page. */}
          <SkeletonLines rows={30} cells={4} />
        </div>
      </div>
    </div>
  );
};

/**
 * Shown while a view fetches its data on entry: a shimmering placeholder of a
 * section, the full height of the page, with rows where the content will
 * appear. It is not a blocking overlay — the sidebar stays usable. It fades
 * in a beat late, so a fast fetch never shows it — the view just fades in;
 * once shown, it dissolves into the view while the view fades in: one
 * movement from loading to content, never a cut. With `inline` it draws the spinner and the label
 * inside its box instead — for a modal or a section.
 *
 * Only for that first fetch: a reload after a save must update the content in
 * place. Showing the loader again swaps out the content of `.content-body`, the
 * element that scrolls, so the user would land back at the top of a long list.
 */
const Loader: React.FC<LoaderProps> = ({ label, inline }) => {
  const { loading } = useContext(LoaderTextContext);
  // A view opened inside a modal (a community's Księgowania from the Pulpit, a
  // mail) would draw the page-tall placeholder there and then snap down to the
  // modal's real size. Found before the first paint, so it never shows.
  const probe = useRef<HTMLSpanElement>(null);
  const [wModalu, setWModalu] = useState(false);
  useLayoutEffect(() => {
    if (!inline && probe.current?.closest('.modal')) setWModalu(true);
  }, [inline]);
  if (inline || wModalu) {
    return (
      <div className="inline-loader" role="status" aria-live="polite">
        <Spinner />
        <span className="inline-loader__text">{label ?? loading}</span>
      </div>
    );
  }
  return (
    <>
      <span ref={probe} hidden />
      <ViewSkeleton caption={label ?? loading} />
    </>
  );
};

/**
 * Blocks the whole window while a long operation (an import, a download of
 * every file) runs: a card in the middle of a dimmed window, the spinner over
 * what is happening.
 */
export const BusyOverlay: React.FC<{ label: string }> = ({ label }) => (
  <div className="loading-overlay" role="status" aria-live="polite">
    <div className="loading-overlay-card">
      <Spinner />
      <div className="loading-overlay-text">{label}</div>
    </div>
  </div>
);

export default Loader;
