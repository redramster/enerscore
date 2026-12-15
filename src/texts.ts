/**
 * Typed text on a page, placed with the text tool. A text is real text, not strokes, so
 * it can be in any script, Hebrew included. Sizes and positions are page units (mm).
 */
import type { PageText } from './model';

/** The font sizes that the text tool offers: Small, Medium and Large. */
export const TEXT_SIZES = [3.5, 5, 7.5] as const;
export const DEFAULT_TEXT_SIZE_INDEX = 1;
/** The height of a line, as a multiple of the font size. The field on screen uses the same value. */
export const TEXT_LINE = 1.25;
/** The baseline of a line below the top of its line, as a multiple of the font size. */
export const TEXT_BASELINE = 0.92;
export const TEXT_FONT = "'Source Sans 3', 'Noto Sans Hebrew', -apple-system, 'Segoe UI', Roboto, Arial, sans-serif";
const MAX_LENGTH = 2000;
/** A tap this close to a text (mm) is on it. */
const HIT_MARGIN = 1.5;

/** The width of one line of text at font size 1. */
export type Measure = (line: string) => number;

export const textLines = (t: PageText): string[] => t.text.split('\n');

export function textBox(t: PageText, measure: Measure): { x0: number; y0: number; x1: number; y1: number } {
  const lines = textLines(t);
  const width = Math.max(...lines.map(measure)) * t.size;
  return { x0: t.x, y0: t.y, x1: t.x + width, y1: t.y + lines.length * TEXT_LINE * t.size };
}

/** The index of the text at (x, y), or null. A text drawn later is on top, so it is found first. */
export function textAt(texts: readonly PageText[] | undefined, x: number, y: number, measure: Measure): number | null {
  for (let i = (texts?.length ?? 0) - 1; i >= 0; i--) {
    const b = textBox(texts![i], measure);
    if (x >= b.x0 - HIT_MARGIN && x <= b.x1 + HIT_MARGIN && y >= b.y0 - HIT_MARGIN && y <= b.y1 + HIT_MARGIN) return i;
  }
  return null;
}

/** The typed text as it is kept: Unix line ends, and no spaces or empty lines before or after it. */
export function cleanText(text: string): string {
  return text.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').trim().slice(0, MAX_LENGTH);
}

/**
 * The texts of a page with one text put in. at: its place in the list, or null for a new
 * text at the end. A text with no letters is taken out.
 */
export function putText(texts: readonly PageText[], at: number | null, item: PageText): PageText[] {
  const out = texts.slice();
  const keep = cleanText(item.text) !== '';
  const clean = { ...item, text: cleanText(item.text) };
  if (at === null) {
    if (keep) out.push(clean);
  } else if (keep) {
    out.splice(at, 0, clean);
  }
  return out;
}

export function moveText(texts: readonly PageText[], at: number, dx: number, dy: number): PageText[] {
  return texts.map((t, i) => (i === at ? { ...t, x: t.x + dx, y: t.y + dy } : t));
}
