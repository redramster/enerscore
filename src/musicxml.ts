/**
 * Reads a MusicXML file into a score. The first part of the file is read. Its measures
 * fill lines of four bars, line after line and page after page. Notes, rests, stems,
 * beams, flags, dots and accidentals become the same strokes that the pen tools make,
 * so a tap changes an imported note as it changes a drawn one. Key signatures, time
 * signatures, repeats and endings become line options. Ties, slurs, lyrics,
 * dynamics and text are not read.
 */
import { strFromU8, unzipSync } from 'fflate';
import { flagStroke } from './flags';
import { layout, ledgerLines, STAVE_SPACE as S, type SystemLayout } from './layout';
import { createScore, MAX_VOLTA, TIME_SIGNATURES, type BarOptions, type LineOptions, type Score, type Stroke } from './model';
import { findHead, noteStrokes, type NoteKind } from './notes';
import { restStrokes, type RestKind } from './rests';
import { signStrokes, type SignKind } from './signs';
import { joint, STEM_LENGTH, STEM_WIDTH } from './stems';

const BARS_PER_LINE = 4;
const BEAM_WIDTH = 0.5 * S;
const BEAM_STEP = 0.75 * S;
/** The shortest stem that a beam may leave. */
const MIN_STEM = 2.5 * S;

/** The text of a MusicXML file inside a compressed .mxl file. */
export function unzipMxl(bytes: Uint8Array): string {
  const files = unzipSync(bytes);
  const container = files['META-INF/container.xml'];
  let path = container ? /full-path="([^"]+)"/.exec(strFromU8(container))?.[1] : undefined;
  if (!path || !files[path]) path = Object.keys(files).find(n => /\.(xml|musicxml)$/i.test(n) && !n.startsWith('META-INF'));
  if (!path) throw new Error('This .mxl file has no music in it.');
  return strFromU8(files[path]);
}

interface XNote {
  onset: number;
  staff: number;
  voice: string;
  chord: boolean;
  rest: boolean;
  measureRest: boolean;
  step: string;
  octave: number;
  type: string;
  dots: number;
  accidental: SignKind | null;
  beam: string | null;
}

interface XMeasure {
  length: number;
  notes: XNote[];
  time: string | null;
  key: number;
  repeatStart: boolean;
  repeatEnd: boolean;
  /** The ending (volta) that this measure is part of. */
  volta: number | null;
}

const child = (el: Element | null | undefined, name: string) => el?.getElementsByTagName(name)[0] ?? null;
const text = (el: Element | null | undefined, name: string) => child(el, name)?.textContent?.trim() ?? '';
const num = (el: Element | null | undefined, name: string, fallback: number) => {
  const v = Number(text(el, name));
  return text(el, name) !== '' && Number.isFinite(v) ? v : fallback;
};

const ACCIDENTALS: Record<string, SignKind> = { sharp: 'sharp', flat: 'flat', natural: 'natural' };

function parse(xml: string): { title: string; measures: XMeasure[]; staves: number; bassOnly: boolean } {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const root = doc.documentElement;
  if (doc.getElementsByTagName('parsererror').length || root.nodeName !== 'score-partwise') {
    throw new Error('This is not a MusicXML file (score-partwise).');
  }
  const title = text(root, 'work-title') || text(root, 'movement-title');
  const part = child(root, 'part');
  if (!part) throw new Error('This MusicXML file has no part.');

  let divisions = 1;
  let time: string | null = null;
  let timeLength = 0;
  let key = 0;
  let staves = 1;
  let firstClef = 'G';
  let volta: number | null = null;
  const measures: XMeasure[] = [];

  for (const m of Array.from(part.children).filter(e => e.nodeName === 'measure')) {
    let pos = 0;
    let end = 0;
    let lastOnset = 0;
    let timeHere: string | null = null;
    const notes: XNote[] = [];
    let repeatStart = false;
    let repeatEnd = false;
    let stopVolta = false;
    for (const el of Array.from(m.children)) {
      if (el.nodeName === 'attributes') {
        divisions = num(el, 'divisions', divisions);
        const k = child(el, 'key');
        if (k) key = Math.max(-7, Math.min(7, Math.round(num(k, 'fifths', 0))));
        const t = child(el, 'time');
        if (t) {
          const symbol = t.getAttribute('symbol');
          const beats = num(t, 'beats', 4);
          const beatType = num(t, 'beat-type', 4);
          const name = symbol === 'common' ? '4/4' : symbol === 'cut' ? '2/2' : `${beats}/${beatType}`;
          time = (TIME_SIGNATURES as readonly string[]).includes(name) ? name : null;
          timeHere = time;
          timeLength = (beats * 4 * divisions) / beatType;
        }
        staves = num(el, 'staves', staves);
        const clef = child(el, 'clef');
        if (clef && measures.length === 0) firstClef = text(clef, 'sign') || firstClef;
      } else if (el.nodeName === 'note') {
        if (child(el, 'grace') || child(el, 'cue')) continue;
        const chord = !!child(el, 'chord');
        const duration = num(el, 'duration', 0);
        const onset = chord ? lastOnset : pos;
        if (!chord) {
          lastOnset = pos;
          pos += duration;
          end = Math.max(end, pos);
        }
        const rest = child(el, 'rest');
        const pitch = child(el, 'pitch');
        const beam = Array.from(el.getElementsByTagName('beam')).find(b => (b.getAttribute('number') ?? '1') === '1');
        notes.push({
          onset,
          staff: num(el, 'staff', 1) - 1,
          voice: text(el, 'voice') || '1',
          chord,
          rest: !!rest,
          measureRest: !!rest && (rest.getAttribute('measure') === 'yes' || !text(el, 'type')),
          step: text(pitch, 'step') || 'B',
          octave: num(pitch, 'octave', 4),
          type: text(el, 'type') || 'quarter',
          dots: el.getElementsByTagName('dot').length,
          accidental: ACCIDENTALS[text(el, 'accidental')] ?? null,
          beam: beam?.textContent?.trim() ?? null,
        });
      } else if (el.nodeName === 'backup') {
        pos -= num(el, 'duration', 0);
      } else if (el.nodeName === 'forward') {
        pos += num(el, 'duration', 0);
        end = Math.max(end, pos);
      } else if (el.nodeName === 'barline') {
        const repeat = child(el, 'repeat')?.getAttribute('direction');
        if (repeat === 'forward') repeatStart = true;
        if (repeat === 'backward') repeatEnd = true;
        const ending = child(el, 'ending');
        if (ending) {
          const n = Math.round(Number(ending.getAttribute('number')?.split(/[ ,]/)[0]));
          const type = ending.getAttribute('type');
          if (type === 'start' && n >= 1 && n <= MAX_VOLTA) volta = n;
          if (type === 'stop' || type === 'discontinue') stopVolta = true;
        }
      }
    }
    measures.push({ length: Math.max(end, timeLength, 1), notes, time: timeHere, key, repeatStart, repeatEnd, volta });
    if (stopVolta) volta = null;
  }
  return { title, measures, staves, bassOnly: staves === 1 && firstClef === 'F' };
}

/** The place of a pitch: steps above the bottom line of its stave (each step is half a space). */
function staveStep(step: string, octave: number, clef: 'G' | 'F'): number {
  const index = 'CDEFGAB'.indexOf(step) + 7 * octave;
  return index - (clef === 'G' ? 30 : 18);   // E4 and G2 are on the bottom lines
}

function headKind(type: string, dots: number): NoteKind {
  const empty = type === 'whole' || type === 'half' || type === 'breve';
  return empty ? (dots ? 'dottedEmpty' : 'empty') : dots ? 'dotted' : 'filled';
}

const BEAMS: Record<string, number> = { eighth: 1, '16th': 2, '32nd': 3, '64th': 3 };
const RESTS: Record<string, RestKind> = { quarter: 'quarter', eighth: 'eighth', '16th': 'sixteenth', '32nd': 'sixteenth', '64th': 'sixteenth', half: 'half' };

/** A note, or the notes of a chord, at one time in one voice of one stave. */
interface Event {
  x: number;
  ys: number[];
  type: string;
  dots: number;
  beam: string | null;
  middle: number;
}

/** The stem of an event: where it joins the lowest or highest head, and its tip. */
function stemFor(e: Event, up: boolean): { x: number; join: number; tip: number } {
  const kind = headKind(e.type, e.dots);
  const base = up ? Math.max(...e.ys) : Math.min(...e.ys);
  const far = up ? Math.min(...e.ys) : Math.max(...e.ys);
  const j = joint(findHead(noteStrokes(kind, e.x, base)[0])!, up);
  const farJoin = joint(findHead(noteStrokes(kind, e.x, far)[0])!, up).y;
  return { x: j.x, join: j.y, tip: up ? farJoin - STEM_LENGTH : farJoin + STEM_LENGTH };
}

/** Draws the note events of one stave and voice: stems, flags and beams. */
function drawEvents(events: Event[], out: Stroke[]): void {
  let i = 0;
  while (i < events.length) {
    const e = events[i];
    // A beamed group runs from "begin" to "end".
    let group = [e];
    if (e.beam === 'begin') {
      let k = i + 1;
      while (k < events.length && events[k].beam !== 'end' && events[k].beam !== null) k++;
      if (k < events.length && events[k].beam === 'end') group = events.slice(i, k + 1);
    }
    i += group.length;
    if (group[0].type === 'whole' || group[0].type === 'breve') continue;
    const mean = group.flatMap(g => g.ys).reduce((a, b, _, all) => a + b / all.length, 0);
    const up = mean > group[0].middle;
    const stems = group.map(g => stemFor(g, up));

    if (group.length === 1) {
      const st = stems[0];
      out.push({ width: STEM_WIDTH, points: [st.x, st.join, st.x, st.tip] });
      const flags = Math.min(BEAMS[e.type] ?? 0, 2);
      for (let k = 0; k < flags; k++) out.push(flagStroke(up, st.x, st.tip, k));
      continue;
    }

    // The beam runs straight from the first tip to the last, moved out so no stem is too short.
    const first = stems[0];
    const last = stems[stems.length - 1];
    const lineAt = (x: number, shift: number) => first.tip + ((last.tip - first.tip) * (x - first.x)) / (last.x - first.x || 1) + shift;
    let shift = 0;
    for (const st of stems) {
      const need = up ? st.join - MIN_STEM - lineAt(st.x, 0) : st.join + MIN_STEM - lineAt(st.x, 0);
      shift = up ? Math.min(shift, need) : Math.max(shift, need);
    }
    for (const st of stems) out.push({ width: STEM_WIDTH, points: [st.x, st.join, st.x, lineAt(st.x, shift)] });
    const count = Math.min(...group.map(g => BEAMS[g.type] ?? 1));
    const inset = BEAM_WIDTH / 2 - STEM_WIDTH / 2;
    const toHeads = up ? 1 : -1;
    for (let k = 0; k < count; k++) {
      const off = toHeads * (BEAM_WIDTH / 2 + k * BEAM_STEP);
      out.push({ width: BEAM_WIDTH, points: [first.x + inset, lineAt(first.x, shift) + off, last.x - inset, lineAt(last.x, shift) + off] });
    }
  }
}

function drawMeasure(score: Score, pageIndex: number, sys: SystemLayout, bar: number, m: XMeasure, bassOnly: boolean, out: Stroke[]): void {
  const b = sys.bars[bar];
  const left = b.x0 + 2.4 + 1.3;
  const width = b.x1 - b.x0 - 2.4 - 1.3 - 3.5;
  const xAt = (onset: number) => left + (onset / m.length) * width;
  const staveOf = (staff: number) => sys.staves[Math.min(bassOnly ? 1 : staff, sys.staves.length - 1)];

  // Rests first.
  for (const n of m.notes.filter(n => n.rest)) {
    const st = staveOf(n.staff);
    const middle = st.top + 2 * S;
    if (n.measureRest || n.type === 'whole') {
      const x = n.measureRest ? (b.x0 + b.x1) / 2 : xAt(n.onset);
      out.push(...restStrokes('half', x, st.top + 1.5 * S));   // a whole rest hangs from the fourth line
    } else {
      // A half rest sits on the middle line; the others are centered on it.
      out.push(...restStrokes(RESTS[n.type] ?? 'quarter', xAt(n.onset), middle));
    }
  }

  // Notes: heads, ledger lines and accidentals, grouped into events per stave and voice.
  const byVoice = new Map<string, Event[]>();
  for (const n of m.notes.filter(n => !n.rest)) {
    const st = staveOf(n.staff);
    const y = st.top + 4 * S - (staveStep(n.step, n.octave, st.clef) * S) / 2;
    const x = xAt(n.onset);
    out.push(...noteStrokes(headKind(n.type, n.dots), x, y));
    for (const l of ledgerLines(score, pageIndex, x, y)) {
      if (!out.some(o => o.width === l.width && o.points.every((v, i) => Math.abs(v - l.points[i]) < 1e-6))) out.push(l);
    }
    if (n.accidental) out.push(...signStrokes(n.accidental, x - (n.accidental === 'flat' ? 3.2 : 2.9), y));
    const voiceKey = `${bassOnly ? 1 : n.staff}/${n.voice}`;
    const events = byVoice.get(voiceKey) ?? [];
    const last = events[events.length - 1];
    if (n.chord && last && Math.abs(last.x - x) < 1e-6) last.ys.push(y);
    else events.push({ x, ys: [y], type: n.type, dots: n.dots, beam: n.beam, middle: st.top + 2 * S });
    byVoice.set(voiceKey, events);
  }
  for (const events of byVoice.values()) drawEvents(events, out);
}

/** A score made from the text of a MusicXML file. name: the file's name, for a piece without a title. */
export function readMusicXml(xml: string, name: string): Score {
  const { title, measures, staves, bassOnly } = parse(xml);
  const scoreName = title || name.replace(/\.(musicxml|mxl|xml)$/i, '') || 'Imported score';
  const score = createScore(scoreName, staves >= 2 || bassOnly ? 'piano' : 'single', BARS_PER_LINE);
  if (measures.length === 0) return score;

  let pageIndex = 0;
  let line = 0;
  let lastTime: string | null = null;
  for (let start = 0; start < measures.length; start += BARS_PER_LINE) {
    if (line >= layout(score, pageIndex).systems.length) {
      score.pages.push({ strokes: [] });
      pageIndex++;
      line = 0;
    }
    const group = measures.slice(start, start + BARS_PER_LINE);
    const first = group[0];
    const options: LineOptions = {};
    if (group.length < BARS_PER_LINE) options.bars = group.length;
    if (first.key) options.key = first.key;
    const time = group.find(m => m.time)?.time ?? null;
    if (time && time !== lastTime) options.time = time;
    if (time) lastTime = time;
    options.bar = group.map((m): BarOptions => ({
      ...(m.repeatStart ? { repeatStart: true } : {}),
      ...(m.repeatEnd ? { repeatEnd: true } : {}),
      ...(m.volta ? { volta: m.volta } : {}),
    }));
    const page = score.pages[pageIndex];
    const lines = page.lines ?? [];
    while (lines.length < line) lines.push(null);
    lines[line] = options;
    page.lines = lines;

    const sys = layout(score, pageIndex).systems[line];
    group.forEach((m, bar) => drawMeasure(score, pageIndex, sys, bar, m, bassOnly, page.strokes));
    line++;
  }
  return score;
}
