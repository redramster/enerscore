/**
 * Moving a placed note: the head, with its dot, its stem and the stem's flags. While
 * the note moves it follows the pen. When it is dropped it snaps to a line or space,
 * and its ledger lines are made again for the new place. A beam on its stem is drawn
 * again from the moved stem tip to the tip of the stem at its other end.
 *
 * The ♯, ♭ or ♮ just left of the head moves with it. While the note stays on its own
 * stave it moves by semitones, a little slower than the pen, and its sign shows the
 * pitch it has reached: up gives sharps, down gives flats, and a note of the key has no
 * sign (see spellChromatic). Dragged to another stave, it snaps to a line or space and
 * keeps its sign. A sign drawn or changed just left of a note is seated in the same
 * place (seatSign).
 *
 * Moving the tip of a placed stem makes the stem longer or shorter. Its flags and beams
 * follow the tip.
 */
import { beamStrokes, placedBeams, stemsBetween, stemToLine, tipLineAt } from './beams';
import { flagsOf, flagStroke, placedStems, type Stem } from './flags';
import { layout, ledgerLines, nearestStave, snapToStave, STAVE_SPACE as S, type StaveLayout } from './layout';
import type { Score, Stroke } from './model';
import { findHead, findNoteAt } from './notes';
import { keyAlter, pitchAtStep, semitoneOf, spellChromatic, stepOf, type Pitch } from './pitch';
import { signStrokes, type SignKind } from './signs';
import { placedSigns, type PlacedSymbol } from './symbols';
import { joint, stemTip } from './stems';

const SAME = 0.03;

export interface NoteParts {
  /** The head's center. */
  x: number;
  y: number;
  /** The places in the stroke list of the head, its dot, its stem and the stem's flags. */
  moving: number[];
  /** The places of its ledger lines. They are made again when the note is dropped. */
  ledgers: number[];
  head: number;
  /** The note's stem, or null. */
  stem: Stem | null;
  /** The beams on its stem. */
  beams: BeamOn[];
  /** The two end stems of the beam that holds its stem from between them, or null. */
  under: { left: Stem; right: Stem } | null;
  /** The ♯, ♭ or ♮ just left of the head, or null. */
  sign: PlacedSymbol | null;
}

/** Beams on a stem: their places in the stroke list, from the one at the tips, the stem at the other end, and the stems between whose tips are on the beam. */
export interface BeamOn {
  places: number[];
  other: Stem;
  between: Stem[];
}

function same(a: Stroke, b: Stroke): boolean {
  return a.width === b.width && a.points.length === b.points.length && a.points.every((v, i) => Math.abs(v - b.points[i]) <= SAME);
}

/** The parts of the placed note under (x, y), or null. */
export function noteParts(strokes: Stroke[], score: Score, pageIndex: number, x: number, y: number): NoteParts | null {
  const note = findNoteAt(strokes, x, y);
  if (!note) return null;
  const head = findHead(strokes[note.head])!;
  const moving = [note.head];
  if (note.dot !== null) moving.push(note.dot);
  let stem: Stem | null = null;
  for (const s of placedStems(strokes)) {
    const j = joint(head, s.up);
    if (Math.abs(s.x - j.x) <= SAME && Math.abs(s.joinY - j.y) <= SAME) {
      stem = s;
      moving.push(s.index, ...flagsOf(strokes, s));
      break;
    }
  }
  const beams = stem ? beamsOn(strokes, stem) : [];
  const stems = placedStems(strokes);
  const holding = stem && placedBeams(strokes).find(b => stemsBetween(stems, b.left, b.right, SAME).some(st => st.index === stem!.index));
  const under = holding ? { left: holding.left, right: holding.right } : null;
  const ledgers = ledgerLines(score, pageIndex, note.x, note.y)
    .map(want => strokes.findIndex(s => same(s, want)))
    .filter(i => i >= 0);
  return { x: note.x, y: note.y, moving, ledgers, head: note.head, stem, beams, under, sign: signOf(strokes, note.x, note.y) };
}

/** How far left of the head a sign's anchor may be, and still belong to it. */
const SIGN_NEAR = 0.6 * S;
const SIGN_FAR = 2.2 * S;
/** Where a sign goes left of the head, as for an imported note: a flat by its stem, a sharp and a natural by their center. */
const SIGN_OFFSET: Record<SignKind, number> = { flat: 3.2, sharp: 2.9, natural: 2.9 };

/** The sign on the pitch of the head at (x, y), just left of it, or null. The nearest one wins. The sign at place skip does not count. */
function signOf(strokes: Stroke[], x: number, y: number, skip = -1): PlacedSymbol | null {
  let best: PlacedSymbol | null = null;
  for (const s of placedSigns(strokes)) {
    if (s.start === skip) continue;
    const gap = x - s.x;
    if (Math.abs(s.y - y) > SAME || gap < SIGN_NEAR || gap > SIGN_FAR) continue;
    if (!best || s.x > best.x) best = s;
  }
  return best;
}

/** How far right of a drawn sign its note may be. A hand-drawn sign is often wider and farther from the head than a placed one. */
const DRAWN_REACH = 4 * S;
/** A drawn sign snaps to its pitch, but its pitch may be one line or space from the note. */
const DRAWN_STEP = S / 2 + SAME;

/** The note that a sign at (x, y) goes before: the nearest head on its right, on its pitch or one line or space from it. */
function noteOfSign(strokes: Stroke[], x: number, y: number): { x: number; y: number } | null {
  let best: { x: number; y: number; score: number } | null = null;
  for (const st of strokes) {
    const h = findHead(st);
    if (!h) continue;
    const gap = h.x - x;
    const dy = Math.abs(h.y - y);
    if (gap < SIGN_NEAR || gap > DRAWN_REACH || dy > DRAWN_STEP) continue;
    // The pitch counts first, so in a chord the sign goes to the note on its own line or space.
    const score = dy * 100 + gap;
    if (!best || score < best.score) best = { x: h.x, y: h.y, score };
  }
  return best;
}

/**
 * The strokes with a sign seated before its note, as a dragged note has it: on the
 * note's pitch, at the same distance left of the head. Another sign of that note goes,
 * so a note has one sign. A sign with no note on its right stays where it is.
 */
export function seatSign(strokes: Stroke[], sign: PlacedSymbol): Stroke[] {
  const note = noteOfSign(strokes, sign.x, sign.y);
  if (!note) return strokes;
  const kind = sign.kind as SignKind;
  const old = signOf(strokes, note.x, note.y, sign.start);
  const seated = signStrokes(kind, note.x - SIGN_OFFSET[kind], note.y);
  const out: Stroke[] = [];
  strokes.forEach((s, i) => {
    if (old && i >= old.start && i < old.start + old.count) return;
    if (i === sign.start) out.push(...seated);
    if (i < sign.start || i >= sign.start + sign.count) out.push(s);
  });
  return out;
}

const ALTER: Record<SignKind, number> = { sharp: 1, flat: -1, natural: 0 };
const kindOf = (s: PlacedSymbol | null) => (s ? (s.kind as SignKind) : null);

/** The pen moves this many stave spaces per semitone, so each semitone is easy to hit. */
const SEMITONE_GEAR = 0.6;
/** A note goes as far as four ledger lines from its stave, as when it is placed. */
const LOWEST_STEP = -8;
const HIGHEST_STEP = 16;

/** Where a dragged note lands: its height, and its sign (null for none). keep: the note keeps the sign it had. */
interface Landing {
  y: number;
  sign: SignKind | null;
  keep: boolean;
}

/** The stave of a note and the key of its line. */
function staveOf(score: Score, pageIndex: number, y: number): { stave: StaveLayout; fifths: number } | null {
  const stave = nearestStave(score, pageIndex, y);
  if (!stave) return null;
  const system = layout(score, pageIndex).systems.find(sys => sys.staves.some(st => st.top === stave.top));
  return { stave, fifths: system?.key ?? 0 };
}

/**
 * Where the note lands after the pen moved by dy. On its own stave it moves by
 * semitones, so its sign changes; on another stave it snaps to a line or space.
 */
export function landing(score: Score, pageIndex: number, parts: NoteParts, dy: number): Landing {
  const home = staveOf(score, pageIndex, parts.y);
  const there = nearestStave(score, pageIndex, parts.y + dy);
  // The pen goes farther than the note, so past the ledger lines it still moves the note on its own stave.
  if (!home || (there && there.top !== home.stave.top)) {
    return { y: snapToStave(score, pageIndex, parts.y + dy), sign: kindOf(parts.sign), keep: true };
  }
  const { stave, fifths } = home;
  const space = stave.space ?? S;
  const half = space / 2;
  const bottom = stave.top + 4 * space;
  const step = Math.round((bottom - parts.y) / half);
  const start = pitchAtStep(step, stave.clef, 0);
  const kind = kindOf(parts.sign);
  start.alter = kind ? ALTER[kind] : keyAlter(start.letter, fifths);
  let semitones = Math.round(-dy / (SEMITONE_GEAR * space));
  if (semitones === 0) return { y: parts.y, sign: kindOf(parts.sign), keep: true };
  let pitch: Pitch;
  for (;;) {
    pitch = spellChromatic(semitoneOf(start) + semitones, fifths, semitones > 0);
    const at = stepOf(pitch, stave.clef);
    if (at >= LOWEST_STEP && at <= HIGHEST_STEP) break;
    semitones -= Math.sign(semitones);
  }
  const y = snapToStave(score, pageIndex, bottom - stepOf(pitch, stave.clef) * half);
  const alter = pitch.alter - keyAlter(pitch.letter, fifths) === 0 ? null : pitch.alter;
  const sign: SignKind | null = alter === null ? null : alter > 0 ? 'sharp' : alter < 0 ? 'flat' : 'natural';
  return { y, sign, keep: false };
}

function beamsOn(strokes: Stroke[], stem: Stem): BeamOn[] {
  const stems = placedStems(strokes);
  return placedBeams(strokes)
    .filter(b => b.left.index === stem.index || b.right.index === stem.index)
    .map(b => ({ places: [b.index, ...b.added], other: b.left.index === stem.index ? b.right : b.left, between: stemsBetween(stems, b.left, b.right, SAME) }));
}

/** The beams on a stem whose tip is now at moved, by their places in the stroke list. The stems between follow the beam. */
function beamsFollow(strokes: Stroke[], moved: Stem, beams: BeamOn[]): Map<number, Stroke> {
  const out = new Map<number, Stroke>();
  for (const b of beams) {
    beamStrokes(moved, b.other, b.places.length).forEach((beam, k) => out.set(b.places[k], beam));
    for (const st of b.between) {
      const joined = stemToLine(strokes[st.index], st, moved, b.other);
      if (joined) out.set(st.index, joined);
    }
  }
  return out;
}

/** The beams on the note's stem after the stem moved by (dx, dy), and the stems between, by their places in the stroke list. */
function movedBeams(strokes: Stroke[], parts: NoteParts, dx: number, dy: number): Map<number, Stroke> {
  if (!parts.stem) return new Map();
  if (parts.under) {
    // A note under a beam keeps its stem on the beam: the stem gets longer or shorter.
    const { left, right } = parts.under;
    const x = parts.stem.x + dx;
    const joinY = parts.stem.joinY + dy;
    const tipY = Math.round(tipLineAt(left, right, x) * 100) / 100;
    const length = parts.stem.up ? joinY - tipY : tipY - joinY;
    if (x <= left.x || x >= right.x || length <= 0) return new Map();
    return new Map([[parts.stem.index, { width: strokes[parts.stem.index].width, points: [x, joinY, x, tipY] }]]);
  }
  const stem = { ...parts.stem, x: parts.stem.x + dx, joinY: parts.stem.joinY + dy, tipY: parts.stem.tipY + dy };
  return beamsFollow(strokes, stem, parts.beams);
}

const shift = (s: Stroke, dx: number, dy: number): Stroke => ({ width: s.width, points: s.points.map((v, i) => v + (i % 2 ? dy : dx)) });

/** The strokes with the ones at the given places moved by (dx, dy). */
export function shiftStrokes(strokes: Stroke[], places: Iterable<number>, dx: number, dy: number): Stroke[] {
  const moved = new Set(places);
  return strokes.map((s, i) => (moved.has(i) ? shift(s, dx, dy) : s));
}

/** The strokes while the note moves by (dx, dy): its parts and ledger lines follow as they are. */
export function moveNote(strokes: Stroke[], parts: NoteParts, dx: number, dy: number): Stroke[] {
  const moved = new Set([...parts.moving, ...parts.ledgers]);
  const beams = movedBeams(strokes, parts, dx, dy);
  return strokes.map((s, i) => beams.get(i) ?? (moved.has(i) ? shift(s, dx, dy) : s));
}

/**
 * The strokes after the note is dropped (dx, dy) from where it was, and while it is
 * dragged, so the pitch and its sign show before the pen lifts. It lands as landing()
 * says, and gets the ledger lines of its new place.
 */
export function dropNote(strokes: Stroke[], parts: NoteParts, dx: number, dy: number, score: Score, pageIndex: number): Stroke[] {
  const land = landing(score, pageIndex, parts, dy);
  const sy = land.y - parts.y;
  const moving = new Set(parts.moving);
  const ledgers = new Set(parts.ledgers);
  const old = parts.sign;
  const inSign = (i: number) => old !== null && i >= old.start && i < old.start + old.count;
  const beams = movedBeams(strokes, parts, dx, sy);
  const x = parts.x + dx;
  const sign = land.keep
    ? old ? strokes.slice(old.start, old.start + old.count).map(s => shift(s, dx, sy)) : []
    : land.sign ? signStrokes(land.sign, x - SIGN_OFFSET[land.sign], land.y) : [];
  const out: Stroke[] = [];
  strokes.forEach((s, i) => {
    if (ledgers.has(i) || inSign(i)) return;
    out.push(beams.get(i) ?? (moving.has(i) ? shift(s, dx, sy) : s));
    if (i === parts.head) out.push(...ledgerLines(score, pageIndex, x, land.y), ...sign);
  });
  return out;
}

/** A placed stem held at its tip: the stem, the places of its flags, and the beams on it. */
export interface TipParts {
  stem: Stem;
  flags: number[];
  beams: BeamOn[];
}

/** How near the tip of a stem the pen must be, across the stem and along it. */
const TIP_ACROSS = 0.6 * S;
const TIP_ALONG = 0.75 * S;

/** The placed stem whose tip is under (x, y), or null. */
export function stemTipAt(strokes: Stroke[], x: number, y: number): TipParts | null {
  let best: Stem | null = null;
  let bestGap = Infinity;
  for (const s of placedStems(strokes)) {
    const across = Math.abs(x - s.x);
    const along = Math.abs(y - s.tipY);
    if (across > TIP_ACROSS || along > TIP_ALONG || Math.hypot(across, along) >= bestGap) continue;
    best = s;
    bestGap = Math.hypot(across, along);
  }
  return best && { stem: best, flags: flagsOf(strokes, best), beams: beamsOn(strokes, best) };
}

/** The strokes with the stem's tip moved up or down by dy. The stem keeps between the shortest and the longest length. */
export function moveStemTip(strokes: Stroke[], parts: TipParts, dy: number): Stroke[] {
  const { stem } = parts;
  const tipY = stemTip(stem.joinY, stem.tipY + dy, stem.up);
  const out = strokes.slice();
  const [x, joinY, x2] = strokes[stem.index].points;
  out[stem.index] = { width: strokes[stem.index].width, points: [x, joinY, x2, tipY] };
  parts.flags.forEach((place, k) => (out[place] = flagStroke(stem.up, stem.x, tipY, k)));
  for (const [place, stroke] of beamsFollow(strokes, { ...stem, tipY }, parts.beams)) out[place] = stroke;
  return out;
}
