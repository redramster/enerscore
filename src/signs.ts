/**
 * Turns a hand-drawn "b" into a clean flat, and a box drawn in one stroke into a clean
 * sharp. A box stands for the sharp because a sharp is hard to draw in one stroke.
 * Like note heads, the signs are ordinary strokes. Sizes are page units (mm).
 */
import { STAVE_SPACE as S } from './layout';
import type { Stroke } from './model';
import { angleAt, boxOf, corners, cubic, pointsOf, type Pt } from './shape';

export type SignKind = 'sharp' | 'flat' | 'natural';
export interface Sign {
  kind: SignKind;
  /** Sharp and natural: the center. Flat: the stem, at the middle of the bowl. All sit on the pitch. */
  x: number;
  y: number;
}

const BOX_MIN = 0.7 * S;
const BOX_MAX = 4 * S;

/**
 * A closed shape with four corners. Its sides may slant and its corners may be soft. A
 * circle needs five or more corners at this tolerance, so it does not count.
 */
function sharpAt(pts: Pt[]): Sign | null {
  const b = boxOf(pts);
  const short = Math.min(b.w, b.h);
  const long = Math.max(b.w, b.h);
  if (short < BOX_MIN || long > BOX_MAX || long > 2.5 * short) return null;
  const first = pts[0];
  const last = pts[pts.length - 1];
  if (Math.hypot(last.x - first.x, last.y - first.y) > Math.max(0.8, 0.3 * short)) return null;   // closed

  // A tenth of the mean side: a circle then needs at least five corners.
  let ring = corners(pts, 0.05 * (b.w + b.h)).slice(0, -1).map(i => pts[i]);
  // Drop the corners that are not real: the start point on a side, and an end that
  // overshoots past the first corner.
  for (let changed = true; changed && ring.length > 3; ) {
    changed = false;
    for (let i = 0; i < ring.length; i++) {
      const prev = ring[(i + ring.length - 1) % ring.length];
      const next = ring[(i + 1) % ring.length];
      if (angleAt(prev, ring[i], next) > 150 || Math.hypot(ring[i].x - next.x, ring[i].y - next.y) < 0.3 * short) {
        ring = ring.filter((_, k) => k !== i);
        changed = true;
        break;
      }
    }
  }
  if (ring.length !== 4) return null;
  for (let i = 0; i < 4; i++) {
    const a = angleAt(ring[(i + 3) % 4], ring[i], ring[(i + 1) % 4]);
    if (a < 50 || a > 130) return null;
  }
  return { kind: 'sharp', x: b.left + b.w / 2, y: b.top + b.h / 2 };
}

const FLAT_MIN = 1.2 * S;
const FLAT_MAX = 7 * S;

/**
 * A "b": a stem drawn downwards from the top, then a bowl on its right in the lower
 * part, which ends back at the stem. The stem may slant, and the bowl may close at the
 * stem's middle or at its foot.
 */
function flatAt(pts: Pt[]): Sign | null {
  const b = boxOf(pts);
  if (b.h < FLAT_MIN || b.h > FLAT_MAX || b.w < 0.2 * b.h || b.w > 0.95 * b.h) return null;
  const rel = (p: Pt) => (p.y - b.top) / b.h;
  const first = pts[0];
  const last = pts[pts.length - 1];
  if (rel(first) > 0.2) return null;

  // The stem is the first straight part of the stroke.
  const turn = corners(pts, Math.max(0.25, 0.1 * b.h))[1];
  const foot = pts[turn];
  const drop = foot.y - first.y;
  if (drop < 0.5 * b.h || Math.abs(foot.x - first.x) > 0.5 * drop) return null;
  const stemX = (y: number) => first.x + ((foot.x - first.x) * (y - first.y)) / drop;

  const rest = pts.slice(turn + 1);
  if (rest.length < 4) return null;
  const right = (p: Pt) => p.x - stemX(p.y);
  const reach = Math.max(...rest.map(right));
  if (reach < Math.max(0.6, 0.25 * b.h)) return null;
  const bowl = rest.filter(p => right(p) > 0.3 * reach);
  if (bowl.some(p => rel(p) < 0.3)) return null;   // a box or an "h" goes higher
  if (right(last) > 0.5 * reach || rel(last) < 0.25) return null;   // ends at the stem

  const top = Math.min(...bowl.map(p => p.y));
  const bottom = Math.max(...bowl.map(p => p.y), foot.y);
  const y = (top + bottom) / 2;
  return { kind: 'flat', x: stemX(y), y };
}

/** The sign that a drawn stroke stands for, or null to keep the stroke as drawn. */
export function recognizeSign(s: Stroke): Sign | null {
  if (s.points.length < 16) return null;   // fewer than 8 points is a dot or a dash
  const pts = pointsOf(s);
  return sharpAt(pts) ?? flatAt(pts);
}

const THIN = 0.25;
const SHARP_BAR = 0.7;
const FLAT_BOWL = 0.5;

/** The printed shape of a sign, at standard size. */
export function signStrokes(kind: SignKind, x: number, y: number): Stroke[] {
  if (kind === 'natural') {
    // The left line goes up, the right line goes down, and two bars join them.
    const bar = (yc: number): Stroke => ({ width: SHARP_BAR, points: [x - 0.35 * S, yc + 0.12 * S, x + 0.35 * S, yc - 0.12 * S] });
    return [
      { width: THIN, points: [x - 0.35 * S, y - 1.4 * S, x - 0.35 * S, y + 0.55 * S] },
      { width: THIN, points: [x + 0.35 * S, y - 0.55 * S, x + 0.35 * S, y + 1.4 * S] },
      bar(y - 0.4 * S),
      bar(y + 0.4 * S),
    ];
  }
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
