/**
 * Reads the notes on a page into pitches, for transposing. Only heads that the app placed
 * (by a tap or an import) are read; a hand-drawn head has no known shape or pitch. The
 * pitch comes from the head's stave step and clef, then from a placed ♯, ♭ or ♮ just left
 * of it, an earlier sign on the same step in the same bar, or the line's key signature.
 */
import { layout, nearestStave, STAVE_HEIGHT, STAVE_SPACE as S, type ClefType } from './layout';
import type { Score, Stroke } from './model';
import { noteParts } from './notemove';
import { findHead } from './notes';
import { keyAlter, pitchAtStep, type Pitch } from './pitch';
import { placedSigns, type PlacedSymbol } from './symbols';

export interface ReadNote {
  /** The places in the stroke list of the head, its dot, and its stem and flags. */
  head: number;
  parts: number[];
  ledgers: number[];
  x: number;
  y: number;
  line: number;
  stave: number;
  clef: ClefType;
  /** The bar the head is in, or -1 when it is outside every bar. */
  bar: number;
  step: number;
  pitch: Pitch;
  sign: PlacedSymbol | null;
}

const ALTER = { sharp: 1, flat: -1, natural: 0 } as const;
/** A sign belongs to a head right of it, no further than this, ... */
const SIGN_REACH = 6;
/** ... and at its height, within a little more than half a step (hand-drawn signs are placed where they were drawn). */
const SIGN_DY = 0.6 * S;

export function readNotes(score: Score, pageIndex: number, strokes: Stroke[] = score.pages[pageIndex].strokes): ReadNote[] {
  const systems = layout(score, pageIndex).systems;
  const notes: Omit<ReadNote, 'pitch' | 'sign'>[] = [];
  strokes.forEach((s, i) => {
    const h = findHead(s);
    if (!h) return;
    const stave = nearestStave(score, pageIndex, h.y);
    if (!stave) return;
    const line = systems.findIndex(sys => sys.staves.some(st => st.top === stave.top));
    const staveIndex = systems[line].staves.findIndex(st => st.top === stave.top);
    const parts = noteParts(strokes, score, pageIndex, h.x, h.y);
    if (!parts || parts.head !== i) return;
    notes.push({
      head: i,
      parts: parts.moving,
      ledgers: parts.ledgers,
      x: h.x,
      y: h.y,
      line,
      stave: staveIndex,
      clef: stave.clef,
      bar: systems[line].bars.findIndex(b => h.x >= b.x0 && h.x < b.x1),
      step: Math.round((stave.top + STAVE_HEIGHT - h.y) / (S / 2)),
    });
  });

  // Each sign goes to the head right of it at its height; the nearest in height, then the nearest to the right.
  const signOf = new Map<number, { sign: PlacedSymbol; dx: number }>();
  for (const sign of placedSigns(strokes)) {
    let best: { n: number; dy: number; dx: number } | null = null;
    notes.forEach((n, k) => {
      const dx = n.x - sign.x;
      const dy = Math.abs(n.y - sign.y);
      if (dx <= 0 || dx > SIGN_REACH || dy > SIGN_DY) return;
      if (!best || dy < best.dy - 0.01 || (Math.abs(dy - best.dy) <= 0.01 && dx < best.dx)) best = { n: k, dy, dx };
    });
    if (!best) continue;
    const { n, dx } = best as { n: number; dx: number };
    const had = signOf.get(n);
    if (!had || dx < had.dx) signOf.set(n, { sign, dx });
  }

  const order = notes.map((_, k) => k).sort((a, b) => notes[a].line - notes[b].line || notes[a].stave - notes[b].stave || notes[a].x - notes[b].x);
  // The signs of a bar last to its end, for the same step on the same stave.
  const inBar = new Map<string, Map<number, number>>();
  return order.map(k => {
    const n = notes[k];
    const sign = signOf.get(k)?.sign ?? null;
    const group = `${n.line}/${n.stave}/${n.bar}`;
    const state = inBar.get(group) ?? new Map<number, number>();
    inBar.set(group, state);
    const natural = pitchAtStep(n.step, n.clef, 0);
    let alter: number;
    if (sign) {
      alter = ALTER[sign.kind as keyof typeof ALTER];
      state.set(n.step, alter);
    } else alter = state.get(n.step) ?? keyAlter(natural.letter, systems[n.line].key);
    return { ...n, pitch: { ...natural, alter }, sign };
  });
}
