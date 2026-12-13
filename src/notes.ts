/**
 * Note heads that a tap with the pen places. Quick repeat taps on the same head change it:
 * the second tap adds a dot, the third makes an empty head, the fourth adds a dot to it. The heads are ordinary strokes,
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

/** The kind of note after a number of quick taps on the same spot. */
export function kindForTaps(taps: number): NoteKind {
  const kinds: NoteKind[] = ['filled', 'dotted', 'empty', 'dottedEmpty'];
  return kinds[Math.min(Math.max(taps, 1), kinds.length) - 1];
}

/** True when a tap repeats the previous tap on the same note head. */
export function isRepeatTap(previous: Tap | null, tap: Tap): boolean {
  return (
    previous !== null &&
    tap.time - previous.time <= REPEAT_MAX_GAP_MS &&
    Math.hypot(tap.x - previous.x, tap.y - previous.y) <= REPEAT_MAX_DISTANCE
  );
}
