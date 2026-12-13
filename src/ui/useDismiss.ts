import { useEffect, type RefObject } from 'react';

/** Closes a menu on a tap outside its elements, or on Escape. */
export function useDismiss(open: boolean, close: () => void, inside: RefObject<HTMLElement | null>[]): void {
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (!inside.some(ref => ref.current?.contains(e.target as Node))) close();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('keydown', key);
    };
  }, [open, close, inside]);
}
