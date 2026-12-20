import { describe, expect, it } from 'vitest';
import { INTERVALS, intervalBetweenKeys, keyName, keyTonic, semitoneOf, spellChromatic, spellKeyInterval, transposeKey, transposePitch, type Interval, type Pitch } from './pitch';

const p = (name: string): Pitch => {
  const m = /^([A-G])(bb|##|b|#)?(\d)$/.exec(name)!;
  const alter = { bb: -2, b: -1, '': 0, '#': 1, '##': 2 }[m[2] ?? '']!;
  return { letter: m[1] as Pitch['letter'], alter, octave: Number(m[3]) };
};
const name = (q: Pitch) => q.letter + (['bb', 'b', '', '#', '##'][q.alter + 2]) + q.octave;
const iv = (short: string, up = true): Interval => {
  const i = INTERVALS.find(x => x.short === short)!;
  return up ? i : { ...i, steps: -i.steps, semitones: -i.semitones };
};

describe('transposePitch', () => {
  it('moves the letter by the steps and keeps the semitones right', () => {
    expect(name(transposePitch(p('C4'), iv('M2')))).toBe('D4');
    expect(name(transposePitch(p('F#4'), iv('m3')))).toBe('A4');
    expect(name(transposePitch(p('E4'), iv('m2')))).toBe('F4');
    expect(name(transposePitch(p('B3'), iv('m2')))).toBe('C4');   // into the next octave
    expect(name(transposePitch(p('Bb4'), iv('m2', false)))).toBe('A4');
    expect(name(transposePitch(p('C4'), iv('P5', false)))).toBe('F3');
    expect(name(transposePitch(p('G4'), iv('P8')))).toBe('G5');
  });

  it('spells a double sharp or flat as the plain note next to it', () => {
    expect(name(transposePitch(p('F#4'), iv('M2')))).toBe('G#4');
    expect(name(transposePitch(p('E#4'), iv('M2')))).toBe('G4');   // F## is spelled G
    expect(name(transposePitch(p('Cb4'), iv('M2', false)))).toBe('A3');   // Bbb is spelled A
  });
});

describe('keys', () => {
  it('names keys and their tonics', () => {
    expect(keyName(0)).toBe('C major');
    expect(keyName(-1)).toBe('F major');
    expect(keyName(3)).toBe('A major');
    expect(keyName(-6)).toBe('G♭ major');
    expect(keyTonic(2)).toMatchObject({ letter: 'D', alter: 0 });
  });

  it('moves a key by an interval', () => {
    expect(transposeKey(-1, iv('M2'))).toBe(1);   // F → G
    expect(transposeKey(0, iv('P5'))).toBe(1);   // C → G
    expect(transposeKey(0, iv('m3'))).toBe(-3);   // C → E♭
    expect(transposeKey(2, iv('M2', false))).toBe(0);   // D → C
  });

  it('spells a key with more than 6 sharps or flats the other way', () => {
    expect(transposeKey(7, iv('M2'))).toBe(-3);   // C♯ → E♭, not D♯
    expect(transposeKey(5, iv('M2'))).toBe(-5);   // B → D♭, not C♯
    expect(transposeKey(-5, iv('m2', false))).toBe(0);   // D♭ → C
    expect(transposeKey(4, iv('M2'))).toBe(6);   // E → F♯ stays
  });

  it('gives the interval that also spells the notes for the respelled key', () => {
    // C♯ up a major 2nd lands on D♯, spelled E♭: every note moves two letters, not one.
    const s = spellKeyInterval(7, iv('M2'));
    expect(s.semitones).toBe(2);
    expect(s.steps).toBe(2);
    expect(name(transposePitch(p('C#4'), s))).toBe('Eb4');
    expect(spellKeyInterval(0, iv('M2'))).toMatchObject({ steps: 1, semitones: 2 });
  });

  it('finds the interval from one key to another, the short way by default', () => {
    expect(intervalBetweenKeys(-1, 1)).toMatchObject({ steps: 1, semitones: 2 });   // F → G, up a major 2nd
    expect(intervalBetweenKeys(0, -1)).toMatchObject({ steps: 3, semitones: 5 });   // C → F, up a 4th is shorter
    expect(intervalBetweenKeys(0, 1)).toMatchObject({ steps: -3, semitones: -5 });   // C → G, down a 4th is shorter
    expect(intervalBetweenKeys(0, -1, 'down')).toMatchObject({ steps: -4, semitones: -7 });   // C → F, down a 5th
    expect(intervalBetweenKeys(0, 1, 'up')).toMatchObject({ steps: 4, semitones: 7 });   // C → G, up a 5th
    expect(intervalBetweenKeys(2, 2)).toMatchObject({ steps: 0, semitones: 0 });
  });
});

describe('spellChromatic', () => {
  /** The names of the notes from a start, one semitone at a time. */
  const walk = (start: string, fifths: number, count: number) => {
    const from = semitoneOf(p(start));
    const step = Math.sign(count);
    return Array.from({ length: Math.abs(count) }, (_, k) => name(spellChromatic(from + step * (k + 1), fifths, step > 0)));
  };

  it('goes up by sharps and down by flats in C major', () => {
    expect(walk('C4', 0, 12)).toEqual(['C#4', 'D4', 'D#4', 'E4', 'F4', 'F#4', 'G4', 'G#4', 'A4', 'A#4', 'B4', 'C5']);
    expect(walk('C5', 0, -12)).toEqual(['B4', 'Bb4', 'A4', 'Ab4', 'G4', 'Gb4', 'F4', 'E4', 'Eb4', 'D4', 'Db4', 'C4']);
  });

  it('writes the notes of the key as the key has them', () => {
    // F major: B is flat.
    expect(walk('A4', -1, 3)).toEqual(['Bb4', 'B4', 'C5']);
    expect(walk('C5', -1, -2)).toEqual(['B4', 'Bb4']);
    // D major: F and C are sharp.
    expect(walk('E4', 2, 2)).toEqual(['F4', 'F#4']);
  });

  it('uses E♯, B♯, F♭ and C♭ only when the key has them', () => {
    expect(name(spellChromatic(semitoneOf(p('C5')) - 1, -1, false))).toBe('B4');
    expect(name(spellChromatic(semitoneOf(p('F4')), 0, true))).toBe('F4');
    // G♭ major has C♭.
    expect(name(spellChromatic(semitoneOf(p('B4')), -6, false))).toBe('Cb5');
  });
});
