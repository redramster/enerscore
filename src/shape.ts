/** Geometry of drawn strokes, shared by the shape recognizers. Units are page mm. */
import type { Stroke } from './model';

export type Pt = { x: number; y: number };
export type Box = { left: number; top: number; w: number; h: number };

export function pointsOf(s: Stroke): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < s.points.length; i += 2) out.push({ x: s.points[i], y: s.points[i + 1] });
  return out;
}

export function boxOf(pts: Pt[]): Box {
  const xs = pts.map(p => p.x);
  const ys = pts.map(p => p.y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  return { left, top, w: Math.max(...xs) - left, h: Math.max(...ys) - top };
}

/** Distance from p to the segment a-b. */
export function toSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

/** The corners of a stroke: the indexes that a simplified outline keeps (Ramer-Douglas-Peucker). */
export function corners(pts: Pt[], eps: number, from = 0, to = pts.length - 1): number[] {
  let worst = -1;
  let far = eps;
  for (let i = from + 1; i < to; i++) {
    const d = toSegment(pts[i], pts[from], pts[to]);
    if (d > far) {
      far = d;
      worst = i;
    }
  }
  if (worst < 0) return [from, to];
  return [...corners(pts, eps, from, worst).slice(0, -1), ...corners(pts, eps, worst, to)];
}

/** The angle at b, in degrees: 180 for a straight line. */
export function angleAt(a: Pt, b: Pt, c: Pt): number {
  const v = Math.atan2(a.y - b.y, a.x - b.x) - Math.atan2(c.y - b.y, c.x - b.x);
  const deg = Math.abs((v * 180) / Math.PI) % 360;
  return deg > 180 ? 360 - deg : deg;
}


export function cubic(p0: Pt, p1: Pt, p2: Pt, p3: Pt, n = 16): number[] {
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
