import { describe, expect, it } from 'vitest';
import { glyphPaths } from './glyphs';
import drawn from './letters.drawn.json';
import { readLetter, readMark } from './letters';
import type { Stroke } from './model';

const samples = (drawn as { char: string; strokes: number[][] }[]).map((d, i) => ({ i, char: d.char, strokes: d.strokes.map(points => ({ width: 0.6, points })) as Stroke[] }));

describe('readLetter', () => {
  /** The letter drawn again: moved, scaled, slanted a little, and with a shaky hand. */
  function again(strokes: Stroke[], seed: number, scale: number, slant: number): Stroke[] {
    let r = seed;
    const rand = () => ((r = (r * 9301 + 49297) % 233280) / 233280 - 0.5);
    return strokes.map(s => ({
      ...s,
      points: s.points.map((v, i) => (i % 2 === 0 ? 20 + v * scale + slant * s.points[i + 1] : 30 + v * scale) + rand() * 0.25),
    }));
  }

  it.each(samples.map(s => [s.char, s] as const))('reads %s drawn again in the same hand', (char, s) => {
    for (const [seed, scale, slant] of [[1, 1, 0], [7, 0.8, 0.08], [13, 1.25, -0.08]] as const) {
      expect(readLetter(again(s.strokes, seed, scale, slant))?.root).toBe(char.toUpperCase());
    }
  });

  it('reads the font letters, scaled and moved', () => {
    for (const ch of ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'a', 'd', 'g']) {
      const strokes = glyphPaths(ch).map(path => ({ width: 0.6, points: path.flatMap(([x, y]) => [50 + x * 6, 80 + y * 6]) }));
      expect(readLetter(strokes)?.root).toBe(ch.toUpperCase());
    }
  });

  it('puts the baseline at the bottom of a capital and above the tail of a small g', () => {
    const big = samples.find(s => s.char === 'G')!;
    const ys = big.strokes.flatMap(s => s.points.filter((_, i) => i % 2 === 1));
    expect(readLetter(big.strokes)!.baseline).toBeCloseTo(Math.max(...ys), 5);
    const g = samples.find(s => s.char === 'g')!;
    const gy = g.strokes.flatMap(s => s.points.filter((_, i) => i % 2 === 1));
    const r = readLetter(g.strokes)!;
    expect(r.baseline).toBeLessThan(Math.max(...gy) - 2);
    expect(r.baseline).toBeGreaterThan(Math.min(...gy));
  });

  it('reads a small b as no letter, and as a flat beside a chord', () => {
    const b = glyphPaths('b').map(path => ({ width: 0.6, points: path.flatMap(([x, y]) => [50 + x * 6, 80 + y * 6]) }));
    expect(readLetter(b)).toBeNull();
    expect(readMark(b)).toBe('flat');
    const m = glyphPaths('m').map(path => ({ width: 0.6, points: path.flatMap(([x, y]) => [50 + x * 6, 80 + y * 6]) }));
    expect(readMark(m)).toBe('minor');
    const B = glyphPaths('B').map(path => ({ width: 0.6, points: path.flatMap(([x, y]) => [50 + x * 6, 80 + y * 6]) }));
    expect(readMark(B)).toBeNull();
  });

  it('reads nothing from a dot, a long line or a scribble', () => {
    expect(readLetter([{ width: 0.6, points: [10, 10, 10.2, 10.1, 10.1, 10.2, 10, 10.1] }])).toBeNull();
    expect(readLetter([{ width: 0.6, points: Array.from({ length: 40 }, (_, i) => (i % 2 ? 50 : 10 + i)) }])).toBeNull();
    const scribble: number[] = [];
    for (let i = 0; i < 60; i++) scribble.push(50 + 4 * Math.sin(i * 1.7) + i * 0.05, 50 + 4 * Math.cos(i * 2.3));
    expect(readLetter([{ width: 0.6, points: scribble }])).toBeNull();
  });
});
