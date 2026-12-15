import { PAGE_H, PAGE_W } from './model';
import { clamp } from './util';

/** Largest zoom, as a multiple of the full-width size. */
export const ZOOM_MAX = 3;
/** iPad Safari refuses a canvas above about 16.7 million pixels. Stay well below it. */
export const MAX_CANVAS_PX = 12e6;

/**
 * How the page fits the stage (the area below the toolbar), in CSS pixels per mm.
 * Zoom is a multiple of kWidth, so zoom 1 fills the width.
 */
export type Fit = { kWidth: number; kPage: number; pad: number };

export function fit(stageW: number, stageH: number): Fit {
  const pad = Math.min(stageW, stageH) < 600 ? 8 : 14;
  const kWidth = (stageW - 2 * pad) / PAGE_W;
  return { kWidth, kPage: Math.min(kWidth, (stageH - 2 * pad) / PAGE_H), pad };
}

/**
 * The zoom steps of the size button, smallest first: the whole page, 100% (the full
 * width), 150% and 200%. The whole page is left out when it fits at the full width.
 */
export function zoomSteps(f: Fit): number[] {
  const page = f.kPage / f.kWidth;
  return page < 0.99 ? [page, 1, 1.5, 2] : [1, 1.5, 2];
}

/** The step after the zoom, and after the largest step, the smallest. */
export function nextZoom(z: number, f: Fit): number {
  const steps = zoomSteps(f);
  return steps.find(s => s > z + 0.01) ?? steps[0];
}

export function zoomLabel(z: number): string {
  return `${Math.round(z * 100)}%`;
}

export function clampZoom(z: number, f: Fit): number {
  return clamp(z, Math.min(1, f.kPage / f.kWidth), ZOOM_MAX);
}

/** Page size on screen in whole CSS pixels. */
export function pageSize(z: number, f: Fit): { w: number; h: number } {
  const k = f.kWidth * z;
  return { w: Math.floor(PAGE_W * k), h: Math.floor(PAGE_H * k) };
}

/**
 * Position of the page on one axis. A page that fits is centred. A larger page can move,
 * but it cannot leave the screen.
 */
export function placeAxis(pos: number, size: number, stage: number, pad: number): number {
  return size + 2 * pad <= stage ? (stage - size) / 2 : clamp(pos, stage - size - pad, pad);
}

export type Anchor = { fx: number; fy: number };

/** The page point under the stage point (cx, cy), as fractions of the page size. */
export function anchor(cx: number, cy: number, x: number, y: number, w: number, h: number): Anchor {
  return { fx: (cx - x) / w, fy: (cy - y) / h };
}

/**
 * The page size and position at zoom z that put the anchor under the stage point
 * (cx, cy). The caller keeps the position on screen with placeAxis.
 */
export function zoomAbout(z: number, f: Fit, cx: number, cy: number, a: Anchor): { z: number; w: number; h: number; x: number; y: number } {
  const zoom = clampZoom(z, f);
  const { w, h } = pageSize(zoom, f);
  return { z: zoom, w, h, x: cx - a.fx * w, y: cy - a.fy * h };
}

/** Canvas pixels per CSS pixel for a page of w x h CSS pixels. */
export function canvasRatio(w: number, h: number, devicePixelRatio: number): number {
  return Math.min(devicePixelRatio, Math.sqrt(MAX_CANVAS_PX / (w * h)));
}

/** A swipe must move this far sideways (CSS pixels), mostly sideways, and quickly, to turn a page. */
const SWIPE_MIN = 60;
const SWIPE_SLANT = 1.5;
const SWIPE_MAX_MS = 1000;

/** The page turn that a finger or pen movement makes in full screen: a swipe to the left goes to the next page. */
export function swipeDirection(dx: number, dy: number, ms: number): 'next' | 'prev' | null {
  if (Math.abs(dx) < SWIPE_MIN || Math.abs(dx) < SWIPE_SLANT * Math.abs(dy) || ms > SWIPE_MAX_MS) return null;
  return dx < 0 ? 'next' : 'prev';
}

/** A tap moves less than this (CSS pixels) and ends within this time. */
const TAP_MAX_MOVE = 10;
const TAP_MAX_MS = 500;
/** The part of the screen width at each side where a tap turns the page; the middle stays for swipes. */
const TAP_SIDE = 0.25;

/** The page turn of a tap in full screen at x of a screen this wide: the left quarter goes back, the right quarter forward. */
export function tapTurn(x: number, width: number, dx: number, dy: number, ms: number): 'next' | 'prev' | null {
  if (width <= 0 || Math.hypot(dx, dy) > TAP_MAX_MOVE || ms > TAP_MAX_MS) return null;
  const at = x / width;
  return at < TAP_SIDE ? 'prev' : at > 1 - TAP_SIDE ? 'next' : null;
}

/** Room shown above a staff (for chord names and high notes) and below it, in mm. */
const ROOM_ABOVE = 10;
const ROOM_BELOW = 4;

/**
 * Where the view goes on a page-turn swipe when only part of the page shows, as the page
 * y (mm) at the top of the view, or 'turn' to go to the next or previous page. Forward:
 * the first staff that is not entirely in view comes to the top. Back: the last staff
 * above the view that is not entirely in view comes to the bottom. A staff counts as
 * in view only when all of it is.
 */
/** On a page without staffs, a swipe moves this part of the screen height. */
const SCREEN_STEP = 0.85;

export function nextView(
  staffs: { top: number; bottom: number }[],
  viewTop: number,
  viewHeight: number,
  pageHeight: number,
  direction: 'next' | 'prev',
): number | 'turn' {
  const viewBottom = viewTop + viewHeight;
  const maxTop = Math.max(0, pageHeight - viewHeight);
  if (staffs.length === 0) {
    // A page without staffs (a PDF) moves one screen at a time, keeping a strip of the last one.
    const step = viewHeight * SCREEN_STEP;
    if (direction === 'next') return viewTop >= maxTop - 0.01 ? 'turn' : Math.min(maxTop, viewTop + step);
    return viewTop <= 0.01 ? 'turn' : Math.max(0, viewTop - step);
  }
  if (direction === 'next') {
    const hidden = staffs.find(s => s.bottom > viewBottom + 0.01);
    if (!hidden || viewTop >= maxTop - 0.01) return 'turn';
    return Math.min(maxTop, Math.max(viewTop + 1, hidden.top - ROOM_ABOVE));
  }
  const hidden = [...staffs].reverse().find(s => s.top < viewTop - 0.01);
  if (!hidden || viewTop <= 0.01) return 'turn';
  return Math.max(0, Math.min(viewTop - 1, hidden.bottom + ROOM_BELOW - viewHeight));
}
