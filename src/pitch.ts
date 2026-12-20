/**
 * Pitch math for transposing: pitches as a letter, an alteration and an octave;
 * intervals as letter steps and semitones; keys as a count of sharps (+) or flats (-).
 * Moving letters and semitones together keeps the spelling right (F♯ up a minor 3rd is
 * A, not B𝄫). A double sharp or flat, which the font cannot write, is spelled as the
 * plain note next to it.
 */
export type Letter = 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';
/** alter: -1 flat, 0 natural, +1 sharp. */
export interface Pitch {
  letter: Letter;
  alter: number;
  octave: number;
}
/** Signed: up is positive. */
export interface Interval {
  steps: number;
  semitones: number;
}

export const INTERVALS: (Interval & { short: string; name: string })[] = [
  { short: 'm2', name: 'Minor 2nd', steps: 1, semitones: 1 },
  { short: 'M2', name: 'Major 2nd', steps: 1, semitones: 2 },
  { short: 'm3', name: 'Minor 3rd', steps: 2, semitones: 3 },
  { short: 'M3', name: 'Major 3rd', steps: 2, semitones: 4 },
  { short: 'P4', name: '4th', steps: 3, semitones: 5 },
  { short: 'TT', name: 'Tritone', steps: 3, semitones: 6 },
  { short: 'P5', name: '5th', steps: 4, semitones: 7 },
  { short: 'm6', name: 'Minor 6th', steps: 5, semitones: 8 },
  { short: 'M6', name: 'Major 6th', steps: 5, semitones: 9 },
  { short: 'm7', name: 'Minor 7th', steps: 6, semitones: 10 },
  { short: 'M7', name: 'Major 7th', steps: 6, semitones: 11 },
  { short: 'P8', name: 'Octave', steps: 7, semitones: 12 },
];

const LETTERS: Letter[] = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const NATURAL = [0, 2, 4, 5, 7, 9, 11];
/** A letter's place on the circle of fifths, as a key: F -1, C 0, G 1 … B 5. */
const FIFTHS: Record<Letter, number> = { F: -1, C: 0, G: 1, D: 2, A: 3, E: 4, B: 5 };

const mod = (n: number, m: number) => ((n % m) + m) % m;
/** The semitone of a pitch, counted from C0. */
export const semitoneOf = (p: Pitch) => 12 * p.octave + NATURAL[LETTERS.indexOf(p.letter)] + p.alter;

/** The pitch at a letter index counted from C0 (C4 is 28), with the alteration that gives the semitone. */
function spell(index: number, semitone: number): Pitch {
  const letter = LETTERS[mod(index, 7)];
  const octave = Math.floor(index / 7);
  return { letter, octave, alter: semitone - (12 * octave + NATURAL[mod(index, 7)]) };
}

export function transposePitch(p: Pitch, iv: Interval): Pitch {
  const index = LETTERS.indexOf(p.letter) + 7 * p.octave + iv.steps;
  const semitone = semitoneOf(p) + iv.semitones;
  let q = spell(index, semitone);
  // A double sharp or flat is the plain note one letter up or down.
  if (q.alter > 1) q = spell(index + 1, semitone);
  else if (q.alter < -1) q = spell(index - 1, semitone);
  return q;
}

const fifthsOf = (letter: Letter, alter: number) => FIFTHS[letter] + 7 * alter;

/** The letter index (from C0) of the bottom line of a stave: E4 for a treble clef, G2 for a bass clef. */
const BOTTOM_LINE: Record<'G' | 'F', number> = { G: 30, F: 18 };

/** The pitch at a stave step (0 is the bottom line, each step is a line or a space up). */
export function pitchAtStep(step: number, clef: 'G' | 'F', alter: number): Pitch {
  const index = step + BOTTOM_LINE[clef];
  return { letter: LETTERS[mod(index, 7)], octave: Math.floor(index / 7), alter };
}

/** The stave step of a pitch. */
export function stepOf(p: Pitch, clef: 'G' | 'F'): number {
  return LETTERS.indexOf(p.letter) + 7 * p.octave - BOTTOM_LINE[clef];
}

/** What a key signature does to a letter: +1 sharp, -1 flat, 0 nothing. */
export function keyAlter(letter: Letter, fifths: number): number {
  if (fifths > 0) return 'FCGDAEB'.indexOf(letter) < fifths ? 1 : 0;
  if (fifths < 0) return 'BEADGCF'.indexOf(letter) < -fifths ? -1 : 0;
  return 0;
}

/**
 * How to write a semitone that a note reached by moving up or down by semitones in a
 * key. A note of the key is written as the key has it. Any other note is a raised
 * letter when the note went up (C♯) and a lowered letter when it went down (D♭), as in
 * notation programs. E♯, B♯, F♭ and C♭ are used only when the key has them, so going
 * down from C in F major gives B♮, not C♭.
 */
export function spellChromatic(semitone: number, fifths: number, up: boolean): Pitch {
  const candidates: Pitch[] = [];
  for (const alter of [-1, 0, 1]) {
    const natural = semitone - alter;
    const index = NATURAL.indexOf(mod(natural, 12));
    if (index < 0) continue;
    const letter = LETTERS[index];
    const odd = alter === 1 ? 'EB'.includes(letter) : alter === -1 ? 'FC'.includes(letter) : false;
    if (odd && keyAlter(letter, fifths) !== alter) continue;
    candidates.push({ letter, alter, octave: Math.floor(natural / 12) });
  }
  const lift = (p: Pitch) => p.alter - keyAlter(p.letter, fifths);
  const inKey = candidates.find(p => lift(p) === 0);
  if (inKey) return inKey;
  return candidates.reduce((best, p) => (up ? lift(p) > lift(best) : lift(p) < lift(best)) ? p : best);
}

/** The tonic of a major key, in octave 4. */
export function keyTonic(fifths: number): Pitch {
  for (const alter of [0, 1, -1, 2, -2]) {
    const letter = LETTERS.find(l => fifthsOf(l, alter) === fifths);
    if (letter) return { letter, alter, octave: 4 };
  }
  return { letter: 'C', alter: 0, octave: 4 };
}

export function keyName(fifths: number): string {
  const t = keyTonic(fifths);
  return `${t.letter}${t.alter > 0 ? '♯' : t.alter < 0 ? '♭' : ''} major`;
}

/**
 * The interval to use for every note and chord in a key, so that the new key has at
 * most 6 sharps or flats. When the plain move would land on a key with 7 or more (C♯
 * up a major 2nd is D♯ major, 9 sharps), the tonic is spelled one letter further (E♭
 * major), and so is everything else.
 */
export function spellKeyInterval(fifths: number, iv: Interval): Interval {
  const tonic = keyTonic(fifths);
  const index = LETTERS.indexOf(tonic.letter) + 7 * tonic.octave + iv.steps;
  const semitone = semitoneOf(tonic) + iv.semitones;
  const plain = spell(index, semitone);
  const f = fifthsOf(plain.letter, plain.alter);
  if (f > 6) return { steps: iv.steps + 1, semitones: iv.semitones };
  if (f < -6) return { steps: iv.steps - 1, semitones: iv.semitones };
  return iv;
}

/** The key that a key becomes when the music moves by an interval. */
export function transposeKey(fifths: number, iv: Interval): number {
  const t = transposePitch(keyTonic(fifths), spellKeyInterval(fifths, iv));
  return fifthsOf(t.letter, t.alter);
}

/** The interval from one key to another: the shorter way by default, or up or down. */
export function intervalBetweenKeys(from: number, to: number, direction?: 'up' | 'down'): Interval {
  const a = keyTonic(from);
  const b = keyTonic(to);
  const stepsUp = mod(LETTERS.indexOf(b.letter) - LETTERS.indexOf(a.letter), 7);
  const semisUp = mod(semitoneOf({ ...b, octave: 4 }) - semitoneOf({ ...a, octave: 4 }), 12);
  if (stepsUp === 0 && semisUp === 0) return { steps: 0, semitones: 0 };
  const up = direction ? direction === 'up' : semisUp <= 6;
  return up ? { steps: stepsUp, semitones: semisUp } : { steps: stepsUp - 7, semitones: semisUp - 12 };
}
