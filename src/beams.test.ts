import { describe, expect, it } from 'vitest';
import { beamFor } from './beams';
import { STAVE_SPACE as S } from './layout';
import type { Stroke } from './model';
import { noteStrokes } from './notes';
import { STEM_WIDTH, stemFor } from './stems';

const Y = 60;

/** A note with a stem at x, as the app makes it from a tap and a drawn line. */
function note(x: number, y: number, up: boolean): Stroke[] {
  const head = noteStrokes('filled', x, y);
  const line: Stroke = { width: 0.6, points: [] };
  const sx = up ? x + 1.2 : x - 1.2;
  for (let i = 0; i <= 10; i++) line.points.push(sx, y + (up ? -1 : 1) * i * 0.7);
  return [...head, stemFor(line, head)!];
}

/** A hand-drawn line with a small wobble. */
function line(x1: number, y1: number, x2: number, y2: number, bend = 0.1): Stroke {
  const points: number[] = [];
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    points.push(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t + bend * Math.sin(t * Math.PI));
  }
  return { width: 0.6, points };
}

const tip = (stem: Stroke) => ({ x: stem.points[2], y: stem.points[3] });

describe('beamFor', () => {
  const page = [...note(100, Y, true), ...note(112, Y - 2, true)];
  const a = tip(page[1]);
  const b = tip(page[3]);

  it('joins the tips of two up stems with a thick straight beam below the tips', () => {
    const beam = beamFor(line(a.x - 0.5, a.y + 0.4, b.x + 0.3, b.y - 0.5), page)!;
    expect(beam).not.toBeNull();
    expect(beam.points).toHaveLength(4);
    expect(beam.width).toBeCloseTo(0.5 * S, 5);
    const [x1, y1, x2, y2] = beam.points;
    // The round ends reach the outer edges of the stems and no further.
    expect(x1 - beam.width / 2).toBeCloseTo(a.x - STEM_WIDTH / 2, 5);
    expect(x2 + beam.width / 2).toBeCloseTo(b.x + STEM_WIDTH / 2, 5);
    // The top of the beam is at the tips.
    expect(y1 - beam.width / 2).toBeCloseTo(a.y, 5);
    expect(y2 - beam.width / 2).toBeCloseTo(b.y, 5);
  });

  it('puts the beam above the tips of down stems', () => {
    const down = [...note(100, Y, false), ...note(112, Y, false)];
    const c = tip(down[1]);
    const d = tip(down[3]);
    const beam = beamFor(line(c.x, c.y, d.x, d.y), down)!;
    expect(beam.points[1] + beam.width / 2).toBeCloseTo(c.y, 5);
    expect(beam.points[3] + beam.width / 2).toBeCloseTo(d.y, 5);
  });

  it('does not depend on the drawing direction', () => {
    expect(beamFor(line(b.x, b.y, a.x, a.y), page)).toEqual(beamFor(line(a.x, a.y, b.x, b.y), page));
  });

  it('leaves a line that misses a tip, a slur between the tips, and a line to the same stem', () => {
    expect(beamFor(line(a.x, a.y, b.x + 4, b.y), page)).toBeNull();
    expect(beamFor(line(a.x, a.y + 5, b.x, b.y + 5), page)).toBeNull();
    expect(beamFor(line(a.x, a.y, b.x, b.y, -2.5), page)).toBeNull();
    expect(beamFor(line(a.x - 1, a.y, a.x + 1, a.y), page)).toBeNull();
    expect(beamFor(line(a.x, a.y, b.x, b.y), [])).toBeNull();
  });
});
