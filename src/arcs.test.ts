import { describe, expect, it } from 'vitest';
import { arcFor, findArcAt, placedArcs, toggleTriplet } from './arcs';
import { STAVE_SPACE as S } from './layout';
import { createScore, parseScore, serializeScore, type Stroke } from './model';
import { noteStrokes } from './notes';

const A = { x: 100, y: 60 };
const B = { x: 116, y: 58 };
const page = [...noteStrokes('filled', A.x, A.y), ...noteStrokes('empty', B.x, B.y)];

/** A hand-drawn curve from p to q that bulges by `bulge` (negative is up). */
function curve(p: { x: number; y: number }, q: { x: number; y: number }, bulge: number): Stroke {
  const points: number[] = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    points.push(p.x + (q.x - p.x) * t + 0.15 * Math.sin(t * 9), p.y + (q.y - p.y) * t + bulge * Math.sin(t * Math.PI));
  }
  return { width: 0.6, points };
}

const ys = (strokes: Stroke[]) => strokes.flatMap(s => s.points.filter((_, i) => i % 2 === 1));
const xs = (strokes: Stroke[]) => strokes.flatMap(s => s.points.filter((_, i) => i % 2 === 0));

describe('arcFor', () => {
  it('turns a curve over two notes into a clean arc above them', () => {
    const arc = arcFor(curve({ x: A.x + 0.5, y: A.y - 2 }, { x: B.x - 0.3, y: B.y - 1.5 }, -3), page)!;
    expect(arc).not.toBeNull();
    // It starts and ends just above the heads, and rises between them.
    const [x0, y0] = arc[0].points;
    const p = arc[0].points;
    const [x1, y1] = [p[p.length - 2], p[p.length - 1]];
    expect(Math.abs(x0 - A.x)).toBeLessThan(0.6 * S);
    expect(Math.abs(x1 - B.x)).toBeLessThan(0.6 * S);
    expect(y0).toBeLessThan(A.y - 0.5 * S);
    expect(y1).toBeLessThan(B.y - 0.5 * S);
    expect(Math.min(...ys(arc))).toBeLessThan(Math.min(y0, y1) - 0.5 * S);
    expect(Math.min(...xs(arc))).toBeGreaterThan(A.x - S);
    expect(Math.max(...xs(arc))).toBeLessThan(B.x + S);
  });

  it('puts the arc below the notes when the drawn curve bends down', () => {
    const arc = arcFor(curve({ x: A.x, y: A.y + 2 }, { x: B.x, y: B.y + 2 }, 3), page)!;
    const p = arc[0].points;
    expect(p[1]).toBeGreaterThan(A.y + 0.5 * S);
    expect(Math.max(...ys(arc))).toBeGreaterThan(Math.max(p[1], p[p.length - 1]) + 0.5 * S);
  });

  it('is thicker in the middle than at the ends', () => {
    const arc = arcFor(curve(A, B, -3), page)!;
    expect(arc.length).toBe(2);
    const gap = (i: number) => Math.abs(arc[0].points[i] - arc[1].points[i]);
    expect(gap(1)).toBeLessThan(0.01);
    expect(gap(25)).toBeGreaterThan(0.15);   // the middle point's y
  });

  it('does not depend on the drawing direction', () => {
    expect(arcFor(curve(B, A, -3), page)).toEqual(arcFor(curve(A, B, -3), page));
  });

  it('leaves a straight line, a curve that misses a note, and a curve back to the same note', () => {
    expect(arcFor(curve(A, B, 0), page)).toBeNull();
    expect(arcFor(curve(A, { x: B.x + 8, y: B.y }, -3), page)).toBeNull();
    expect(arcFor(curve(A, { x: A.x + 1, y: A.y }, -2), page)).toBeNull();
    expect(arcFor(curve(A, B, -3), [])).toBeNull();
  });
});

describe('tap on an arc', () => {
  const other: Stroke = { width: 0.6, points: [1, 1, 2, 2, 3, 3] };
  const above = arcFor(curve(A, B, -3), page)!;
  const below = arcFor(curve(A, B, 3), page)!;
  const mid = (arc: Stroke[]) => ({ x: arc[0].points[24], y: arc[0].points[25] });

  it('finds an arc made from a drawn curve, above or below, under a tap on it', () => {
    for (const arc of [above, below]) {
      const strokes = [other, ...arc, other];
      const m = mid(arc);
      expect(findArcAt(strokes, m.x, m.y + 0.4)).toMatchObject({ index: 1, triplet: false });
      expect(findArcAt(strokes, m.x, m.y + 4)).toBeNull();
    }
  });

  it('adds a "3" outside the middle of the arc, and a second tap removes it', () => {
    const strokes = [other, ...above, other];
    const m = mid(above);
    const with3 = toggleTriplet(strokes, findArcAt(strokes, m.x, m.y)!);
    expect(with3).toHaveLength(strokes.length + 1);
    const three = with3[3];
    const ys3 = three.points.filter((_, i) => i % 2 === 1);
    const xs3 = three.points.filter((_, i) => i % 2 === 0);
    expect(Math.max(...ys3)).toBeLessThan(m.y);   // above the arc's middle
    expect(Math.abs((Math.min(...xs3) + Math.max(...xs3)) / 2 - m.x)).toBeLessThan(0.6);
    expect(findArcAt(with3, m.x, m.y)).toMatchObject({ triplet: true });
    expect(with3[with3.length - 1]).toBe(other);
    expect(toggleTriplet(with3, findArcAt(with3, m.x, m.y)!)).toEqual(strokes);
  });

  it('puts the "3" below an arc that bends down, and takes a tap on the "3"', () => {
    const m = mid(below);
    const with3 = toggleTriplet(below, placedArcs(below)[0]);
    const ys3 = with3[2].points.filter((_, i) => i % 2 === 1);
    expect(Math.min(...ys3)).toBeGreaterThan(m.y);
    const xs3 = with3[2].points.filter((_, i) => i % 2 === 0);
    expect(findArcAt(with3, xs3[0], ys3[0])).toMatchObject({ triplet: true });
  });

  it('still knows the arc and its "3" after the score is saved and opened again', () => {
    const score = createScore('A');
    const shifted = above.map(s => ({ ...s, points: s.points.map((v, i) => v + (i % 2 ? 0.0034 : 0.1234)) }));
    score.pages[0].strokes = toggleTriplet(shifted, placedArcs(shifted)[0]);
    const strokes = parseScore(serializeScore(score)).pages[0].strokes;
    expect(placedArcs(strokes)).toMatchObject([{ triplet: true }]);
  });
});
