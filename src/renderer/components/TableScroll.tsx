import React, { useLayoutEffect, useRef, useState } from 'react';

/**
 * The box every list table sits in, so a table too wide for its section scrolls
 * sideways inside it instead of stretching past the card and dragging the whole
 * view along with it.
 *
 * It only becomes a scroller when the table really is wider than the box. A
 * `.data-table`'s header sticks to the view's own scroller (`.content-body`),
 * and any box with `overflow-x: auto` in between would capture it — the header
 * would stop following the page down. So while the table fits, the box is
 * plain and the header sticks as before; only an overflowing table trades the
 * sticky header for a scrollbar of its own.
 */
export const TableScroll: React.FC<{ className?: string; children: React.ReactNode }> = ({ className, children }) => {
  const ref = useRef<HTMLDivElement>(null);
  const observerRef = useRef<ResizeObserver | null>(null);
  const watchedRef = useRef<Element | null>(null);
  const [overflowing, setOverflowing] = useState(false);

  useLayoutEffect(() => {
    const box = ref.current;
    if (!box || typeof ResizeObserver === 'undefined') return;
    // The box resizes with the window; the table resizes with its rows. Either
    // can tip it over the edge (or back), so both are watched.
    const measure = () => setOverflowing(box.scrollWidth > box.clientWidth + 1);
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    observerRef.current = observer;
    return () => {
      observer.disconnect();
      observerRef.current = null;
      watchedRef.current = null;
    };
  }, []);

  // The table inside can be swapped (an empty state, another tab's list), so the
  // observed child is re-checked after every render — a cheap pointer compare.
  useLayoutEffect(() => {
    const box = ref.current;
    const observer = observerRef.current;
    if (!box || !observer) return;
    const child = box.firstElementChild;
    if (child === watchedRef.current) return;
    if (watchedRef.current) observer.unobserve(watchedRef.current);
    if (child) observer.observe(child);
    watchedRef.current = child;
  });

  return (
    <div ref={ref} className={`table-fit${overflowing ? ' is-overflowing' : ''}${className ? ` ${className}` : ''}`}>
      {children}
    </div>
  );
};

export default TableScroll;
