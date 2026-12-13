import { describe, expect, it } from 'vitest';
import { STAVE_SPACE as S } from './layout';
import type { Stroke } from './model';
import drawn from './rests.drawn.json';
import { recognizeRest, restStrokes, type RestKind } from './rests';

const X = 100;
const Y = 60;

function path(...corners: [number, number][]): Stroke {
  const points: number[] = [];
  for (let i = 0; i < corners.length - 1; i++) {
    const [x1, y1] = corners[i];
    const [x2, y2] = corners[i + 1];
    for (let k = 0; k < 8; k++) points.push(x1 + ((x2 - x1) * k) / 8, y1 + ((y2 - y1) * k) / 8);
  }
  points.push(...corners[corners.length - 1]);
  return { width: 0.6, points };
}

const span = (strokes: Stroke[]) => {
  const xs = strokes.flatMap(s => s.points.filter((_, i) => i % 2 === 0));
  const ys = strokes.flatMap(s => s.points.filter((_, i) => i % 2 === 1));
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
};

describe('recognizeRest', () => {
  it.each((drawn as Stroke[]).map((s, i) => [i, s] as const))('takes zigzag %i drawn in the app as a rest at its center', (_, stroke) => {
    const r = recognizeRest(stroke);
    expect(r).not.toBeNull();
    const b = span([stroke]);
    expect(r!.x).toBeCloseTo((b.left + b.right) / 2, 5);
    expect(r!.y).toBeCloseTo((b.top + b.bottom) / 2, 5);
  });

  it('takes a plain zigzag that starts to the right or to the left', () => {
    expect(recognizeRest(path([X - 1, Y - 3], [X + 1, Y - 1.5], [X - 1, Y], [X + 1, Y + 1.5], [X - 0.5, Y + 3]))).not.toBeNull();
    expect(recognizeRest(path([X + 1, Y - 3], [X - 1, Y - 1.5], [X + 1, Y], [X - 1, Y + 1.5]))).not.toBeNull();
  });

  it('leaves a flat, a box, a line, a slur, a sideways wave and a small zigzag as drawn', () => {
    expect(recognizeRest(path([X, Y - 3], [X, Y + 1], [X + 1.5, Y + 1], [X + 1.5, Y - 0.5], [X, Y - 0.5]))).toBeNull();
    expect(recognizeRest(path([X - 1.5, Y - 1.5], [X - 1.5, Y + 1.5], [X + 1.5, Y + 1.5], [X + 1.5, Y - 1.5], [X - 1.4, Y - 1.5]))).toBeNull();
    expect(recognizeRest(path([X, Y - 3], [X, Y + 3]))).toBeNull();
    expect(recognizeRest(path([X - 6, Y], [X - 3, Y - 1.5], [X + 3, Y - 1.5], [X + 6, Y]))).toBeNull();
    expect(recognizeRest(path([X - 6, Y], [X - 4, Y - 1], [X - 2, Y + 1], [X, Y - 1], [X + 2, Y + 1], [X + 4, Y - 1]))).toBeNull();
    expect(recognizeRest(path([X - 0.4, Y - 0.8], [X + 0.4, Y - 0.3], [X - 0.4, Y + 0.2], [X + 0.4, Y + 0.7]))).toBeNull();
  });
});

describe('restStrokes', () => {
  it('draws each rest centered near its point, at the printed size', () => {
    for (const kind of ['quarter', 'eighth', 'sixteenth'] as RestKind[]) {
      const b = span(restStrokes(kind, X, Y));
      expect(b.bottom - b.top).toBeGreaterThan(1.8 * S);
      expect(b.bottom - b.top).toBeLessThan(3.5 * S);
      expect(Math.abs((b.left + b.right) / 2 - X)).toBeLessThan(0.5 * S);
      expect(Math.abs((b.top + b.bottom) / 2 - Y)).toBeLessThan(0.5 * S);
    }
  });

  it('gives the eighth rest one dot and the sixteenth rest two', () => {
    const dots = (k: RestKind) => restStrokes(k, X, Y).filter(s => s.points.length === 2).length;
    expect(dots('eighth')).toBe(1);
    expect(dots('sixteenth')).toBe(2);
    expect(dots('quarter')).toBe(0);
  });

  it('draws the half rest as a thick bar that sits on the point', () => {
    const [bar, ...rest] = restStrokes('half', X, Y);
    expect(rest).toEqual([]);
    expect(bar.points[1]).toBe(bar.points[3]);
    expect(bar.points[1] + bar.width / 2).toBeCloseTo(Y, 5);
    expect(bar.width).toBeGreaterThan(0.4 * S);
  });
});
