/**
 * Turns a line drawn from the tip of one stem to the tip of another into a straight
 * beam. A tap on a beam adds beams: one for eighths, two for sixteenths, three for
 * 32nds, and back to one. Like stems, beams are ordinary strokes, found by their exact
 * position at the stem tips. Sizes are page units (mm).
 */
import { placedStems, type Stem } from './flags';
import { STAVE_SPACE as S } from './layout';
import type { Stroke } from './model';
import { pointsOf, toSegment } from './shape';
import { STEM_WIDTH } from './stems';

const BEAM_WIDTH = 0.5 * S;
/** How far each end of the drawn line may be from a stem tip. */
const REACH = 0.75 * S;
const MIN_LENGTH = 2 * S;
/** Each added beam sits this much nearer the note heads: a beam and a quarter space of gap. */
const BEAM_STEP = 0.75 * S;
const MAX_BEAMS = 3;
/** How close to a beam a tap must land. */
const HIT = 0.7;
/** The score file keeps points to 0.01 mm. */
const SAME = 0.02;
/** The round ends reach the outer edges of the stems. */
const INSET = BEAM_WIDTH / 2 - STEM_WIDTH / 2;

/** Beam k (0 is at the tips) between two stems. It lies inside the stems' length. */
function beamLine(left: Stem, right: Stem, k: number): Stroke {
  const y = (s: Stem) => s.tipY + (s.up ? 1 : -1) * (BEAM_WIDTH / 2 + k * BEAM_STEP);
  return { width: BEAM_WIDTH, points: [left.x + INSET, y(left), right.x - INSET, y(right)] };
}

function same(a: Stroke, b: Stroke): boolean {
  return a.width === b.width && a.points.length === b.points.length && a.points.every((v, i) => Math.abs(v - b.points[i]) <= SAME);
}

/** The stem whose tip is closest to p, within reach. */
function stemNear(stems: Stem[], x: number, y: number): Stem | null {
  let best: Stem | null = null;
  let bestD = REACH;
  for (const s of stems) {
    const d = Math.hypot(s.x - x, s.tipY - y);
    if (d <= bestD) {
      best = s;
      bestD = d;
    }
  }
  return best;
}

/**
 * The beam that a drawn line stands for, or null to keep the line as drawn. The line is
 * straight, no steeper than 45 degrees, and runs from one stem tip to another. The beam
 * lies inside the stems' length: below the tips of up stems, above the tips of down stems.
 */
export function beamFor(line: Stroke, pageStrokes: Stroke[]): Stroke | null {
  const pts = pointsOf(line);
  if (pts.length < 2) return null;
  const a = pts[0];
  const b = pts[pts.length - 1];
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (length < MIN_LENGTH || Math.abs(b.y - a.y) > Math.abs(b.x - a.x)) return null;
  const bend = Math.max(...pts.map(p => Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / length));
  if (bend > Math.max(0.6, 0.08 * length)) return null;

  const stems = placedStems(pageStrokes);
  const s1 = stemNear(stems, a.x, a.y);
  const s2 = stemNear(stems, b.x, b.y);
  if (!s1 || !s2 || s1.index === s2.index) return null;
  const [left, right] = s1.x <= s2.x ? [s1, s2] : [s2, s1];
  return beamLine(left, right, 0);
}

export interface PlacedBeam {
  /** The place of the first beam in the page's stroke list. */
  index: number;
  left: Stem;
  right: Stem;
  beams: number;
  /** The places of the added beams in the page's stroke list. */
  added: number[];
}

/** The placed beams on a page, each with the beams added to it. */
function placedBeams(strokes: Stroke[]): PlacedBeam[] {
  const stems = placedStems(strokes);
  const out: PlacedBeam[] = [];
  strokes.forEach((s, index) => {
    if (s.width !== BEAM_WIDTH || s.points.length !== 4) return;
    for (const left of stems) {
      for (const right of stems) {
        if (left.index === right.index || !same(s, beamLine(left, right, 0))) continue;
        const added: number[] = [];
        for (let k = 1; k < MAX_BEAMS; k++) {
          const want = beamLine(left, right, k);
          const i = strokes.findIndex(t => same(t, want));
          if (i < 0) break;
          added.push(i);
        }
        out.push({ index, left, right, beams: 1 + added.length, added });
        return;
      }
    }
  });
  return out;
}

/** The placed beam under a tap, or null. A tap on any of its beams counts. */
export function findBeamAt(strokes: Stroke[], tx: number, ty: number): PlacedBeam | null {
  let best: PlacedBeam | null = null;
  let bestD = HIT + BEAM_WIDTH / 2;
  for (const b of placedBeams(strokes)) {
    for (const i of [b.index, ...b.added]) {
      const p = strokes[i].points;
      const d = toSegment({ x: tx, y: ty }, { x: p[0], y: p[1] }, { x: p[2], y: p[3] });
      if (d <= bestD) {
        best = b;
        bestD = d;
      }
    }
  }
  return best;
}

/** The page's strokes with one more beam, and after three, back to one. */
export function changeBeams(strokes: Stroke[], beam: PlacedBeam): Stroke[] {
  const removed = new Set(beam.added);
  const result = strokes.filter((_, i) => !removed.has(i));
  const index = beam.index - beam.added.filter(i => i < beam.index).length;
  const next = (beam.beams % MAX_BEAMS) + 1;
  const added = Array.from({ length: next - 1 }, (_, k) => beamLine(beam.left, beam.right, k + 1));
  result.splice(index + 1, 0, ...added);
  return result;
}
