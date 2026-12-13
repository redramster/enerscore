import { describe, expect, it } from 'vitest';
import { STAVE_SPACE as S } from './layout';
import { createScore, parseScore, serializeScore, type Stroke } from './model';
import { noteStrokes } from './notes';
import { changeFlags, findStemAt } from './flags';
import { stemFor } from './stems';

const X = 100;
const Y = 60;
const other: Stroke = { width: 0.6, points: [1, 1, 2, 2, 3, 3] };

/** A note with a stem, as the app makes it from a tap and a drawn line. */
function note(up: boolean): Stroke[] {
  const head = noteStrokes('filled', X, Y);
  const line: Stroke = { width: 0.6, points: [] };
  const x = up ? X + 1.2 : X - 1.2;
  for (let i = 0; i <= 10; i++) line.points.push(x, Y + (up ? -1 : 1) * i * 0.7);
  return [...head, stemFor(line, head)!];
}

describe('findStemAt', () => {
  it('finds an up stem and a down stem under a tap, with the tip at the far end', () => {
    const up = [other, ...note(true)];
    const s = findStemAt(up, up[2].points[0] + 0.3, Y - 4)!;
    expect(s).toMatchObject({ index: 2, up: true });
    expect(s.tipY).toBeCloseTo(Math.min(up[2].points[1], up[2].points[3]), 5);
    const down = note(false);
    const d = findStemAt(down, down[1].points[0], Y + 5)!;
    expect(d).toMatchObject({ index: 1, up: false });
    expect(d.tipY).toBeCloseTo(Math.max(down[1].points[1], down[1].points[3]), 5);
  });

  it('finds nothing beside the stem, past its ends, or on a hand-drawn line', () => {
    const up = note(true);
    const x = up[1].points[0];
    expect(findStemAt(up, x + 1.5, Y - 4)).toBeNull();
    expect(findStemAt(up, x, Y - 9)).toBeNull();
    expect(findStemAt([{ width: 0.6, points: [X, Y, X, Y - 7] }], X, Y - 3)).toBeNull();
  });
});

describe('changeFlags', () => {
  const flagsOf = (strokes: Stroke[], base: Stroke[]) => strokes.filter(s => !base.includes(s));

  it('adds an eighth flag, then a sixteenth, then removes them', () => {
    const base = [other, ...note(true), other];
    const tap = (strokes: Stroke[]) => changeFlags(strokes, findStemAt(strokes, base[2].points[0], Y - 4)!);
    const eighth = tap(base);
    expect(flagsOf(eighth, base)).toHaveLength(1);
    const sixteenth = tap(eighth);
    expect(flagsOf(sixteenth, base)).toHaveLength(2);
    const none = tap(sixteenth);
    expect(none).toEqual(base);
    expect(none[0]).toBe(other);
  });

  it('starts a flag at the tip of an up stem and bends it to the right and down', () => {
    const base = note(true);
    const stem = base[1];
    const [flag] = flagsOf(changeFlags(base, findStemAt(base, stem.points[0], Y - 4)!), base);
    const tipY = Math.min(stem.points[1], stem.points[3]);
    expect(flag.points[0]).toBeCloseTo(stem.points[0], 5);
    expect(flag.points[1]).toBeCloseTo(tipY, 5);
    const xs = flag.points.filter((_, i) => i % 2 === 0);
    const ys = flag.points.filter((_, i) => i % 2 === 1);
    expect(Math.max(...xs)).toBeGreaterThan(stem.points[0] + 0.5 * S);
    expect(Math.max(...ys)).toBeGreaterThan(tipY + 1.5 * S);
  });

  it('bends the flag of a down stem to the right and up', () => {
    const base = note(false);
    const stem = base[1];
    const [flag] = flagsOf(changeFlags(base, findStemAt(base, stem.points[0], Y + 4)!), base);
    const tipY = Math.max(stem.points[1], stem.points[3]);
    expect(flag.points[1]).toBeCloseTo(tipY, 5);
    expect(Math.min(...flag.points.filter((_, i) => i % 2 === 1))).toBeLessThan(tipY - 1.5 * S);
  });

  it('still knows the stem and its flags after the score is saved and opened again', () => {
    const score = createScore('A');
    const base = note(true).map(s => ({ ...s, points: s.points.map((v, i) => v + (i % 2 ? 0.003 : 0.1234)) }));
    score.pages[0].strokes.push(...base);
    let strokes = parseScore(serializeScore(score)).pages[0].strokes;
    const x = strokes[1].points[0];
    strokes = changeFlags(strokes, findStemAt(strokes, x, Y - 4)!);
    score.pages[0].strokes = strokes;
    strokes = parseScore(serializeScore(score)).pages[0].strokes;
    expect(findStemAt(strokes, x, Y - 4)).toMatchObject({ flags: 1 });
  });
});
