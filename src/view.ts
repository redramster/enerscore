import { PAGE_H, PAGE_W } from './model';
import { clamp } from './util';

/** Largest zoom, as a multiple of the full-width size. */
export const ZOOM_MAX = 3;
/** iPad Safari refuses a canvas above about 16.7 million pixels. Stay well below it. */
export const MAX_CANVAS_PX = 12e6;

export type Preset = 'width' | 'large' | 'page';
export const PRESETS: readonly Preset[] = ['width', 'large', 'page'];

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

export function presetZoom(preset: Preset, f: Fit): number {
  return preset === 'page' ? f.kPage / f.kWidth : preset === 'large' ? 1.5 : 1;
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
