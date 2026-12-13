import { describe, expect, it } from 'vitest';
import { createScore, parseScore, serializeScore, type Stroke } from './model';
import { restStrokes } from './rests';
import { signStrokes } from './signs';
import { changeSymbol, findSymbolAt } from './symbols';

const X = 100;
const Y = 60;
const other: Stroke = { width: 0.6, points: [1, 1, 2, 2, 3, 3] };

describe('findSymbolAt', () => {
  it('finds a placed sharp, flat or rest under a tap, with the place of its strokes', () => {
    const sharp = [other, ...signStrokes('sharp', X, Y), other];
    expect(findSymbolAt(sharp, X + 0.3, Y - 1)).toMatchObject({ kind: 'sharp', start: 1, count: 4 });
    const flat = [...signStrokes('flat', X, Y)];
    expect(findSymbolAt(flat, X + 0.8, Y)).toMatchObject({ kind: 'flat', start: 0, count: 2 });
    for (const kind of ['quarter', 'eighth', 'sixteenth', 'half'] as const) {
      const strokes = [other, ...restStrokes(kind, X, Y)];
      expect(findSymbolAt(strokes, X, Y - 0.3)).toMatchObject({ kind, start: 1, count: restStrokes(kind, X, Y).length });
    }
  });

  it('finds nothing away from a sign, or under hand-drawn strokes', () => {
    expect(findSymbolAt(signStrokes('sharp', X, Y), X + 5, Y)).toBeNull();
    expect(findSymbolAt([other], 2, 2)).toBeNull();
  });

  it('still knows a sign after the score is saved and opened again', () => {
    const score = createScore('A');
    score.pages[0].strokes.push(...restStrokes('eighth', 101.234567, 52.345678), ...signStrokes('flat', 90.111, 52.777));
    const strokes = parseScore(serializeScore(score)).pages[0].strokes;
    expect(findSymbolAt(strokes, 101.2, 52.3)).toMatchObject({ kind: 'eighth' });
    expect(findSymbolAt(strokes, 90.6, 52.8)).toMatchObject({ kind: 'flat' });
  });
});

describe('changeSymbol', () => {
  it('goes flat, sharp, natural and back to flat, on the same pitch', () => {
    const strokes = [other, ...signStrokes('flat', X, Y), other];
    let now = strokes;
    const seen: string[] = [];
    for (let i = 0; i < 3; i++) {
      now = changeSymbol(now, findSymbolAt(now, X + 0.3, Y)!);
      const s = findSymbolAt(now, X + 0.3, Y)!;
      seen.push(s.kind);
      expect(s.y).toBeCloseTo(Y, 5);
    }
    expect(seen).toEqual(['sharp', 'natural', 'flat']);
    expect(now[0]).toBe(other);
    expect(now[now.length - 1]).toBe(other);
    expect(now).toEqual(strokes);
  });

  it('draws a natural: two upright lines, offset, and two bars that rise to the right', () => {
    const [left, right, bar1, bar2] = signStrokes('natural', X, Y);
    expect(left.points[0]).toBeLessThan(X);
    expect(right.points[0]).toBeGreaterThan(X);
    expect(Math.min(left.points[1], left.points[3])).toBeLessThan(Math.min(right.points[1], right.points[3]));   // the left line starts higher
    for (const b of [bar1, bar2]) {
      expect(b.width).toBeGreaterThan(left.width);
      expect(b.points[3]).toBeLessThan(b.points[1]);
    }
  });

  it('goes quarter, eighth, sixteenth, half and back to quarter', () => {
    let strokes = restStrokes('quarter', X, Y);
    const seen: string[] = [];
    for (let i = 0; i < 4; i++) {
      strokes = changeSymbol(strokes, findSymbolAt(strokes, X, Y - 0.3)!);
      seen.push(findSymbolAt(strokes, X, Y - 0.3)!.kind);
    }
    expect(seen).toEqual(['eighth', 'sixteenth', 'half', 'quarter']);
    expect(strokes).toEqual(restStrokes('quarter', X, Y));
  });
});
