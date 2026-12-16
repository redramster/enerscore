/**
 * Transposes a whole score by an interval. This step moves the key signature of every
 * line and every chord name; notes on the staves come next. Each line's key decides the
 * spelling of the chords on it (see spellKeyInterval), so a key never needs more than 6
 * sharps or flats.
 */
import { arcBetween, arcHeads, placedArcs } from './arcs';
import { chordStrokes, placedChords, type Accidental, type Chord, type PlacedChord, type Root } from './chords';
import { layout, ledgerLines, STAVE_SPACE as S, type SystemLayout } from './layout';
import { cleanLine, type LineOptions, type Page, type Score, type Stroke } from './model';
import { findHead } from './notes';
import { readNotes } from './reading';
import { signStrokes, type SignKind } from './signs';
import { groupStrokes, stemGroups, stemsUp } from './stemming';
import { placedSymbols } from './symbols';
import { keyAlter, spellKeyInterval, stepOf, transposeKey, transposePitch, type Interval, type Letter } from './pitch';

const alterOf = (a: Accidental | undefined) => (a === '♭' ? -1 : a === '♯' ? 1 : 0);
const accidentalOf = (alter: number): Accidental => (alter > 0 ? '♯' : alter < 0 ? '♭' : '');

function moveLetter(root: Root, accidental: Accidental | undefined, iv: Interval): { root: Root; accidental: Accidental } {
  const p = transposePitch({ letter: root as Letter, alter: alterOf(accidental), octave: 4 }, iv);
  return { root: p.letter as Root, accidental: accidentalOf(p.alter) };
}

export function transposeChord(c: Chord, iv: Interval): Chord {
  const root = moveLetter(c.root, c.accidental, iv);
  const out: Chord = { ...root, suffix: c.suffix };
  if (c.bass) out.bass = moveLetter(c.bass.root, c.bass.accidental, iv);
  return out;
}

/** The key of a score: the key of its first line. */
export function scoreKey(score: Score): number {
  return layout(score, 0).systems[0]?.key ?? 0;
}

/** The line that a chord name belongs to: the nearest system, measured from the chord's baseline. */
function lineOf(systems: SystemLayout[], y: number): number {
  let best = 0;
  let bestD = Infinity;
  systems.forEach((sys, i) => {
    const d = y < sys.top ? sys.top - y : y > sys.bottom ? y - sys.bottom : 0;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

/** A transposed copy of the score. The score given is not changed. */
/** Where a sign goes left of its head, as MusicXML import places it: a flat by its stem, the others by their center. */
const SIGN_GAP: Record<SignKind, number> = { flat: 3.2, sharp: 2.9, natural: 2.9 };
const SIGN_OF: Record<number, SignKind> = { 1: 'sharp', [-1]: 'flat', 0: 'natural' };

const shiftBy = (s: Stroke, dx: number, dy: number): Stroke => (dx || dy ? { width: s.width, points: s.points.map((v, i) => v + (i % 2 ? dy : dx)) } : s);
const sameStroke = (a: Stroke, b: Stroke) => a.width === b.width && a.points.length === b.points.length && a.points.every((v, i) => Math.abs(v - b.points[i]) < 1e-6);
/** The score file keeps points to 0.01 mm; placed shapes are found by their exact form, so they stay on that grid. */
const grid = (v: number) => Math.round(v * 100) / 100;
/** A chord name goes up when the music under it comes this near, and then this far clear of it. */
const CHORD_NEAR = 0.5 * S;
const CHORD_CLEAR = 1.5 * S;
/** Music this far to either side of a chord name counts as under it. */
const CHORD_SIDE = 0.5;

/** The box that a group of strokes covers, with the pen width. */
function boxOf(strokes: Stroke | Stroke[]): { left: number; right: number; top: number; bottom: number } {
  const box = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
  for (const s of Array.isArray(strokes) ? strokes : [strokes]) {
    const r = s.width / 2;
    for (let i = 0; i + 1 < s.points.length; i += 2) {
      box.left = Math.min(box.left, s.points[i] - r);
      box.right = Math.max(box.right, s.points[i] + r);
      box.top = Math.min(box.top, s.points[i + 1] - r);
      box.bottom = Math.max(box.bottom, s.points[i + 1] + r);
    }
  }
  return box;
}

/** How near an arc's end must be to a head's center to belong to it. */
const ARC_REACH = 0.05;

/**
 * Where an x on a line goes when its key signature gets wider or narrower: the bar lines
 * move, so a point keeps its place inside its bar. Left of the first bar it stays.
 */
function barMap(before: SystemLayout, after: SystemLayout): (x: number) => number {
  if (before.firstBarX === after.firstBarX) return x => x;
  return x => {
    if (x < before.firstBarX) return x;
    const b = Math.max(0, before.bars.findIndex(bar => x < bar.x1)) || (x >= before.x1 ? before.bars.length - 1 : 0);
    const from = before.bars[b];
    const to = after.bars[b] ?? after.bars[after.bars.length - 1];
    return to.x0 + ((x - from.x0) * (to.x1 - to.x0)) / (from.x1 - from.x0);
  };
}

const centerX = (s: Stroke) => {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < s.points.length; i += 2) {
    lo = Math.min(lo, s.points[i]);
    hi = Math.max(hi, s.points[i]);
  }
  return (lo + hi) / 2;
};

/**
 * One page, transposed. Every placed note moves to its new pitch: the head, its dot,
 * stem and flags move, its ledger lines are made for the new place, and each ♯, ♭ or ♮
 * is written again where the new key and the bar need one. Chord names get their new
 * names. When a key signature changes width, everything on its line moves with its bar.
 */
function transposePage(score: Score, p: number, before: SystemLayout[], after: SystemLayout[], ivs: Interval[], keys: number[]): { strokes: Stroke[]; handDrawn: number } {
  const strokes = score.pages[p].strokes;
  const maps = before.map((sys, i) => barMap(sys, after[i]));
  const notes = readNotes(score, p, strokes);
  const moved = notes.map(n => {
    const pitch = transposePitch(n.pitch, ivs[n.line]);
    const step = stepOf(pitch, n.clef);
    return { n, pitch, step, dx: grid(maps[n.line](n.x)) - n.x, dy: -((step - n.step) * S) / 2 };
  });

  // The signs the new notes need: the notes are in bar order, so a sign earlier in the bar is known.
  const signs = new Map<number, SignKind>();
  const inBar = new Map<string, Map<number, number>>();
  for (const m of moved) {
    const group = `${m.n.line}/${m.n.stave}/${m.n.bar}`;
    const state = inBar.get(group) ?? new Map<number, number>();
    inBar.set(group, state);
    const given = state.get(m.step) ?? keyAlter(m.pitch.letter, keys[m.n.line]);
    if (m.pitch.alter !== given) signs.set(m.n.head, SIGN_OF[m.pitch.alter]);
    state.set(m.step, m.pitch.alter);
  }

  // What happens to each stroke: dropped, replaced (at a group's first stroke), or moved.
  const replace = new Map<number, Stroke[]>();
  const shift = new Map<number, { dx: number; dy: number }>();
  const done = new Set<number>();
  const ledgers: Stroke[] = [];
  /** The music drawn again on each line, for keeping chord names clear of it. */
  const redrawn: { line: number; strokes: Stroke[] }[] = [];
  for (const { n, dx, dy } of moved) {
    n.ledgers.forEach(i => done.add(i));
    if (n.sign) for (let i = n.sign.start; i < n.sign.start + n.sign.count; i++) done.add(i);
    for (const i of n.parts) shift.set(i, { dx, dy });
    const x = n.x + dx;
    const y = n.y + dy;
    const add: Stroke[] = [shiftBy(strokes[n.head], dx, dy)];
    const sign = signs.get(n.head);
    if (sign) add.unshift(...signStrokes(sign, grid(x - SIGN_GAP[sign]), y));
    for (const l of ledgerLines(score, p, x, y)) {
      if (ledgers.some(o => sameStroke(o, l))) continue;
      ledgers.push(l);
      add.push(l);
    }
    replace.set(n.head, add);
    redrawn.push({ line: n.line, strokes: add });
  }
  // Stems, flags and beams are drawn again around the moved heads, pointing the way the
  // new notes need. A group whose heads are not all read (a hand-drawn head) stays as it is.
  const byHead = new Map(moved.map(m => [m.n.head, m]));
  const movedHead = (i: number) => {
    const m = byHead.get(i)!;
    return findHead(shiftBy(strokes[i], m.dx, m.dy))!;
  };
  for (const g of stemGroups(strokes)) {
    if (!g.chords.flat().every(h => byHead.has(h))) continue;
    const chords = g.chords.map(c => c.map(movedHead));
    const first = byHead.get(g.chords[0][0])!.n;
    const middle = after[first.line].staves[first.stave].top + 2 * S;
    g.strokes.forEach(i => done.add(i));
    // A stem with no beam keeps its length. A beamed group gets standard stems under a new beam.
    const drawn = groupStrokes(chords, stemsUp(chords.flat().map(h => h.y), middle), g.beams, g.flags, g.beams ? undefined : g.length);
    replace.set(Math.min(...g.strokes), drawn);
    redrawn.push({ line: first.line, strokes: drawn });
  }
  // Arcs are drawn again between their moved heads, on the same side, with their triplet.
  const noteAt = (p: { x: number; y: number }) => moved.find(m => Math.abs(m.n.x - p.x) <= ARC_REACH && Math.abs(m.n.y - p.y) <= ARC_REACH);
  for (const arc of placedArcs(strokes)) {
    const ends = arcHeads(arc);
    const l = noteAt(ends.left);
    const r = noteAt(ends.right);
    if (!l || !r) continue;
    for (let i = arc.index; i < arc.index + arc.count; i++) done.add(i);
    const drawn = arcBetween({ x: l.n.x + l.dx, y: l.n.y + l.dy }, { x: r.n.x + r.dx, y: r.n.y + r.dy }, arc.above, arc.triplet);
    replace.set(arc.index, drawn);
    redrawn.push({ line: l.n.line, strokes: drawn });
  }
  // Chord names get their new names. When the music drawn again under the names of a line
  // rises into them, all the names of that line go up together, clear of it.
  const chordsOf = new Map<number, { c: PlacedChord; name: Chord; x: number }[]>();
  for (const c of placedChords(strokes)) {
    const line = lineOf(before, c.y);
    chordsOf.set(line, [...(chordsOf.get(line) ?? []), { c, name: transposeChord(c, ivs[line]), x: grid(maps[line](c.x)) }]);
    for (let i = c.start + 1; i < c.start + c.count; i++) done.add(i);
  }
  for (const [line, chords] of chordsOf) {
    const under = redrawn.filter(r => r.line === line).flatMap(r => r.strokes);
    let lift = 0;
    for (const { c, name, x } of chords) {
      const box = boxOf(chordStrokes(name, x, c.y));
      const tops = under.map(boxOf).filter(b => b.right > box.left - CHORD_SIDE && b.left < box.right + CHORD_SIDE).map(b => b.top);
      if (!tops.length) continue;
      const top = Math.min(...tops);
      if (box.bottom + CHORD_NEAR > top) lift = Math.max(lift, box.bottom + CHORD_CLEAR - top);
    }
    for (const { c, name, x } of chords) replace.set(c.start, chordStrokes(name, x, grid(c.y - lift)));
  }
  for (const sym of placedSymbols(strokes)) {
    if (done.has(sym.start) || replace.has(sym.start)) continue;
    const dx = grid(maps[lineOf(before, sym.y)](sym.x)) - sym.x;
    for (let i = sym.start; i < sym.start + sym.count; i++) if (!shift.has(i)) shift.set(i, { dx, dy: 0 });
  }

  const out: Stroke[] = [];
  let handDrawn = 0;
  strokes.forEach((s, i) => {
    const r = replace.get(i);
    if (r) return void out.push(...r);
    if (done.has(i)) return;
    const m = shift.get(i);
    if (m) return void out.push(shiftBy(s, m.dx, m.dy));
    // Anything else is hand-drawn: it keeps its place in its bar.
    handDrawn++;
    if (s.points.length < 2) return void out.push(s);
    const line = lineOf(before, s.points[1]);
    const cx = centerX(s);
    out.push(shiftBy(s, maps[line](cx) - cx, 0));
  });
  return { strokes: out, handDrawn };
}

export function transposeScore(score: Score, iv: Interval): Score {
  return transposeReport(score, iv).score;
}

/** "12 hand-drawn strokes", for the dialog and the notice. */
export const handDrawnText = (n: number) => `${n} hand-drawn stroke${n === 1 ? '' : 's'}`;

/** The number of strokes that a transpose leaves where they are, because the app cannot read them. */
export function handDrawnStrokes(score: Score): number {
  return transposeReport(score, { steps: 0, semitones: 0 }).handDrawn;
}

/** The transposed score, and how many hand-drawn strokes stayed where they were. */
export function transposeReport(score: Score, iv: Interval): { score: Score; handDrawn: number } {
  let handDrawn = 0;
  const pages: Page[] = score.pages.map((page, p) => {
    const systems = layout(score, p).systems;
    // Each line: its new key, and the interval that spells its chords. A line with no key
    // is in C. A blank line with no key stays as it is: it is not part of the music yet.
    const spelled = systems.map(sys => spellKeyInterval(sys.key, iv));
    const used = new Set(page.strokes.filter(s => s.points.length >= 2).map(s => lineOf(systems, s.points[1])));
    const lines = systems.map((sys, i): LineOptions | null => {
      const own = page.lines?.[i] ?? null;
      if (!own?.key && !used.has(i)) return cleanLine(own);
      return cleanLine({ ...(own ?? {}), key: transposeKey(sys.key, iv) || undefined });
    });

    const out: Page = { strokes: [] };
    while (lines.length && lines[lines.length - 1] === null) lines.pop();
    if (lines.length) out.lines = lines;
    if (page.texts) out.texts = page.texts;
    const after = layout({ ...score, pages: score.pages.map((pg, k) => (k === p ? out : pg)) }, p).systems;
    const done = transposePage(score, p, systems, after, spelled, after.map(sys => sys.key));
    out.strokes = done.strokes;
    handDrawn += done.handDrawn;
    return out;
  });
  return { score: { ...score, pages }, handDrawn };
}
