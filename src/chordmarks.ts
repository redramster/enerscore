/**
 * Marks drawn with the chords tool just right of a placed chord change that chord: a
 * flat ("b") or a sharp ("#", or a box in one stroke) goes on its letter, and a small
 * "m" makes it minor. A "b" is found by its shape, or as the closest match to the
 * font's "b" among the letters. Sizes are page units (mm).
 */
import { chordBeside, minorOf, setAccidental, setSuffix, type PlacedChord } from './chords';
import { readMark } from './letters';
import type { Stroke } from './model';
import { pointsOf } from './shape';
import { recognizeSign } from './signs';

export type ChordMark = 'flat' | 'sharp' | 'minor';

/** A stroke is a straight line when its ends are this part of its length apart. */
const STRAIGHT = 0.85;

function straight(s: Stroke): { dx: number; dy: number } | null {
  const p = pointsOf(s);
  if (p.length < 2) return null;
  let length = 0;
  for (let i = 1; i < p.length; i++) length += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y);
  const dx = p[p.length - 1].x - p[0].x;
  const dy = p[p.length - 1].y - p[0].y;
  return length > 0 && Math.hypot(dx, dy) >= STRAIGHT * length ? { dx: Math.abs(dx), dy: Math.abs(dy) } : null;
}

/** A "#" in four strokes: two lines that go up and down, and two that go across. */
function isHash(drawn: Stroke[]): boolean {
  if (drawn.length !== 4) return false;
  const lines = drawn.map(straight);
  if (lines.some(l => !l)) return false;
  const upright = lines.filter(l => l!.dy > 1.5 * l!.dx).length;
  const across = lines.filter(l => l!.dx > l!.dy).length;
  return upright === 2 && across === 2;
}

/** The mark that drawn strokes stand for, or null. */
export function readChordMark(drawn: Stroke[]): ChordMark | null {
  if (isHash(drawn)) return 'sharp';
  // A "b" drawn in two strokes, the stem and then the bowl, reads as one stroke.
  const joined: Stroke = { width: drawn[0]?.width ?? 0, points: drawn.flatMap(d => d.points) };
  const sign = drawn.length <= 2 ? recognizeSign(joined) : null;
  if (sign?.kind === 'flat' || sign?.kind === 'sharp') return sign.kind;
  return readMark(drawn);
}

/** The chord that drawn strokes mark, and the page's strokes with the mark applied. Null when they mark no chord. */
export function applyChordMark(strokes: Stroke[], drawn: Stroke[]): { chord: PlacedChord; after: Stroke[] } | null {
  const chord = chordBeside(strokes, drawn);
  const mark = chord && readChordMark(drawn);
  if (!chord || !mark) return null;
  const after = mark === 'minor' ? setSuffix(strokes, chord, minorOf(chord.suffix)) : setAccidental(strokes, chord, mark === 'flat' ? '♭' : '♯');
  return { chord, after };
}
