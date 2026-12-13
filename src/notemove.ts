/**
 * Moving a placed note: the head, with its dot, its stem and the stem's flags. While
 * the note moves it follows the pen. When it is dropped it snaps to a line or space,
 * and its ledger lines are made again for the new place.
 */
import { flagsOf, placedStems } from './flags';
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
  for (const stem of placedStems(strokes)) {
    const j = joint(head, stem.up);
    if (Math.abs(stem.x - j.x) <= SAME && Math.abs(stem.joinY - j.y) <= SAME) {
      moving.push(stem.index, ...flagsOf(strokes, stem));
      break;
    }
  }
  const ledgers = ledgerLines(score, pageIndex, note.x, note.y)
    .map(want => strokes.findIndex(s => same(s, want)))
    .filter(i => i >= 0);
  return { x: note.x, y: note.y, moving, ledgers, head: note.head };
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
  return strokes.map((s, i) => (moved.has(i) ? shift(s, dx, dy) : s));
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
  const out: Stroke[] = [];
  strokes.forEach((s, i) => {
    if (ledgers.has(i)) return;
    out.push(moving.has(i) ? shift(s, dx, sy) : s);
    if (i === parts.head) out.push(...ledgerLines(score, pageIndex, parts.x + dx, y));
  });
  return out;
}
