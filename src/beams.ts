/**
 * Turns a line drawn across the stems of two or more notes into a straight beam. The
 * stems get longer or shorter to end at the beam. A tap on a beam adds beams: one for
 * eighths, two for sixteenths, three for 32nds, and back to one. Like stems, beams are
 * ordinary strokes, found by their exact position at the stem tips. Sizes are page
 * units (mm).
 */
import { flagsOf, placedStems, type Stem } from './flags';
import { STAVE_SPACE as S } from './layout';
import type { Stroke } from './model';
import { pointsOf, toSegment, type Pt } from './shape';
import { FILLED_WIDTH, findHead, type Head } from './notes';
import { joint, LONGEST_BEAMED_STEM, LONGEST_STEM, SHORTEST_STEM, STEM_WIDTH } from './stems';

const BEAM_WIDTH = 0.5 * S;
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

/** A note dragged under a beam may shorten its stem to this. */
const SHORTEST_UNDER_BEAM = 1 * S;

/** A stem's stroke with its tip on the line of the tips of stems a and b, or null when that would make it too short or too long. */
export function stemToLine(stroke: Stroke, stem: Stem, a: Stem, b: Stem): Stroke | null {
  const [x, joinY, x2] = stroke.points;
  const tipY = Math.round(tipLineAt(a, b, x) * 100) / 100;
  const length = stem.up ? joinY - tipY : tipY - joinY;
  if (length < SHORTEST_UNDER_BEAM || length > LONGEST_BEAMED_STEM) return null;
  return { width: stroke.width, points: [x, joinY, x2, tipY] };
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

function same(a: Stroke, b: Stroke): boolean {
  return a.width === b.width && a.points.length === b.points.length && a.points.every((v, i) => Math.abs(v - b.points[i]) <= SAME);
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

/** Two stems closer than this are not joined: less than the width of a head. */
const MIN_SPAN = 1.2 * S;
/** Nearer a head than this, a line goes through the head and not across its stem. */
const CLEAR_OF_HEAD = 0.6 * S;
/** How far past a stem's tip a line may pass and still count as drawn across that stem. */
const PAST_TIP = 2 * S;
/** A line within these distances of the tips of its outer stems, past them and toward the heads, runs from tip to tip. */
const TIP_PAST = 0.75 * S;
const TIP_TOWARD_HEAD = 1.5 * S;
/** A line may stop this far before a stem. Between notes far apart it may stop earlier: at a third of the gap, up to the most. */
const SHORT_BY = 0.6 * S;
const SHORT_BY_MOST = 1.5 * S;
/** A line this near both outer tips leaves them where they are, when it is also this parallel to the line between them. */
const KEEP_TIPS = 0.75 * S;
const KEEP_TIPS_SLANT = 0.5 * S;
/** A line that rises less than this, or less than this share of its width, is meant to be level. */
const LEVEL = 0.4 * S;
const LEVEL_SHARE = 0.05;
/** How near a stem's line a head must be to count as that stem's note: the other heads of a chord. */
const ON_STEM = 0.1;
/** Two notes in one column with more than this between them are on two staves. */
const OTHER_STAVE = 5 * S;

/** The straight line that a drawn stroke stands for: its height at any x, and where the stroke starts and ends sideways. */
interface DrawnLine {
  x0: number;
  x1: number;
  at(x: number): number;
}

/** The drawn stroke as a line, or null when it is steep, curved or goes back and forth. */
function straightLine(stroke: Stroke): DrawnLine | null {
  const pts = pointsOf(stroke);
  if (pts.length < 2) return null;
  const x0 = Math.min(...pts.map(p => p.x));
  const x1 = Math.max(...pts.map(p => p.x));
  if (x1 - x0 < SHORT_BY) return null;
  // Heights at even steps sideways, without the two ends, so a hook up a stem does not count.
  const N = 24;
  const even: Pt[] = [];
  for (let i = 0; i <= N; i++) {
    const x = x0 + ((x1 - x0) * i) / N;
    const k = pts.findIndex((p, j) => j > 0 && Math.min(p.x, pts[j - 1].x) <= x + 1e-9 && Math.max(p.x, pts[j - 1].x) >= x - 1e-9);
    const a = pts[k - 1];
    const b = pts[k];
    even.push({ x, y: a.x === b.x ? a.y : a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x) });
  }
  const inner = even.slice(1, -1);
  const mx = (x0 + x1) / 2;
  const my = inner.reduce((sum, p) => sum + p.y, 0) / inner.length;
  const slope = inner.reduce((sum, p) => sum + (p.x - mx) * (p.y - my), 0) / inner.reduce((sum, p) => sum + (p.x - mx) ** 2, 0);
  if (Math.abs(slope) > 1) return null;

  const [a, b] = [inner[0], inner[inner.length - 1]];
  const chord = Math.hypot(b.x - a.x, b.y - a.y);
  const bend = Math.max(...inner.map(p => Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / chord));
  if (bend > Math.max(1, 0.15 * chord)) return null;
  const drawn = pts.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - pts[i].x, p.y - pts[i].y), 0);
  if (drawn - (x1 - x0) * Math.hypot(1, slope) > Math.max(2 * S, 0.35 * chord)) return null;
  return { x0, x1, at: x => my + slope * (x - mx) };
}

/** A note that a new beam holds. */
interface Held {
  /** The place of its stem in the page's stroke list, or null for a note that gets a stem. */
  index: number | null;
  x: number;
  joinY: number;
  /** Where the stem leaves its last head: a chord's stem runs past the head it joins. */
  clearY: number;
  /** The tip it has now, or null without a stem. */
  tipY: number | null;
  up: boolean;
}

/** How far y is from the note's last head, along its stem. Negative on the other side of the head. */
const reach = (n: Held, y: number) => (n.up ? n.clearY - y : y - n.clearY);
/** How far y is past the note's tip. Negative toward the head. */
const pastTip = (n: Held, y: number) => (n.tipY === null ? 0 : n.up ? n.tipY - y : y - n.tipY);

/** Every note on the page that a beam could hold: those with a stem, and filled heads without one, as if their stem went up or down. */
function beamable(strokes: Stroke[], stems: Stem[], up: boolean): Held[] {
  const heads = strokes.map(findHead).filter((h): h is Head => h !== null);
  const stemmed = stems.filter(st => st.up === up).map((st): Held => {
    let clearY = st.joinY;
    for (const h of heads) {
      const j = joint(h, up);
      const along = up ? st.joinY - j.y : j.y - st.joinY;
      if (Math.abs(j.x - st.x) > ON_STEM || along < 0 || along > Math.abs(st.tipY - st.joinY)) continue;
      clearY = up ? Math.min(clearY, j.y) : Math.max(clearY, j.y);
    }
    return { index: st.index, x: st.x, joinY: st.joinY, clearY, tipY: st.tipY, up };
  });
  const bare = heads
    .filter(h => h.stroke.width === FILLED_WIDTH)
    .filter(h => ![true, false].some(way => {
      const j = joint(h, way);
      return stems.some(st => Math.abs(st.x - j.x) <= ON_STEM && j.y >= Math.min(st.joinY, st.tipY) - S && j.y <= Math.max(st.joinY, st.tipY) + S);
    }))
    .map((h): Held => {
      const j = joint(h, up);
      const y = Math.round(j.y * 100) / 100;
      return { index: null, x: Math.round(j.x * 100) / 100, joinY: y, clearY: y, tipY: null, up };
    });
  return [...stemmed, ...bare];
}

const byX = (a: Held, b: Held) => a.x - b.x;

/** The notes with stems on one side that the line joins, left to right. It must be drawn across at least one of their stems. */
function notesAcross(line: DrawnLine, all: Held[]): Held[] {
  const across = all.filter(n => {
    const y = line.at(n.x);
    return n.index !== null && reach(n, y) >= CLEAR_OF_HEAD && pastTip(n, y) <= PAST_TIP;
  });
  if (across.length === 0) return [];
  // A stem at an end may be shorter, as long as it can grow to the line.
  const inReach = all.filter(n => n.index !== null && reach(n, line.at(n.x)) >= CLEAR_OF_HEAD && reach(n, line.at(n.x)) <= LONGEST_STEM);
  // Where each end of the line counts as drawn to: the next stem, when the line stops just before it.
  const reached = (end: number, side: 1 | -1) => {
    const nearest = (way: 1 | -1) => inReach.filter(n => (n.x - end) * way >= 0).sort((a, b) => (a.x - b.x) * way)[0];
    const next = nearest(side);
    if (!next) return end;
    const before = nearest(side > 0 ? -1 : 1);
    const share = before ? Math.min(SHORT_BY_MOST, (next.x - before.x) * side / 3) : 0;
    return (next.x - end) * side <= Math.max(SHORT_BY, share) ? next.x : end;
  };
  const left = reached(line.x0, -1);
  const right = reached(line.x1, 1);
  const held = across.filter(n => n.x >= left && n.x <= right);
  if (held.length === 0) return [];

  // The other notes under the line: with a short stem, or with none.
  const [first, last] = [Math.min(...held.map(n => n.x)), Math.max(...held.map(n => n.x))];
  const others = all
    .filter(n => !held.includes(n) && n.x >= left && n.x <= right)
    .map(n => ({ n, far: reach(n, line.at(n.x)) }))
    .filter(({ n, far }) => far >= SHORTEST_UNDER_BEAM && far <= (n.x > first && n.x < last ? LONGEST_BEAMED_STEM : LONGEST_STEM))
    .sort((a, b) => a.far - b.far);
  for (const { n } of others) {
    if (!held.some(o => Math.abs(o.x - n.x) <= S && Math.abs(o.clearY - n.clearY) > OTHER_STAVE)) held.push(n);
  }
  return held.sort(byX);
}

/**
 * The page's strokes after a line is drawn across stems, or null when the line is no
 * beam. The beam lies where the line was drawn, and every stem it holds ends at it. A
 * filled head under the line with no stem gets one. When a stem would be too short, the
 * beam moves away from the heads. The notes lose their flags. Notes that already have a
 * beam take it into the new one, and a second line across the same notes adds a beam.
 * atTips: take only a line that runs from tip to tip.
 */
export function beamAcross(stroke: Stroke, strokes: Stroke[], atTips: boolean): Stroke[] | null {
  const line = straightLine(stroke);
  if (!line) return null;
  const stems = placedStems(strokes);
  if (stems.length === 0) return null;
  const sides = [true, false].map(up => notesAcross(line, beamable(strokes, stems, up)));
  let held = sides[0].length >= sides[1].length ? sides[0] : sides[1];
  // One up stem and one down stem: the beam lies between their heads.
  if (held.length < 2) held = sides.flat().sort(byX);
  if (held.length < 2) return null;

  const drawnAcross = held[held.length - 1].x - held[0].x;
  if (line.x1 - line.x0 - drawnAcross > Math.max(drawnAcross, 3 * S)) return null;   // most of it is past the notes
  if (atTips) {
    const near = (n: Held) => n.tipY !== null && pastTip(n, line.at(n.x)) <= TIP_PAST && pastTip(n, line.at(n.x)) >= -TIP_TOWARD_HEAD;
    if (!near(held[0]) || !near(held[held.length - 1])) return null;
  }

  // The beams that these notes have.
  const old = placedBeams(strokes).map(beam => ({ beam, on: [beam.left, ...stemsBetween(stems, beam.left, beam.right, SAME), beam.right] }));
  const absorbed = new Set<PlacedBeam>();
  const holds = (st: Stem) => held.some(n => n.index === st.index);
  for (const { beam, on } of old) {
    if (!held.every(n => on.some(st => st.index === n.index))) continue;
    return holds(beam.left) && holds(beam.right) && beam.beams < MAX_BEAMS ? changeBeams(strokes, beam) : null;
  }
  for (let grown = true; grown; ) {
    grown = false;
    for (const { beam, on } of old) {
      if (absorbed.has(beam) || !on.some(holds)) continue;
      absorbed.add(beam);
      grown = true;
      for (const up of [true, false]) held.push(...beamable(strokes, stems, up).filter(n => on.some(st => st.index === n.index) && !held.some(o => o.index === n.index)));
    }
  }
  held.sort(byX);
  const count = absorbed.size ? Math.min(...[...absorbed].map(b => b.beams)) : 1;

  const first = held[0];
  const last = held[held.length - 1];
  if (last.x - first.x < MIN_SPAN) return null;
  // The drawn line is the middle of the beam. The tips are at its outer edge.
  const outer = (n: Held) => (n.up ? -BEAM_WIDTH / 2 : BEAM_WIDTH / 2);
  let y0 = line.at(first.x) + outer(first);
  let y1 = line.at(last.x) + outer(last);
  const off = [first, last].map(n => (n.tipY === null ? Infinity : line.at(n.x) - n.tipY));
  if (off.every(d => Math.abs(d) <= KEEP_TIPS) && Math.abs(off[0] - off[1]) <= KEEP_TIPS_SLANT) {
    [y0, y1] = [first.tipY!, last.tipY!];
  } else if (first.up === last.up && Math.abs(y1 - y0) <= Math.max(LEVEL, LEVEL_SHARE * (last.x - first.x))) {
    y0 = y1 = (y0 + y1) / 2;
  }
  // Out from the heads, until the shortest stem is long enough.
  if (held.every(n => n.up === first.up)) {
    const short = Math.max(0, ...held.map(n => SHORTEST_STEM - reach(n, y0 + ((y1 - y0) * (n.x - first.x)) / (last.x - first.x))));
    y0 += first.up ? -short : short;
    y1 += first.up ? -short : short;
  }

  const ends = [{ n: first, y: y0 }, { n: last, y: y1 }].map(({ n, y }): Stem => ({ index: n.index ?? -1, x: n.x, joinY: n.joinY, tipY: Math.round(y * 100) / 100, up: n.up }));
  const out = strokes.slice();
  const gone = new Set([...absorbed].flatMap(b => [b.index, ...b.added]));
  const added: Stroke[] = [];
  for (const n of held) {
    const end = n === first ? ends[0] : n === last ? ends[1] : null;
    const tipY = end ? end.tipY : Math.round(tipLineAt(ends[0], ends[1], n.x) * 100) / 100;
    if (reach(n, tipY) < SHORTEST_STEM - SAME || Math.abs(tipY - n.joinY) > LONGEST_BEAMED_STEM) return null;
    if (n.index === null) {
      added.push({ width: STEM_WIDTH, points: [n.x, n.joinY, n.x, tipY] });
      continue;
    }
    const stem = stems.find(st => st.index === n.index)!;
    flagsOf(strokes, stem).forEach(i => gone.add(i));
    const [x, joinY, x2, was] = strokes[n.index].points;
    if (tipY !== was) out[n.index] = { width: strokes[n.index].width, points: [x, joinY, x2, tipY] };
  }
  return [...out.filter((_, i) => !gone.has(i)), ...added, ...beamStrokes(ends[0], ends[1], count)];
}
