import { useEffect, useRef, useState } from 'react';

/** Tallest a panel gets (`.inbox` in styles.css), with a margin: it must not run off the bottom. */
const WYSOKOSC_PX = 440;

/**
 * A small panel opened from a button in the sidebar and drawn beside it (the bell,
 * the chat's icon). It closes on a click outside, on Esc and when the window is resized.
 */
export function usePanelObokMenu() {
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!at) return;
    const close = () => setAt(null);
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!panel.current?.contains(target) && !button.current?.contains(target)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', close);
    };
  }, [at]);

  const open = () => {
    const rect = button.current?.getBoundingClientRect();
    if (!rect) return;
    // Beside the sidebar, whatever its width: the rail is collapsed by default.
    const sidebar = button.current?.closest('.sidebar')?.getBoundingClientRect();
    setAt({
      left: (sidebar?.right ?? rect.right) + 8,
      top: Math.max(8, Math.min(rect.top, window.innerHeight - WYSOKOSC_PX)),
    });
  };

  return { at, button, panel, open, close: () => setAt(null) };
}
