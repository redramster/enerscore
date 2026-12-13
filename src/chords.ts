/**
 * Chord names written with the chords tool: a root letter A to G and a suffix such as
 * "m" or "maj7". A placed chord is ordinary strokes in the chord font, found by its
 * exact shape. Sizes are page units (mm).
 */
import { STAVE_SPACE as S } from './layout';
import type { Stroke } from './model';
import { textStrokes, textWidth } from './glyphs';

export type Root = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';
export const ROOTS: Root[] = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];

/** A tap on the letter goes major, minor, major seventh, minor seventh, and back. */
const CYCLE = ['', 'm', 'maj7', 'm7'];

/** The choices that a tap on the number of a chord offers. */
export const NUMBER_SUFFIXES = [
  '7', 'maj7', 'm7', '6', 'm6', '9', 'maj9', 'm9', '11', '13', 'add9', '6/9',
  '7sus4', 'sus2', 'sus4', '7♭5', '7♯5', '7♭9', '7♯9', 'm7♭5', 'dim7', 'm(maj7)',
];
const ALL_SUFFIXES = [...new Set([...CYCLE, ...NUMBER_SUFFIXES, 'dim', 'aug'])];

/** Cap height of the root letter. The suffix is smaller. */
const ROOT_SIZE = 2.25 * S;
const SUFFIX_SIZE = 0.72 * ROOT_SIZE;
const ROOT_LINE = 0.45;
const SUFFIX_LINE = 0.32;
const GAP = 0.08 * ROOT_SIZE;

export interface Chord {
  root: Root;
  suffix: string;
}

export function chordName(c: Chord): string {
  return c.root + c.suffix;
}

/** The suffix after a tap on the letter. A suffix outside the cycle goes back to major. */
export function nextSuffix(suffix: string): string {
  const i = CYCLE.indexOf(suffix);
  return i < 0 ? '' : CYCLE[(i + 1) % CYCLE.length];
}

/** True when a tap on the suffix opens the menu of numbers instead of the cycle. */
export function hasNumber(suffix: string): boolean {
  return /\d/.test(suffix);
}

/** The strokes of a chord whose root starts at x, with its baseline at y. */
export function chordStrokes(c: Chord, x: number, y: number): Stroke[] {
  const root = textStrokes(c.root, x, y, ROOT_SIZE, ROOT_LINE);
  if (!c.suffix) return root;
  const sx = x + textWidth(c.root) * ROOT_SIZE + GAP;
  return [...root, ...textStrokes(c.suffix, sx, y, SUFFIX_SIZE, SUFFIX_LINE)];
}

/** The size of a chord's letter on the page, for placing a chord where it was written. */
export const CHORD_HEIGHT = ROOT_SIZE;

export interface PlacedChord extends Chord {
  x: number;
  y: number;
  start: number;
  count: number;
  /** The tap areas: the root letter, and the suffix after it. */
  rootRight: number;
  top: number;
  bottom: number;
  right: number;
}

const SAME = 0.02;
const MARGIN = 0.6;
const round = (v: number) => Math.round(v * 100) / 100;

function same(a: Stroke, b: Stroke): boolean {
  return a.width === b.width && a.points.length === b.points.length && a.points.every((v, i) => Math.abs(v - b.points[i]) <= SAME);
}

/** The placed chords on a page. The longest suffix that matches wins. */
export function placedChords(strokes: Stroke[]): PlacedChord[] {
  const out: PlacedChord[] = [];
  for (let i = 0; i < strokes.length; i++) {
    if (strokes[i].width !== ROOT_LINE) continue;
    for (const root of ROOTS) {
      const model = chordStrokes({ root, suffix: '' }, 0, 0);
      if (strokes[i].points.length !== model[0].points.length) continue;
      const x = round(strokes[i].points[0] - model[0].points[0]);
      const y = round(strokes[i].points[1] - model[0].points[1]);
      let found: Chord | null = null;
      let count = 0;
      for (const suffix of ALL_SUFFIXES) {
        const shape = chordStrokes({ root, suffix }, x, y);
        if (shape.length <= count || i + shape.length > strokes.length) continue;
        if (shape.every((s, k) => same(strokes[i + k], s))) {
          found = { root, suffix };
          count = shape.length;
        }
      }
      if (found) {
        const rootRight = x + textWidth(root) * ROOT_SIZE;
        const right = found.suffix ? rootRight + GAP + textWidth(found.suffix) * SUFFIX_SIZE : rootRight;
        out.push({ ...found, x, y, start: i, count, rootRight, top: y - ROOT_SIZE, bottom: y + 0.2 * ROOT_SIZE, right });
        i += count - 1;
        break;
      }
    }
  }
  return out;
}

export type ChordTap = { chord: PlacedChord; on: 'root' | 'suffix' };

/** The placed chord under a tap, and whether the tap is on its letter or its suffix. */
export function findChordAt(strokes: Stroke[], tx: number, ty: number): ChordTap | null {
  for (const c of placedChords(strokes)) {
    if (tx < c.x - MARGIN || tx > c.right + MARGIN || ty < c.top - MARGIN || ty > c.bottom + MARGIN) continue;
    return { chord: c, on: tx <= c.rootRight + GAP / 2 ? 'root' : 'suffix' };
  }
  return null;
}

/** The page's strokes with the chord's suffix changed, in the same place in the list. */
export function setSuffix(strokes: Stroke[], c: PlacedChord, suffix: string): Stroke[] {
  const result = strokes.slice();
  result.splice(c.start, c.count, ...chordStrokes({ root: c.root, suffix }, c.x, c.y));
  return result;
}
