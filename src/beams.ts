/**
 * Turns a line drawn from the tip of one stem to the tip of another into a straight
 * beam. A tap on a beam adds beams: one for eighths, two for sixteenths, three for
 * 32nds, and back to one. Like stems, beams are ordinary strokes, found by their exact
 * position at the stem tips. A stem between the two that ends near the beam is made
 * longer or shorter to meet it. Sizes are page units (mm).
 */
import { placedStems, type Stem } from './flags';
import { STAVE_SPACE as S } from './layout';
import type { Stroke } from './model';
import { pointsOf, toSegment } from './shape';
import { FILLED_WIDTH, findHead } from './notes';
import { joint, STEM_WIDTH } from './stems';

const BEAM_WIDTH = 0.5 * S;
/**
 * How far an end of the drawn line may be from a stem: across it, past its tip, and
 * along it toward the note head. A quick stroke often overshoots the tip or starts or
 * ends a little down the stem.
 */
const ACROSS = 0.6 * S;
const PAST_TIP = 0.75 * S;
const TOWARD_HEAD = 1.5 * S;
/** Each end is looked for in this part of the stroke, so a hook at the end does not count. PAST_TIP also limits how far the line may run on sideways past the outer stems. */
const END_PART = 0.35;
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

/** The beams between two stems, from the one at the tips toward the note heads. The left stem is the one further left. */
export function beamStrokes(a: Stem, b: Stem, count: number): Stroke[] {
  const [left, right] = a.x <= b.x ? [a, b] : [b, a];
  return Array.from({ length: count }, (_, k) => beamLine(left, right, k));
}

/** How far the tip of a stem between the beam's stems may be from the beam, to be joined to it. */
const MEET = 1.5 * S;

/** Where the tips of the stems under a beam lie at x: on the straight line from one end stem's tip to the other's. */
export function tipLineAt(a: Stem, b: Stem, x: number): number {
  return a.tipY + ((b.tipY - a.tipY) * (x - a.x)) / (b.x - a.x || 1);
}

/** The stems strictly between stems a and b, on the same side of their heads, whose tips are at most reach from the line of the tips. */
export function stemsBetween(stems: Stem[], a: Stem, b: Stem, reach: number): Stem[] {
  const [left, right] = a.x <= b.x ? [a, b] : [b, a];
  return stems.filter(
    s => s.up === a.up && s.x > left.x + SAME && s.x < right.x - SAME && Math.abs(s.tipY - tipLineAt(a, b, s.x)) <= reach,
  );
}

/**
 * How long a stem under a beam may be. A beam over a wide leap needs longer stems than a
 * lone note, so these limits are wider than the ones for a drawn stem. They keep a note of
 * another staff, or a note above an up beam, from being joined.
 */
const SHORTEST_UNDER_BEAM = 1 * S;
const LONGEST_UNDER_BEAM = 10 * S;

/** The tip on the line of the tips of stems a and b for a stem that joins its head at (x, joinY), or null when the stem would be too short or too long. */
function tipOnLine(x: number, joinY: number, up: boolean, a: Stem, b: Stem): number | null {
  const tipY = Math.round(tipLineAt(a, b, x) * 100) / 100;
  const length = up ? joinY - tipY : tipY - joinY;
  return length < SHORTEST_UNDER_BEAM || length > LONGEST_UNDER_BEAM ? null : tipY;
}

/** A stem's stroke with its tip on the line of the tips of stems a and b, or null when that would make it too short or too long. */
export function stemToLine(stroke: Stroke, stem: Stem, a: Stem, b: Stem): Stroke | null {
  const [x, joinY, x2] = stroke.points;
  const tipY = tipOnLine(x, joinY, stem.up, a, b);
  return tipY === null ? null : { width: stroke.width, points: [x, joinY, x2, tipY] };
}

/** How near a stem's line a head must be to count as that stem's note: the second head of a chord. */
const ON_STEM = 0.1;

/**
 * The page's strokes with every note between stems a and b held by their beam: the stems
 * between, on the beam's side, reach the beam at any length they had. A filled head
 * between them with no stem gets one up to the beam. New stems come after the other strokes.
 */
export function joinStemsToBeam(strokes: Stroke[], a: Stem, b: Stem): Stroke[] {
  const out = strokes.slice();
  const stems = placedStems(strokes);
  for (const stem of stemsBetween(stems, a, b, Infinity)) out[stem.index] = stemToLine(strokes[stem.index], stem, a, b) ?? out[stem.index];
  const [left, right] = a.x <= b.x ? [a, b] : [b, a];
  for (const s of strokes) {
    const h = findHead(s);
    if (!h || s.width !== FILLED_WIDTH) continue;
    const hasStem = [true, false].some(up => {
      const j = joint(h, up);
      return stems.some(st => Math.abs(st.x - j.x) <= ON_STEM && j.y >= Math.min(st.joinY, st.tipY) - S && j.y <= Math.max(st.joinY, st.tipY) + S);
    });
    if (hasStem) continue;
    const j = joint(h, a.up);
    if (j.x <= left.x + SAME || j.x >= right.x - SAME) continue;
    const tipY = tipOnLine(j.x, j.y, a.up, a, b);
    if (tipY !== null) out.push({ width: STEM_WIDTH, points: [Math.round(j.x * 100) / 100, Math.round(j.y * 100) / 100, Math.round(j.x * 100) / 100, tipY] });
  }
  return out;
}

/**
 * A drawn stem whose tip is near a placed beam, between the beam's two stems, with its
 * tip moved onto the beam. Any other stem is returned as it is.
 */
export function stemToBeam(stroke: Stroke, pageStrokes: Stroke[]): Stroke {
  const [x, joinY, , tipY] = stroke.points;
  const stem: Stem = { index: -1, x, joinY, tipY, up: tipY < joinY };
  for (const beam of placedBeams(pageStrokes)) {
    if (stemsBetween([stem], beam.left, beam.right, MEET).length === 0) continue;
    const joined = stemToLine(stroke, stem, beam.left, beam.right);
    if (joined) return joined;
  }
  return stroke;
}

/** The stems that the beam stroke drawn by beamFor joins, as found on the page. */
export function beamEnds(beam: Stroke, pageStrokes: Stroke[]): [Stem, Stem] | null {
  const stems = placedStems(pageStrokes);
  for (const left of stems) for (const right of stems) if (left.index !== right.index && same(beam, beamLine(left, right, 0))) return [left, right];
  return null;
}

function same(a: Stroke, b: Stroke): boolean {
  return a.width === b.width && a.points.length === b.points.length && a.points.every((v, i) => Math.abs(v - b.points[i]) <= SAME);
}

type Point = { x: number; y: number };

/**
 * The stem that some point of pts[from..to] reaches, and that point: the stem nearest
 * to a point within reach of its tip end.
 */
function stemAtEnd(stems: Stem[], pts: Point[], from: number, to: number): { stem: Stem; at: number } | null {
  let best: { stem: Stem; at: number } | null = null;
  let bestScore = Infinity;
  for (let i = from; i <= to; i++) {
    const p = pts[i];
    for (const stem of stems) {
      const across = Math.abs(p.x - stem.x);
      const towardHead = (p.y - stem.tipY) * (stem.up ? 1 : -1);
      if (across > ACROSS || towardHead < -PAST_TIP || towardHead > TOWARD_HEAD) continue;
      const score = across + Math.abs(towardHead) / 2;
      if (score < bestScore) {
        best = { stem, at: i };
        bestScore = score;
      }
    }
  }
  return best;
}

/** The index of the point where the stroke has gone part of its length. */
function indexAt(pts: Point[], part: number): number {
  const steps = pts.slice(1).map((p, i) => Math.hypot(p.x - pts[i].x, p.y - pts[i].y));
  const goal = part * steps.reduce((sum, d) => sum + d, 0);
  let gone = 0;
  for (let i = 0; i < steps.length; i++) {
    gone += steps[i];
    if (gone >= goal) return i + 1;
  }
  return pts.length - 1;
}

export function beamFor(line: Stroke, pageStrokes: Stroke[]): Stroke | null {
  const pts = pointsOf(line);
  if (pts.length < 2) return null;
  const stems = placedStems(pageStrokes);
  if (stems.length < 2) return null;
  const first = stemAtEnd(stems, pts, 0, indexAt(pts, END_PART));
  const last = stemAtEnd(stems, pts, indexAt(pts, 1 - END_PART), pts.length - 1);
  if (!first || !last || first.stem.index === last.stem.index || first.at >= last.at) return null;

  const [left, right] = first.stem.x <= last.stem.x ? [first.stem, last.stem] : [last.stem, first.stem];
  const length = Math.hypot(right.x - left.x, right.tipY - left.tipY);
  if (length < MIN_LENGTH || Math.abs(right.tipY - left.tipY) > right.x - left.x) return null;

  // Straight enough between the two ends found; a hook past them does not count.
  const a = pts[first.at];
  const b = pts[last.at];
  const chord = Math.hypot(b.x - a.x, b.y - a.y);
  if (chord === 0) return null;
  const between = pts.slice(first.at, last.at + 1);
  const bend = Math.max(...between.map(p => Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / chord));
  if (bend > Math.max(1, 0.15 * chord)) return null;
  // A line that runs on well past the outer stems is something else.
  if (pts.some(p => p.x < left.x - PAST_TIP || p.x > right.x + PAST_TIP)) return null;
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
export function placedBeams(strokes: Stroke[]): PlacedBeam[] {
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
