import { useEffect, useRef, type TouchEvent } from 'react';

const PHONE = '(max-width: 860px)';

/**
 * Behaviour of the side menu on phones: the page behind cannot take focus, Escape and a
 * left swipe close it, and focus returns to the button that opened it.
 */
export function useDrawer(open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const mq = matchMedia(PHONE);
    let undo = () => {};
    const apply = () => {
      undo(); undo = () => {};
      if (!mq.matches) return;
      const opener = document.activeElement as HTMLElement | null;
      const behind = [...document.querySelectorAll<HTMLElement>('.app > .column, .app > .detail, .tabbar')];
      behind.forEach((el) => { el.inert = true; });
      document.querySelector<HTMLElement>('.sidebar .side-row[aria-current="page"]')?.focus({ preventScroll: true });
      const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.scrim, .menu')) close(); };
      window.addEventListener('keydown', key);
      undo = () => {
        window.removeEventListener('keydown', key);
        behind.forEach((el) => { el.inert = false; });
        if (opener?.isConnected) opener.focus({ preventScroll: true });
      };
    };
    apply();
    mq.addEventListener('change', apply);
    return () => { mq.removeEventListener('change', apply); undo(); };
  }, [open]);

  const start = useRef<{ x: number; y: number } | null>(null);
  return {
    onTouchStart: (e: TouchEvent) => { const t = e.touches[0]; start.current = open ? { x: t.clientX, y: t.clientY } : null; },
    onTouchEnd: (e: TouchEvent) => {
      const from = start.current; start.current = null;
      if (!from) return;
      const t = e.changedTouches[0], dx = t.clientX - from.x;
      if (dx < -60 && Math.abs(dx) > Math.abs(t.clientY - from.y)) close();
    },
  };
}
