/**
 * Note heads that a tap with the pen places. A tap on a placed note changes it to the next
 * kind: a dot is added, then the head becomes empty, then the empty head gets a dot, and
 * then the note is filled again. The heads are ordinary strokes,
 * so the eraser, undo, the file format and the PDF handle them with no special case.
 * Sizes are page units (mm).
 */
import { STAVE_SPACE } from './layout';
import type { Stroke } from './model';
import type { Tap } from './tap';

export type NoteKind = 'filled' | 'dotted' | 'empty' | 'dottedEmpty';

/** Half the width and half the height of a head. The head fits between two stave lines. */
const HEAD_RX = 0.62 * STAVE_SPACE;
const HEAD_RY = 0.47 * STAVE_SPACE;
/** Printed heads rise to the right. Negative, because page y goes down. */
const TILT = (-20 * Math.PI) / 180;
/** A filled head is a ring whose line is wider than its inner gap, so no hole is left. */
export const FILLED_WIDTH = HEAD_RY + 0.06;
export const EMPTY_WIDTH = 0.3;
const DOT_WIDTH = 0.4 * STAVE_SPACE;
/** From the head center to the dot center. */
const DOT_OFFSET = HEAD_RX + 0.4 * STAVE_SPACE + DOT_WIDTH / 2;
export const SAMPLES = 24;
/** Two points closer than this are the same point after the score file rounds them. */
const SAME = 0.02;

const REPEAT_MAX_GAP_MS = 450;
/** Less than one stave space, so a quick tap on the next note of a chord makes a new note. */
const REPEAT_MAX_DISTANCE = 0.75 * STAVE_SPACE;

/** A tilted ellipse whose ink, with the given line width, has the size of a head. */
export function head(x: number, y: number, width: number): Stroke {
  const rx = HEAD_RX - width / 2;
  const ry = HEAD_RY - width / 2;
  const cos = Math.cos(TILT);
  const sin = Math.sin(TILT);
  const points: number[] = [];
  // One point past the start, so that the smoothed outline closes with no gap.
  for (let i = 0; i <= SAMPLES + 1; i++) {
    const t = (i / SAMPLES) * Math.PI * 2;
    const ex = rx * Math.cos(t);
    const ey = ry * Math.sin(t);
    points.push(x + ex * cos - ey * sin, y + ex * sin + ey * cos);
  }
  return { width, points };
}

export function noteStrokes(kind: NoteKind, x: number, y: number): Stroke[] {
  const empty = kind === 'empty' || kind === 'dottedEmpty';
  const strokes = [head(x, y, empty ? EMPTY_WIDTH : FILLED_WIDTH)];
  if (kind === 'dotted' || kind === 'dottedEmpty') strokes.push({ width: DOT_WIDTH, points: [x + DOT_OFFSET, y] });
  return strokes;
}

const KINDS: NoteKind[] = ['filled', 'dotted', 'empty', 'dottedEmpty'];

/** The kind of note after a number of quick taps on the same spot. */
export function kindForTaps(taps: number): NoteKind {
  return KINDS[(Math.max(taps, 1) - 1) % KINDS.length];
}

export function nextKind(kind: NoteKind): NoteKind {
  return KINDS[(KINDS.indexOf(kind) + 1) % KINDS.length];
}

export interface Head {
  x: number;
  y: number;
  stroke: Stroke;
}

/**
 * The center of a head that a tap placed, or null. Only an exact copy of a placed head
 * counts, so a hand-drawn circle never gets a stem attached to it.
 */
export function findHead(s: Stroke): Head | null {
  if ((s.width !== FILLED_WIDTH && s.width !== EMPTY_WIDTH) || s.points.length !== (SAMPLES + 2) * 2) return null;
  let x = 0;
  let y = 0;
  for (let i = 0; i < SAMPLES; i++) {
    x += s.points[2 * i];
    y += s.points[2 * i + 1];
  }
  // The score file keeps points to 0.01 mm, so the center goes on that grid and the
  // comparison allows that rounding on both sides.
  x = Math.round((x / SAMPLES) * 100) / 100;
  y = Math.round((y / SAMPLES) * 100) / 100;
  const copy = head(x, y, s.width).points;
  for (let i = 0; i < copy.length; i++) if (Math.abs(copy[i] - s.points[i]) > SAME) return null;
  return { x, y, stroke: s };
}

/** The place of a head's dot in the page's strokes, or -1 when it has none. */
export function dotOf(strokes: Stroke[], h: Head): number {
  return strokes.findIndex(
    s => s.width === DOT_WIDTH && s.points.length === 2 && Math.abs(s.points[0] - (h.x + DOT_OFFSET)) <= SAME && Math.abs(s.points[1] - h.y) <= SAME,
  );
}

/** A placed note: its kind, its center, and the place of its head and dot in the page's strokes. */
export interface PlacedNote {
  kind: NoteKind;
  x: number;
  y: number;
  head: number;
  dot: number | null;
}

/** The placed note under a tap, or null. The same distance as a repeat tap, so the next note of a chord is not hit. */
export function findNoteAt(strokes: Stroke[], x: number, y: number): PlacedNote | null {
  let best: { h: Head; i: number; d: number } | null = null;
  strokes.forEach((s, i) => {
    const h = findHead(s);
    if (!h) return;
    const d = Math.hypot(h.x - x, h.y - y);
    if (d <= REPEAT_MAX_DISTANCE && (!best || d < best.d)) best = { h, i, d };
  });
  if (!best) return null;
  const { h, i } = best as { h: Head; i: number };
  const dot = dotOf(strokes, h);
  const filled = h.stroke.width === FILLED_WIDTH;
  const kind: NoteKind = dot >= 0 ? (filled ? 'dotted' : 'dottedEmpty') : filled ? 'filled' : 'empty';
  return { kind, x: h.x, y: h.y, head: i, dot: dot >= 0 ? dot : null };
}

/** The page's strokes with the note changed to the next kind. Other strokes, such as a stem, stay in place. */
export function changeNote(strokes: Stroke[], note: PlacedNote): Stroke[] {
  const result = strokes.slice();
  if (note.dot !== null) result.splice(note.dot, 1);
  const head = note.dot !== null && note.dot < note.head ? note.head - 1 : note.head;
  result.splice(head, 1, ...noteStrokes(nextKind(note.kind), note.x, note.y));
  return result;
}

/** True when a tap repeats the previous tap on the same note head. */
export function isRepeatTap(previous: Tap | null, tap: Tap): boolean {
  return (
    previous !== null &&
    tap.time - previous.time <= REPEAT_MAX_GAP_MS &&
    Math.hypot(tap.x - previous.x, tap.y - previous.y) <= REPEAT_MAX_DISTANCE
  );
}
