import { describe, expect, it } from 'vitest';
import { eraseAlong, eraseAt } from './eraser';
import type { Stroke } from './model';

/** A horizontal stroke from x = 0 to x = 100 at y = 50, one point per millimetre. */
function line(width = 0.6): Stroke {
  const points: number[] = [];
  for (let x = 0; x <= 100; x++) points.push(x, 50);
  return { width, points };
}
const xs = (s: Stroke) => s.points.filter((_, i) => i % 2 === 0);
const R = 2.5;

describe('eraseAt', () => {
  it('returns the same array when the eraser touches nothing', () => {
    const strokes = [line()];
    expect(eraseAt(strokes, 50, 80, R)).toBe(strokes);
  });

  it('splits a stroke in two when it erases the middle', () => {
    const out = eraseAt([line()], 50, 50, R);
    expect(out).toHaveLength(2);
    const cut = R + 0.3;   // eraser radius plus half the stroke width
    expect(xs(out[0])[0]).toBe(0);
    expect(xs(out[0]).at(-1)).toBeCloseTo(50 - cut);
    expect(xs(out[1])[0]).toBeCloseTo(50 + cut);
    expect(xs(out[1]).at(-1)).toBe(100);
    expect(out.every(s => s.width === 0.6)).toBe(true);
  });

  it('shortens a stroke when it erases an end', () => {
    const out = eraseAt([line()], 0, 50, R);
    expect(out).toHaveLength(1);
    expect(xs(out[0])[0]).toBeCloseTo(R + 0.3);
    expect(xs(out[0]).at(-1)).toBe(100);
  });

  it('cuts a long segment that passes through the eraser with both ends outside', () => {
    const out = eraseAt([{ width: 0.6, points: [0, 50, 100, 50] }], 50, 50, R);
    expect(out).toHaveLength(2);
    expect(out[0].points).toEqual([0, 50, expect.closeTo(47.2), 50]);
    expect(out[1].points).toEqual([expect.closeTo(52.8), 50, 100, 50]);
  });

  it('removes a dot that is inside the eraser and keeps one that is outside', () => {
    const dot: Stroke = { width: 0.6, points: [10, 10] };
    expect(eraseAt([dot], 11, 10, R)).toEqual([]);
    const strokes = [dot];
    expect(eraseAt(strokes, 30, 10, R)).toBe(strokes);
  });

  it('removes a stroke that is completely inside the eraser', () => {
    expect(eraseAt([{ width: 0.6, points: [10, 10, 11, 10, 11, 11] }], 10.5, 10.5, R)).toEqual([]);
  });

  it('leaves the other strokes and the input untouched', () => {
    const far = { width: 1, points: [0, 200, 100, 200] };
    const hit = line();
    const strokes = [far, hit];
    const before = JSON.stringify(strokes);
    const out = eraseAt(strokes, 50, 50, R);
    expect(out[0]).toBe(far);
    expect(out).toHaveLength(3);
    expect(JSON.stringify(strokes)).toBe(before);
  });

  it('drops the specks that a cut would leave', () => {
    // The eraser covers the stroke except for 0.1 mm at its end.
    const out = eraseAt([{ width: 0.6, points: [0, 50, 2.9, 50] }], 0, 50, R);
    expect(out).toEqual([]);
  });
});

describe('eraseAlong', () => {
  it('erases everything under a fast drag, also between two pointer samples', () => {
    const strokes = [line()];
    // One drag sample jumps 60 mm along the stroke.
    const out = eraseAlong(strokes, 20, 50, 80, 50, R);
    expect(out).toHaveLength(2);
    expect(xs(out[0]).at(-1)).toBeCloseTo(20 - R - 0.3);
    expect(xs(out[1])[0]).toBeCloseTo(80 + R + 0.3);
  });

  it('returns the same array when the drag touches nothing', () => {
    const strokes = [line()];
    expect(eraseAlong(strokes, 0, 100, 100, 100, R)).toBe(strokes);
  });
});
