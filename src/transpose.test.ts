import { describe, expect, it } from 'vitest';
import { chordName, chordStrokes, placedChords, type Chord } from './chords';
import { layout } from './layout';
import { createScore, type Score, type Stroke } from './model';
import { INTERVALS, type Interval } from './pitch';
import { scoreKey, transposeScore } from './transpose';

const iv = (short: string, up = true): Interval => {
  const i = INTERVALS.find(x => x.short === short)!;
  return up ? { steps: i.steps, semitones: i.semitones } : { steps: -i.steps, semitones: -i.semitones };
};
const ink: Stroke = { width: 0.6, points: [10, 10, 20, 20] };

/** A score in a key, with chord names over the first two lines and a pen stroke. */
function lead(key: number, chords: Chord[]): Score {
  const s = createScore('Song');
  s.pages.push({ strokes: [] });
  const sys = layout(s, 0).systems;
  // Every line of both pages is in the key, as after a MusicXML or iReal Pro import.
  if (key) {
    s.pages[0].lines = sys.map((_, i) => (i === 1 ? { key, time: '3/4' } : { key }));
    s.pages[1].lines = layout(s, 1).systems.map(() => ({ key }));
  }
  const strokes: Stroke[] = [ink];
  chords.forEach((c, i) => strokes.push(...chordStrokes(c, 30 + 40 * (i % 4), sys[Math.floor(i / 4)].top - 3)));
  s.pages[0].strokes = strokes;
  return s;
}
const names = (s: Score, page = 0) => placedChords(s.pages[page].strokes).map(chordName);

describe('transposeScore', () => {
  it('moves the chord names and the key of every line on every page', () => {
    const before = lead(-1, [
      { root: 'F', suffix: '' }, { root: 'G', suffix: 'm7' }, { root: 'C', suffix: '7', bass: { root: 'E' } }, { root: 'B', accidental: '♭', suffix: 'maj7' },
      { root: 'D', suffix: 'm' },
    ]);
    const after = transposeScore(before, iv('M2'));
    expect(names(after)).toEqual(['G', 'Am7', 'D7/F♯', 'Cmaj7', 'Em']);
    const lines = (p: number) => layout(after, p).systems.map(sys => sys.key);
    expect(new Set(lines(0))).toEqual(new Set([1]));
    expect(new Set(lines(1))).toEqual(new Set([1]));
    expect(after.pages[0].lines?.[1]).toMatchObject({ key: 1, time: '3/4' });   // other options stay
  });

  it('keeps the place of each chord and leaves other strokes alone', () => {
    const before = lead(0, [{ root: 'C', suffix: '' }, { root: 'A', suffix: 'm' }]);
    const after = transposeScore(before, iv('P4'));
    expect(after.pages[0].strokes[0]).toBe(ink);
    const [a, b] = placedChords(before.pages[0].strokes);
    const [c, d] = placedChords(after.pages[0].strokes);
    expect([c.x, c.y, d.x, d.y]).toEqual([a.x, a.y, b.x, b.y]);
    expect(names(after)).toEqual(['F', 'Dm']);
    expect(scoreKey(after)).toBe(-1);
  });

  it('spells the new key with at most 6 sharps or flats, and the chords with it', () => {
    const after = transposeScore(lead(7, [{ root: 'C', accidental: '♯', suffix: '' }, { root: 'F', accidental: '♯', suffix: 'm' }]), iv('M2'));
    expect(scoreKey(after)).toBe(-3);
    expect(names(after)).toEqual(['E♭', 'A♭m']);
  });

  it('leaves blank lines without a key as they are, and moves lines in C that have music', () => {
    const s = lead(0, [{ root: 'C', suffix: '' }, { root: 'G', suffix: '' }, { root: 'F', suffix: '' }, { root: 'C', suffix: '' }, { root: 'A', suffix: 'm' }]);
    s.pages[0].lines = [{ key: -1 }];   // line 1 in F; line 2 has a chord but no key (C); the rest are blank
    const after = transposeScore(s, iv('M2'));
    const keys = layout(after, 0).systems.map(sys => sys.key);
    expect(keys[0]).toBe(1);   // F → G
    expect(keys[1]).toBe(2);   // C → D, since the line has music
    expect(keys.slice(2).every(k => k === 0)).toBe(true);   // blank lines stay without a key
    expect(after.pages[1].lines).toBeUndefined();
  });

  it('goes down too, and back to where it started', () => {
    const before = lead(2, [{ root: 'D', suffix: 'maj7' }, { root: 'B', suffix: 'm7' }, { root: 'E', suffix: '7', bass: { root: 'G', accidental: '♯' } }]);
    const down = transposeScore(before, iv('m3', false));
    expect(names(down)).toEqual(['Bmaj7', 'G♯m7', 'C♯7/E♯']);   // E♯ is the right spelling in B major
    expect(scoreKey(down)).toBe(5);
    const back = transposeScore(down, iv('m3'));
    expect(names(back)).toEqual(names(before));
    expect(scoreKey(back)).toBe(2);
  });

  it('does not change the score it is given', () => {
    const before = lead(0, [{ root: 'C', suffix: '' }]);
    const copy = JSON.stringify(before);
    transposeScore(before, iv('M2'));
    expect(JSON.stringify(before)).toBe(copy);
  });
});
