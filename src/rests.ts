/**
 * Turns a zigzag drawn from top to bottom into a clean rest. A tap on a placed rest
 * changes its length (see symbols.ts). Like note heads, rests are ordinary strokes.
 * Sizes are page units (mm).
 */
import { nearestStave, STAVE_SPACE as S } from './layout';
import type { Score, Stroke } from './model';
import { boxOf, corners, cubic, pointsOf } from './shape';

export type RestKind = 'quarter' | 'eighth' | 'sixteenth' | 'half';

/**
 * The printed height of a rest on the stave nearest to y, as an imported rest has it:
 * centered on the middle line, and a half rest on it. A half rest may also hang from
 * the fourth line, as a whole rest, when that place is nearer. A rest far from every
 * stave stays at y.
 */
export function restHeight(score: Score, pageIndex: number, kind: RestKind, y: number): number {
  const stave = nearestStave(score, pageIndex, y);
  if (!stave) return y;
  const space = stave.space ?? S;
  const middle = stave.top + 2 * space;
  const whole = stave.top + 1.5 * space;
  return kind === 'half' && Math.abs(y - whole) < Math.abs(y - middle) ? whole : middle;
}

const MIN_HEIGHT = 1.5 * S;
const MAX_HEIGHT = 7 * S;

/**
 * The center of the rest that a zigzag stands for, or null. The zigzag runs from top to
 * bottom and turns left and right at least three times. It never climbs far, so a flat
 * or a box does not count.
 */
export function recognizeRest(s: Stroke): { x: number; y: number } | null {
  if (s.points.length < 16) return null;
  const pts = pointsOf(s);
  const b = boxOf(pts);
  if (b.h < MIN_HEIGHT || b.h > MAX_HEIGHT || b.w < 0.25 * b.h || b.w > 1.3 * b.h) return null;
  const rel = (y: number) => (y - b.top) / b.h;
  if (rel(pts[0].y) > 0.25 || rel(pts[pts.length - 1].y) < 0.75) return null;

  const idx = corners(pts, Math.max(0.3, 0.08 * b.h));
  const turns: number[] = [];
  for (let i = 1; i < idx.length; i++) {
    const a = pts[idx[i - 1]];
    const c = pts[idx[i]];
    if (c.y - a.y < -0.2 * b.h) return null;
    const dx = c.x - a.x;
    if (Math.abs(dx) < 0.25 * b.w) continue;
    const dir = Math.sign(dx);
    if (turns[turns.length - 1] !== dir) turns.push(dir);
  }
  if (turns.length < 3) return null;
  return { x: b.left + b.w / 2, y: b.top + b.h / 2 };
}

/** Points along straight lines between the corners, so the smoothing keeps the corners sharp. */
function polyline(corners: [number, number][], per = 4): number[] {
  const out: number[] = [];
  for (let i = 0; i < corners.length - 1; i++) {
    const [x1, y1] = corners[i];
    const [x2, y2] = corners[i + 1];
    for (let k = 0; k < per; k++) out.push(x1 + ((x2 - x1) * k) / per, y1 + ((y2 - y1) * k) / per);
  }
  out.push(...corners[corners.length - 1]);
  return out;
}

/** The printed shape of a rest, at standard size. Offsets are in stave spaces from (x, y). */
export function restStrokes(kind: RestKind, x: number, y: number): Stroke[] {
  const at = (dx: number, dy: number) => ({ x: x + dx * S, y: y + dy * S });
  const xy = (dx: number, dy: number): [number, number] => [x + dx * S, y + dy * S];
  const dot = (dx: number, dy: number, width: number): Stroke => ({ width, points: xy(dx, dy) });
  if (kind === 'quarter') {
    return [
      { width: 0.55, points: polyline([xy(-0.25, -1.5), xy(0.4, -0.7), xy(-0.15, 0), xy(0.4, 0.7)]) },
      { width: 0.45, points: cubic(at(0.4, 0.7), at(-0.45, 0.55), at(-0.55, 1.15), at(0.1, 1.5)) },
    ];
  }
  if (kind === 'eighth') {
    return [
      dot(-0.3, -0.5, 1.1),
      { width: 0.3, points: cubic(at(-0.3, -0.35), at(0, -0.15), at(0.3, -0.3), at(0.45, -0.65)) },
      { width: 0.3, points: [...xy(0.45, -0.65), ...xy(-0.05, 1.2)] },
    ];
  }
  if (kind === 'sixteenth') {
    return [
      dot(-0.15, -0.95, 1.0),
      dot(-0.45, 0.05, 1.0),
      { width: 0.3, points: cubic(at(-0.15, -0.8), at(0.15, -0.6), at(0.45, -0.75), at(0.6, -1.1)) },
      { width: 0.3, points: cubic(at(-0.45, 0.2), at(-0.15, 0.4), at(0.15, 0.25), at(0.3, -0.1)) },
      { width: 0.3, points: [...xy(0.6, -1.1), ...xy(-0.2, 1.5)] },
    ];
  }
  // A half rest is a bar that sits on the line at y.
  return [{ width: 0.5 * S, points: [...xy(-0.3, -0.25), ...xy(0.3, -0.25)] }];
}
