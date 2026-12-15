import { PAGE_H, PAGE_W, type PdfStaff, type Score, type Stroke } from './model';
import { clamp } from './util';

/** Distance between two stave lines, mm. */
export const STAVE_SPACE = 2;
export const STAVE_HEIGHT = 4 * STAVE_SPACE;

export type ClefType = 'G' | 'F';
/** space: the gap between the lines; a staff found on a PDF has its own, a score's is STAVE_SPACE. */
export type StaveLayout = { top: number; clef: ClefType; space?: number };
const spaceOf = (stave: StaveLayout) => stave.space ?? STAVE_SPACE;
export type BarLayout = { x0: number; x1: number; repeatStart: boolean; repeatEnd: boolean; volta: number | null };
export type SystemLayout = {
  x0: number;
  x1: number;
  top: number;
  bottom: number;
  staves: StaveLayout[];
  /** x of each bar line. The last one is at x1. */
  barXs: number[];
  /** Where the first bar starts: after the clef and the time signature. */
  firstBarX: number;
  bars: BarLayout[];
  /** The time signature at the start of the line, for example "3/4", or null. */
  time: string | null;
  /** The key signature: sharps (positive) or flats (negative), 0 for none. */
  key: number;
  piano: boolean;
};
/** A line of text to draw. x is its middle, or its left end when align is 'left'. y is its baseline. */
export type TextLayout = {
  text: string;
  x: number;
  y: number;
  size: number;
  maxWidth: number;
  bold: boolean;
  align?: 'center' | 'left';
  /** The colour and font, when they are not the ones of the title. */
  color?: string;
  font?: string;
};
export type PageLayout = { title: TextLayout | null; systems: SystemLayout[]; pageNumber: TextLayout };

/** Width that the clef takes at the start of a line. The first bar is wider by this much. */
const CLEF_WIDTH = 11;
/** Width of a time signature after the clef. */
export const TIME_WIDTH = 6;
/** Room for each sharp or flat of a key signature, which comes between the clef and the time signature. */
export const KEY_STEP = 2.2;
export const keyWidth = (key: number) => (key ? Math.abs(key) * KEY_STEP + 1 : 0);
/** Where a key signature starts: just after the clef. */
export const KEY_OFFSET = CLEF_WIDTH - 0.5;

/**
 * Where the staves, bar lines, clefs and texts of one page go. The score file does not
 * store these: they follow from the score settings.
 */
export function layout(score: Score, pageIndex: number): PageLayout {
  // A PDF page has its own music: no title or page number of ours, and as staves the
  // staffs found on it, while the music tools are on.
  if (score.pdf) {
    const staffs = score.pdf.tools === false ? [] : (score.pages[pageIndex]?.staves ?? []);
    return { title: null, systems: staffs.map(pdfSystem), pageNumber: { text: '', x: 0, y: 0, size: 0, maxWidth: 0, bold: false } };
  }
  const piano = score.arrangement === 'piano';
  const x0 = piano ? 20 : 15;
  const x1 = PAGE_W - 13;
  const top = pageIndex === 0 ? 46 : 26;
  const bottomLimit = PAGE_H - 22;
  const systemHeight = piano ? STAVE_HEIGHT * 2 + 7 * STAVE_SPACE : STAVE_HEIGHT;
  const minPitch = systemHeight + (piano ? 19 : 17);
  const available = bottomLimit - top;
  const count = Math.max(1, Math.floor((available - systemHeight) / minPitch) + 1);
  // Spread the systems over the page, but not so far that they look lost.
  const pitch = count > 1 ? Math.min((available - systemHeight) / (count - 1), minPitch * 1.2) : 0;

  const systems: SystemLayout[] = [];
  for (let i = 0; i < count; i++) {
    const t = top + i * pitch;
    const staves: StaveLayout[] = piano
      ? [{ top: t, clef: 'G' }, { top: t + systemHeight - STAVE_HEIGHT, clef: 'F' }]
      : [{ top: t, clef: 'G' }];
    const options = score.pages[pageIndex]?.lines?.[i] ?? {};
    const barCount = options.bars ?? score.barsPerLine;
    const time = options.time ?? null;
    const key = options.key ?? 0;
    const firstBarX = x0 + CLEF_WIDTH + keyWidth(key) + (time ? TIME_WIDTH : 0);
    const barWidth = (x1 - firstBarX) / barCount;
    const barXs: number[] = [];
    const bars: BarLayout[] = [];
    for (let b = 0; b < barCount; b++) {
      const o = options.bar?.[b] ?? {};
      bars.push({ x0: firstBarX + barWidth * b, x1: firstBarX + barWidth * (b + 1), repeatStart: !!o.repeatStart, repeatEnd: !!o.repeatEnd, volta: o.volta ?? null });
      barXs.push(firstBarX + barWidth * (b + 1));
    }
    systems.push({ x0, x1, top: t, bottom: t + systemHeight, staves, barXs, firstBarX, bars, time, key, piano });
  }

  return {
    title: pageIndex === 0
      ? { text: score.name, x: PAGE_W / 2, y: 25, size: 7, maxWidth: PAGE_W - 30, bold: true }
      : null,
    systems,
    pageNumber: { text: String(pageIndex + 1), x: PAGE_W / 2, y: PAGE_H - 9, size: 3, maxWidth: 30, bold: false },
  };
}

/**
 * True when the page point (x, y) is on the score title. The width of the text is an
 * estimate, because the layout has no font to measure with.
 */
export function inTitleBox(score: Score, pageIndex: number, x: number, y: number): boolean {
  const { title } = layout(score, pageIndex);
  if (!title) return false;
  const halfWidth = clamp(title.text.length * title.size * 0.55, 30, title.maxWidth) / 2;
  return Math.abs(x - title.x) <= halfWidth && y >= title.y - title.size * 1.3 && y <= title.y + title.size * 0.5;
}

/** A staff found on a PDF page, as a line of one stave. It has no bars, clef or options of ours. */
function pdfSystem(st: PdfStaff): SystemLayout {
  return {
    x0: st.x0,
    x1: st.x1,
    top: st.top,
    bottom: st.top + 4 * st.space,
    staves: [{ top: st.top, clef: 'G', space: st.space }],
    barXs: [st.x1],
    firstBarX: st.x0,
    bars: [],
    time: null,
    key: 0,
    piano: false,
  };
}

/** Notes snap above and below a stave as far as four ledger lines. */
const SNAP_LEDGERS = 4;

/** The stave whose center is nearest to y, if y is near it (on it, or out to the ledger lines). */
export function nearestStave(score: Score, pageIndex: number, y: number): StaveLayout | null {
  let best: StaveLayout | null = null;
  let bestCenter = Infinity;
  for (const system of layout(score, pageIndex).systems) {
    for (const stave of system.staves) {
      const space = spaceOf(stave);
      const reach = SNAP_LEDGERS * space;
      const outside = Math.max(stave.top - reach - y, y - (stave.top + 4 * space + reach), 0);
      if (outside > space) continue;
      const center = Math.abs(y - (stave.top + 2 * space));
      if (center < bestCenter) {
        bestCenter = center;
        best = stave;
      }
    }
  }
  return best;
}

/**
 * The nearest line or space position (a multiple of half a stave space) of the stave
 * nearest to y, so a note sits exactly on its pitch. A point that is far from every
 * stave stays where it is.
 */
export function snapToStave(score: Score, pageIndex: number, y: number): number {
  const stave = nearestStave(score, pageIndex, y);
  if (!stave) return y;
  const half = spaceOf(stave) / 2;
  return stave.top + Math.round((y - stave.top) / half) * half;
}

/** A ledger line is a little thicker than a stave line and sticks out on both sides of the head. */
const LEDGER_WIDTH = 0.22;
const LEDGER_HALF = 0.62 * STAVE_SPACE + 0.4 * STAVE_SPACE;

/** A ledger line as the app places it. */
export function isLedgerLine(s: Stroke): boolean {
  const p = s.points;
  return s.width === LEDGER_WIDTH && p.length === 4 && Math.abs(p[1] - p[3]) < 0.02 && Math.abs(p[2] - p[0] - 2 * LEDGER_HALF) < 0.04;
}

/**
 * The ledger lines for a note head at (x, y) above or below its stave: one at each line
 * position from the stave out to the note. They are ordinary strokes.
 */
export function ledgerLines(score: Score, pageIndex: number, x: number, y: number): Stroke[] {
  const stave = nearestStave(score, pageIndex, y);
  if (!stave) return [];
  const space = spaceOf(stave);
  const bottom = stave.top + 4 * space;
  const out: Stroke[] = [];
  const line = (ly: number) => out.push({ width: LEDGER_WIDTH, points: [x - LEDGER_HALF, ly, x + LEDGER_HALF, ly] });
  // A small allowance, so a note exactly on a line position gets its line.
  for (let ly = stave.top - space; ly >= y - 0.01; ly -= space) line(ly);
  for (let ly = bottom + space; ly <= y + 0.01; ly += space) line(ly);
  return out;
}
