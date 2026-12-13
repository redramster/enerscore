import { describe, expect, it } from 'vitest';
import { STAVE_SPACE } from './layout';
import { createScore, parseScore, serializeScore, type Stroke } from './model';
import { changeNote, findNoteAt, isRepeatTap, kindForTaps, nextKind, noteStrokes, type NoteKind } from './notes';

const X = 100;
const Y = 50;

/** The box that the ink of a stroke covers. */
function box(s: Stroke) {
  const xs = s.points.filter((_, i) => i % 2 === 0);
  const ys = s.points.filter((_, i) => i % 2 === 1);
  const h = s.width / 2;
  return { left: Math.min(...xs) - h, right: Math.max(...xs) + h, top: Math.min(...ys) - h, bottom: Math.max(...ys) + h };
}

/** The distance from the note center to the nearest point of the stroke's center line. */
function hole(s: Stroke): number {
  let d = Infinity;
  for (let i = 0; i < s.points.length; i += 2) d = Math.min(d, Math.hypot(s.points[i] - X, s.points[i + 1] - Y));
  return d;
}

describe('noteStrokes', () => {
  it('makes a filled head that fits in one stave space', () => {
    const [head, ...rest] = noteStrokes('filled', X, Y);
    expect(rest).toEqual([]);
    const b = box(head);
    expect(b.bottom - b.top).toBeLessThanOrEqual(STAVE_SPACE);
    expect(b.bottom - b.top).toBeGreaterThan(0.8 * STAVE_SPACE);
    expect(b.right - b.left).toBeGreaterThan(b.bottom - b.top);   // wider than tall
    expect((b.left + b.right) / 2).toBeCloseTo(X, 1);
    expect((b.top + b.bottom) / 2).toBeCloseTo(Y, 1);
    expect(hole(head)).toBeLessThanOrEqual(head.width / 2);   // no gap in the middle
  });

  it('closes the outline of the head', () => {
    const [head] = noteStrokes('empty', X, Y);
    const p = head.points;
    const n = p.length / 2;
    const step = Math.hypot(p[2] - p[0], p[3] - p[1]);
    // The last point is at or past the first point, so the outline has no gap.
    expect(Math.hypot(p[2 * n - 2] - p[0], p[2 * n - 1] - p[1])).toBeLessThanOrEqual(step * 1.01);
  });

  it('tilts the head up to the right, as printed note heads are', () => {
    const [head] = noteStrokes('empty', X, Y);
    const p = head.points;
    let right = 0;
    let left = 0;
    for (let i = 0; i < p.length; i += 2) {
      if (p[i] > p[right]) right = i;
      if (p[i] < p[left]) left = i;
    }
    expect(p[right + 1]).toBeLessThan(p[left + 1]);
  });

  it('makes an empty head with a hole and a thin line, the same size as the filled head', () => {
    const [empty] = noteStrokes('empty', X, Y);
    const [filled] = noteStrokes('filled', X, Y);
    expect(hole(empty)).toBeGreaterThan(empty.width / 2 + 0.2);
    expect(empty.width).toBeLessThan(filled.width / 2);
    const a = box(empty);
    const b = box(filled);
    expect(a.right - a.left).toBeCloseTo(b.right - b.left, 1);
    expect(a.bottom - a.top).toBeCloseTo(b.bottom - b.top, 1);
  });

  it('adds a dot to the right of a filled head for a dotted note', () => {
    const [head, dot, ...rest] = noteStrokes('dotted', X, Y);
    expect(rest).toEqual([]);
    expect(head).toEqual(noteStrokes('filled', X, Y)[0]);
    expect(dot.points).toHaveLength(2);
    const d = box(dot);
    expect(d.left).toBeGreaterThan(box(head).right);   // a gap between head and dot
    expect(d.left - box(head).right).toBeLessThan(STAVE_SPACE);
    expect(dot.points[1]).toBe(Y);
    expect(dot.width).toBeLessThan(STAVE_SPACE / 2);
  });

  it('adds the same dot to an empty head for a dotted empty note', () => {
    const [head, dot, ...rest] = noteStrokes('dottedEmpty', X, Y);
    expect(rest).toEqual([]);
    expect(head).toEqual(noteStrokes('empty', X, Y)[0]);
    expect(dot).toEqual(noteStrokes('dotted', X, Y)[1]);
  });
});

describe('kindForTaps', () => {
  it('goes filled, dotted, empty, dotted empty, and then starts again', () => {
    expect([1, 2, 3, 4, 5].map(kindForTaps)).toEqual(['filled', 'dotted', 'empty', 'dottedEmpty', 'filled']);
  });
});

describe('isRepeatTap', () => {
  const first = { time: 1000, x: X, y: Y };
  it('needs an earlier tap', () => {
    expect(isRepeatTap(null, first)).toBe(false);
  });
  it('counts a quick tap on the same note head', () => {
    expect(isRepeatTap(first, { time: 1400, x: X + 1, y: Y - 0.8 })).toBe(true);
  });
  it('does not count a slow tap', () => {
    expect(isRepeatTap(first, { time: 1500, x: X, y: Y })).toBe(false);
  });
  it('does not count a quick tap on the next note of a chord', () => {
    // A third above is one stave space higher.
    expect(isRepeatTap(first, { time: 1200, x: X, y: Y - STAVE_SPACE })).toBe(false);
  });
});

describe('nextKind', () => {
  it('goes round all four kinds', () => {
    expect((['filled', 'dotted', 'empty', 'dottedEmpty'] as NoteKind[]).map(nextKind)).toEqual(['dotted', 'empty', 'dottedEmpty', 'filled']);
  });
});

describe('findNoteAt', () => {
  const hand: Stroke = { width: 0.6, points: [X - 5, Y - 5, X + 5, Y + 5] };
  const stem: Stroke = { width: 0.3, points: [X + 1.2, Y, X + 1.2, Y - 7] };

  it('finds each kind of note under a tap, with the place of its strokes', () => {
    for (const kind of ['filled', 'dotted', 'empty', 'dottedEmpty'] as NoteKind[]) {
      const strokes = [hand, ...noteStrokes(kind, X, Y), stem];
      const n = findNoteAt(strokes, X + 0.5, Y - 0.3);
      expect(n).toMatchObject({ kind, x: X, y: Y, head: 1 });
      expect(n!.dot).toBe(kind === 'dotted' || kind === 'dottedEmpty' ? 2 : null);
    }
  });

  it('finds nothing next to a note, at the next note of a chord, or under a hand-drawn stroke', () => {
    const strokes = [hand, ...noteStrokes('filled', X, Y)];
    expect(findNoteAt(strokes, X, Y - STAVE_SPACE)).toBeNull();   // a third up
    expect(findNoteAt(strokes, X + 3, Y)).toBeNull();
    expect(findNoteAt([hand], X, Y)).toBeNull();
  });

  it('picks the closer of two notes', () => {
    const strokes = [...noteStrokes('filled', X, Y), ...noteStrokes('empty', X + 2.5, Y)];
    expect(findNoteAt(strokes, X + 1.5, Y)).toMatchObject({ kind: 'empty' });
  });
});

describe('changeNote', () => {
  const stem: Stroke = { width: 0.3, points: [X + 1.2, Y, X + 1.2, Y - 7] };
  const other: Stroke = { width: 0.6, points: [1, 1, 2, 2] };

  it('replaces the head and dot with the next kind and keeps the other strokes in place', () => {
    const strokes = [other, ...noteStrokes('dotted', X, Y), stem];
    const after = changeNote(strokes, findNoteAt(strokes, X, Y)!);
    expect(after).toEqual([other, ...noteStrokes('empty', X, Y), stem]);
    expect(after[0]).toBe(other);
    expect(after[2]).toBe(stem);
    expect(strokes).toHaveLength(4);   // the old list is not changed
  });

  it('adds a dot, and goes from dotted empty back to filled', () => {
    const a = [...noteStrokes('empty', X, Y), stem];
    expect(changeNote(a, findNoteAt(a, X, Y)!)).toEqual([...noteStrokes('dottedEmpty', X, Y), stem]);
    const b = [...noteStrokes('dottedEmpty', X, Y), stem];
    expect(changeNote(b, findNoteAt(b, X, Y)!)).toEqual([...noteStrokes('filled', X, Y), stem]);
  });
});

describe('a saved and loaded score', () => {
  it('still knows its notes, although the file rounds the points', () => {
    for (const kind of ['filled', 'dotted', 'empty', 'dottedEmpty'] as NoteKind[]) {
      const score = createScore('A');
      score.pages[0].strokes.push(...noteStrokes(kind, 101.234567, 52.345678));
      const strokes = parseScore(serializeScore(score)).pages[0].strokes;
      const n = findNoteAt(strokes, 101.2, 52.3);
      expect(n).toMatchObject({ kind, head: 0, dot: kind === 'dotted' || kind === 'dottedEmpty' ? 1 : null });
      expect(Math.abs(n!.x - 101.234567)).toBeLessThanOrEqual(0.01);
      expect(changeNote(strokes, n!)).toEqual(noteStrokes(nextKind(kind), n!.x, n!.y));
    }
  });
});
