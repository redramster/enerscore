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
/** The time signatures that a line can start with. */
export const TIME_SIGNATURES = ['2/4', '3/4', '4/4', '5/4', '6/8', '12/8', '2/2'] as const;
export const MAX_VOLTA = 3;

/** A bar of a line: a start repeat at its left, an end repeat at its right, and a volta (1st, 2nd ending) over it. */
export type BarOptions = { repeatStart?: boolean; repeatEnd?: boolean; volta?: number };
/**
 * Options of one line (system) of a page. A missing option uses the score setting or none.
 * key: the key signature as a count of sharps (1 to 7) or flats (-1 to -7).
 */
export type LineOptions = { bars?: number; time?: string; key?: number; bar?: BarOptions[] };
/** A five-line staff found on a PDF page, in page units: its top line, the gap between its lines, and its ends. */
export type PdfStaff = { top: number; space: number; x0: number; x1: number };
/** A text typed on the page: the top left of its first line, its font size, and its lines. */
export type PageText = { x: number; y: number; size: number; text: string };
/**
 * lines[i] holds the options of line i of the page. staves: on a PDF page, the staffs
 * found on it; missing until the page is first looked at, empty when it has none.
 * texts: the typed texts, in the order they are drawn.
 */
export type Page = { strokes: Stroke[]; lines?: (LineOptions | null)[]; staves?: PdfStaff[]; texts?: PageText[] };
export type Score = {
  version: 1;
  name: string;
  arrangement: Arrangement;
  barsPerLine: number;
  pages: Page[];
  /**
   * An imported PDF: page i of the score shows page i + 1 of the PDF under the ink, and
   * there are no staves. file: the id of the PDF in the browser's file store.
   */
  pdf?: { file: string; /** false: the music tools are off, and the pen draws plain ink. */ tools?: false };
};

export function createScore(name: string, arrangement: Arrangement = 'single', barsPerLine = DEFAULT_BARS): Score {
  return { version: 1, name, arrangement, barsPerLine, pages: [{ strokes: [] }] };
}

/** A score for an imported PDF with this many pages, and no ink yet. */
export function createPdfScore(name: string, file: string, pageCount: number): Score {
  return { ...createScore(name), pages: Array.from({ length: pageCount }, () => ({ strokes: [] })), pdf: { file } };
}

const round = (v: number) => Math.round(v * 100) / 100;

/**
 * The score as a file. pdfData: for a score made from a PDF, the PDF itself, so the file
 * holds everything (base64 in pdf.data). The browser's copy keeps only a reference.
 */
export function serializeScore(score: Score, pdfData?: Uint8Array): string {
  return JSON.stringify({
    version: 1,
    name: score.name,
    arrangement: score.arrangement,
    barsPerLine: score.barsPerLine,
    pages: score.pages.map(p => {
      const lines = cleanLines(p.lines);
      const strokes = p.strokes.map(s => ({ width: s.width, points: s.points.map(round) }));
      const staves = p.staves?.map(st => ({ top: round(st.top), space: round(st.space), x0: round(st.x0), x1: round(st.x1) }));
      const texts = p.texts?.length ? p.texts.map(t => ({ x: round(t.x), y: round(t.y), size: t.size, text: t.text })) : undefined;
      return { strokes, ...(lines ? { lines } : {}), ...(staves ? { staves } : {}), ...(texts ? { texts } : {}) };
    }),
    ...(score.pdf
      ? { pdf: { file: score.pdf.file, ...(score.pdf.tools === false ? { tools: false as const } : {}), ...(pdfData ? { data: toBase64(pdfData) } : {}) } }
      : {}),
  });
}

/** Reads a score file and the PDF it carries, if any. */
export function parseScoreFile(text: string): { score: Score; pdfData: Uint8Array | null } {
  const score = parseScore(text);
  let pdfData: Uint8Array | null = null;
  if (score.pdf) {
    const data = JSON.parse(text).pdf?.data;
    if (typeof data === 'string') {
      try {
        pdfData = fromBase64(data);
      } catch {
        throw new Error('The PDF in this score file is damaged.');
      }
    }
  }
  return { score, pdfData };
}

function toBase64(bytes: Uint8Array): string {
  let text = '';
  const CHUNK = 0x8000;   // String.fromCharCode takes a limited number of arguments
  for (let i = 0; i < bytes.length; i += CHUNK) text += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(text);
}

function fromBase64(data: string): Uint8Array {
  const text = atob(data);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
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
    pages: data.pages.map((p: any): Page => {
      const strokes = (p && Array.isArray(p.strokes) ? p.strokes : [])
        .filter((s: any) => s && isValidPoints(s.points))
        .map((s: any): Stroke => ({ width: Number(s.width) > 0 ? Number(s.width) : DEFAULT_PEN_WIDTH, points: s.points.slice() }));
      const lines = cleanLines(p && Array.isArray(p.lines) ? p.lines.map(readLine) : undefined);
      const staves = Array.isArray(p?.staves) ? p.staves.filter(isStaff).map((st: PdfStaff) => ({ top: st.top, space: st.space, x0: st.x0, x1: st.x1 })) : undefined;
      const texts = Array.isArray(p?.texts) ? p.texts.filter(isText).map((t: PageText) => ({ x: t.x, y: t.y, size: t.size, text: t.text })) : [];
      return { strokes, ...(lines ? { lines } : {}), ...(staves ? { staves } : {}), ...(texts.length ? { texts } : {}) };
    }),
    ...(typeof data.pdf?.file === 'string' && data.pdf.file
      ? { pdf: { file: data.pdf.file, ...(data.pdf.tools === false ? { tools: false as const } : {}) } }
      : {}),
  };
}

function isText(t: any): t is PageText {
  return !!t && [t.x, t.y, t.size].every(Number.isFinite) && t.size > 0 && typeof t.text === 'string' && t.text.trim() !== '';
}

function isStaff(s: any): s is PdfStaff {
  return !!s && [s.top, s.space, s.x0, s.x1].every(Number.isFinite) && s.space > 0 && s.x1 > s.x0;
}

export function fileName(score: Score, extension = 'score.json'): string {
  return `${score.name.replace(/[\\/:*?"<>|]+/g, '_').trim()}.${extension}`;
}

/** Checks one line's options from a file. Anything unknown is left out. */
function readLine(l: any): LineOptions | null {
  if (!l || typeof l !== 'object') return null;
  const out: LineOptions = {};
  const bars = Math.round(Number(l.bars));
  if (Number.isFinite(bars) && bars >= MIN_BARS && bars <= MAX_BARS) out.bars = bars;
  if ((TIME_SIGNATURES as readonly string[]).includes(l.time)) out.time = l.time;
  const key = Math.round(Number(l.key));
  if (Number.isFinite(key) && key !== 0 && Math.abs(key) <= 7) out.key = key;
  if (Array.isArray(l.bar)) {
    out.bar = l.bar.map((b: any): BarOptions => {
      const o: BarOptions = {};
      if (b?.repeatStart === true) o.repeatStart = true;
      if (b?.repeatEnd === true) o.repeatEnd = true;
      const v = Math.round(Number(b?.volta));
      if (Number.isFinite(v) && v >= 1 && v <= MAX_VOLTA) o.volta = v;
      return o;
    });
  }
  return out;
}

/** Leaves out empty options, so a score without line options stays as it was. */
export function cleanLine(l: LineOptions | null | undefined): LineOptions | null {
  if (!l) return null;
  const out: LineOptions = {};
  if (l.bars !== undefined) out.bars = l.bars;
  if (l.time) out.time = l.time;
  if (l.key) out.key = l.key;
  const bar = (l.bar ?? []).map(b => ({ ...(b.repeatStart ? { repeatStart: true } : {}), ...(b.repeatEnd ? { repeatEnd: true } : {}), ...(b.volta ? { volta: b.volta } : {}) }));
  while (bar.length && Object.keys(bar[bar.length - 1]).length === 0) bar.pop();
  if (bar.length) out.bar = bar;
  return Object.keys(out).length ? out : null;
}

function cleanLines(lines: (LineOptions | null)[] | undefined): (LineOptions | null)[] | undefined {
  if (!lines) return undefined;
  const out = lines.map(cleanLine);
  while (out.length && out[out.length - 1] === null) out.pop();
  return out.length ? out : undefined;
}
