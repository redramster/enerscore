import { describe, expect, it } from 'vitest';
import { layout, STAVE_SPACE as S } from './layout';
import { createPdfScore, createScore, type Stroke } from './model';
import { penStroke } from './pen';
import drawn from './rests.drawn.json';
import { recognizeRest, restHeight, restStrokes, type RestKind } from './rests';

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

describe('the height of a rest', () => {
  const score = createScore('R');
  const top = layout(score, 0).systems[0].staves[0].top;

  it('is the middle line of the nearest stave, where import puts it', () => {
    for (const kind of ['quarter', 'eighth', 'sixteenth'] as RestKind[]) {
      expect(restHeight(score, 0, kind, top + 0.3)).toBe(top + 2 * S);
      expect(restHeight(score, 0, kind, top + 7.5)).toBe(top + 2 * S);
    }
  });

  it('lets a half rest hang from the fourth line, as a whole rest, when that is nearer', () => {
    expect(restHeight(score, 0, 'half', top + 4.4)).toBe(top + 2 * S);
    expect(restHeight(score, 0, 'half', top + 2.6)).toBe(top + 1.5 * S);
  });

  it('stays where it is far from every stave', () => {
    expect(restHeight(score, 0, 'quarter', 5)).toBe(5);
  });

  it('uses the line gap of a staff found on a PDF', () => {
    const pdf = createPdfScore('P', 'f', 1);
    pdf.pages[0].staves = [{ top: 50, space: 1.8, x0: 20, x1: 190 }];
    expect(restHeight(pdf, 0, 'quarter', 52)).toBeCloseTo(53.6);
  });

  it('puts a zigzag drawn off the middle line on it', () => {
    const zigzag = drawn[0] as Stroke;
    const center = recognizeRest(zigzag)!;
    // Move the drawn zigzag so its center is 1.3 mm above the middle line of the first stave.
    const dy = top + 2 * S - 1.3 - center.y;
    const moved: Stroke = { width: zigzag.width, points: zigzag.points.map((v, i) => (i % 2 ? v + dy : v)) };
    const c = penStroke(score, 0, moved) as { strokes: Stroke[] };
    expect(c.strokes).toEqual(restStrokes('quarter', center.x, top + 2 * S));
  });
});
