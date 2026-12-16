import { describe, expect, it } from 'vitest';
import { applyChordMark, readChordMark } from './chordmarks';
import { chordStrokes, placedChords } from './chords';
import type { Stroke } from './model';

const X = 40;
const Y = 30;

/** A hand-drawn stroke through the points, with points between them. */
function stroke(...pts: [number, number][]): Stroke {
  const points: number[] = [];
  for (let i = 1; i < pts.length; i++) {
    const [[x0, y0], [x1, y1]] = [pts[i - 1], pts[i]];
    for (let k = i === 1 ? 0 : 1; k <= 8; k++) points.push(x0 + ((x1 - x0) * k) / 8, y0 + ((y1 - y0) * k) / 8);
  }
  return { width: 0.6, points };
}

/** A curve through the points, sampled along a smooth path. */
function curve(fn: (t: number) => [number, number], n = 40): Stroke {
  const points: number[] = [];
  for (let i = 0; i <= n; i++) points.push(...fn(i / n));
  return { width: 0.6, points };
}

/** A "b" at (x, y): a stem down from y, then a round bowl from its foot back to the stem. */
const flat = (x: number, y: number) =>
  curve(t => {
    if (t < 0.4) return [x, y + (t / 0.4) * 4.4];
    const a = Math.PI / 2 - ((t - 0.4) / 0.6) * 1.5 * Math.PI;
    return [x + 1 + Math.cos(a), y + 3.4 + Math.sin(a)];
  });

/** A "#" at (x, y): two uprights and two bars, four strokes. */
const hash = (x: number, y: number): Stroke[] => [
  stroke([x + 0.8, y], [x + 0.7, y + 4]),
  stroke([x + 2.2, y - 0.2], [x + 2.1, y + 3.8]),
  stroke([x, y + 1.4], [x + 3, y + 1.1]),
  stroke([x, y + 2.7], [x + 3, y + 2.4]),
];

/** A small "m" at (x, y), its top: down, then two humps. */
const em = (x: number, y: number) =>
  curve(t => {
    const w = 3.2;
    const h = 2.6;
    if (t < 0.15) return [x + 0.1 * (t / 0.15), y + h * (1 - t / 0.15)];
    const u = (t - 0.15) / 0.85;
    const hump = Math.floor(u * 2);
    const v = u * 2 - hump;
    const cx = x + 0.1 + (w / 2) * hump;
    return [cx + (w / 2) * v, y + h * (1 - Math.sin(Math.PI * Math.min(v * 1.15, 1)))];
  }, 60);

describe('readChordMark', () => {
  it('reads a "b" as a flat, a "#" or a box as a sharp, and an "m" as minor', () => {
    expect(readChordMark([flat(X, Y)])).toBe('flat');
    expect(readChordMark(hash(X, Y))).toBe('sharp');
    expect(readChordMark([stroke([X, Y], [X + 3, Y], [X + 3, Y + 3], [X, Y + 3], [X, Y])])).toBe('sharp');
    expect(readChordMark([em(X, Y)])).toBe('minor');
  });

  it('reads a plain line or a scribble as nothing', () => {
    expect(readChordMark([stroke([X, Y], [X + 4, Y])])).toBeNull();
    expect(readChordMark([stroke([X, Y], [X + 1, Y + 3])])).toBeNull();
  });
});

describe('applyChordMark', () => {
  const page = [{ width: 0.6, points: [1, 1, 2, 2, 3, 3] }, ...chordStrokes({ root: 'C', suffix: '7' }, X, Y)];
  const [chord] = placedChords(page);

  it('puts a flat or sharp drawn right of the chord on its letter', () => {
    const b = applyChordMark(page, [flat(chord.right + 0.8, chord.top - 0.5)])!;
    expect(placedChords(b.after)[0]).toMatchObject({ root: 'C', accidental: '♭', suffix: '7' });
    const sharp = applyChordMark(page, hash(chord.right + 0.8, chord.top))!;
    expect(placedChords(sharp.after)[0]).toMatchObject({ accidental: '♯' });
    expect(b.after[0]).toBe(page[0]);
  });

  it('makes the chord minor when an "m" is drawn right of it', () => {
    const m = applyChordMark(page, [em(chord.right + 0.8, chord.bottom - 2.6)])!;
    expect(placedChords(m.after)[0]).toMatchObject({ root: 'C', suffix: 'm7' });
  });

  it('leaves marks away from a chord alone', () => {
    expect(applyChordMark(page, [flat(chord.right + 15, chord.top)])).toBeNull();
    expect(applyChordMark(page, [flat(chord.x - 6, chord.top)])).toBeNull();
    expect(applyChordMark(page, [flat(chord.right + 1, chord.bottom + 10)])).toBeNull();
  });
});
