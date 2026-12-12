import { clamp } from './util';

/** All coordinates are page units: millimetres on an A4 page, origin at the top left. */
export const PAGE_W = 210;
export const PAGE_H = 297;

export const PEN_WIDTHS = [0.35, 0.6, 1.0] as const;
export const DEFAULT_PEN_WIDTH = PEN_WIDTHS[1];
export const MIN_BARS = 1;
export const MAX_BARS = 16;
export const DEFAULT_BARS = 4;

export type Arrangement = 'single' | 'piano';
/** points: x0, y0, x1, y1, ... */
export type Stroke = { width: number; points: number[] };
export type Page = { strokes: Stroke[] };
export type Score = {
  version: 1;
  name: string;
  arrangement: Arrangement;
  barsPerLine: number;
  pages: Page[];
};

export function createScore(name: string, arrangement: Arrangement = 'single', barsPerLine = DEFAULT_BARS): Score {
  return { version: 1, name, arrangement, barsPerLine, pages: [{ strokes: [] }] };
}

const round = (v: number) => Math.round(v * 100) / 100;

export function serializeScore(score: Score): string {
  return JSON.stringify({
    version: 1,
    name: score.name,
    arrangement: score.arrangement,
    barsPerLine: score.barsPerLine,
    pages: score.pages.map(p => ({ strokes: p.strokes.map(s => ({ width: s.width, points: s.points.map(round) })) })),
  });
}

function isValidPoints(points: unknown): points is number[] {
  return Array.isArray(points) && points.length >= 2 && points.length % 2 === 0 && points.every(Number.isFinite);
}

/** Reads a score file. Throws an Error with a message for the user when the text is not a score. */
export function parseScore(text: string): Score {
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('This is not a score file.');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data) || data.version !== 1) {
    throw new Error('This is not a score file (version 1).');
  }
  if (typeof data.name !== 'string' || !data.name.trim()) throw new Error('The score has no name.');
  if (!Array.isArray(data.pages) || data.pages.length === 0) throw new Error('The score has no pages.');

  const bars = Math.round(Number(data.barsPerLine));
  return {
    version: 1,
    name: data.name,
    arrangement: data.arrangement === 'piano' ? 'piano' : 'single',
    barsPerLine: clamp(Number.isFinite(bars) ? bars : DEFAULT_BARS, MIN_BARS, MAX_BARS),
    pages: data.pages.map((p: any): Page => ({
      strokes: (p && Array.isArray(p.strokes) ? p.strokes : [])
        .filter((s: any) => s && isValidPoints(s.points))
        .map((s: any): Stroke => ({ width: Number(s.width) > 0 ? Number(s.width) : DEFAULT_PEN_WIDTH, points: s.points.slice() })),
    })),
  };
}

export function fileName(score: Score, extension = 'score.json'): string {
  return `${score.name.replace(/[\\/:*?"<>|]+/g, '_').trim()}.${extension}`;
}
