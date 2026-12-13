/**
 * Turns a curved line drawn from one note head to another into a clean arc (a slur or a
 * tie). The arc goes above the notes when the drawn curve bends up, and below when it
 * bends down. Like note heads, an arc is ordinary strokes. Sizes are page units (mm).
 */
import { STAVE_SPACE as S } from './layout';
import type { Stroke } from './model';
import { findHead, type Head } from './notes';
import { cubic, pointsOf } from './shape';

/** How far each end of the drawn curve may be from a note head's center. */
const REACH = 1.5 * S;
const MIN_SPAN = 1.5 * S;
/** The arc ends this far from the head's center: a little inward, and clear of the head. */
const END_IN = 0.25 * S;
const END_OFF = 0.9 * S;
const LINE = 0.3;
/** The two curves of an arc part by this much in the middle, so it is thicker there. */
const SWELL = 0.3;

function headNear(heads: Head[], x: number, y: number): Head | null {
  let best: Head | null = null;
  let bestD = REACH;
  for (const h of heads) {
    const d = Math.hypot(h.x - x, h.y - y);
    if (d <= bestD) {
      best = h;
      bestD = d;
    }
  }
  return best;
}

/**
 * The arc that a drawn curve stands for, or null to keep the curve as drawn. Each end
 * of the curve must be near a different placed note head, and the curve must bend to
 * one side.
 */
export function arcFor(line: Stroke, pageStrokes: Stroke[]): Stroke[] | null {
  const pts = pointsOf(line);
  if (pts.length < 8) return null;
  const a = pts[0];
  const b = pts[pts.length - 1];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (Math.abs(dx) < MIN_SPAN || Math.abs(dy) > 2 * Math.abs(dx)) return null;

  // The side of each point from the line between the ends. Negative is to the left of a→b.
  const side = pts.map(p => (dx * (p.y - a.y) - dy * (p.x - a.x)) / len);
  const peak = side.reduce((m, s) => (Math.abs(s) > Math.abs(m) ? s : m), 0);
  if (Math.abs(peak) < Math.max(0.6, 0.06 * len)) return null;   // too straight
  if (side.some(s => Math.sign(s) !== Math.sign(peak) && Math.abs(s) > 0.3 * Math.abs(peak))) return null;   // an S, not an arc
  const above = peak * Math.sign(dx) < 0;

  const heads = pageStrokes.map(findHead).filter((h): h is Head => h !== null);
  const h1 = headNear(heads, a.x, a.y);
  const h2 = headNear(heads, b.x, b.y);
  if (!h1 || !h2 || h1.stroke === h2.stroke) return null;
  const [left, right] = h1.x <= h2.x ? [h1, h2] : [h2, h1];

  const off = above ? -END_OFF : END_OFF;
  const p0 = { x: left.x + END_IN, y: left.y + off };
  const p3 = { x: right.x - END_IN, y: right.y + off };
  const ux = (p3.x - p0.x) / Math.hypot(p3.x - p0.x, p3.y - p0.y);
  const uy = (p3.y - p0.y) / Math.hypot(p3.x - p0.x, p3.y - p0.y);
  // The normal on the side of the bend. The arc's middle is 3/4 of the control offset.
  const n = above ? { x: uy, y: -ux } : { x: -uy, y: ux };
  const span = Math.hypot(p3.x - p0.x, p3.y - p0.y);
  const height = Math.min(Math.max(0.18 * span, 0.6 * S), 2.5 * S);
  const curve = (h: number): Stroke => {
    const c = (4 / 3) * h;
    const p1 = { x: p0.x + (p3.x - p0.x) * 0.25 + n.x * c, y: p0.y + (p3.y - p0.y) * 0.25 + n.y * c };
    const p2 = { x: p0.x + (p3.x - p0.x) * 0.75 + n.x * c, y: p0.y + (p3.y - p0.y) * 0.75 + n.y * c };
    return { width: LINE, points: cubic(p0, p1, p2, p3, 24) };
  };
  return [curve(height), curve(height - SWELL)];
}
