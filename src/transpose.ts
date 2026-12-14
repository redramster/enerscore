/**
 * Transposes a whole score by an interval. This step moves the key signature of every
 * line and every chord name; notes on the staves come next. Each line's key decides the
 * spelling of the chords on it (see spellKeyInterval), so a key never needs more than 6
 * sharps or flats.
 */
import { chordStrokes, placedChords, type Accidental, type Chord, type Root } from './chords';
import { layout, type SystemLayout } from './layout';
import { cleanLine, type LineOptions, type Page, type Score } from './model';
import { spellKeyInterval, transposeKey, transposePitch, type Interval, type Letter } from './pitch';

const alterOf = (a: Accidental | undefined) => (a === '♭' ? -1 : a === '♯' ? 1 : 0);
const accidentalOf = (alter: number): Accidental => (alter > 0 ? '♯' : alter < 0 ? '♭' : '');

function moveLetter(root: Root, accidental: Accidental | undefined, iv: Interval): { root: Root; accidental: Accidental } {
  const p = transposePitch({ letter: root as Letter, alter: alterOf(accidental), octave: 4 }, iv);
  return { root: p.letter as Root, accidental: accidentalOf(p.alter) };
}

export function transposeChord(c: Chord, iv: Interval): Chord {
  const root = moveLetter(c.root, c.accidental, iv);
  const out: Chord = { ...root, suffix: c.suffix };
  if (c.bass) out.bass = moveLetter(c.bass.root, c.bass.accidental, iv);
  return out;
}

/** The key of a score: the key of its first line. */
export function scoreKey(score: Score): number {
  return layout(score, 0).systems[0]?.key ?? 0;
}

/** The line that a chord name belongs to: the nearest system, measured from the chord's baseline. */
function lineOf(systems: SystemLayout[], y: number): number {
  let best = 0;
  let bestD = Infinity;
  systems.forEach((sys, i) => {
    const d = y < sys.top ? sys.top - y : y > sys.bottom ? y - sys.bottom : 0;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

/** A transposed copy of the score. The score given is not changed. */
export function transposeScore(score: Score, iv: Interval): Score {
  const pages: Page[] = score.pages.map((page, p) => {
    const systems = layout(score, p).systems;
    // Each line: its new key, and the interval that spells its chords. A line with no key
    // is in C. A blank line with no key stays as it is: it is not part of the music yet.
    const spelled = systems.map(sys => spellKeyInterval(sys.key, iv));
    const used = new Set(page.strokes.filter(s => s.points.length >= 2).map(s => lineOf(systems, s.points[1])));
    const lines = systems.map((sys, i): LineOptions | null => {
      const own = page.lines?.[i] ?? null;
      if (!own?.key && !used.has(i)) return cleanLine(own);
      return cleanLine({ ...(own ?? {}), key: transposeKey(sys.key, iv) || undefined });
    });

    const strokes = page.strokes.slice();
    // From the end, so each chord's place in the list stays right.
    for (const c of placedChords(page.strokes).reverse()) {
      const moved = transposeChord(c, spelled[lineOf(systems, c.y)]);
      strokes.splice(c.start, c.count, ...chordStrokes(moved, c.x, c.y));
    }
    const out: Page = { strokes };
    while (lines.length && lines[lines.length - 1] === null) lines.pop();
    if (lines.length) out.lines = lines;
    return out;
  });
  return { ...score, pages };
}
