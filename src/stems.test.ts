import { describe, expect, it } from 'vitest';
import { STAVE_SPACE as S } from './layout';
import { createScore, parseScore, serializeScore, type Stroke } from './model';
import { findHead, noteStrokes } from './notes';
import { LONGEST_STEM, SHORTEST_STEM, stemFor } from './stems';

const X = 100;
const Y = 50;

/** A hand-drawn line from (x1, y1) to (x2, y2), with a small side wobble. */
function line(x1: number, y1: number, x2: number, y2: number, wobble = 0): Stroke {
  const points: number[] = [];
  const n = 20;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    points.push(x1 + (x2 - x1) * t + wobble * Math.sin(t * Math.PI * 3), y1 + (y2 - y1) * t);
  }
  return { width: 0.6, points };
}

const filled = noteStrokes('filled', X, Y);
const headRight = X + 0.6 * S;
const headLeft = X - 0.6 * S;

describe('findHead', () => {
  it('finds the center of filled and empty heads', () => {
    for (const kind of ['filled', 'empty'] as const) {
      const h = findHead(noteStrokes(kind, X, Y)[0]);
      expect(h).not.toBeNull();
      expect(h!.x).toBeCloseTo(X, 5);
      expect(h!.y).toBeCloseTo(Y, 5);
    }
  });

  it('ignores the dot, hand-drawn strokes and a stem', () => {
    expect(findHead(noteStrokes('dotted', X, Y)[1])).toBeNull();
    expect(findHead(line(X, Y, X, Y - 7))).toBeNull();
    const circle: Stroke = { width: 0.3, points: noteStrokes('empty', X, Y)[0].points.map((v, i) => v + (i === 10 ? 0.5 : 0)) };
    expect(findHead(circle)).toBeNull();   // not closed the way a placed head is
  });
});

describe('stemFor', () => {
  it('makes an up stem on the right side of the head from a line drawn upwards beside it', () => {
    const stem = stemFor(line(headRight + 0.3, Y, headRight + 0.1, Y - 3.5 * S), filled);
    expect(stem).not.toBeNull();
    const [x1, y1, x2, y2] = stem!.points;
    expect(stem!.points).toHaveLength(4);
    expect(x1).toBe(x2);   // exactly vertical
    expect(x1 + stem!.width / 2).toBeGreaterThan(X + 0.5 * S);   // on the right edge of the head
    expect(x1 + stem!.width / 2).toBeLessThanOrEqual(X + 0.65 * S);
    expect(Math.abs(y1 - Y)).toBeLessThan(0.5 * S);   // starts at the head
    expect(y2).toBeCloseTo(Y - 3.5 * S, 2);   // ends where the line ended
  });

  it('makes a down stem on the left side of the head from a line drawn downwards beside it', () => {
    const stem = stemFor(line(headLeft - 0.2, Y + 0.2, headLeft - 0.4, Y + 3 * S), filled);
    expect(stem).not.toBeNull();
    const [x1, y1, x2, y2] = stem!.points;
    expect(x1).toBe(x2);
    expect(x1 - stem!.width / 2).toBeLessThan(X - 0.5 * S);   // on the left edge
    expect(x1 - stem!.width / 2).toBeGreaterThanOrEqual(X - 0.65 * S);
    expect(Math.abs(y1 - Y)).toBeLessThan(0.5 * S);
    expect(y2).toBeCloseTo(Y + 3 * S, 2);
  });

  it('keeps the drawn length, between the shortest and the longest stem', () => {
    const short = stemFor(line(headRight, Y, headRight, Y - 2 * S), filled)!;
    const long = stemFor(line(headRight, Y, headRight, Y - 5.5 * S), filled)!;
    expect(short.points[3]).toBeCloseTo(Y - 2 * S, 2);
    expect(long.points[3]).toBeCloseTo(Y - 5.5 * S, 2);
    // A line that starts a little away from the head still gets a stem of at least the shortest length.
    const tiny = stemFor(line(headRight, Y - 1 * S, headRight, Y - 2.6 * S), filled)!;
    expect(tiny.points[1] - tiny.points[3]).toBeGreaterThanOrEqual(SHORTEST_STEM - 0.01);
    expect(LONGEST_STEM).toBeGreaterThan(6 * S);
  });

  it('does not depend on the drawing direction', () => {
    const up = stemFor(line(headRight, Y, headRight, Y - 3 * S), filled);
    const reversed = stemFor(line(headRight, Y - 3 * S, headRight, Y), filled);
    expect(reversed).toEqual(up);
  });

  it('accepts a slightly shaky and slightly slanted line', () => {
    expect(stemFor(line(headRight, Y, headRight + 0.8, Y - 3 * S, 0.25), filled)).not.toBeNull();
  });

  it('works on an empty head and on a dotted note', () => {
    expect(stemFor(line(headRight, Y, headRight, Y - 3 * S), noteStrokes('empty', X, Y))).not.toBeNull();
    expect(stemFor(line(headRight, Y, headRight, Y - 3 * S), noteStrokes('dotted', X, Y))).not.toBeNull();
  });

  it('leaves a curved line, a slanted line, a short line and a horizontal line as drawn', () => {
    const arc: Stroke = { width: 0.6, points: [] };
    for (let i = 0; i <= 20; i++) {
      const t = (i / 20) * Math.PI;
      arc.points.push(headRight + 1.5 * Math.sin(t), Y - 3 * S * (i / 20));
    }
    expect(stemFor(arc, filled)).toBeNull();
    expect(stemFor(line(headRight, Y, headRight + 4, Y - 4), filled)).toBeNull();   // 45 degrees
    expect(stemFor(line(headRight, Y, headRight, Y - 0.8 * S), filled)).toBeNull();   // too short
    expect(stemFor(line(headRight, Y, headRight + 7, Y), filled)).toBeNull();
  });

  it('needs a note head close to the end of the line', () => {
    expect(stemFor(line(headRight, Y, headRight, Y - 3 * S), [])).toBeNull();
    expect(stemFor(line(headRight + 3 * S, Y, headRight + 3 * S, Y - 3 * S), filled)).toBeNull();
    // A line that only passes the head in the middle, like a hand-drawn bar line.
    expect(stemFor(line(headRight, Y + 2 * S, headRight, Y - 2 * S), filled)).toBeNull();
  });

  it('joins the head closest to the end of the line', () => {
    const page = [...noteStrokes('filled', X, Y), ...noteStrokes('filled', X + 15, Y)];
    const stem = stemFor(line(X + 15 + 0.6 * S, Y, X + 15 + 0.6 * S, Y - 3 * S), page);
    expect(stem!.points[0]).toBeGreaterThan(X + 15);
  });
});

describe('stems on a saved and loaded score', () => {
  it('joins a head that went through the file', () => {
    const score = createScore('A');
    score.pages[0].strokes.push(...noteStrokes('filled', X + 0.123456, Y + 0.654321));
    const strokes = parseScore(serializeScore(score)).pages[0].strokes;
    expect(stemFor(line(headRight, Y, headRight, Y - 3 * S), strokes)).not.toBeNull();
  });
});
