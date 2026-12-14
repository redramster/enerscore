/**
 * Turns a curved line drawn from one note head to another into a clean arc (a slur or a
 * tie). The arc goes above the notes when the drawn curve bends up, and below when it
 * bends down. A tap on a placed arc adds a triplet "3" over its middle, and a second tap
 * removes it. Like note heads, an arc is ordinary strokes. Sizes are page units (mm).
 */
import { STAVE_SPACE as S } from './layout';
import type { Stroke } from './model';
import { findHead, type Head } from './notes';
import { textStrokes, textWidth } from './glyphs';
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
  return arcBetween(left, right, above, false);
}

type Pt = { x: number; y: number };

/** Where an arc between two head centers starts and ends, and how high it rises. */
function arcPlace(left: Pt, right: Pt, above: boolean): { p0: Pt; p3: Pt; height: number } {
  const off = above ? -END_OFF : END_OFF;
  const p0 = { x: left.x + END_IN, y: left.y + off };
  const p3 = { x: right.x - END_IN, y: right.y + off };
  const span = Math.hypot(p3.x - p0.x, p3.y - p0.y);
  return { p0, p3, height: Math.min(Math.max(0.18 * span, 0.6 * S), 2.5 * S) };
}

/** The strokes of an arc between two head centers, with its triplet "3" when it has one. */
export function arcBetween(left: Pt, right: Pt, above: boolean, triplet: boolean): Stroke[] {
  const { p0, p3, height } = arcPlace(left, right, above);
  return [...arcStrokes(p0, p3, above, height), ...(triplet ? tripletStrokes(p0, p3, above, height) : [])];
}

/** The centers of the two heads that an arc joins. */
export function arcHeads(arc: PlacedArc): { left: Pt; right: Pt } {
  const off = arc.above ? -END_OFF : END_OFF;
  return { left: { x: arc.p0.x - END_IN, y: arc.p0.y - off }, right: { x: arc.p3.x + END_IN, y: arc.p3.y - off } };
}

/** The normal of p0→p3 on the side of the bend. */
function normal(p0: Pt, p3: Pt, above: boolean): Pt {
  const len = Math.hypot(p3.x - p0.x, p3.y - p0.y);
  const ux = (p3.x - p0.x) / len;
  const uy = (p3.y - p0.y) / len;
  return above ? { x: uy, y: -ux } : { x: -uy, y: ux };
}

/** An arc from p0 to p3 whose middle is `height` from the line between them. */
function arcStrokes(p0: Pt, p3: Pt, above: boolean, height: number): Stroke[] {
  const n = normal(p0, p3, above);
  // A cubic's middle is 3/4 of its control offset from the line, so the offset is 4/3 of the height.
  const curve = (h: number): Stroke => {
    const c = (4 / 3) * h;
    const p1 = { x: p0.x + (p3.x - p0.x) * 0.25 + n.x * c, y: p0.y + (p3.y - p0.y) * 0.25 + n.y * c };
    const p2 = { x: p0.x + (p3.x - p0.x) * 0.75 + n.x * c, y: p0.y + (p3.y - p0.y) * 0.75 + n.y * c };
    return { width: LINE, points: cubic(p0, p1, p2, p3, 24) };
  };
  return [curve(height), curve(height - SWELL)];
}

/** The triplet number sits this far outside the middle of the arc. */
const THREE_GAP = 0.6 * S;
const THREE_SIZE = 1.6 * S;
const THREE_LINE = 0.32;

/** The "3" of a triplet, centered outside the middle of the arc. */
function tripletStrokes(p0: Pt, p3: Pt, above: boolean, height: number): Stroke[] {
  const n = normal(p0, p3, above);
  const mid = { x: (p0.x + p3.x) / 2 + n.x * (height + THREE_GAP), y: (p0.y + p3.y) / 2 + n.y * (height + THREE_GAP) };
  // The center of the digit goes on that point: the text is placed by its left edge and baseline.
  const w = textWidth('3') * THREE_SIZE;
  const baseline = above ? mid.y : mid.y + THREE_SIZE;
  return textStrokes('3', mid.x - w / 2, baseline, THREE_SIZE, THREE_LINE);
}

/** The score file keeps points to 0.01 mm; the height read back from a curve can be off by a little more. */
const SAME = 0.03;
/** How close to the arc a tap must land. */
const HIT = 1;

export interface PlacedArc {
  /** The place of its first curve in the page's stroke list. */
  index: number;
  triplet: boolean;
  p0: Pt;
  p3: Pt;
  above: boolean;
  height: number;
  /** How many strokes it has in the page's stroke list, from `index` on: two curves and its "3". */
  count: number;
}

function same(a: Stroke, b: Stroke): boolean {
  return a.width === b.width && a.points.length === b.points.length && a.points.every((v, i) => Math.abs(v - b.points[i]) <= SAME);
}

/** The arcs on a page, found by their exact shape, each with its triplet number if it has one. */
export function placedArcs(strokes: Stroke[]): PlacedArc[] {
  const out: PlacedArc[] = [];
  for (let i = 0; i + 1 < strokes.length; i++) {
    const s = strokes[i];
    if (s.width !== LINE || s.points.length !== 50) continue;
    const p = s.points;
    const p0 = { x: p[0], y: p[1] };
    const p3 = { x: p[48], y: p[49] };
    // The middle point tells the height and the side of the bend.
    const m = { x: p[24] - (p0.x + p3.x) / 2, y: p[25] - (p0.y + p3.y) / 2 };
    const height = Math.hypot(m.x, m.y);
    const up = normal(p0, p3, true);
    const above = m.x * up.x + m.y * up.y > 0;
    const shape = arcStrokes(p0, p3, above, height);
    if (!same(s, shape[0]) || !same(strokes[i + 1], shape[1])) continue;
    const three = tripletStrokes(p0, p3, above, height);
    const triplet = i + 2 + three.length <= strokes.length && three.every((t, k) => same(strokes[i + 2 + k], t));
    out.push({ index: i, triplet, p0, p3, above, height, count: 2 + (triplet ? three.length : 0) });
    i += 1;
  }
  return out;
}

/** The placed arc under a tap, or null: a tap on its curve or on its "3". */
export function findArcAt(strokes: Stroke[], tx: number, ty: number): PlacedArc | null {
  let best: PlacedArc | null = null;
  let bestD = HIT;
  for (const a of placedArcs(strokes)) {
    const own = [strokes[a.index], ...(a.triplet ? tripletStrokes(a.p0, a.p3, a.above, a.height) : [])];
    for (const s of own) {
      for (let j = 0; j < s.points.length; j += 2) {
        const d = Math.hypot(s.points[j] - tx, s.points[j + 1] - ty);
        if (d <= bestD) {
          bestD = d;
          best = a;
        }
      }
    }
  }
  return best;
}

/** The page's strokes with the triplet "3" added to the arc, or removed from it. */
export function toggleTriplet(strokes: Stroke[], arc: PlacedArc): Stroke[] {
  const three = tripletStrokes(arc.p0, arc.p3, arc.above, arc.height);
  const result = strokes.slice();
  if (arc.triplet) result.splice(arc.index + 2, three.length);
  else result.splice(arc.index + 2, 0, ...three);
  return result;
}
