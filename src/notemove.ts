/**
 * Moving a placed note: the head, with its dot, its stem and the stem's flags. While
 * the note moves it follows the pen. When it is dropped it snaps to a line or space,
 * and its ledger lines are made again for the new place. A beam on its stem is drawn
 * again from the moved stem tip to the tip of the stem at its other end.
 */
import { beamStrokes, placedBeams } from './beams';
import { flagsOf, placedStems, type Stem } from './flags';
import { ledgerLines, snapToStave } from './layout';
import type { Score, Stroke } from './model';
import { findHead, findNoteAt } from './notes';
import { joint } from './stems';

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
  /** The beams on its stem: their places in the stroke list, from the one at the tips, and the stem at the other end. */
  beams: { places: number[]; other: Stem }[];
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
  const beams = stem
    ? placedBeams(strokes)
        .filter(b => b.left.index === stem.index || b.right.index === stem.index)
        .map(b => ({ places: [b.index, ...b.added], other: b.left.index === stem.index ? b.right : b.left }))
    : [];
  const ledgers = ledgerLines(score, pageIndex, note.x, note.y)
    .map(want => strokes.findIndex(s => same(s, want)))
    .filter(i => i >= 0);
  return { x: note.x, y: note.y, moving, ledgers, head: note.head, stem, beams };
}

/** The beams on the note's stem after the stem moved by (dx, dy), by their places in the stroke list. */
function movedBeams(parts: NoteParts, dx: number, dy: number): Map<number, Stroke> {
  const out = new Map<number, Stroke>();
  if (!parts.stem) return out;
  const stem = { ...parts.stem, x: parts.stem.x + dx, joinY: parts.stem.joinY + dy, tipY: parts.stem.tipY + dy };
  for (const b of parts.beams) {
    const strokes = beamStrokes(stem, b.other, b.places.length);
    b.places.forEach((place, k) => out.set(place, strokes[k]));
  }
  return out;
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
  const beams = movedBeams(parts, dx, dy);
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
  const beams = movedBeams(parts, dx, sy);
  const out: Stroke[] = [];
  strokes.forEach((s, i) => {
    if (ledgers.has(i)) return;
    out.push(beams.get(i) ?? (moving.has(i) ? shift(s, dx, sy) : s));
    if (i === parts.head) out.push(...ledgerLines(score, pageIndex, parts.x + dx, y));
  });
  return out;
}
