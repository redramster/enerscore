/**
 * Turns a hand-drawn "b" into a clean flat, and a box drawn in one stroke into a clean
 * sharp. A box stands for the sharp because a sharp is hard to draw in one stroke.
 * Like note heads, the signs are ordinary strokes. Sizes are page units (mm).
 */
import { STAVE_SPACE as S } from './layout';
import type { Stroke } from './model';

export type SignKind = 'sharp' | 'flat';
export interface Sign {
  kind: SignKind;
  /** Sharp: its center. Flat: the stem, at the middle of the bowl. Both sit on the pitch. */
  x: number;
  y: number;
}

type Pt = { x: number; y: number };
type Box = { left: number; top: number; w: number; h: number };

function pointsOf(s: Stroke): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < s.points.length; i += 2) out.push({ x: s.points[i], y: s.points[i + 1] });
  return out;
}

function boxOf(pts: Pt[]): Box {
  const xs = pts.map(p => p.x);
  const ys = pts.map(p => p.y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  return { left, top, w: Math.max(...xs) - left, h: Math.max(...ys) - top };
}

const BOX_MIN = 0.8 * S;
const BOX_MAX = 4 * S;
/** A box corner must have ink this close, as a share of the short side. A circle misses its corners by 0.21. */
const CORNER_REACH = 0.17;

function sharpAt(pts: Pt[]): Sign | null {
  const b = boxOf(pts);
  const short = Math.min(b.w, b.h);
  if (short < BOX_MIN || Math.max(b.w, b.h) > BOX_MAX || Math.max(b.w, b.h) > 2 * short) return null;
  const first = pts[0];
  const last = pts[pts.length - 1];
  if (Math.hypot(last.x - first.x, last.y - first.y) > Math.max(0.6, 0.25 * short)) return null;   // closed
  const corners: Pt[] = [
    { x: b.left, y: b.top }, { x: b.left + b.w, y: b.top },
    { x: b.left, y: b.top + b.h }, { x: b.left + b.w, y: b.top + b.h },
  ];
  for (const c of corners) {
    if (!pts.some(p => Math.hypot(p.x - c.x, p.y - c.y) <= CORNER_REACH * short)) return null;
  }
  // The ink keeps to the sides of the box, so a closed zigzag that touches the corners does not count.
  const away = pts.reduce((sum, p) => sum + Math.min(p.x - b.left, b.left + b.w - p.x, p.y - b.top, b.top + b.h - p.y), 0) / pts.length;
  if (away > 0.12 * short) return null;
  return { kind: 'sharp', x: b.left + b.w / 2, y: b.top + b.h / 2 };
}

const FLAT_MIN = 2 * S;
const FLAT_MAX = 7 * S;

/**
 * A "b": it starts at the top left, the left side runs the full height (the stem), ink
 * on the right is only in the lower part (the bowl), and it ends back at the left.
 */
function flatAt(pts: Pt[]): Sign | null {
  const b = boxOf(pts);
  if (b.h < FLAT_MIN || b.h > FLAT_MAX || b.w < 0.15 * b.h || b.w > 0.9 * b.h) return null;
  const rel = pts.map(p => ({ x: (p.x - b.left) / b.w, y: (p.y - b.top) / b.h, p }));
  const first = rel[0];
  const last = rel[rel.length - 1];
  if (first.y > 0.2 || first.x > 0.45) return null;
  if (last.y < 0.5 || last.x > 0.5) return null;
  const left = rel.filter(r => r.x < 0.4);
  if (Math.min(...left.map(r => r.y)) > 0.1 || Math.max(...left.map(r => r.y)) < 0.85) return null;
  const right = rel.filter(r => r.x > 0.6);
  if (right.length < 3 || right.some(r => r.y < 0.35)) return null;

  // The stem is the part above the bowl. The bowl's middle is the pitch.
  const stemXs = rel.filter(r => r.y < 0.35).map(r => r.p.x).sort((a, c) => a - c);
  const bowlYs = rel.filter(r => r.x > 0.5).map(r => r.p.y);
  return { kind: 'flat', x: stemXs[Math.floor(stemXs.length / 2)], y: (Math.min(...bowlYs) + Math.max(...bowlYs)) / 2 };
}

/** The sign that a drawn stroke stands for, or null to keep the stroke as drawn. */
export function recognizeSign(s: Stroke): Sign | null {
  if (s.points.length < 16) return null;
  const pts = pointsOf(s);
  return sharpAt(pts) ?? flatAt(pts);
}

const THIN = 0.25;
const SHARP_BAR = 0.7;
const FLAT_BOWL = 0.5;

function cubic(p0: Pt, p1: Pt, p2: Pt, p3: Pt, n = 16): number[] {
  const out: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push(
      u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
      u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
    );
  }
  return out;
}

/** The printed shape of a sign, at standard size. */
export function signStrokes(kind: SignKind, x: number, y: number): Stroke[] {
  if (kind === 'sharp') {
    // As in print, the right upright sits a little higher and the bars rise to the right.
    const bar = (yc: number): Stroke => ({ width: SHARP_BAR, points: [x - 0.6 * S, yc + 0.2 * S, x + 0.6 * S, yc - 0.2 * S] });
    return [
      { width: THIN, points: [x - 0.3 * S, y - 1.2 * S, x - 0.3 * S, y + 1.4 * S] },
      { width: THIN, points: [x + 0.3 * S, y - 1.4 * S, x + 0.3 * S, y + 1.2 * S] },
      bar(y - 0.5 * S),
      bar(y + 0.5 * S),
    ];
  }
  return [
    { width: THIN, points: [x, y - 2 * S, x, y + 0.5 * S] },
    {
      width: FLAT_BOWL,
      points: cubic({ x, y: y - 0.1 * S }, { x: x + 0.6 * S, y: y - 0.75 * S }, { x: x + 1.2 * S, y: y - 0.2 * S }, { x, y: y + 0.5 * S }),
    },
  ];
}
