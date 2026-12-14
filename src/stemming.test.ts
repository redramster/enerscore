import { describe, expect, it } from 'vitest';
import { findBeamAt } from './beams';
import { findStemAt, placedStems } from './flags';
import { findHead, noteStrokes } from './notes';
import { groupStrokes, stemGroups, stemsUp } from './stemming';

const head = (x: number, y: number) => findHead(noteStrokes('filled', x, y)[0])!;

describe('stem groups', () => {
  it('points stems up below the middle line and down on it or above', () => {
    expect(stemsUp([52], 50)).toBe(true);
    expect(stemsUp([50], 50)).toBe(false);
    expect(stemsUp([46, 56], 50)).toBe(true);   // the average decides
  });

  it('draws a lone note the same as a stem drawn by hand, so a tap changes its flags', () => {
    const h = head(30, 52);
    const strokes = [h.stroke, ...groupStrokes([[h]], true, 0, 1)];
    expect(placedStems(strokes)).toHaveLength(1);
    const st = placedStems(strokes)[0];
    expect(findStemAt(strokes, st.x, st.tipY + 2)!.flags).toBe(1);
  });

  it('draws two notes joined by a beam the same as a beam drawn by hand, so a tap adds beams', () => {
    const a = head(30, 52);
    const b = head(36, 50);
    const strokes = [a.stroke, b.stroke, ...groupStrokes([[a], [b]], true, 2, 0)];
    const [l, r] = placedStems(strokes).sort((p, q) => p.x - q.x);
    expect(findBeamAt(strokes, (l.x + r.x) / 2, (l.tipY + r.tipY) / 2 + 0.5)!.beams).toBe(2);
  });

  it('finds the heads, flags and beams of each group, and skips a stem with no head', () => {
    const chord = [head(20, 52), head(20, 48)];
    const run = [[head(30, 51)], [head(35, 50)], [head(40, 49)]];
    const strokes = [
      ...chord.map(h => h.stroke),
      ...groupStrokes([chord], false, 0, 2),
      ...run.flat().map(h => h.stroke),
      ...groupStrokes(run, true, 3, 0),
      { width: 0.3, points: [60, 50, 60, 43] },   // a stem with no head
    ];
    const groups = stemGroups(strokes);
    expect(groups.map(g => [g.chords, g.up, g.beams, g.flags])).toEqual([
      [[[5], [6], [7]], true, 3, 0],   // the chord's stem and two flags come before these heads
      [[[1, 0]], false, 0, 2],   // a down stem joins the top head first
    ]);
  });
});
