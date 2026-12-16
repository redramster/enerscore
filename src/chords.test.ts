import { describe, expect, it } from 'vitest';
import { ACCIDENTALS, boldChords, chordBoxAt, chordName, chordStrokes, findChordAt, isMinor, MENU_SUFFIXES, minorOf, placedChords, ROOTS, setAccidental, setBass, setSuffix } from './chords';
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

  it('finds a chord by its box: over the letters and the space between them, but not right of the chord', () => {
    const strokes = chordStrokes({ root: 'A', suffix: 'm7' }, X, Y);
    const [c] = placedChords(strokes);
    expect(chordBoxAt(strokes, c.x + 0.3, c.top + 0.3)).toMatchObject({ root: 'A' });   // an empty corner of the box
    expect(chordBoxAt(strokes, (c.rootRight + c.right) / 2, c.bottom + 0.5)).toMatchObject({ root: 'A' });
    expect(chordBoxAt(strokes, c.x - 0.5, Y - 1)).toMatchObject({ root: 'A' });
    expect(chordBoxAt(strokes, c.right + 0.3, Y - 1)).toBeNull();   // where a flat or an "m" is written
    expect(chordBoxAt(strokes, c.x + 1, c.top - 2)).toBeNull();
  });

  it('reads a chord in the thin lines of before, and draws it again in bold', () => {
    const bold = chordStrokes({ root: 'B', accidental: '♭', suffix: 'm7', bass: { root: 'F' } }, X, Y);
    const thin = bold.map(s => ({ ...s, width: ({ 0.72: 0.45, 0.52: 0.32, 0.64: 0.4 } as Record<number, number>)[s.width] }));
    const page = [{ width: 0.6, points: [1, 1, 2, 2] }, ...thin, { width: 0.6, points: [3, 3, 4, 4] }];
    expect(placedChords(page)).toMatchObject([{ root: 'B', accidental: '♭', suffix: 'm7', bass: { root: 'F' }, bold: false }]);
    const after = boldChords(page);
    expect(after.slice(1, -1)).toEqual(bold);
    expect(after[0]).toBe(page[0]);
    expect(placedChords(after)[0].bold).toBe(true);
    expect(boldChords(after)).toBe(after);   // nothing left to change
  });

  it('makes the minor form of a suffix', () => {
    expect(['', '7', '6', 'maj7', 'sus4', 'm', 'm7', 'm(maj7)'].map(minorOf)).toEqual(['m', 'm7', 'm6', 'm', 'm', 'm', 'm7', 'm(maj7)']);
    expect(isMinor('maj7')).toBe(false);
    expect(isMinor('m7♭5')).toBe(true);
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

describe('rare chord types and slash chords', () => {
  it('finds a suffix outside the menu, written with the font', () => {
    for (const suffix of ['13♯11', 'm(add9)', '7♭9♯5', '-7', 'Δ7', 'ø7', '°7', '+', 'no3', 'm11♭5']) {
      const strokes = [other, ...chordStrokes({ root: 'G', suffix }, X, Y), other];
      expect(placedChords(strokes)).toMatchObject([{ root: 'G', suffix, start: 1, count: strokes.length - 2 }]);
    }
  });

  it('finds a slash chord, with flats and sharps on both letters', () => {
    const c = { root: 'D' as const, accidental: '♭' as const, suffix: 'maj7', bass: { root: 'F' as const, accidental: '♯' as const } };
    const strokes = [other, ...chordStrokes(c, X, Y), other];
    const [p] = placedChords(strokes);
    expect(chordName(p)).toBe('D♭maj7/F♯');
    expect(p.count).toBe(strokes.length - 2);
    expect(chordName(placedChords(chordStrokes({ root: 'C', suffix: '', bass: { root: 'G' } }, X, Y))[0])).toBe('C/G');
    expect(chordName(placedChords(chordStrokes({ root: 'A', suffix: '6/9', bass: { root: 'E' } }, X, Y))[0])).toBe('A6/9/E');
  });

  it('sets and removes the bass, and keeps it when the suffix changes', () => {
    const strokes = chordStrokes({ root: 'C', suffix: 'm7' }, X, Y);
    const withBass = setBass(strokes, placedChords(strokes)[0], { root: 'B', accidental: '♭' });
    expect(chordName(placedChords(withBass)[0])).toBe('Cm7/B♭');
    const nine = setSuffix(withBass, placedChords(withBass)[0], '9');
    expect(chordName(placedChords(nine)[0])).toBe('C9/B♭');
    expect(setBass(nine, placedChords(nine)[0], null)).toEqual(chordStrokes({ root: 'C', suffix: '9' }, X, Y));
  });

  it('counts a tap on the bass as a tap after the letter', () => {
    const strokes = chordStrokes({ root: 'C', suffix: '', bass: { root: 'G' } }, X, Y);
    const [c] = placedChords(strokes);
    expect(findChordAt(strokes, c.right - 1, Y - 1)).toMatchObject({ on: 'suffix' });
  });
});
