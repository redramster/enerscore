import type { Stroke } from './model';
import { shapeGroups } from './shapes';
import { clamp } from './util';

/** Pieces shorter than this are removed after a cut, mm. */
const MIN_PIECE = 0.3;

/**
 * Cuts the part of a stroke that is inside a circle. A segment is cut exactly at the
 * circle edge, so a stroke can split in two.
 * Returns null when the circle does not touch the stroke, else the pieces that remain.
 */
function cutStroke(s: Stroke, cx: number, cy: number, r: number): Stroke[] | null {
  const p = s.points;
  const n = p.length / 2;
  const r2 = r * r;
  const inside = (x: number, y: number) => (x - cx) * (x - cx) + (y - cy) * (y - cy) < r2;
  if (n === 1) return inside(p[0], p[1]) ? [] : null;

  const pieces: number[][] = [];
  let changed = false;
  let ax = p[0];
  let ay = p[1];
  let aIn = inside(ax, ay);
  let cur: number[] | null = aIn ? null : [ax, ay];
  if (aIn) changed = true;

  for (let i = 1; i < n; i++) {
    const bx = p[2 * i];
    const by = p[2 * i + 1];
    const bIn = inside(bx, by);
    // Where the line a + t (b - a) crosses the circle: A t^2 + B t + C = 0.
    const dx = bx - ax;
    const dy = by - ay;
    const fx = ax - cx;
    const fy = ay - cy;
    const A = dx * dx + dy * dy;
    const B = 2 * (fx * dx + fy * dy);
    const C = fx * fx + fy * fy - r2;
    const disc = B * B - 4 * A * C;
    const crosses = disc > 0 && A > 0;
    const root = crosses ? Math.sqrt(disc) : 0;
    const enter = crosses ? (-B - root) / (2 * A) : 0;
    const leave = crosses ? (-B + root) / (2 * A) : 1;
    const t1 = clamp(enter, 0, 1);
    const t2 = clamp(leave, 0, 1);

    if (aIn && bIn) {
      // The whole segment is erased.
    } else if (aIn && !bIn) {
      cur = [ax + dx * t2, ay + dy * t2, bx, by];
    } else if (!aIn && bIn) {
      cur!.push(ax + dx * t1, ay + dy * t1);
      pieces.push(cur!);
      cur = null;
      changed = true;
    } else if (crosses && enter > 0 && leave < 1) {
      // Both ends are outside, and the middle of the segment is inside.
      cur!.push(ax + dx * t1, ay + dy * t1);
      pieces.push(cur!);
      cur = [ax + dx * t2, ay + dy * t2, bx, by];
      changed = true;
    } else {
      cur!.push(bx, by);
    }
    ax = bx;
    ay = by;
    aIn = bIn;
  }
  if (cur) pieces.push(cur);
  if (!changed) return null;

  const out: Stroke[] = [];
  for (const points of pieces) {
    let length = 0;
    for (let i = 2; i < points.length; i += 2) length += Math.hypot(points[i] - points[i - 2], points[i + 1] - points[i - 1]);
    if (length >= MIN_PIECE) out.push({ width: s.width, points });
  }
  return out;
}

const boxes = new WeakMap<Stroke, [number, number, number, number]>();

/** Bounding box of a stroke. Strokes are never changed after they are made, so the box is cached. */
function strokeBox(s: Stroke): [number, number, number, number] {
  let box = boxes.get(s);
  if (!box) {
    box = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i < s.points.length; i += 2) {
      box[0] = Math.min(box[0], s.points[i]);
      box[1] = Math.min(box[1], s.points[i + 1]);
      box[2] = Math.max(box[2], s.points[i]);
      box[3] = Math.max(box[3], s.points[i + 1]);
    }
    boxes.set(s, box);
  }
  return box;
}

/**
 * Erases what an eraser of the given radius touches at (cx, cy). The eraser also
 * removes ink that it touches only with the edge of a thick stroke. Hand-drawn ink is
 * cut where the eraser touches it; a shape the app placed (see shapeGroups) goes whole.
 * Returns the same array when nothing was touched, else a new array. The input strokes
 * are not changed.
 */
export function eraseAt(strokes: Stroke[], cx: number, cy: number, radius: number): Stroke[] {
  const touched = new Map<number, Stroke[]>();
  for (let i = 0; i < strokes.length; i++) {
    const s = strokes[i];
    const r = radius + s.width / 2;
    const box = strokeBox(s);
    const near = cx >= box[0] - r && cx <= box[2] + r && cy >= box[1] - r && cy <= box[3] + r;
    const pieces = near ? cutStroke(s, cx, cy, r) : null;
    if (pieces) touched.set(i, pieces);
  }
  if (touched.size === 0) return strokes;
  const groups = shapeGroups(strokes);
  const whole = new Set<number>();
  for (const i of touched.keys()) for (const k of groups.get(i) ?? []) whole.add(k);
  const out: Stroke[] = [];
  strokes.forEach((s, i) => {
    if (whole.has(i)) return;
    const pieces = touched.get(i);
    if (pieces) out.push(...pieces);
    else out.push(s);
  });
  return out;
}

/** Erases along a straight eraser move, so a fast drag leaves no gaps between pointer samples. */
export function eraseAlong(strokes: Stroke[], x0: number, y0: number, x1: number, y1: number, radius: number): Stroke[] {
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (radius * 0.5)));
  let out = strokes;
  for (let i = 0; i <= steps; i++) out = eraseAt(out, x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps, radius);
  return out;
}
