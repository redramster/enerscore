import { PAGE_H, PAGE_W, type Score, type Stroke } from './model';
import { clamp } from './util';

/** Distance between two stave lines, mm. */
export const STAVE_SPACE = 2;
export const STAVE_HEIGHT = 4 * STAVE_SPACE;

export type ClefType = 'G' | 'F';
export type StaveLayout = { top: number; clef: ClefType };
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
export type TextLayout = { text: string; x: number; y: number; size: number; maxWidth: number; bold: boolean };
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
  // A PDF page has its own music: no staves, title or page number of ours.
  if (score.pdf) return { title: null, systems: [], pageNumber: { text: '', x: 0, y: 0, size: 0, maxWidth: 0, bold: false } };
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

/** Notes snap above and below a stave as far as four ledger lines. */
const SNAP_REACH = 4 * STAVE_SPACE;

/** The stave whose center is nearest to y, if y is near it (on it, or out to the ledger lines). */
export function nearestStave(score: Score, pageIndex: number, y: number): StaveLayout | null {
  let best: StaveLayout | null = null;
  let bestCenter = Infinity;
  for (const system of layout(score, pageIndex).systems) {
    for (const stave of system.staves) {
      const outside = Math.max(stave.top - SNAP_REACH - y, y - (stave.top + STAVE_HEIGHT + SNAP_REACH), 0);
      if (outside > STAVE_SPACE) continue;
      const center = Math.abs(y - (stave.top + STAVE_HEIGHT / 2));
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
  return stave.top + Math.round((y - stave.top) / (STAVE_SPACE / 2)) * (STAVE_SPACE / 2);
}

/** A ledger line is a little thicker than a stave line and sticks out on both sides of the head. */
const LEDGER_WIDTH = 0.22;
const LEDGER_HALF = 0.62 * STAVE_SPACE + 0.4 * STAVE_SPACE;

/**
 * The ledger lines for a note head at (x, y) above or below its stave: one at each line
 * position from the stave out to the note. They are ordinary strokes.
 */
export function ledgerLines(score: Score, pageIndex: number, x: number, y: number): Stroke[] {
  const stave = nearestStave(score, pageIndex, y);
  if (!stave) return [];
  const bottom = stave.top + STAVE_HEIGHT;
  const out: Stroke[] = [];
  const line = (ly: number) => out.push({ width: LEDGER_WIDTH, points: [x - LEDGER_HALF, ly, x + LEDGER_HALF, ly] });
  // A small allowance, so a note exactly on a line position gets its line.
  for (let ly = stave.top - STAVE_SPACE; ly >= y - 0.01; ly -= STAVE_SPACE) line(ly);
  for (let ly = bottom + STAVE_SPACE; ly <= y + 0.01; ly += STAVE_SPACE) line(ly);
  return out;
}
