import { describe, expect, it } from 'vitest';
import { ACCIDENTALS, chordStrokes, findChordAt, MENU_SUFFIXES, nextSuffix, placedChords, ROOTS, setAccidental, setSuffix } from './chords';
import { hasGlyph } from './glyphs';
import { createScore, parseScore, serializeScore, type Stroke } from './model';

const X = 100;
const Y = 60;
const other: Stroke = { width: 0.6, points: [1, 1, 2, 2, 3, 3] };

describe('the chord font', () => {
  it('has every letter and sign that a chord name uses', () => {
    for (const s of [...ROOTS, ...MENU_SUFFIXES]) for (const ch of s) expect(hasGlyph(ch)).toBe(true);
  });
});

describe('placedChords', () => {
  it('finds every root with every suffix, and where its strokes are', () => {
    for (const root of ROOTS) {
      for (const accidental of ACCIDENTALS) {
        for (const suffix of MENU_SUFFIXES) {
          const strokes = [other, ...chordStrokes({ root, accidental, suffix }, X, Y), other];
          const [c, ...rest] = placedChords(strokes);
          expect(rest).toEqual([]);
          expect(c).toMatchObject({ root, accidental, suffix, start: 1, count: strokes.length - 2 });
        }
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

  it('tells a tap on the "m" of a minor chord as a tap on the suffix', () => {
    const strokes = chordStrokes({ root: 'E', suffix: 'm' }, X, Y);
    const [c] = placedChords(strokes);
    expect(findChordAt(strokes, (c.rootRight + c.right) / 2, Y - 1)).toMatchObject({ on: 'suffix' });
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

describe('flat and sharp on the root', () => {
  it('sets, swaps and removes the flat or sharp, and keeps the suffix', () => {
    const strokes = chordStrokes({ root: 'B', suffix: 'm7' }, X, Y);
    const flat = setAccidental(strokes, placedChords(strokes)[0], '♭');
    expect(placedChords(flat)).toMatchObject([{ root: 'B', accidental: '♭', suffix: 'm7', x: X, y: Y }]);
    const sharp = setAccidental(flat, placedChords(flat)[0], '♯');
    expect(placedChords(sharp)).toMatchObject([{ accidental: '♯', suffix: 'm7' }]);
    const none = setAccidental(sharp, placedChords(sharp)[0], '');
    expect(none).toEqual(strokes);
  });

  it('counts as part of the letter for a tap', () => {
    const strokes = chordStrokes({ root: 'E', accidental: '♭', suffix: '7' }, X, Y);
    const [c] = placedChords(strokes);
    const letterOnly = placedChords(chordStrokes({ root: 'E', suffix: '7' }, X, Y))[0];
    expect(c.rootRight).toBeGreaterThan(letterOnly.rootRight);
    expect(findChordAt(strokes, c.rootRight - 0.5, Y - 3)).toMatchObject({ on: 'root' });
    expect(findChordAt(strokes, c.rootRight + 2, Y - 1)).toMatchObject({ on: 'suffix' });
  });
});
