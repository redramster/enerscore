import { describe, expect, it } from 'vitest';
import { beamFor, changeBeams, findBeamAt } from './beams';
import { STAVE_SPACE as S } from './layout';
import { createScore, parseScore, serializeScore, type Stroke } from './model';
import { noteStrokes } from './notes';
import { restStrokes } from './rests';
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

  it('takes a natural stroke: past the tip, sagging, and with a hook up the stem at the end', () => {
    const down = [...note(100, Y - 3, false), ...note(108, Y - 1, false)];
    const c = tip(down[1]);
    const d = tip(down[3]);
    const pts: number[] = [];
    // Starts 0.8 mm past the first tip, sags 0.7 mm, reaches the second stem, then hooks 2 mm up it.
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      pts.push(c.x + 0.2 + (d.x - 0.3 - c.x - 0.2) * t, c.y + 0.8 + (d.y + 0.3 - c.y - 0.8) * t + 0.7 * Math.sin(t * Math.PI));
    }
    for (let i = 1; i <= 4; i++) pts.push(d.x - 0.3 + 0.05 * i, d.y + 0.3 - 0.6 * i);
    const beam = beamFor({ width: 0.6, points: pts }, down)!;
    expect(beam).not.toBeNull();
    expect(beam.points[1] + beam.width / 2).toBeCloseTo(c.y, 5);
    expect(beam.points[3] + beam.width / 2).toBeCloseTo(d.y, 5);
  });

  it('takes a stroke that starts a little along the stem, toward the head', () => {
    expect(beamFor(line(a.x + 0.4, a.y + 2, b.x, b.y - 0.3, 0.5), page)).not.toBeNull();
  });

  it('leaves a line that misses a tip, a slur between the tips, and a line to the same stem', () => {
    expect(beamFor(line(a.x, a.y, b.x + 4, b.y), page)).toBeNull();
    expect(beamFor(line(a.x, a.y + 5, b.x, b.y + 5), page)).toBeNull();
    expect(beamFor(line(a.x, a.y, b.x, b.y, -2.5), page)).toBeNull();
    expect(beamFor(line(a.x - 1, a.y, a.x + 1, a.y), page)).toBeNull();
    expect(beamFor(line(a.x, a.y, b.x, b.y), [])).toBeNull();
  });
});

describe('tap on a beam', () => {
  /** Two notes joined by a beam, as the app makes them. */
  function beamed(up: boolean): Stroke[] {
    const page = [...note(100, Y, up), ...note(112, Y, up)];
    const a = tip(page[1]);
    const b = tip(page[3]);
    return [...page, beamFor(line(a.x, a.y, b.x, b.y), page)!];
  }
  const mid = (beam: Stroke) => ({ x: (beam.points[0] + beam.points[2]) / 2, y: (beam.points[1] + beam.points[3]) / 2 });
  const tapBeam = (strokes: Stroke[], at: { x: number; y: number }) => changeBeams(strokes, findBeamAt(strokes, at.x, at.y)!);

  it('goes from one beam to two, three, and back to one', () => {
    const one = beamed(true);
    const at = mid(one[4]);
    expect(findBeamAt(one, at.x, at.y)).toMatchObject({ index: 4, beams: 1 });
    const two = tapBeam(one, at);
    expect(two).toHaveLength(6);
    expect(findBeamAt(two, at.x, at.y)).toMatchObject({ beams: 2 });
    const three = tapBeam(two, at);
    expect(three).toHaveLength(7);
    expect(findBeamAt(three, at.x, at.y)).toMatchObject({ beams: 3 });
    expect(tapBeam(three, at)).toEqual(one);
  });

  it('adds the next beam toward the note heads, below for up stems and above for down stems', () => {
    const up = beamed(true);
    const [, , , , first, second] = tapBeam(up, mid(up[4]));
    expect(second.points[1]).toBeCloseTo(first.points[1] + 0.75 * S, 5);
    expect(second.points[0]).toBe(first.points[0]);
    const down = beamed(false);
    const [, , , , f2, s2] = tapBeam(down, mid(down[4]));
    expect(s2.points[1]).toBeCloseTo(f2.points[1] - 0.75 * S, 5);
  });

  it('also takes a tap on the added beams', () => {
    const two = tapBeam(beamed(true), mid(beamed(true)[4]));
    expect(findBeamAt(two, mid(two[5]).x, mid(two[5]).y)).toMatchObject({ beams: 2 });
  });

  it('finds nothing away from a beam, and takes a half rest for no beam', () => {
    const one = beamed(true);
    const at = mid(one[4]);
    expect(findBeamAt(one, at.x, at.y + 3)).toBeNull();
    const half = restStrokes('half', 100, 60);
    expect(findBeamAt(half, 100, 59.5)).toBeNull();
  });

  it('still knows the beams after the score is saved and opened again', () => {
    const score = createScore('A');
    const one = beamed(true).map(s => ({ ...s, points: s.points.map((v, i) => v + (i % 2 ? 0.0033 : 0.1234)) }));
    const at = mid(one[4]);
    score.pages[0].strokes = tapBeam(one, at);
    const strokes = parseScore(serializeScore(score)).pages[0].strokes;
    expect(findBeamAt(strokes, at.x, at.y)).toMatchObject({ beams: 2 });
  });
});
