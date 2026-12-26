import { describe, expect, it } from 'vitest';
import { arcFor, placedArcs } from './arcs';
import { placedBeams, stemsBetween } from './beams';
import { flagStroke, placedStems } from './flags';
import { createScore, type Stroke } from './model';
import { noteStrokes } from './notes';
import { penStroke } from './pen';
import { joint, SHORTEST_STEM, STEM_WIDTH } from './stems';

const Y = 60;
type N = { x: number; y?: number; up?: boolean; length?: number; stem?: boolean };

/** Filled notes with stems of the given lengths, as the app stores them. */
function notes(...list: N[]): Stroke[] {
  return list.flatMap(({ x, y = Y, up = true, length = 7, stem = true }) => {
    const [head] = noteStrokes('filled', x, y);
    const j = joint({ x, y, stroke: head }, up);
    return stem ? [head, { width: STEM_WIDTH, points: [j.x, j.y, j.x, j.y + (up ? -length : length)] }] : [head];
  });
}

/** A line drawn by hand, bent by `bend` in its middle. */
function line(x1: number, y1: number, x2: number, y2: number, bend = 0.2): Stroke {
  const points: number[] = [];
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    points.push(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t + bend * Math.sin(t * Math.PI));
  }
  return { width: 0.6, points };
}

/** The page after the notes pen drew the stroke. */
function draw(strokes: Stroke[], drawn: Stroke): Stroke[] {
  const score = createScore('S');
  score.pages[0].strokes = strokes;
  const c = penStroke(score, 0, drawn);
  if (!c) return strokes;
  if (c.type === 'addStroke') return [...strokes, c.stroke];
  if (c.type === 'addStrokes') return [...strokes, ...c.strokes];
  if (c.type === 'change') return c.after;
  throw new Error(c.type);
}

/** How many notes the page's only beam holds, with every tip on the beam. */
function held(strokes: Stroke[]): number {
  const beams = placedBeams(strokes);
  if (beams.length !== 1) return -beams.length;
  return 2 + stemsBetween(placedStems(strokes), beams[0].left, beams[0].right, 0.03).length;
}

describe('a line across the stems of a few notes', () => {
  const four = notes({ x: 100 }, { x: 108 }, { x: 116 }, { x: 124 });

  it('joins them when it crosses the stems below their tips, and the stems end at it', () => {
    const after = draw(four, line(100, Y - 4, 126, Y - 4));
    expect(held(after)).toBe(4);
    // The middle of the beam, half a millimetre inside the tips, is on the line.
    for (const s of placedStems(after)) expect(Math.abs(s.tipY - (Y - 4.5))).toBeLessThan(0.4);
  });

  it('joins stems of different lengths: long ones are cut, short ones reach the line', () => {
    const uneven = notes({ x: 100, length: 5 }, { x: 108, length: 10 }, { x: 116, length: 4 }, { x: 124, length: 8 });
    const after = draw(uneven, line(100, Y - 7, 126, Y - 7));
    expect(held(after)).toBe(4);
    const tips = placedStems(after).map(s => s.tipY);
    expect(Math.max(...tips) - Math.min(...tips)).toBeLessThan(0.03);   // a level line gives a level beam
  });

  it('joins them for down stems, drawn from right to left', () => {
    const down = notes({ x: 100, up: false, length: 5 }, { x: 108, up: false, length: 9 }, { x: 116, up: false });
    expect(held(draw(down, line(116, Y + 5, 98, Y + 5)))).toBe(3);
  });

  it('takes a line that is too long, or stops a little before the last stem', () => {
    expect(held(draw(four, line(96, Y - 7, 130, Y - 7)))).toBe(4);
    expect(held(draw(four, line(103, Y - 7, 123, Y - 7)))).toBe(4);
  });

  it('joins only the notes that the line reaches', () => {
    expect(held(draw(four, line(108, Y - 6, 118, Y - 6)))).toBe(2);
  });

  it('gives a stem to a note without one, also at the end of the line', () => {
    const after = draw(notes({ x: 100 }, { x: 108, stem: false }, { x: 116 }, { x: 124, stem: false }), line(100, Y - 7, 126, Y - 7));
    expect(held(after)).toBe(4);
  });

  it('joins notes close together', () => {
    expect(held(draw(notes({ x: 100 }, { x: 103.2 }), line(100.5, Y - 7, 105, Y - 7)))).toBe(2);
  });

  it('moves the beam away from a high note, so that every stem keeps its shortest length', () => {
    const after = draw(notes({ x: 100 }, { x: 108, y: Y - 4 }, { x: 116 }), line(100, Y - 6, 118, Y - 6));
    expect(held(after)).toBe(3);
    for (const s of placedStems(after)) expect(s.joinY - s.tipY).toBeGreaterThanOrEqual(SHORTEST_STEM - 0.02);
  });

  it('follows a sloped line', () => {
    const after = draw(notes({ x: 100 }, { x: 108, y: Y - 2 }, { x: 116, y: Y - 4 }), line(101, Y - 4, 118, Y - 8));
    expect(held(after)).toBe(3);
    const [a, , c] = placedStems(after);
    expect(a.tipY - c.tipY).toBeGreaterThan(3);
  });

  it('takes away the flags of the notes it joins', () => {
    const page = notes({ x: 100 }, { x: 108 });
    const [stem] = placedStems(page);
    const after = draw([...page, flagStroke(true, stem.x, stem.tipY, 0)], line(100, Y - 5, 110, Y - 5));
    expect(held(after)).toBe(2);
    expect(after).toHaveLength(5);   // two heads, two stems, one beam
  });

  it('keeps a stem of another stave as it is', () => {
    const page = [...four, ...notes({ x: 100, y: Y + 14 }, { x: 108, y: Y + 14 })];
    const after = draw(page, line(100, Y - 5, 126, Y - 5));
    expect(held(after)).toBe(4);
    expect(after.slice(8, 12)).toEqual(page.slice(8, 12));
  });
});

describe('a line across notes that have a beam', () => {
  const page = notes({ x: 100 }, { x: 108 }, { x: 116 }, { x: 124 });
  const pair = draw(page, line(101.2, Y - 7, 109.2, Y - 7));

  it('makes one beam of an old beam and more notes', () => {
    expect(held(pair)).toBe(2);
    expect(held(draw(pair, line(100, Y - 5, 126, Y - 5)))).toBe(4);
    // A line from the second note of the beam on takes the whole beam with it.
    expect(held(draw(pair, line(109, Y - 6, 126, Y - 6)))).toBe(4);
  });

  it('adds a beam when it joins the same notes again', () => {
    const two = draw(pair, line(101, Y - 5, 109, Y - 5));
    expect(placedBeams(two)).toMatchObject([{ beams: 2 }]);
    const three = draw(two, line(101, Y - 4, 109, Y - 4));
    expect(placedBeams(three)).toMatchObject([{ beams: 3 }]);
    expect(draw(three, line(101, Y - 4, 109, Y - 4))).toBe(three);
  });

  it('changes nothing for a line across some of the notes of a beam', () => {
    const all = draw(page, line(100, Y - 7, 126, Y - 7));
    expect(draw(all, line(108, Y - 5, 118, Y - 5))).toBe(all);
  });
});

describe('lines that are no beam', () => {
  const page = notes({ x: 100 }, { x: 108 }, { x: 116 }, { x: 124 });

  it('keeps a slur from head to head an arc, also when it crosses the stems', () => {
    const slur = line(100, Y - 1.5, 124, Y - 1.5, -3);
    expect(arcFor(slur, page)).not.toBeNull();
    const after = draw(page, slur);
    expect(placedArcs(after)).toHaveLength(1);
    expect(placedBeams(after)).toHaveLength(0);
  });

  it('leaves the notes for a line through the heads, a line far above, a steep line, a zigzag and a line mostly past them', () => {
    expect(draw(page, line(98, Y, 126, Y))).toBe(page);
    expect(draw(page, line(98, Y - 14, 126, Y - 14))).toBe(page);
    expect(placedBeams(draw(page, line(100, Y + 4, 111, Y - 12)))).toHaveLength(0);
    const zigzag: Stroke = { width: 0.6, points: [100, 53, 110, 53, 101, 55, 110, 56, 101, 58] };
    expect(placedBeams(draw(page, zigzag))).toHaveLength(0);
    expect(draw(page, line(114, Y - 6, 160, Y - 6))).toBe(page);
  });
});
