import { describe, expect, it } from 'vitest';
import { STAVE_SPACE as S } from './layout';
import type { Stroke } from './model';
import drawn from './signs.drawn.json';
import { recognizeSign, signStrokes } from './signs';

const X = 100;
const Y = 60;

/** A stroke through the given points, with extra points on each straight part. */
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

/** An arc around (cx, cy), from angle a to angle b (radians, y down). */
function arc(cx: number, cy: number, rx: number, ry: number, a: number, b: number, n = 16): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const t = a + ((b - a) * i) / n;
    out.push([cx + rx * Math.cos(t), cy + ry * Math.sin(t)]);
  }
  return out;
}

function box(cx: number, cy: number, w: number, h: number): Stroke {
  return path([cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2], [cx + w / 2, cy + h / 2], [cx - w / 2, cy + h / 2], [cx - w / 2 + 0.2, cy - h / 2 + 0.3]);
}

/** A hand-drawn flat: down the stem, back up a little, then the bowl to the right and down to the foot. */
function flat(x: number, bowlY: number, h = 3 * S, retrace = true): Stroke {
  const top = bowlY - h * 0.7;
  const foot = bowlY + h * 0.3;
  const r = h * 0.3;
  const start: [number, number][] = retrace ? [[x, top], [x, foot], [x, bowlY - r * 0.5]] : [[x, top], [x, bowlY - r * 0.5]];
  return path(...start, ...arc(x + r * 0.2, bowlY, r * 1.1, r * 0.6, retrace ? -Math.PI * 0.75 : -Math.PI * 0.6, Math.PI * 0.6), [x, foot]);
}

describe('recognizeSign: box to sharp', () => {
  it('takes a box drawn in one stroke as a sharp at its center', () => {
    expect(recognizeSign(box(X, Y, 1.5 * S, 1.6 * S))).toMatchObject({ kind: 'sharp' });
    const s = recognizeSign(box(X, Y, 1.5 * S, 1.6 * S))!;
    expect(s.x).toBeCloseTo(X, 0);
    expect(s.y).toBeCloseTo(Y, 0);
  });

  it('takes a slightly wide or tall box with rounded corners', () => {
    const rounded = path(
      [X - 1.2, Y - 1.6], [X + 1.2, Y - 1.6], [X + 1.6, Y - 1.2], [X + 1.6, Y + 1.2], [X + 1.2, Y + 1.6],
      [X - 1.2, Y + 1.6], [X - 1.6, Y + 1.2], [X - 1.6, Y - 1.2], [X - 1.1, Y - 1.6],
    );
    expect(recognizeSign(rounded)?.kind).toBe('sharp');
    expect(recognizeSign(box(X, Y, 2.4 * S, 1.4 * S))?.kind).toBe('sharp');
  });

  it('leaves a circle, an open box, a tiny box and a big frame as drawn', () => {
    expect(recognizeSign(path(...arc(X, Y, 1.6, 1.6, 0, Math.PI * 2, 32)))).toBeNull();
    expect(recognizeSign(path([X - 1.5, Y - 1.5], [X - 1.5, Y + 1.5], [X + 1.5, Y + 1.5], [X + 1.5, Y - 1.5]))).toBeNull();
    expect(recognizeSign(box(X, Y, 0.5 * S, 0.5 * S))).toBeNull();
    expect(recognizeSign(box(X, Y, 8 * S, 6 * S))).toBeNull();
  });
});

describe('recognizeSign: flat', () => {
  it('takes a "b" as a flat, placed on its bowl', () => {
    for (const retrace of [true, false]) {
      const s = recognizeSign(flat(X, Y, 3 * S, retrace));
      expect(s).toMatchObject({ kind: 'flat' });
      expect(Math.abs(s!.x - X)).toBeLessThan(0.5);
      expect(Math.abs(s!.y - Y)).toBeLessThan(0.6);
    }
  });

  it('takes a smaller and a larger "b"', () => {
    expect(recognizeSign(flat(X, Y, 2.2 * S))?.kind).toBe('flat');
    expect(recognizeSign(flat(X, Y, 5 * S))?.kind).toBe('flat');
  });

  it('leaves a "d", a "p", an "h" and a straight line as drawn', () => {
    const mirror = (s: Stroke): Stroke => ({ ...s, points: s.points.map((v, i) => (i % 2 === 0 ? 2 * X - v : v)) });
    const flip = (s: Stroke): Stroke => ({ ...s, points: s.points.map((v, i) => (i % 2 === 1 ? 2 * Y - v : v)) });
    expect(recognizeSign(mirror(flat(X, Y)))).toBeNull();   // d
    expect(recognizeSign(flip(flat(X, Y)))).toBeNull();   // p
    const h = path([X, Y - 4], [X, Y + 2], [X, Y - 0.5], ...arc(X + 1, Y - 0.5, 1, 1, Math.PI, Math.PI * 2, 8), [X + 2, Y + 2]);
    expect(recognizeSign(h)).toBeNull();
    expect(recognizeSign(path([X, Y - 4], [X, Y + 2]))).toBeNull();
  });
});

describe('recognizeSign: shapes that stay as drawn', () => {
  it('leaves a triangle, an oval, a "6", a "c" and a slur', () => {
    expect(recognizeSign(path([X, Y - 2], [X + 2, Y + 1.5], [X - 2, Y + 1.5], [X - 0.1, Y - 1.8]))).toBeNull();
    expect(recognizeSign(path(...arc(X, Y, 2.2, 1.5, 0, Math.PI * 2, 32)))).toBeNull();
    expect(recognizeSign(path([X + 1, Y - 4], ...arc(X, Y, 1.3, 1.3, Math.PI, Math.PI * 3, 20)))).toBeNull();
    expect(recognizeSign(path(...arc(X, Y, 1.5, 1.8, -Math.PI * 0.3, -Math.PI * 1.7, 16)))).toBeNull();
    expect(recognizeSign(path(...arc(X, Y, 8, 2, Math.PI, Math.PI * 2, 20)))).toBeNull();
  });
});

describe('recognizeSign on shapes drawn by hand in the app', () => {
  // Strokes as the app saved them from a mouse: small "b"s whose bowl closes at the stem,
  // a slanted "b", and boxes with slanted sides and an overshoot at the end.
  it.each((drawn as { drawn: string; stroke: Stroke }[]).map((d, i) => [i, d.drawn, d.stroke] as const))('stroke %i is a %s', (_, kind, stroke) => {
    expect(recognizeSign(stroke)?.kind).toBe(kind);
  });

  it('places a drawn flat on its stem and bowl', () => {
    const s = recognizeSign((drawn as { stroke: Stroke }[])[2].stroke)!;
    expect(s.x).toBeCloseTo(36.28, 0);
    expect(s.y).toBeGreaterThan(78);
    expect(s.y).toBeLessThan(80.8);
  });
});

describe('signStrokes', () => {
  /** The box that the center lines of the strokes cover. */
  const span = (strokes: Stroke[]) => {
    const xs = strokes.flatMap(s => s.points.filter((_, i) => i % 2 === 0));
    const ys = strokes.flatMap(s => s.points.filter((_, i) => i % 2 === 1));
    return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
  };

  it('draws a sharp: two upright lines and two thick bars that rise to the right, centered on the point', () => {
    const strokes = signStrokes('sharp', X, Y);
    expect(strokes).toHaveLength(4);
    const [left, right, bar1, bar2] = strokes;
    for (const v of [left, right]) expect(v.points[0]).toBe(v.points[2]);
    expect(left.points[0]).toBeLessThan(X);
    expect(right.points[0]).toBeGreaterThan(X);
    for (const b of [bar1, bar2]) {
      expect(b.width).toBeGreaterThan(left.width);
      expect(b.points[3]).toBeLessThan(b.points[1]);   // the right end is higher
    }
    const b = span(strokes);
    expect((b.top + b.bottom) / 2).toBeCloseTo(Y, 0);
    expect((b.left + b.right) / 2).toBeCloseTo(X, 0);
    expect(b.bottom - b.top).toBeGreaterThan(2 * S);
    expect(b.bottom - b.top).toBeLessThan(3.5 * S);
  });

  it('draws a flat: a stem on the point and a bowl to its right around the point', () => {
    const [stem, bowl, ...rest] = signStrokes('flat', X, Y);
    expect(rest).toEqual([]);
    expect(stem.points[0]).toBe(X);
    expect(stem.points[2]).toBe(X);
    expect(Math.min(stem.points[1], stem.points[3])).toBeLessThan(Y - 1.5 * S);   // the stem goes well above
    const b = span([bowl]);
    expect(b.left).toBeGreaterThanOrEqual(X - 0.01);
    expect(b.right).toBeGreaterThan(X + 0.6 * S);
    expect(b.top).toBeLessThan(Y);
    expect(b.bottom).toBeGreaterThan(Y);
    expect(b.bottom - b.top).toBeLessThan(1.5 * S);
  });
});
