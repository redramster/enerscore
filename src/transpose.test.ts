import { describe, expect, it } from 'vitest';
import { chordName, chordStrokes, placedChords, type Chord } from './chords';
import { layout } from './layout';
import { createScore, type Score, type Stroke } from './model';
import { INTERVALS, type Interval } from './pitch';
import { handDrawnStrokes, scoreKey, transposeReport, transposeScore } from './transpose';
import { readNotes } from './reading';
import { beamDrawn, note, yAt } from './testNotes';
import { noteStrokes, findHead } from './notes';
import { stemFor } from './stems';
import { changeFlags, findStemAt, placedStems } from './flags';
import { changeBeams, findBeamAt } from './beams';
import { arcFor, arcHeads, placedArcs, toggleTriplet } from './arcs';
import { groupStrokes, stemGroups } from './stemming';

/** A slightly wobbly straight line. */
const segment = (x1: number, y1: number, x2: number, y2: number): Stroke => {
  const points: number[] = [];
  for (let i = 0; i <= 10; i++) points.push(x1 + ((x2 - x1) * i) / 10, y1 + ((y2 - y1) * i) / 10 + 0.05 * Math.sin(i));
  return { width: 0.6, points };
};
/** A drawn curve from p to q that bulges by `bulge` (negative is up). */
const curve = (p: { x: number; y: number }, q: { x: number; y: number }, bulge: number): Stroke => {
  const points: number[] = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    points.push(p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t + bulge * Math.sin(t * Math.PI));
  }
  return { width: 0.6, points };
};
import { ledgerLines, STAVE_SPACE as S } from './layout';

const iv = (short: string, up = true): Interval => {
  const i = INTERVALS.find(x => x.short === short)!;
  return up ? { steps: i.steps, semitones: i.semitones } : { steps: -i.steps, semitones: -i.semitones };
};
const ink: Stroke = { width: 0.6, points: [10, 10, 20, 20] };

/** A score in a key, with chord names over the first two lines and a pen stroke. */
function lead(key: number, chords: Chord[]): Score {
  const s = createScore('Song');
  s.pages.push({ strokes: [] });
  const sys = layout(s, 0).systems;
  // Every line of both pages is in the key, as after a MusicXML or iReal Pro import.
  if (key) {
    s.pages[0].lines = sys.map((_, i) => (i === 1 ? { key, time: '3/4' } : { key }));
    s.pages[1].lines = layout(s, 1).systems.map(() => ({ key }));
  }
  const strokes: Stroke[] = [ink];
  chords.forEach((c, i) => strokes.push(...chordStrokes(c, 30 + 40 * (i % 4), sys[Math.floor(i / 4)].top - 3)));
  s.pages[0].strokes = strokes;
  return s;
}
const names = (s: Score, page = 0) => placedChords(s.pages[page].strokes).map(chordName);

describe('transposeScore', () => {
  it('moves the chord names and the key of every line on every page', () => {
    const before = lead(-1, [
      { root: 'F', suffix: '' }, { root: 'G', suffix: 'm7' }, { root: 'C', suffix: '7', bass: { root: 'E' } }, { root: 'B', accidental: '♭', suffix: 'maj7' },
      { root: 'D', suffix: 'm' },
    ]);
    const after = transposeScore(before, iv('M2'));
    expect(names(after)).toEqual(['G', 'Am7', 'D7/F♯', 'Cmaj7', 'Em']);
    const lines = (p: number) => layout(after, p).systems.map(sys => sys.key);
    expect(new Set(lines(0))).toEqual(new Set([1]));
    expect(new Set(lines(1))).toEqual(new Set([1]));
    expect(after.pages[0].lines?.[1]).toMatchObject({ key: 1, time: '3/4' });   // other options stay
  });

  it('keeps the place of each chord and leaves other strokes alone', () => {
    // F major (1 flat) to G major (1 sharp): the key signature keeps its width, so nothing moves sideways.
    const before = lead(-1, [{ root: 'C', suffix: '' }, { root: 'A', suffix: 'm' }]);
    const after = transposeScore(before, iv('M2'));
    expect(after.pages[0].strokes[0]).toBe(ink);
    const [a, b] = placedChords(before.pages[0].strokes);
    const [c, d] = placedChords(after.pages[0].strokes);
    expect([c.x, c.y, d.x, d.y]).toEqual([a.x, a.y, b.x, b.y]);
    expect(names(after)).toEqual(['D', 'Bm']);
    expect(scoreKey(after)).toBe(1);
  });

  it('spells the new key with at most 6 sharps or flats, and the chords with it', () => {
    const after = transposeScore(lead(7, [{ root: 'C', accidental: '♯', suffix: '' }, { root: 'F', accidental: '♯', suffix: 'm' }]), iv('M2'));
    expect(scoreKey(after)).toBe(-3);
    expect(names(after)).toEqual(['E♭', 'A♭m']);
  });

  it('leaves blank lines without a key as they are, and moves lines in C that have music', () => {
    const s = lead(0, [{ root: 'C', suffix: '' }, { root: 'G', suffix: '' }, { root: 'F', suffix: '' }, { root: 'C', suffix: '' }, { root: 'A', suffix: 'm' }]);
    s.pages[0].lines = [{ key: -1 }];   // line 1 in F; line 2 has a chord but no key (C); the rest are blank
    const after = transposeScore(s, iv('M2'));
    const keys = layout(after, 0).systems.map(sys => sys.key);
    expect(keys[0]).toBe(1);   // F → G
    expect(keys[1]).toBe(2);   // C → D, since the line has music
    expect(keys.slice(2).every(k => k === 0)).toBe(true);   // blank lines stay without a key
    expect(after.pages[1].lines).toBeUndefined();
  });

  it('goes down too, and back to where it started', () => {
    const before = lead(2, [{ root: 'D', suffix: 'maj7' }, { root: 'B', suffix: 'm7' }, { root: 'E', suffix: '7', bass: { root: 'G', accidental: '♯' } }]);
    const down = transposeScore(before, iv('m3', false));
    expect(names(down)).toEqual(['Bmaj7', 'G♯m7', 'C♯7/E♯']);   // E♯ is the right spelling in B major
    expect(scoreKey(down)).toBe(5);
    const back = transposeScore(down, iv('m3'));
    expect(names(back)).toEqual(names(before));
    expect(scoreKey(back)).toBe(2);
  });

  it('does not change the score it is given', () => {
    const before = lead(0, [{ root: 'C', suffix: '' }]);
    const copy = JSON.stringify(before);
    transposeScore(before, iv('M2'));
    expect(JSON.stringify(before)).toBe(copy);
  });
});

describe('transposing notes', () => {
  const pname = (p: { letter: string; alter: number; octave: number }) => `${p.letter}${p.alter > 0 ? '♯' : p.alter < 0 ? '♭' : ''}${p.octave}`;
  const read = (s: Score) => readNotes(s, 0).map(n => pname(n.pitch) + (n.sign ? `(${n.sign.kind})` : ''));

  /** A melody in C on the first line: C4 E4 F♯4 B♭4 | F♯4 F♯4. */
  function melody(): Score {
    const s = createScore('Tune');
    const sys = layout(s, 0).systems[0];
    const t = sys.staves[0].top;
    const [b1, b2] = sys.bars;
    s.pages[0].strokes = [
      ink,
      ...note(s, b1.x0 + 4, yAt(t, -2)),
      ...note(s, b1.x0 + 10, yAt(t, 0)),
      ...note(s, b1.x0 + 16, yAt(t, 1), 'sharp'),
      ...note(s, b1.x0 + 22, yAt(t, 4), 'flat'),
      ...note(s, b2.x0 + 4, yAt(t, 1), 'sharp'),
      ...note(s, b2.x0 + 10, yAt(t, 1)),
    ];
    return s;
  }

  it('moves every note and writes the signs the new key needs', () => {
    const s = melody();
    expect(read(s)).toEqual(['C4', 'E4', 'F♯4(sharp)', 'B♭4(flat)', 'F♯4(sharp)', 'F♯4']);
    const up = transposeScore(s, iv('M2'));   // C major → D major (F♯, C♯)
    expect(layout(up, 0).systems[0].key).toBe(2);
    // E → F♯ is in the key; F♯ → G♯ needs a sign; B♭ → C needs a natural against the key's C♯.
    expect(read(up)).toEqual(['D4', 'F♯4', 'G♯4(sharp)', 'C5(natural)', 'G♯4(sharp)', 'G♯4']);
  });

  it('goes down and back to the same strokes', () => {
    const s = melody();
    const there = transposeScore(s, iv('m3', false));   // C → A major
    expect(read(there)).toEqual(['A3', 'C♯4', 'D♯4(sharp)', 'G4(natural)', 'D♯4(sharp)', 'D♯4']);
    const back = transposeScore(there, iv('m3'));
    expect(read(back)).toEqual(read(s));
    readNotes(back, 0).forEach((n, k) => {
      expect(Math.abs(n.x - readNotes(s, 0)[k].x)).toBeLessThanOrEqual(0.02);
      expect(n.y).toBeCloseTo(readNotes(s, 0)[k].y, 6);
    });
    expect(back.pages[0].strokes.length).toBe(s.pages[0].strokes.length);
    expect(back.pages[0].strokes[0]).toEqual(ink);
  });

  it('makes the ledger lines of the new place', () => {
    const s = createScore('Tune');
    const sys = layout(s, 0).systems[0];
    const x = sys.bars[0].x0 + 6;
    s.pages[0].strokes = note(s, x, yAt(sys.staves[0].top, -2));   // C4, one ledger line
    const up = transposeScore(s, iv('M2'));
    expect(up.pages[0].strokes.filter(st => st.width === 0.22)).toEqual([]);   // D4 needs none
    const high = createScore('Tune');
    high.pages[0].strokes = note(high, x, yAt(sys.staves[0].top, 9));   // G5, none
    const higher = transposeScore(high, iv('M3'));                        // B5: one, on A5's line
    const nx = readNotes(higher, 0)[0].x;   // E major is wider, so the note moves with its bar
    expect(higher.pages[0].strokes.filter(st => st.width === 0.22)).toEqual(ledgerLines(high, 0, nx, yAt(sys.staves[0].top, 10)));
  });

  it('takes the dot and the stem with the head, and leaves hand-drawn ink alone', () => {
    const s = createScore('Tune');
    const sys = layout(s, 0).systems[0];
    const x = sys.bars[0].x0 + 6;
    const y = yAt(sys.staves[0].top, 2);   // G4
    const strokes: Stroke[] = [ink, ...noteStrokes('dotted', x, y)];
    const h = findHead(strokes[1])!;
    const stem = stemFor({ width: 0.6, points: [h.x + 1.2, h.y - 0.5, h.x + 1.2, h.y - 6] }, strokes)!;
    s.pages[0].strokes = [...strokes, stem];
    const up = transposeScore(s, iv('M2'));   // up a major 2nd: G4 to A4, in D major; the stem stays up
    const moved = up.pages[0].strokes;
    expect(moved[0]).toEqual(ink);
    const dy = -1 * (S / 2);
    const dx = readNotes(up, 0)[0].x - x;   // the wider key moves the bar lines, and the note with its bar
    expect(dx).toBeGreaterThan(0);
    const near = (a: Stroke, b: Stroke) => a.width === b.width && a.points.every((v, i) => Math.abs(v - b.points[i]) < 1e-6);
    expect(moved.some(st => near(st, { width: noteStrokes('dotted', x, y)[1].width, points: [noteStrokes('dotted', x, y)[1].points[0] + dx, y + dy] }))).toBe(true);
    expect(moved.some(st => near(st, { ...stem, points: stem.points.map((v, i) => v + (i % 2 ? dy : dx)) }))).toBe(true);
    expect(read(up)).toEqual(['A4']);
    expect(layout(up, 0).systems[0].key).toBe(2);
  });
});

describe('transposing stems, beams and arcs', () => {
  function tune(): { s: Score; t: number; x0: number } {
    const s = createScore('Tune');
    const sys = layout(s, 0).systems[0];
    return { s, t: sys.staves[0].top, x0: sys.bars[0].x0 };
  }
  const headsOf = (strokes: Stroke[]) => strokes.map(findHead).filter((h): h is NonNullable<typeof h> => h !== null).sort((a, b) => a.x - b.x);
  /** A note with a stem drawn up from the right side of its head. */
  const stemmed = (s: Score, x: number, y: number, before: Stroke[] = []): Stroke[] => {
    const strokes = [...before, ...note(s, x, y)];
    const h = findHead(strokes[before.length])!;
    return [...strokes, stemFor({ width: 0.6, points: [h.x + 1.2, h.y - 0.5, h.x + 1.2, h.y - 6] }, strokes)!];
  };

  it('turns a stem down when its note passes the middle line, and keeps its flag', () => {
    const { s, t, x0 } = tune();
    let strokes = stemmed(s, x0 + 6, yAt(t, 2));   // G4, stem up
    strokes = changeFlags(strokes, findStemAt(strokes, x0 + 7.2, yAt(t, 2) - 4)!);
    s.pages[0].strokes = strokes;
    const up = transposeScore(s, iv('P4'));   // C5, on the third space: the stem goes down
    const after = up.pages[0].strokes;
    const [h] = headsOf(after);
    expect(h.y).toBeCloseTo(yAt(t, 5), 6);
    const stems = placedStems(after);
    expect(stems).toHaveLength(1);
    expect(stems[0].up).toBe(false);
    expect(stems[0].x).toBeLessThan(h.x);   // a down stem is on the left of the head
    const found = findStemAt(after, stems[0].x, (stems[0].joinY + stems[0].tipY) / 2)!;
    expect(found.flags).toBe(1);
    expect(after.filter(st => st.width === 0.3 && st.points.length === 4)).toHaveLength(1);   // no old stem left behind
  });

  it('joins a beamed pair again, with its beams, when both stems turn', () => {
    const { s, t, x0 } = tune();
    let strokes = stemmed(s, x0 + 6, yAt(t, 0));   // E4
    strokes = stemmed(s, x0 + 12, yAt(t, 2), strokes);   // G4
    const [a, b] = placedStems(strokes);
    strokes = [...strokes, beamDrawn(segment(a.x, a.tipY, b.x, b.tipY), strokes)!];
    strokes = changeBeams(strokes, findBeamAt(strokes, (a.x + b.x) / 2, (a.tipY + b.tipY) / 2 + 0.5)!);
    s.pages[0].strokes = strokes;
    const up = transposeScore(s, iv('P8'));   // E5 and G5: above the middle line, stems down
    const after = up.pages[0].strokes;
    const [l, r] = placedStems(after).sort((p, q) => p.x - q.x);
    expect(l.up).toBe(false);
    expect(r.up).toBe(false);
    const beam = findBeamAt(after, (l.x + r.x) / 2, (l.tipY + r.tipY) / 2 - 0.5)!;
    expect(beam.beams).toBe(2);
    expect(beam.left.index).toBe(l.index);
    expect(beam.right.index).toBe(r.index);
    expect(after.filter(st => st.width === 1 && st.points.length === 4)).toHaveLength(2);   // two beams, none left at the old place
  });

  it('draws an arc again between the moved heads, with its triplet', () => {
    const { s, t, x0 } = tune();
    const strokes = [...note(s, x0 + 6, yAt(t, 2)), ...note(s, x0 + 14, yAt(t, 3))];
    const [h1, h2] = headsOf(strokes);
    const arc = arcFor(curve({ x: h1.x, y: h1.y - 1.5 }, { x: h2.x, y: h2.y - 1.5 }, -2.5), strokes)!;
    let page = [...strokes, ...arc];
    page = toggleTriplet(page, placedArcs(page)[0]);
    s.pages[0].strokes = page;
    const up = transposeScore(s, iv('M3'));   // into E major: the key is wider, so the notes move right too
    const after = up.pages[0].strokes;
    const [n1, n2] = headsOf(after);
    const arcs = placedArcs(after);
    expect(arcs).toHaveLength(1);
    expect(arcs[0].triplet).toBe(true);
    expect(arcs[0].above).toBe(true);
    const ends = arcHeads(arcs[0]);
    expect(ends.left.x).toBeCloseTo(n1.x, 1);
    expect(ends.left.y).toBeCloseTo(n1.y, 1);
    expect(ends.right.x).toBeCloseTo(n2.x, 1);
    expect(ends.right.y).toBeCloseTo(n2.y, 1);
    expect(after.length).toBe(page.length);   // nothing left at the old place
  });

  it('moves a chord on one stem and a beamed run of three, as the import draws them', () => {
    const { s, t, x0 } = tune();
    const heads = (x: number, steps: number[]) => steps.map(st => findHead(noteStrokes('filled', x, yAt(t, st))[0])!);
    const chord = heads(x0 + 5, [0, 4]);   // E4 and B4 on one stem, up
    const run = [heads(x0 + 12, [1]), heads(x0 + 17, [2]), heads(x0 + 22, [3])];
    s.pages[0].strokes = [
      ...chord.map(h => h.stroke),
      ...groupStrokes([chord], true, 0, 1),
      ...run.flat().map(h => h.stroke),
      ...groupStrokes(run, true, 2, 0),
    ];
    const before = stemGroups(s.pages[0].strokes);
    expect(before.map(g => [g.chords.map(c => c.length), g.beams, g.flags])).toEqual([[[1, 1, 1], 2, 0], [[2], 0, 1]]);
    const up = transposeScore(s, iv('P5'));   // B4 and F♯5; G5 A5 B5: all turn down
    const after = stemGroups(up.pages[0].strokes);
    expect(after.map(g => [g.chords.map(c => c.length), g.beams, g.flags, g.up])).toEqual([[[1, 1, 1], 2, 0, false], [[2], 0, 1, false]]);
  });
});

describe('transposing when the key gets wider', () => {
  it('keeps notes and chord names in their bars', () => {
    const s = createScore('Tune');
    const before = layout(s, 0).systems[0];
    const t = before.staves[0].top;
    // A note and a chord just after the second bar line, in C.
    s.pages[0].strokes = [...note(s, before.bars[1].x0 + 1.5, yAt(t, 2)), ...chordStrokes({ root: 'C', suffix: '' }, before.bars[1].x0 + 1, t - 3)];
    const up = transposeScore(s, iv('M2'));   // to D major: two sharps, so the first bar starts later
    const after = layout(up, 0).systems[0];
    expect(after.bars[1].x0).toBeGreaterThan(before.bars[1].x0 + 2);
    const n = readNotes(up, 0)[0];
    expect(n.bar).toBe(1);
    expect(n.x - after.bars[1].x0).toBeCloseTo(1.5 * (after.bars[1].x1 - after.bars[1].x0) / (before.bars[1].x1 - before.bars[1].x0), 1);
    const c = placedChords(up.pages[0].strokes)[0];
    expect(chordName(c)).toBe('D');
    expect(c.x).toBeGreaterThan(after.bars[1].x0);
  });
});

describe('transpose report and chord names', () => {
  it('counts the hand-drawn strokes that stay where they are', () => {
    const s = createScore('Tune');
    const sys = layout(s, 0).systems[0];
    const t = sys.staves[0].top;
    const x = sys.bars[0].x0 + 6;
    const strokes: Stroke[] = [ink, ...note(s, x, yAt(t, 2))];
    const h = findHead(strokes[1])!;
    s.pages[0].strokes = [...strokes, stemFor({ width: 0.6, points: [h.x + 1.2, h.y - 0.5, h.x + 1.2, h.y - 6] }, strokes)!, { width: 0.6, points: [x + 20, t + 2, x + 22, t + 5] }];
    expect(handDrawnStrokes(s)).toBe(2);   // the ink and the scribble; the note and its stem move
    expect(transposeReport(s, iv('M2')).handDrawn).toBe(2);
  });

  it('lifts the chord names of a line when the music under them rises into them', () => {
    const s = createScore('Tune');
    const [sys, sys2] = layout(s, 0).systems;
    const t = sys.staves[0].top;
    const [b1, b2] = sys.bars;
    s.pages[0].strokes = [
      ...chordStrokes({ root: 'C', suffix: '' }, b1.x0 + 3, t - 3),
      ...chordStrokes({ root: 'G', suffix: '7' }, b2.x0 + 3, t - 3),
      ...note(s, b1.x0 + 5, yAt(t, 9)),   // G5, just above the stave
      ...chordStrokes({ root: 'F', suffix: '' }, b1.x0 + 3, sys2.staves[0].top - 3),
    ];
    const up = transposeScore(s, iv('P5'));   // G5 → D6, above the second ledger line: into the chord name
    const [c, g, f] = placedChords(up.pages[0].strokes);
    const [head] = up.pages[0].strokes.map(findHead).filter(h => h !== null);
    const lowest = Math.max(...chordStrokes(c, c.x, c.y).flatMap(st => st.points.filter((_, i) => i % 2 === 1)));
    expect(lowest).toBeLessThan(head!.y - 2 * S);   // clear of the note's top, with room
    expect(g.y).toBeCloseTo(c.y, 1);   // the names on a line stay at one height
    expect(f.y).toBeCloseTo(sys2.staves[0].top - 3, 1);   // another line keeps its place
    expect(names(up)).toEqual(['G', 'D7', 'C']);
  });

  it('leaves chord names where they are when nothing comes near', () => {
    const s = createScore('Tune');
    const sys = layout(s, 0).systems[0];
    const t = sys.staves[0].top;
    s.pages[0].strokes = [...chordStrokes({ root: 'C', suffix: '' }, sys.bars[0].x0 + 3, t - 3), ...note(s, sys.bars[0].x0 + 5, yAt(t, 2))];
    const [c] = placedChords(transposeScore(s, iv('M2')).pages[0].strokes);
    expect(c.y).toBe(t - 3);
  });
});
