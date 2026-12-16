/**
 * Chord names written with the chords tool or read from a MusicXML file: a root letter
 * A to G with an optional flat or sharp, a suffix such as "m", "maj7" or "7♯11", and an
 * optional bass note after a slash (C/G). A placed chord is ordinary strokes in the
 * chord font. It is read back from the strokes glyph by glyph, so any suffix that the
 * font can write is found again. Sizes are page units (mm).
 */
import { STAVE_SPACE as S } from './layout';
import type { Stroke } from './model';
import { GLYPH_CHARS, textStrokes, textWidth } from './glyphs';

export type Root = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';
export const ROOTS: Root[] = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
/** A flat or sharp on the root, as in B♭ or F♯. "" is none. */
export type Accidental = '' | '♭' | '♯';
export const ACCIDENTALS: Accidental[] = ['', '♭', '♯'];

/** The choices that the chord dialog offers. "" is the major chord. */
export const MENU_SUFFIXES = [
  '', 'm', '7', 'maj7', 'm7', '6', 'm6', '9', 'maj9', 'm9', '11', 'm11', '13', 'maj13', 'add9', '6/9',
  '5', 'sus2', 'sus4', '7sus4', '7♭5', '7♯5', '7♭9', '7♯9', '7♯11', '9♯11', 'maj7♯11', '7♭13', '13♭9', '7♯5♯9', '7alt',
  'm7♭5', 'dim', 'dim7', 'aug', 'm(maj7)',
];

/** Cap height of the root letter. The suffix is smaller. */
const ROOT_SIZE = 2.25 * S;
const SUFFIX_SIZE = 0.72 * ROOT_SIZE;
/**
 * The line widths of a chord's letters: its root, its suffix (and flat, sharp and slash),
 * and its bass letter. The bold widths are the ones placed now. Chords placed before
 * have the thin widths. They are still found, and boldChords makes them bold.
 */
type Lines = { root: number; suffix: number; bass: number };
const BOLD: Lines = { root: 0.72, suffix: 0.52, bass: 0.64 };
const THIN: Lines = { root: 0.45, suffix: 0.32, bass: 0.4 };
const GAP = 0.08 * ROOT_SIZE;
/** The flat or sharp is smaller than the letter and sits high, beside its top. */
const ACC_SIZE = 0.62 * ROOT_SIZE;
const ACC_RAISE = 0.34 * ROOT_SIZE;
/** The slash and the bass letter of a slash chord. */
const BASS_SIZE = 0.82 * ROOT_SIZE;
/** The characters that a suffix can have: all of the font but the capital letters. */
const SUFFIX_CHARS = GLYPH_CHARS.filter(c => !/[A-Z]/.test(c));

export type Bass = { root: Root; accidental?: Accidental };

export interface Chord {
  root: Root;
  accidental?: Accidental;
  suffix: string;
  bass?: Bass;
}

export function chordName(c: Chord): string {
  return c.root + (c.accidental ?? '') + c.suffix + (c.bass ? `/${c.bass.root}${c.bass.accidental ?? ''}` : '');
}

/** True when the suffix makes a minor chord: m, m7, m(maj7) and the like, but not maj7. */
export function isMinor(suffix: string): boolean {
  return suffix.startsWith('m') && !suffix.startsWith('maj');
}

/** The minor form of a suffix: m for a major chord, m7 for 7, and m when the dialog has no minor form of it. */
export function minorOf(suffix: string): string {
  if (isMinor(suffix)) return suffix;
  return suffix && MENU_SUFFIXES.includes('m' + suffix) ? 'm' + suffix : 'm';
}

/** A letter with its flat or sharp, at a size: the strokes, and where the next text starts. */
function letter(root: Root, accidental: Accidental | undefined, x: number, y: number, size: number, line: number, lines: Lines): { strokes: Stroke[]; right: number } {
  const strokes = textStrokes(root, x, y, size, line);
  let right = x + textWidth(root) * size;
  if (accidental) {
    const accSize = (size / ROOT_SIZE) * ACC_SIZE;
    strokes.push(...textStrokes(accidental, right + GAP / 2, y - (size / ROOT_SIZE) * ACC_RAISE, accSize, lines.suffix));
    right += GAP / 2 + textWidth(accidental) * accSize;
  }
  return { strokes, right };
}

/** The strokes of a chord whose root starts at x, with its baseline at y. */
export function chordStrokes(c: Chord, x: number, y: number): Stroke[] {
  return layoutChord(c, x, y).strokes;
}

function layoutChord(c: Chord, x: number, y: number, lines = BOLD): { strokes: Stroke[]; rootRight: number; right: number } {
  const root = letter(c.root, c.accidental, x, y, ROOT_SIZE, lines.root, lines);
  const out = root.strokes;
  let right = root.right;
  if (c.suffix) {
    out.push(...textStrokes(c.suffix, right + GAP, y, SUFFIX_SIZE, lines.suffix));
    right += GAP + textWidth(c.suffix) * SUFFIX_SIZE;
  }
  if (c.bass) {
    out.push(...textStrokes('/', right + GAP, y, BASS_SIZE, lines.suffix));
    right += GAP + textWidth('/') * BASS_SIZE;
    const bass = letter(c.bass.root, c.bass.accidental, right, y, BASS_SIZE, lines.bass, lines);
    out.push(...bass.strokes);
    right = bass.right;
  }
  return { strokes: out, rootRight: root.right, right };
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
  /** False for a chord placed with the thin lines of before. */
  bold: boolean;
}

const SAME = 0.02;
const MARGIN = 0.6;
const round = (v: number) => Math.round(v * 100) / 100;

function same(a: Stroke, b: Stroke): boolean {
  return a.width === b.width && a.points.length === b.points.length && a.points.every((v, i) => Math.abs(v - b.points[i]) <= SAME);
}

/** True when strokes[at...] are exactly the given strokes. */
function matches(strokes: Stroke[], at: number, want: Stroke[]): boolean {
  return at + want.length <= strokes.length && want.every((w, k) => same(strokes[at + k], w));
}

/** The letter (and its flat or sharp) whose strokes start at strokes[i], or null. */
function readLetter(strokes: Stroke[], i: number, x: number, y: number, size: number, line: number, lines: Lines, roots: Root[]): { root: Root; accidental: Accidental; count: number; right: number } | null {
  for (const root of roots) {
    const plain = letter(root, '', x, y, size, line, lines);
    if (!matches(strokes, i, plain.strokes)) continue;
    for (const accidental of ['♭', '♯'] as const) {
      const withAcc = letter(root, accidental, x, y, size, line, lines);
      if (matches(strokes, i, withAcc.strokes)) return { root, accidental, count: withAcc.strokes.length, right: withAcc.right };
    }
    return { root, accidental: '', count: plain.strokes.length, right: plain.right };
  }
  return null;
}

/** The placed chords on a page. */
export function placedChords(strokes: Stroke[]): PlacedChord[] {
  const out: PlacedChord[] = [];
  for (let i = 0; i < strokes.length; i++) {
    const lines = [BOLD, THIN].find(l => l.root === strokes[i].width);
    if (!lines) continue;
    for (const root of ROOTS) {
      const model = textStrokes(root, 0, 0, ROOT_SIZE, lines.root);
      if (strokes[i].points.length !== model[0].points.length) continue;
      const x = round(strokes[i].points[0] - model[0].points[0]);
      const y = round(strokes[i].points[1] - model[0].points[1]);
      const head = readLetter(strokes, i, x, y, ROOT_SIZE, lines.root, lines, [root]);
      if (!head) continue;
      let j = i + head.count;
      let right = head.right;
      // The suffix, one glyph at a time.
      let suffix = '';
      let cursor = right + GAP;
      for (let found = true; found; ) {
        found = false;
        for (const ch of SUFFIX_CHARS) {
          const g = textStrokes(ch, cursor, y, SUFFIX_SIZE, lines.suffix);
          if (!matches(strokes, j, g)) continue;
          suffix += ch;
          j += g.length;
          cursor += textWidth(ch) * SUFFIX_SIZE;
          found = true;
          break;
        }
      }
      if (suffix) right = cursor;
      // A slash and a bass letter.
      let bass: Bass | undefined;
      const slash = textStrokes('/', right + GAP, y, BASS_SIZE, lines.suffix);
      if (matches(strokes, j, slash)) {
        const bx = right + GAP + textWidth('/') * BASS_SIZE;
        const b = readLetter(strokes, j + slash.length, bx, y, BASS_SIZE, lines.bass, lines, ROOTS);
        if (b) {
          bass = { root: b.root, accidental: b.accidental };
          j += slash.length + b.count;
          right = b.right;
        }
      }
      const chord: PlacedChord = {
        root,
        accidental: head.accidental,
        suffix,
        ...(bass ? { bass } : {}),
        x,
        y,
        start: i,
        count: j - i,
        rootRight: head.right,
        top: y - ROOT_SIZE,
        bottom: y + 0.2 * ROOT_SIZE,
        right,
        bold: lines === BOLD,
      };
      out.push(chord);
      i = j - 1;
      break;
    }
  }
  return out;
}

export type ChordTap = { chord: PlacedChord; on: 'root' | 'suffix' };

/** The placed chord under a tap, and whether the tap is on its letter or after it. */
export function findChordAt(strokes: Stroke[], tx: number, ty: number): ChordTap | null {
  for (const c of placedChords(strokes)) {
    if (tx < c.x - MARGIN || tx > c.right + MARGIN || ty < c.top - MARGIN || ty > c.bottom + MARGIN) continue;
    return { chord: c, on: tx <= c.rootRight + GAP / 2 ? 'root' : 'suffix' };
  }
  return null;
}

/** How far right of a chord a mark drawn for it may start, and how far above or below it may reach. */
const BESIDE = 1.5 * ROOT_SIZE;

/**
 * The placed chord that drawn strokes stand right of: they start after the chord's letter,
 * at most BESIDE after its end, and overlap it from above to below. The nearest such
 * chord, or null.
 */
export function chordBeside(strokes: Stroke[], drawn: Stroke[]): PlacedChord | null {
  const xs = drawn.flatMap(d => d.points.filter((_, i) => i % 2 === 0));
  const ys = drawn.flatMap(d => d.points.filter((_, i) => i % 2 === 1));
  if (!xs.length) return null;
  const [left, top, bottom] = [Math.min(...xs), Math.min(...ys), Math.max(...ys)];
  let best: PlacedChord | null = null;
  for (const c of placedChords(strokes)) {
    if (left < c.x + 0.5 * (c.rootRight - c.x) || left > c.right + BESIDE) continue;
    if (bottom < c.top - 0.5 * ROOT_SIZE || top > c.bottom + 0.5 * ROOT_SIZE) continue;
    if (!best || Math.abs(left - c.right) < Math.abs(left - best.right)) best = c;
  }
  return best;
}

/** How far around a chord its box reaches, on the left, above and below. On the right it ends at the chord, so marks can be written there. */
const BOX = 0.8;

/** The placed chord whose box holds (tx, ty), or null. A press in the box moves the chord and draws nothing. */
export function chordBoxAt(strokes: Stroke[], tx: number, ty: number): PlacedChord | null {
  return placedChords(strokes).find(c => tx >= c.x - BOX && tx <= c.right && ty >= c.top - BOX && ty <= c.bottom + BOX) ?? null;
}

const asChord = (c: PlacedChord): Chord => ({ root: c.root, accidental: c.accidental, suffix: c.suffix, ...(c.bass ? { bass: c.bass } : {}) });

/** The page's strokes with the chord's suffix changed, in the same place in the list. */
export function setSuffix(strokes: Stroke[], c: PlacedChord, suffix: string): Stroke[] {
  return replaceChord(strokes, c, { ...asChord(c), suffix });
}

/** The page's strokes with the chord's letter changed. Its flat or sharp, suffix and bass stay. */
export function setRoot(strokes: Stroke[], c: PlacedChord, root: Root): Stroke[] {
  return replaceChord(strokes, c, { ...asChord(c), root });
}

/** The page's strokes with the chord's flat or sharp changed, in the same place in the list. */
export function setAccidental(strokes: Stroke[], c: PlacedChord, accidental: Accidental): Stroke[] {
  return replaceChord(strokes, c, { ...asChord(c), accidental });
}

/** The page's strokes with the chord's bass note set, or removed with null. */
export function setBass(strokes: Stroke[], c: PlacedChord, bass: Bass | null): Stroke[] {
  const next = asChord(c);
  if (bass) next.bass = bass;
  else delete next.bass;
  return replaceChord(strokes, c, next);
}

function replaceChord(strokes: Stroke[], c: PlacedChord, next: Chord): Stroke[] {
  const result = strokes.slice();
  result.splice(c.start, c.count, ...chordStrokes(next, c.x, c.y));
  return result;
}

/** The page's strokes with every chord in the thin lines of before drawn again in bold. The same list when there is none. */
export function boldChords(strokes: Stroke[]): Stroke[] {
  const thin = placedChords(strokes).filter(c => !c.bold);
  if (thin.length === 0) return strokes;
  let out = strokes;
  // From the last, so the places of the ones before stay right.
  for (const c of thin.reverse()) out = replaceChord(out, c, asChord(c));
  return out;
}
