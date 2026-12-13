import { describe, expect, it } from 'vitest';
import { chordStrokes, findChordAt, hasNumber, nextSuffix, NUMBER_SUFFIXES, placedChords, ROOTS, setSuffix } from './chords';
import { hasGlyph } from './glyphs';
import { createScore, parseScore, serializeScore, type Stroke } from './model';

const X = 100;
const Y = 60;
const other: Stroke = { width: 0.6, points: [1, 1, 2, 2, 3, 3] };

describe('the chord font', () => {
  it('has every letter and sign that a chord name uses', () => {
    for (const s of [...ROOTS, ...NUMBER_SUFFIXES, 'dim', 'aug']) for (const ch of s) expect(hasGlyph(ch)).toBe(true);
  });
});

describe('placedChords', () => {
  it('finds every root with every suffix, and where its strokes are', () => {
    for (const root of ROOTS) {
      for (const suffix of ['', 'm', 'maj7', 'm7', ...NUMBER_SUFFIXES]) {
        const strokes = [other, ...chordStrokes({ root, suffix }, X, Y), other];
        const [c, ...rest] = placedChords(strokes);
        expect(rest).toEqual([]);
        expect(c).toMatchObject({ root, suffix, start: 1, count: strokes.length - 2 });
      }
    }
  });

  it('finds two chords side by side', () => {
    const strokes = [...chordStrokes({ root: 'C', suffix: 'm7' }, X, Y), ...chordStrokes({ root: 'F', suffix: '' }, X + 20, Y)];
    expect(placedChords(strokes).map(c => c.root + c.suffix)).toEqual(['Cm7', 'F']);
  });

  it('still knows a chord after the score is saved and opened again', () => {
    const score = createScore('A');
    score.pages[0].strokes.push(...chordStrokes({ root: 'G', suffix: '7♭9' }, 101.2345, 52.3456));
    const strokes = parseScore(serializeScore(score)).pages[0].strokes;
    expect(placedChords(strokes)).toMatchObject([{ root: 'G', suffix: '7♭9' }]);
  });
});

describe('tap on a chord', () => {
  it('tells a tap on the letter from a tap on the suffix', () => {
    const strokes = chordStrokes({ root: 'D', suffix: 'maj7' }, X, Y);
    const [c] = placedChords(strokes);
    expect(findChordAt(strokes, X + 1, Y - 2)).toMatchObject({ on: 'root' });
    expect(findChordAt(strokes, (c.rootRight + c.right) / 2, Y - 1)).toMatchObject({ on: 'suffix' });
    expect(findChordAt(strokes, c.right + 5, Y)).toBeNull();
  });

  it('goes major, minor, seventh, minor seventh, major', () => {
    expect(['', 'm', '7', 'm7'].map(nextSuffix)).toEqual(['m', '7', 'm7', '']);
    expect(nextSuffix('maj7')).toBe('');
    expect(nextSuffix('9')).toBe('');
  });

  it('opens the numbers only for a suffix with a number in it', () => {
    expect(hasNumber('maj7')).toBe(true);
    expect(hasNumber('m7♭5')).toBe(true);
    expect(hasNumber('m')).toBe(false);
    expect(hasNumber('')).toBe(false);
  });

  it('changes the suffix in place and keeps the other strokes', () => {
    const strokes = [other, ...chordStrokes({ root: 'A', suffix: 'm' }, X, Y), other];
    const [c] = placedChords(strokes);
    const after = setSuffix(strokes, c, 'm7');
    expect(after[0]).toBe(other);
    expect(after[after.length - 1]).toBe(other);
    expect(placedChords(after)).toMatchObject([{ root: 'A', suffix: 'm7', x: X, y: Y }]);
  });
});
