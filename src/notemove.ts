/**
 * Moving a placed note: the head, with its dot, its stem and the stem's flags. While
 * the note moves it follows the pen. When it is dropped it snaps to a line or space,
 * and its ledger lines are made again for the new place. A beam on its stem is drawn
 * again from the moved stem tip to the tip of the stem at its other end.
 *
 * Moving the tip of a placed stem makes the stem longer or shorter. Its flags and beams
 * follow the tip.
 */
import { beamStrokes, placedBeams, stemsBetween, stemToLine, tipLineAt } from './beams';
import { flagsOf, flagStroke, placedStems, type Stem } from './flags';
import { ledgerLines, snapToStave, STAVE_SPACE as S } from './layout';
import type { Score, Stroke } from './model';
import { findHead, findNoteAt } from './notes';
import { joint, stemTip } from './stems';

const SAME = 0.03;

export interface NoteParts {
  /** The head's center. */
  x: number;
  y: number;
  /** The places in the stroke list of the head, its dot, its stem and the stem's flags. */
  moving: number[];
  /** The places of its ledger lines. They are made again when the note is dropped. */
  ledgers: number[];
  head: number;
  /** The note's stem, or null. */
  stem: Stem | null;
  /** The beams on its stem. */
  beams: BeamOn[];
  /** The two end stems of the beam that holds its stem from between them, or null. */
  under: { left: Stem; right: Stem } | null;
}

/** Beams on a stem: their places in the stroke list, from the one at the tips, the stem at the other end, and the stems between whose tips are on the beam. */
export interface BeamOn {
  places: number[];
  other: Stem;
  between: Stem[];
}

function same(a: Stroke, b: Stroke): boolean {
  return a.width === b.width && a.points.length === b.points.length && a.points.every((v, i) => Math.abs(v - b.points[i]) <= SAME);
}

/** The parts of the placed note under (x, y), or null. */
export function noteParts(strokes: Stroke[], score: Score, pageIndex: number, x: number, y: number): NoteParts | null {
  const note = findNoteAt(strokes, x, y);
  if (!note) return null;
  const head = findHead(strokes[note.head])!;
  const moving = [note.head];
  if (note.dot !== null) moving.push(note.dot);
  let stem: Stem | null = null;
  for (const s of placedStems(strokes)) {
    const j = joint(head, s.up);
    if (Math.abs(s.x - j.x) <= SAME && Math.abs(s.joinY - j.y) <= SAME) {
      stem = s;
      moving.push(s.index, ...flagsOf(strokes, s));
      break;
    }
  }
  const beams = stem ? beamsOn(strokes, stem) : [];
  const stems = placedStems(strokes);
  const holding = stem && placedBeams(strokes).find(b => stemsBetween(stems, b.left, b.right, SAME).some(st => st.index === stem!.index));
  const under = holding ? { left: holding.left, right: holding.right } : null;
  const ledgers = ledgerLines(score, pageIndex, note.x, note.y)
    .map(want => strokes.findIndex(s => same(s, want)))
    .filter(i => i >= 0);
  return { x: note.x, y: note.y, moving, ledgers, head: note.head, stem, beams, under };
}

function beamsOn(strokes: Stroke[], stem: Stem): BeamOn[] {
  const stems = placedStems(strokes);
  return placedBeams(strokes)
    .filter(b => b.left.index === stem.index || b.right.index === stem.index)
    .map(b => ({ places: [b.index, ...b.added], other: b.left.index === stem.index ? b.right : b.left, between: stemsBetween(stems, b.left, b.right, SAME) }));
}

/** The beams on a stem whose tip is now at moved, by their places in the stroke list. The stems between follow the beam. */
function beamsFollow(strokes: Stroke[], moved: Stem, beams: BeamOn[]): Map<number, Stroke> {
  const out = new Map<number, Stroke>();
  for (const b of beams) {
    beamStrokes(moved, b.other, b.places.length).forEach((beam, k) => out.set(b.places[k], beam));
    for (const st of b.between) {
      const joined = stemToLine(strokes[st.index], st, moved, b.other);
      if (joined) out.set(st.index, joined);
    }
  }
  return out;
}

/** The beams on the note's stem after the stem moved by (dx, dy), and the stems between, by their places in the stroke list. */
function movedBeams(strokes: Stroke[], parts: NoteParts, dx: number, dy: number): Map<number, Stroke> {
  if (!parts.stem) return new Map();
  if (parts.under) {
    // A note under a beam keeps its stem on the beam: the stem gets longer or shorter.
    const { left, right } = parts.under;
    const x = parts.stem.x + dx;
    const joinY = parts.stem.joinY + dy;
    const tipY = Math.round(tipLineAt(left, right, x) * 100) / 100;
    const length = parts.stem.up ? joinY - tipY : tipY - joinY;
    if (x <= left.x || x >= right.x || length <= 0) return new Map();
    return new Map([[parts.stem.index, { width: strokes[parts.stem.index].width, points: [x, joinY, x, tipY] }]]);
  }
  const stem = { ...parts.stem, x: parts.stem.x + dx, joinY: parts.stem.joinY + dy, tipY: parts.stem.tipY + dy };
  return beamsFollow(strokes, stem, parts.beams);
}

const shift = (s: Stroke, dx: number, dy: number): Stroke => ({ width: s.width, points: s.points.map((v, i) => v + (i % 2 ? dy : dx)) });

/** The strokes with the ones at the given places moved by (dx, dy). */
export function shiftStrokes(strokes: Stroke[], places: Iterable<number>, dx: number, dy: number): Stroke[] {
  const moved = new Set(places);
  return strokes.map((s, i) => (moved.has(i) ? shift(s, dx, dy) : s));
}

/** The strokes while the note moves by (dx, dy): its parts and ledger lines follow as they are. */
export function moveNote(strokes: Stroke[], parts: NoteParts, dx: number, dy: number): Stroke[] {
  const moved = new Set([...parts.moving, ...parts.ledgers]);
  const beams = movedBeams(strokes, parts, dx, dy);
  return strokes.map((s, i) => beams.get(i) ?? (moved.has(i) ? shift(s, dx, dy) : s));
}

/**
 * The strokes after the note is dropped (dx, dy) from where it was: it snaps to the
 * nearest line or space, and gets the ledger lines of its new place.
 */
export function dropNote(strokes: Stroke[], parts: NoteParts, dx: number, dy: number, score: Score, pageIndex: number): Stroke[] {
  const y = snapToStave(score, pageIndex, parts.y + dy);
  const sy = y - parts.y;
  const moving = new Set(parts.moving);
  const ledgers = new Set(parts.ledgers);
  const beams = movedBeams(strokes, parts, dx, sy);
  const out: Stroke[] = [];
  strokes.forEach((s, i) => {
    if (ledgers.has(i)) return;
    out.push(beams.get(i) ?? (moving.has(i) ? shift(s, dx, sy) : s));
    if (i === parts.head) out.push(...ledgerLines(score, pageIndex, parts.x + dx, y));
  });
  return out;
}

/** A placed stem held at its tip: the stem, the places of its flags, and the beams on it. */
export interface TipParts {
  stem: Stem;
  flags: number[];
  beams: BeamOn[];
}

/** How near the tip of a stem the pen must be, across the stem and along it. */
const TIP_ACROSS = 0.6 * S;
const TIP_ALONG = 0.75 * S;

/** The placed stem whose tip is under (x, y), or null. */
export function stemTipAt(strokes: Stroke[], x: number, y: number): TipParts | null {
  let best: Stem | null = null;
  let bestGap = Infinity;
  for (const s of placedStems(strokes)) {
    const across = Math.abs(x - s.x);
    const along = Math.abs(y - s.tipY);
    if (across > TIP_ACROSS || along > TIP_ALONG || Math.hypot(across, along) >= bestGap) continue;
    best = s;
    bestGap = Math.hypot(across, along);
  }
  return best && { stem: best, flags: flagsOf(strokes, best), beams: beamsOn(strokes, best) };
}

/** The strokes with the stem's tip moved up or down by dy. The stem keeps between the shortest and the longest length. */
export function moveStemTip(strokes: Stroke[], parts: TipParts, dy: number): Stroke[] {
  const { stem } = parts;
  const tipY = stemTip(stem.joinY, stem.tipY + dy, stem.up);
  const out = strokes.slice();
  const [x, joinY, x2] = strokes[stem.index].points;
  out[stem.index] = { width: strokes[stem.index].width, points: [x, joinY, x2, tipY] };
  parts.flags.forEach((place, k) => (out[place] = flagStroke(stem.up, stem.x, tipY, k)));
  for (const [place, stroke] of beamsFollow(strokes, { ...stem, tipY }, parts.beams)) out[place] = stroke;
  return out;
}
