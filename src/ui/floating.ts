/** A place on screen, in CSS pixels from the top left. */
export type Point = { x: number; y: number };

/** Keeps a box of the given size fully on screen, at least `margin` from each edge. */
export function keepOnScreen(at: Point, size: { w: number; h: number }, view: { w: number; h: number }, margin = 8): Point {
  const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));
  return { x: clamp(at.x, margin, view.w - size.w - margin), y: clamp(at.y, margin, view.h - size.h - margin) };
}

const KEY = 'enerscore.toolsAt';

/** The place the user last dragged the tool bar to, or null for its default place. */
export function loadToolsPlace(): Point | null {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return p && Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: p.x, y: p.y } : null;
  } catch {
    return null;
  }
}

export function saveToolsPlace(p: Point): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // Private browsing: the bar goes back to its default place next time.
  }
}
