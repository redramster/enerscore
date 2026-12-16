import { describe, expect, it } from 'vitest';
import { changeFlags, findStemAt, placedStems } from './flags';
import { layout, ledgerLines } from './layout';
import { createScore, type Stroke } from './model';
import { beamFor, changeBeams, placedBeams } from './beams';
import { dropNote, moveNote, noteParts, shiftStrokes } from './notemove';
import { chordName, chordStrokes, placedChords } from './chords';
import { findHead, findNoteAt, noteStrokes } from './notes';
import { stemFor } from './stems';

const score = createScore('A');
const top = layout(score, 0).systems[0].staves[0].top;
const other: Stroke = { width: 0.6, points: [1, 1, 2, 2, 3, 3] };

/** A dotted note at (x, y) with its ledger lines, an up stem and one flag, as the app makes them. */
function fullNote(x: number, y: number): Stroke[] {
  const head = noteStrokes('dotted', x, y);
  const line: Stroke = { width: 0.6, points: [] };
  for (let i = 0; i <= 10; i++) line.points.push(x + 1.2, y - i * 0.7);
  let strokes = [other, ...head, ...ledgerLines(score, 0, x, y), stemFor(line, head)!, other];
  const stem = placedStems(strokes)[0];
  strokes = changeFlags(strokes, findStemAt(strokes, stem.x, (stem.joinY + stem.tipY) / 2)!);
  return strokes;
}

const heads = (strokes: Stroke[]) => strokes.map(findHead).filter(h => h !== null);
const ledgers = (strokes: Stroke[]) => strokes.filter(s => s.width === 0.22);

describe('noteParts', () => {
  it('finds the head, dot, stem, flag and ledger lines of the note under the pen', () => {
    const strokes = fullNote(80, top - 4);
    const parts = noteParts(strokes, score, 0, 80.3, top - 4.2)!;
    expect(parts.moving).toHaveLength(4);   // head, dot, stem, flag
    expect(parts.ledgers).toHaveLength(2);
    expect(parts.moving).not.toContain(0);
  });

  it('finds nothing away from a note', () => {
    expect(noteParts(fullNote(80, top - 4), score, 0, 90, top)).toBeNull();
  });
});

describe('moving a note', () => {
  it('moves all its parts with the pen, and leaves other strokes alone', () => {
    const strokes = fullNote(80, top + 3);
    const parts = noteParts(strokes, score, 0, 80, top + 3)!;
    const moved = moveNote(strokes, parts, 5, 1.3);
    expect(moved[0]).toBe(strokes[0]);
    expect(moved[moved.length - 1]).toBe(strokes[strokes.length - 1]);
    expect(heads(moved)[0]).toMatchObject({ x: 85, y: top + 4.3 });
  });

  it('snaps to a line or space when dropped, and keeps the stem and flag on it', () => {
    const strokes = fullNote(80, top + 3);
    const parts = noteParts(strokes, score, 0, 80, top + 3)!;
    const dropped = dropNote(strokes, parts, 5, 1.3, score, 0);
    expect(heads(dropped)[0]).toMatchObject({ x: 85, y: top + 4 });
    expect(findNoteAt(dropped, 85, top + 4)).toMatchObject({ kind: 'dotted' });
    const stem = findStemAt(dropped, placedStems(dropped)[0].x, top)!;
    expect(stem.flags).toBe(1);
    expect(noteParts(dropped, score, 0, 85, top + 4)!.moving).toHaveLength(4);
  });

  it('makes the ledger lines again for the new place', () => {
    const strokes = fullNote(80, top - 4);
    expect(ledgers(strokes)).toHaveLength(2);
    const parts = noteParts(strokes, score, 0, 80, top - 4)!;
    expect(ledgers(dropNote(strokes, parts, 0, 6, score, 0))).toHaveLength(0);   // into the stave
    expect(ledgers(dropNote(strokes, parts, 0, -2.1, score, 0)).map(l => l.points[1])).toEqual([top - 2, top - 4, top - 6]);
    expect(ledgers(dropNote(strokes, parts, 0, 13.9, score, 0)).map(l => l.points[1])).toEqual([top + 10]);   // below the stave
  });
});

describe('moving a chord name', () => {
  it('moves all its strokes, and it is still a chord the chords tool can read', () => {
    const chord = chordStrokes({ root: 'B', accidental: '♭', suffix: 'm7', bass: { root: 'F' } }, 50, 30);
    const strokes = [other, ...chord, other];
    const [c] = placedChords(strokes);
    const moved = shiftStrokes(strokes, Array.from({ length: c.count }, (_, k) => c.start + k), 12.345, -3.21);
    expect(moved[0]).toBe(other);
    const [m] = placedChords(moved);
    expect(chordName(m)).toBe('B♭m7/F');
    expect(m.x).toBeCloseTo(62.35, 1);
    expect(m.y).toBeCloseTo(26.79, 1);
  });
});

describe('moving a beamed note', () => {
  /** Two notes with up stems, joined by a beam drawn from tip to tip, and a second beam added with a tap. */
  function beamed(): Stroke[] {
    const stemmed = (x: number, y: number) => {
      const head = noteStrokes('filled', x, y);
      const line: Stroke = { width: 0.6, points: [] };
      for (let i = 0; i <= 10; i++) line.points.push(x + 1.2, y - i * 0.7);
      return [...head, stemFor(line, head)!];
    };
    const page = [other, ...stemmed(80, top + 6), ...stemmed(92, top + 5)];
    const [a, b] = placedStems(page);
    const beam = beamFor({ width: 0.6, points: [a.x, a.tipY, (a.x + b.x) / 2, (a.tipY + b.tipY) / 2, b.x, b.tipY] }, page)!;
    const one = [...page, beam];
    return changeBeams(one, placedBeams(one)[0]);
  }

  it('keeps both beams on the stem tips while the note moves', () => {
    const strokes = beamed();
    const parts = noteParts(strokes, score, 0, 92, top + 5)!;
    const moved = moveNote(strokes, parts, 3, -2);
    const [beam] = placedBeams(moved);
    expect(beam.beams).toBe(2);
    expect(beam.right.x).toBeCloseTo(placedStems(strokes)[1].x + 3);
    expect(beam.right.tipY).toBeCloseTo(placedStems(strokes)[1].tipY - 2);
    expect(moved[0]).toBe(strokes[0]);
  });

  it('puts the beams on the new stem tip when the note is dropped', () => {
    const strokes = beamed();
    const parts = noteParts(strokes, score, 0, 80, top + 6)!;
    const dropped = dropNote(strokes, parts, -2, -3.2, score, 0);
    const [beam] = placedBeams(dropped);
    expect(beam.beams).toBe(2);
    expect(heads(dropped).map(h => h.y)).toContain(top + 3);
    expect(beam.left.tipY).toBeCloseTo(placedStems(strokes)[0].tipY - 3);
    expect(dropped).toHaveLength(strokes.length);
  });

  it('keeps the beam when the note moves past the other stem', () => {
    const strokes = beamed();
    const parts = noteParts(strokes, score, 0, 80, top + 6)!;
    const [beam] = placedBeams(dropNote(strokes, parts, 20, 0, score, 0));
    expect(beam.beams).toBe(2);
    expect(beam.left.x).toBeLessThan(beam.right.x);
  });
});
