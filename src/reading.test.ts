import { describe, expect, it } from 'vitest';
import { layout } from './layout';
import { createScore } from './model';
import { noteStrokes } from './notes';
import { readNotes } from './reading';
import { note, yAt } from './testNotes';

const name = (p: { letter: string; alter: number; octave: number }) => `${p.letter}${p.alter > 0 ? '♯' : p.alter < 0 ? '♭' : ''}${p.octave}`;

describe('reading notes', () => {
  it('reads the pitch from the stave position and the clef', () => {
    const s = createScore('Piano', 'piano');
    const [treble, bass] = layout(s, 0).systems[0].staves;
    const bar = layout(s, 0).systems[0].bars[0];
    s.pages[0].strokes = [
      ...note(s, bar.x0 + 4, yAt(treble.top, 0)),    // bottom line: E4
      ...note(s, bar.x0 + 8, yAt(treble.top, -2)),   // one ledger line below: C4
      ...note(s, bar.x0 + 12, yAt(treble.top, 10)),  // one ledger line above: A5
      ...note(s, bar.x0 + 16, yAt(bass.top, 0)),     // bass bottom line: G2
      ...note(s, bar.x0 + 20, yAt(bass.top, 10)),    // bass, one ledger line above: C4
    ];
    expect(readNotes(s, 0).map(n => name(n.pitch))).toEqual(['E4', 'C4', 'A5', 'G2', 'C4']);
  });

  it('applies the key signature, and a sign for the rest of its bar only', () => {
    const s = createScore('Song');
    s.pages[0].lines = [{ key: 1 }];   // G major: F is sharp
    const sys = layout(s, 0).systems[0];
    const F5 = yAt(sys.staves[0].top, 8);
    const [b1, b2] = sys.bars;
    s.pages[0].strokes = [
      ...note(s, b1.x0 + 4, F5),             // F♯ from the key
      ...note(s, b1.x0 + 10, F5, 'natural'), // F natural
      ...note(s, b1.x0 + 16, F5),            // still natural in this bar
      ...note(s, b2.x0 + 4, F5),             // the next bar: the key again
    ];
    expect(readNotes(s, 0).map(n => name(n.pitch))).toEqual(['F♯5', 'F5', 'F5', 'F♯5']);
    expect(readNotes(s, 0).map(n => n.sign?.kind ?? null)).toEqual([null, 'natural', null, null]);
  });

  it('ties a sign to the head right of it at its height, not to a chord note next to it', () => {
    const s = createScore('Song');
    const sys = layout(s, 0).systems[0];
    const x = sys.bars[0].x0 + 8;
    s.pages[0].strokes = [...note(s, x, yAt(sys.staves[0].top, 2)), ...note(s, x, yAt(sys.staves[0].top, 3), 'sharp')];   // G4 and A♯4
    expect(readNotes(s, 0).map(n => name(n.pitch))).toEqual(['G4', 'A♯4']);
  });

  it('leaves out hand-drawn marks and notes far from every stave', () => {
    const s = createScore('Song');
    const sys = layout(s, 0).systems[0];
    s.pages[0].strokes = [
      { width: 0.6, points: [40, sys.top + 2, 42, sys.top + 4] },
      ...noteStrokes('filled', 60, sys.top - 30),
      ...note(s, sys.bars[0].x0 + 4, yAt(sys.staves[0].top, 2)),
    ];
    expect(readNotes(s, 0).map(n => name(n.pitch))).toEqual(['G4']);
  });
});
