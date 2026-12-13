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
/** A flat or sharp on the root, as in B♭ or F♯. "" is none. */
export type Accidental = '' | '♭' | '♯';
export const ACCIDENTALS: Accidental[] = ['', '♭', '♯'];

/** A tap on the letter goes major, minor, seventh, minor seventh, and back. */
const CYCLE = ['', 'm', '7', 'm7'];

/** The choices that a tap on the part after the letter offers. "" is the major chord. */
export const MENU_SUFFIXES = [
  '', 'm', '7', 'maj7', 'm7', '6', 'm6', '9', 'maj9', 'm9', '11', '13', 'add9', '6/9',
  '7sus4', 'sus2', 'sus4', '7♭5', '7♯5', '7♭9', '7♯9', 'm7♭5', 'dim', 'dim7', 'aug', 'm(maj7)',
];
const ALL_SUFFIXES = [...new Set([...CYCLE, ...MENU_SUFFIXES])];

/** Cap height of the root letter. The suffix is smaller. */
const ROOT_SIZE = 2.25 * S;
const SUFFIX_SIZE = 0.72 * ROOT_SIZE;
const ROOT_LINE = 0.45;
const SUFFIX_LINE = 0.32;
const GAP = 0.08 * ROOT_SIZE;
/** The flat or sharp is smaller than the letter and sits high, beside its top. */
const ACC_SIZE = 0.62 * ROOT_SIZE;
const ACC_RAISE = 0.34 * ROOT_SIZE;

export interface Chord {
  root: Root;
  accidental?: Accidental;
  suffix: string;
}

export function chordName(c: Chord): string {
  return c.root + (c.accidental ?? '') + c.suffix;
}

/** The width of the root letter with its flat or sharp. */
function rootWidth(c: Chord): number {
  const letter = textWidth(c.root) * ROOT_SIZE;
  return c.accidental ? letter + GAP / 2 + textWidth(c.accidental) * ACC_SIZE : letter;
}

/** The suffix after a tap on the letter. A suffix outside the cycle goes back to major. */
export function nextSuffix(suffix: string): string {
  const i = CYCLE.indexOf(suffix);
  return i < 0 ? '' : CYCLE[(i + 1) % CYCLE.length];
}

/** The strokes of a chord whose root starts at x, with its baseline at y. */
export function chordStrokes(c: Chord, x: number, y: number): Stroke[] {
  const out = textStrokes(c.root, x, y, ROOT_SIZE, ROOT_LINE);
  if (c.accidental) out.push(...textStrokes(c.accidental, x + textWidth(c.root) * ROOT_SIZE + GAP / 2, y - ACC_RAISE, ACC_SIZE, SUFFIX_LINE));
  if (c.suffix) out.push(...textStrokes(c.suffix, x + rootWidth(c) + GAP, y, SUFFIX_SIZE, SUFFIX_LINE));
  return out;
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
      for (const accidental of ACCIDENTALS) {
        for (const suffix of ALL_SUFFIXES) {
          const shape = chordStrokes({ root, accidental, suffix }, x, y);
          if (shape.length <= count || i + shape.length > strokes.length) continue;
          if (shape.every((s, k) => same(strokes[i + k], s))) {
            found = { root, accidental, suffix };
            count = shape.length;
          }
        }
      }
      if (found) {
        const rootRight = x + rootWidth(found);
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
  return replaceChord(strokes, c, { root: c.root, accidental: c.accidental, suffix });
}

/** The page's strokes with the chord's flat or sharp changed, in the same place in the list. */
export function setAccidental(strokes: Stroke[], c: PlacedChord, accidental: Accidental): Stroke[] {
  return replaceChord(strokes, c, { root: c.root, accidental, suffix: c.suffix });
}

function replaceChord(strokes: Stroke[], c: PlacedChord, next: Chord): Stroke[] {
  const result = strokes.slice();
  result.splice(c.start, c.count, ...chordStrokes(next, c.x, c.y));
  return result;
}
