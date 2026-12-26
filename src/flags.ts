/**
 * Flags on a stem. A tap on a placed stem adds an eighth flag, a second tap makes it a
 * sixteenth (two flags), and a third removes the flags. Stems and flags are ordinary
 * strokes, found by their exact shape. Sizes are page units (mm).
 */
import { STAVE_SPACE as S } from './layout';
import type { Stroke } from './model';
import { cubic } from './shape';
import { LONGEST_BEAMED_STEM, SHORTEST_STEM, STEM_WIDTH } from './stems';

const FLAG_WIDTH = 0.5;
/** The second flag sits this far from the first, toward the note head. */
const FLAG_GAP = 0.75 * S;
/** How close to the stem a tap must land, sideways. Less than the gap to a chord note's center. */
const HIT = 0.7;
/** The score file keeps points to 0.01 mm. */
const SAME = 0.02;

export interface PlacedStem {
  /** The place of the stem in the page's stroke list. */
  index: number;
  x: number;
  tipY: number;
  /** An up stem has its tip at the top and its flags hang down from it. */
  up: boolean;
  flags: number;
  /** The places of its flags in the page's stroke list. */
  flagIndexes: number[];
}

/** Flag k of a stem: it leaves the tip to the right and bends toward the head. */
export function flagStroke(up: boolean, x: number, tipY: number, k: number): Stroke {
  const d = up ? 1 : -1;
  const y0 = tipY + d * k * FLAG_GAP;
  const p = (dx: number, dy: number) => ({ x: x + dx * S, y: y0 + d * dy * S });
  return { width: FLAG_WIDTH, points: cubic(p(0, 0), p(0.15, 0.8), p(1.2, 1.05), p(0.8, 2.4)) };
}

function same(a: Stroke, b: Stroke): boolean {
  return a.width === b.width && a.points.length === b.points.length && a.points.every((v, i) => Math.abs(v - b.points[i]) <= SAME);
}

export interface Stem {
  index: number;
  x: number;
  joinY: number;
  tipY: number;
  up: boolean;
}

/** The stems that the app placed on a page, found by their exact shape. */
export function placedStems(strokes: Stroke[]): Stem[] {
  const out: Stem[] = [];
  strokes.forEach((s, index) => {
    if (s.width !== STEM_WIDTH || s.points.length !== 4) return;
    // A stem runs from where it joins the head to its tip.
    const [x, joinY, x2, tipY] = s.points;
    const length = Math.abs(tipY - joinY);
    if (Math.abs(x - x2) > SAME || length < SHORTEST_STEM - SAME || length > LONGEST_BEAMED_STEM + SAME) return;
    out.push({ index, x, joinY, tipY, up: tipY < joinY });
  });
  return out;
}

/** The places of a stem's flags in the page's stroke list. */
export function flagsOf(strokes: Stroke[], stem: Stem): number[] {
  const out: number[] = [];
  for (let k = 0; k < 2; k++) {
    const want = flagStroke(stem.up, stem.x, stem.tipY, k);
    const i = strokes.findIndex(f => same(f, want));
    if (i < 0) break;
    out.push(i);
  }
  return out;
}

/** The placed stem under a tap, with its flags, or null. */
export function findStemAt(strokes: Stroke[], tx: number, ty: number): PlacedStem | null {
  let best: PlacedStem | null = null;
  let bestGap = Infinity;
  for (const { index, x, joinY, tipY, up } of placedStems(strokes)) {
    const gap = Math.abs(tx - x);
    if (gap > HIT || ty < Math.min(joinY, tipY) - 0.5 || ty > Math.max(joinY, tipY) + 0.5 || gap >= bestGap) continue;
    const flagIndexes = flagsOf(strokes, { index, x, joinY, tipY, up });
    best = { index, x, tipY, up, flags: flagIndexes.length, flagIndexes };
    bestGap = gap;
  }
  return best;
}

/** The page's strokes with the stem's flags changed: none, one, two, and back to none. */
export function changeFlags(strokes: Stroke[], stem: PlacedStem): Stroke[] {
  const removed = new Set(stem.flagIndexes);
  const result = strokes.filter((_, i) => !removed.has(i));
  const index = stem.index - stem.flagIndexes.filter(i => i < stem.index).length;
  const next = (stem.flags + 1) % 3;
  const flags = Array.from({ length: next }, (_, k) => flagStroke(stem.up, stem.x, stem.tipY, k));
  result.splice(index + 1, 0, ...flags);
  return result;
}
