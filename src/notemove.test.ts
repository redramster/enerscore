import { describe, expect, it } from 'vitest';
import { changeFlags, findStemAt, placedStems } from './flags';
import { layout, ledgerLines } from './layout';
import { createScore, type Stroke } from './model';
import { changeBeams, placedBeams } from './beams';
import { dropNote, moveNote, moveStemTip, noteParts, seatSign, shiftStrokes, stemTipAt } from './notemove';
import { chordName, chordStrokes, placedChords } from './chords';
import { findHead, findNoteAt, noteStrokes } from './notes';
import { LONGEST_STEM, SHORTEST_STEM, stemFor } from './stems';
import { penStroke } from './pen';
import { signStrokes } from './signs';
import { changeSymbol, placedSigns } from './symbols';
import { beamDrawn } from './testNotes';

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
    // C6 up four semitones is E6.
    expect(ledgers(dropNote(strokes, parts, 0, -4.8, score, 0)).map(l => l.points[1])).toEqual([top - 2, top - 4, top - 6]);
    // E4 down four semitones is C4, below the stave.
    const low = fullNote(80, top + 8);
    expect(ledgers(dropNote(low, noteParts(low, score, 0, 80, top + 8)!, 0, 4.8, score, 0)).map(l => l.points[1])).toEqual([top + 10]);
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
    const beam = beamDrawn({ width: 0.6, points: [a.x, a.tipY, (a.x + b.x) / 2, (a.tipY + b.tipY) / 2, b.x, b.tipY] }, page)!;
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
    const dropped = dropNote(strokes, parts, -2, -6, score, 0);   // G4 up five semitones is C5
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

/** A note at (x, y) with an up stem drawn from the head up to tipY. */
function stemmedTo(x: number, y: number, tipY: number): Stroke[] {
  const head = noteStrokes('filled', x, y);
  const line: Stroke = { width: 0.6, points: [] };
  for (let i = 0; i <= 10; i++) line.points.push(x + 1.2, y + ((tipY - y) * i) / 10);
  return [...head, stemFor(line, head)!];
}

/** Three notes: the outer two joined by a beam, the middle one's stem drawn to end near the beam. */
function threeBeamed(): Stroke[] {
  let page = [other, ...stemmedTo(80, top + 6, top - 1), ...stemmedTo(92, top + 5, top - 2)];
  const [a, b] = placedStems(page);
  const beam = beamDrawn({ width: 0.6, points: [a.x, a.tipY, (a.x + b.x) / 2, (a.tipY + b.tipY) / 2, b.x, b.tipY] }, page)!;
  page = [...page, beam];
  const s = { ...score, pages: [{ ...score.pages[0], strokes: [...page, ...noteStrokes('filled', 86, top + 7)] }] };
  const withStem = penStroke(s, 0, { width: 0.6, points: Array.from({ length: 11 }, (_, i) => [87.2, top + 7 - i * 0.75]).flat() });
  expect(withStem!.type).toBe('addStroke');
  return [...s.pages[0].strokes, (withStem as { stroke: Stroke }).stroke];
}

const onBeam = (strokes: Stroke[], stem: { x: number; tipY: number }) => {
  const [beam] = placedBeams(strokes);
  const { left, right } = beam;
  return Math.abs(stem.tipY - (left.tipY + ((right.tipY - left.tipY) * (stem.x - left.x)) / (right.x - left.x)));
};

describe('stems of any length', () => {
  it('ends a drawn stem where the line ended', () => {
    const [stem] = placedStems(stemmedTo(80, top + 6, top - 2));
    expect(stem.tipY).toBeCloseTo(top - 2, 2);
  });

  it('joins a stem drawn under a beam to the beam', () => {
    const strokes = threeBeamed();
    const middle = placedStems(strokes).find(st => Math.abs(st.x - 87) < 1)!;
    expect(onBeam(strokes, middle)).toBeLessThan(0.01);
  });

  it('joins the stems between to a beam drawn over them', () => {
    let page = [other, ...stemmedTo(80, top + 6, top - 1), ...stemmedTo(86, top + 7, top + 1), ...stemmedTo(92, top + 5, top - 2)];
    const [a, , b] = placedStems(page);
    const s = { ...score, pages: [{ ...score.pages[0], strokes: page }] };
    const cmd = penStroke(s, 0, { width: 0.6, points: [a.x, a.tipY, (a.x + b.x) / 2, (a.tipY + b.tipY) / 2, b.x, b.tipY] });
    expect(cmd!.type).toBe('change');
    page = (cmd as { after: Stroke[] }).after;
    const middle = placedStems(page)[1];
    expect(onBeam(page, middle)).toBeLessThan(0.01);
  });

  const beamOver = (page: Stroke[]) => {
    const stems = placedStems(page);
    const [a, b] = [stems[0], stems.at(-1)!];
    const s = { ...score, pages: [{ ...score.pages[0], strokes: page }] };
    const cmd = penStroke(s, 0, { width: 0.6, points: [a.x, a.tipY, (a.x + b.x) / 2, (a.tipY + b.tipY) / 2, b.x, b.tipY] });
    expect(cmd!.type).toBe('change');
    return (cmd as { after: Stroke[] }).after;
  };

  it('joins a middle stem that ends far from the beam', () => {
    const page = beamOver([other, ...stemmedTo(80, top + 6, top - 1), ...stemmedTo(86, top + 7, top + 3.5), ...stemmedTo(92, top + 5, top - 2)]);
    const middle = placedStems(page).find(st => Math.abs(st.x - 87) < 1)!;
    expect(onBeam(page, middle)).toBeLessThan(0.01);
  });

  it('gives a stem up to the beam to a note between with no stem', () => {
    const page = beamOver([other, ...stemmedTo(80, top + 6, top - 1), ...noteStrokes('filled', 86, top + 7), ...stemmedTo(92, top + 5, top - 2)]);
    const stems = placedStems(page);
    expect(stems).toHaveLength(3);
    const middle = stems.find(st => Math.abs(st.x - 87) < 1)!;
    expect(middle.up).toBe(true);
    expect(onBeam(page, middle)).toBeLessThan(0.01);
    expect(noteParts(page, score, 0, 86, top + 7)!.stem?.index).toBe(middle.index);
  });

  it('keeps the stem of a middle note on the beam when that note moves', () => {
    const strokes = threeBeamed();
    const parts = noteParts(strokes, score, 0, 86, top + 7)!;
    expect(parts.under).not.toBeNull();
    for (const after of [moveNote(strokes, parts, 0.4, -2.3), dropNote(strokes, parts, 0.4, -2.3, score, 0)]) {
      const middle = placedStems(after).find(st => Math.abs(st.x - 87.4) < 1)!;
      expect(onBeam(after, middle)).toBeLessThan(0.01);
      expect(placedBeams(after)).toHaveLength(1);
    }
  });

  it('keeps the stems between on the beam when an end note moves', () => {
    const strokes = threeBeamed();
    const parts = noteParts(strokes, score, 0, 92, top + 5)!;
    const dropped = dropNote(strokes, parts, 0, -3, score, 0);
    const middle = placedStems(dropped).find(st => Math.abs(st.x - 87) < 1)!;
    expect(onBeam(dropped, middle)).toBeLessThan(0.01);
  });
});

describe('moving a stem tip', () => {
  it('finds the stem by its tip, not by its middle', () => {
    const strokes = fullNote(80, top + 3);
    const stem = placedStems(strokes)[0];
    expect(stemTipAt(strokes, stem.x + 0.3, stem.tipY - 0.5)?.stem.index).toBe(stem.index);
    expect(stemTipAt(strokes, stem.x, (stem.tipY + stem.joinY) / 2)).toBeNull();
  });

  it('makes the stem longer, and its flag follows the tip', () => {
    const strokes = fullNote(80, top + 3);
    const stem = placedStems(strokes)[0];
    const moved = moveStemTip(strokes, stemTipAt(strokes, stem.x, stem.tipY)!, -3);
    const longer = placedStems(moved)[0];
    expect(longer.tipY).toBeCloseTo(stem.tipY - 3, 2);
    expect(longer.joinY).toBe(stem.joinY);
    expect(findStemAt(moved, longer.x, longer.tipY + 1)!.flags).toBe(1);
  });

  it('keeps the stem between the shortest and the longest length', () => {
    const strokes = fullNote(80, top + 3);
    const stem = placedStems(strokes)[0];
    const parts = stemTipAt(strokes, stem.x, stem.tipY)!;
    const short = placedStems(moveStemTip(strokes, parts, 50))[0];
    const long = placedStems(moveStemTip(strokes, parts, -50))[0];
    expect(short.joinY - short.tipY).toBeCloseTo(SHORTEST_STEM, 1);
    expect(long.joinY - long.tipY).toBeCloseTo(LONGEST_STEM, 1);
  });

  it('takes the beam and the stems between with the tip', () => {
    const strokes = threeBeamed();
    const end = placedStems(strokes).find(st => Math.abs(st.x - 93) < 1)!;
    const moved = moveStemTip(strokes, stemTipAt(strokes, end.x, end.tipY)!, -2);
    const [beam] = placedBeams(moved);
    expect(beam.right.tipY).toBeCloseTo(end.tipY - 2, 2);
    const middle = placedStems(moved).find(st => Math.abs(st.x - 87) < 1)!;
    expect(onBeam(moved, middle)).toBeLessThan(0.01);
  });
});

describe('moving a note by semitones', () => {
  // In the treble clef the bottom line is E4: top + 8 is E4, top + 5 is A4, top + 3 is C5.
  const signs = (strokes: Stroke[]) => placedSigns(strokes).map(s => ({ kind: s.kind, x: s.x, y: s.y }));
  const keyed = (fifths: number) => {
    const s = createScore('K');
    s.pages[0].lines = [{ key: fifths }];
    return s;
  };

  it('shows a sharp going up and a flat going down', () => {
    const strokes = [other, ...noteStrokes('filled', 80, top + 3)];   // C5
    const parts = noteParts(strokes, score, 0, 80, top + 3)!;
    const up = dropNote(strokes, parts, 0, -1.2, score, 0);
    expect(heads(up)[0].y).toBe(top + 3);
    expect(signs(up)).toEqual([{ kind: 'sharp', x: 77.1, y: top + 3 }]);   // C♯5
    const down = dropNote(strokes, parts, 0, 2.4, score, 0);
    expect(heads(down)[0].y).toBe(top + 4);
    expect(signs(down)).toEqual([{ kind: 'flat', x: 76.8, y: top + 4 }]);   // B♭4
    expect(signs(dropNote(strokes, parts, 0, -2.4, score, 0))).toEqual([]);   // D5
  });

  it('moves a small drag by nothing and keeps the note in place', () => {
    const strokes = [other, ...noteStrokes('filled', 80, top + 3)];
    const parts = noteParts(strokes, score, 0, 80, top + 3)!;
    expect(heads(dropNote(strokes, parts, 0, 0.5, score, 0))[0].y).toBe(top + 3);
  });

  it('takes the sign beside the note with it, and changes it', () => {
    const strokes = [other, ...signStrokes('sharp', 77.1, top + 3), ...noteStrokes('filled', 80, top + 3), other];   // C♯5
    const parts = noteParts(strokes, score, 0, 80, top + 3)!;
    expect(parts.sign).toMatchObject({ kind: 'sharp' });
    // Sideways only: the sign moves with the note as it is.
    expect(signs(dropNote(strokes, parts, 6, 0, score, 0))).toEqual([{ kind: 'sharp', x: 83.1, y: top + 3 }]);
    // Up a semitone from C♯5 is D5, with no sign; the old sharp is gone.
    const up = dropNote(strokes, parts, 0, -1.2, score, 0);
    expect(heads(up)[0].y).toBe(top + 2);
    expect(signs(up)).toEqual([]);
    expect(up).toHaveLength(strokes.length - 4);
  });

  it('leaves a sign that belongs to another note', () => {
    const strokes = [...signStrokes('flat', 50, top + 3), ...noteStrokes('filled', 80, top + 3)];
    expect(noteParts(strokes, score, 0, 80, top + 3)!.sign).toBeNull();
  });

  it('follows the key of the line', () => {
    const f = keyed(-1);   // F major: B is flat
    const strokes = [other, ...noteStrokes('filled', 80, top + 5)];   // A4
    const parts = noteParts(strokes, f, 0, 80, top + 5)!;
    expect(signs(dropNote(strokes, parts, 0, -1.2, f, 0))).toEqual([]);   // B♭4, from the key
    expect(signs(dropNote(strokes, parts, 0, -2.4, f, 0))).toEqual([{ kind: 'natural', x: 77.1, y: top + 4 }]);   // B♮4
  });
});

describe('seating a sign before its note', () => {
  const signs = (strokes: Stroke[]) => placedSigns(strokes).map(s => ({ kind: s.kind, x: s.x, y: s.y }));

  it('goes to the note on its own line or space in a chord', () => {
    // C5 and D5 in a chord; a sharp drawn a little high and wide of C5.
    const strokes = [...noteStrokes('filled', 80, top + 3), ...noteStrokes('filled', 80, top + 2), ...signStrokes('sharp', 75, top + 3)];
    const [sharp] = placedSigns(strokes);
    expect(signs(seatSign(strokes, sharp))).toEqual([{ kind: 'sharp', x: 77.1, y: top + 3 }]);
  });

  it('stays seated when a tap changes it', () => {
    const strokes = [...signStrokes('flat', 76.8, top + 3), ...noteStrokes('filled', 80, top + 3)];
    // flat, sharp, natural, flat: each at the place a dragged note gives it.
    let now = strokes;
    const seen: { kind: string; x: number }[] = [];
    for (let k = 0; k < 3; k++) {
      const [sign] = placedSigns(now);
      const changed = changeSymbol(now, sign);
      now = seatSign(changed, placedSigns(changed).find(s => s.start === sign.start)!);
      seen.push({ kind: placedSigns(now)[0].kind, x: placedSigns(now)[0].x });
    }
    expect(seen).toEqual([{ kind: 'sharp', x: 77.1 }, { kind: 'natural', x: 77.1 }, { kind: 'flat', x: 76.8 }]);
  });

  it('moves with the note after it is seated', () => {
    const strokes = [...signStrokes('sharp', 74, top + 3), ...noteStrokes('filled', 80, top + 3)];
    const seated = seatSign(strokes, placedSigns(strokes)[0]);
    expect(noteParts(seated, score, 0, 80, top + 3)!.sign).toMatchObject({ kind: 'sharp' });
  });
});
