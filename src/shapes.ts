/**
 * The shapes that the app placed on a page, as groups of strokes: a note head with its
 * dot, a stem, a stem's flags, a beam with its added beams, an arc with its "3", a sign,
 * a rest, a chord name, a ledger line. The eraser removes such a shape whole, because a
 * part of one is no longer found by its exact shape and the tools stop working on it.
 */
import { placedArcs } from './arcs';
import { placedBeams } from './beams';
import { placedChords } from './chords';
import { flagsOf, placedStems } from './flags';
import { isLedgerLine } from './layout';
import type { Stroke } from './model';
import { dotOf, findHead } from './notes';
import { placedSymbols } from './symbols';

const range = (start: number, count: number) => Array.from({ length: count }, (_, k) => start + k);

/** For each stroke that is part of a placed shape, the places of all the strokes of that shape. */
export function shapeGroups(strokes: Stroke[]): Map<number, number[]> {
  const groups = new Map<number, number[]>();
  const add = (group: number[]) => {
    for (const i of group) if (!groups.has(i)) groups.set(i, group);
  };
  strokes.forEach((s, i) => {
    const h = findHead(s);
    if (h) {
      const dot = dotOf(strokes, h);
      add(dot >= 0 ? [i, dot] : [i]);
    } else if (isLedgerLine(s)) {
      add([i]);
    }
  });
  for (const stem of placedStems(strokes)) {
    add([stem.index]);
    const flags = flagsOf(strokes, stem);
    if (flags.length) add(flags);
  }
  for (const beam of placedBeams(strokes)) add([beam.index, ...beam.added]);
  for (const arc of placedArcs(strokes)) add(range(arc.index, arc.count));
  for (const sym of placedSymbols(strokes)) add(range(sym.start, sym.count));
  for (const chord of placedChords(strokes)) add(range(chord.start, chord.count));
  return groups;
}
