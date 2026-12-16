/**
 * Stems, flags and beams for groups of note heads, drawn and found again. A group is one
 * chord (a single note is a chord of one head) with its flags, or several chords joined
 * by beams. The MusicXML import draws groups, and transposing finds them on a page and
 * draws them again around the moved heads. Sizes are page units (mm).
 */
import { flagsOf, flagStroke } from './flags';
import { STAVE_SPACE as S } from './layout';
import type { Stroke } from './model';
import { findHead, type Head } from './notes';
import { joint, STEM_LENGTH, STEM_WIDTH } from './stems';

/** The same sizes as a beam drawn between two stems (beams.ts). */
const BEAM_WIDTH = 0.5 * S;
const BEAM_STEP = 0.75 * S;
const MAX_BEAMS = 3;
/** The shortest stem that a beam may leave. */
const MIN_STEM = 2.5 * S;
/** The round ends of a beam reach the outer edges of the stems. */
const INSET = BEAM_WIDTH / 2 - STEM_WIDTH / 2;
/** The score file keeps points to 0.01 mm. */
const SAME = 0.03;
const MIN_STEM_FOUND = 1.5 * S;

/** Stems go up when the heads are, on average, below the middle line (y grows downward). */
export function stemsUp(ys: number[], middle: number): boolean {
  return ys.reduce((a, b) => a + b, 0) / ys.length > middle;
}

/** A chord's stem: it joins the lowest head (up) or the highest (down) and reaches length past the far one. */
function chordStem(heads: Head[], up: boolean, length = STEM_LENGTH): { x: number; join: number; tip: number } {
  const base = heads.reduce((a, b) => ((up ? b.y > a.y : b.y < a.y) ? b : a));
  const far = heads.reduce((a, b) => ((up ? b.y < a.y : b.y > a.y) ? b : a));
  const j = joint(base, up);
  const farJoin = joint(far, up).y;
  return { x: j.x, join: j.y, tip: up ? farJoin - length : farJoin + length };
}

/**
 * The strokes of a group: one stem per chord, then the flags of a lone chord, or the
 * beams that join several chords. The beam runs straight from the first tip to the last,
 * moved away from the heads when a stem would be too short. A lone note's stem and two
 * notes joined by a beam come out the same as when they are drawn by hand, so a tap
 * still changes their flags and beams. length: how far a stem reaches past its far head.
 */
export function groupStrokes(chords: Head[][], up: boolean, beams: number, flags: number, length = STEM_LENGTH): Stroke[] {
  const stems = chords.map(c => chordStem(c, up, length));
  const out: Stroke[] = [];
  if (stems.length === 1) {
    const st = stems[0];
    out.push({ width: STEM_WIDTH, points: [st.x, st.join, st.x, st.tip] });
    for (let k = 0; k < Math.min(flags, 2); k++) out.push(flagStroke(up, st.x, st.tip, k));
    return out;
  }
  const first = stems[0];
  const last = stems[stems.length - 1];
  const lineAt = (x: number, shift: number) => first.tip + ((last.tip - first.tip) * (x - first.x)) / (last.x - first.x || 1) + shift;
  let shift = 0;
  for (const st of stems) {
    const need = up ? st.join - MIN_STEM - lineAt(st.x, 0) : st.join + MIN_STEM - lineAt(st.x, 0);
    shift = up ? Math.min(shift, need) : Math.max(shift, need);
  }
  for (const st of stems) out.push({ width: STEM_WIDTH, points: [st.x, st.join, st.x, lineAt(st.x, shift)] });
  const toHeads = up ? 1 : -1;
  for (let k = 0; k < Math.min(Math.max(beams, 1), MAX_BEAMS); k++) {
    const off = toHeads * (BEAM_WIDTH / 2 + k * BEAM_STEP);
    out.push({ width: BEAM_WIDTH, points: [first.x + INSET, lineAt(first.x, shift) + off, last.x - INSET, lineAt(last.x, shift) + off] });
  }
  return out;
}

interface FoundStem {
  index: number;
  x: number;
  join: number;
  tip: number;
  up: boolean;
  /** The places of the heads on it, from the joined head to the far one. */
  heads: number[];
}

export interface StemGroup {
  /** The places of the group's stems, flags and beams in the page's stroke list. */
  strokes: number[];
  /** How far the first stem reaches past its far head. */
  length: number;
  /** Left to right, the places of the heads on each stem. */
  chords: number[][];
  up: boolean;
  beams: number;
  flags: number;
}

/** The stems on a page that join a placed head, with every placed head along them. */
function foundStems(strokes: Stroke[]): FoundStem[] {
  const heads: { i: number; h: Head }[] = [];
  strokes.forEach((s, i) => {
    const h = findHead(s);
    if (h) heads.push({ i, h });
  });
  const out: FoundStem[] = [];
  strokes.forEach((s, index) => {
    if (s.width !== STEM_WIDTH || s.points.length !== 4) return;
    const [x, join, x2, tip] = s.points;
    if (Math.abs(x - x2) > SAME || Math.abs(tip - join) < MIN_STEM_FOUND) return;
    const up = tip < join;
    const on = heads.filter(({ h }) => {
      const j = joint(h, up);
      return Math.abs(j.x - x) <= SAME && j.y >= Math.min(join, tip) - SAME && j.y <= Math.max(join, tip) + SAME;
    });
    if (!on.some(({ h }) => Math.abs(joint(h, up).y - join) <= SAME)) return;
    on.sort((a, b) => Math.abs(a.h.y - join) - Math.abs(b.h.y - join));
    out.push({ index, x, join, tip, up, heads: on.map(o => o.i) });
  });
  return out;
}

/** The groups on a page: each beamed run of stems, and each stem with no beam alone with its flags. */
export function stemGroups(strokes: Stroke[]): StemGroup[] {
  const stems = foundStems(strokes);
  const reach = (st: FoundStem) => {
    const far = findHead(strokes[st.heads[st.heads.length - 1]])!;
    return Math.abs(st.tip - joint(far, st.up).y);
  };
  const grouped = new Set<number>();
  const groups: StemGroup[] = [];
  const tipNear = (st: FoundStem, x: number, y: number, k: number) =>
    Math.abs(y - (st.tip + (st.up ? 1 : -1) * (BEAM_WIDTH / 2 + k * BEAM_STEP))) <= SAME && Math.abs(x - st.x) <= INSET + SAME;

  strokes.forEach((s, index) => {
    if (s.width !== BEAM_WIDTH || s.points.length !== 4) return;
    const [ax, ay, bx, by] = s.points;
    const left = stems.find(st => Math.abs(st.x + INSET - ax) <= SAME && tipNear(st, ax, ay, 0));
    const right = left && stems.find(st => st !== left && st.up === left.up && Math.abs(st.x - INSET - bx) <= SAME && tipNear(st, bx, by, 0));
    if (!left || !right || grouped.has(left.index)) return;
    // The stems between, whose tips lie on the line from the first tip to the last.
    const run = stems
      .filter(st => st.up === left.up && st.x >= left.x - SAME && st.x <= right.x + SAME)
      .filter(st => Math.abs(st.tip - (left.tip + ((right.tip - left.tip) * (st.x - left.x)) / (right.x - left.x || 1))) <= 2 * SAME)
      .sort((a, b) => a.x - b.x);
    const beams = [index];
    for (let k = 1; k < MAX_BEAMS; k++) {
      const want = strokes.findIndex(
        t => t.width === BEAM_WIDTH && t.points.length === 4 && tipNear(left, t.points[0], t.points[1], k) && tipNear(right, t.points[2], t.points[3], k),
      );
      if (want < 0) break;
      beams.push(want);
    }
    run.forEach(st => grouped.add(st.index));
    groups.push({ strokes: [...run.map(st => st.index), ...beams], length: reach(left), chords: run.map(st => st.heads), up: left.up, beams: beams.length, flags: 0 });
  });

  for (const st of stems) {
    if (grouped.has(st.index)) continue;
    const flags = flagsOf(strokes, { index: st.index, x: st.x, joinY: st.join, tipY: st.tip, up: st.up });
    groups.push({ strokes: [st.index, ...flags], length: reach(st), chords: [st.heads], up: st.up, beams: 0, flags: flags.length });
  }
  return groups;
}
