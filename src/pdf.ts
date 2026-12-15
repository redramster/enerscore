import { jsPDF } from 'jspdf';
import type { TextLayout } from './layout';
import { PAGE_H, PAGE_W, type Score } from './model';
import { drawPage, STAFF_COLOR, TITLE_FONT, type DrawContext, type TextPainter } from './render';

export type Paper = 'a4' | 'letter';
const PAPER_SIZE: Record<Paper, [number, number]> = { a4: [PAGE_W, PAGE_H], letter: [215.9, 279.4] };

/** How the A4 score page maps to the paper, in mm: x' = ox + x * s. */
export type PageTransform = { s: number; ox: number; oy: number; width: number; height: number };

export function pageTransform(paper: Paper): PageTransform {
  const [width, height] = PAPER_SIZE[paper];
  const s = Math.min(width / PAGE_W, height / PAGE_H, 1);
  return { s, ox: (width - PAGE_W * s) / 2, oy: (height - PAGE_H * s) / 2, width, height };
}

/** A drawing context that applies a PageTransform and passes the calls on. */
function transformed(c: DrawContext, { s, ox, oy }: PageTransform): DrawContext {
  const X = (x: number) => ox + x * s;
  const Y = (y: number) => oy + y * s;
  return {
    beginPath: () => c.beginPath(),
    closePath: () => c.closePath(),
    moveTo: (x, y) => c.moveTo(X(x), Y(y)),
    lineTo: (x, y) => c.lineTo(X(x), Y(y)),
    quadraticCurveTo: (a, b, x, y) => c.quadraticCurveTo(X(a), Y(b), X(x), Y(y)),
    bezierCurveTo: (a, b, d, e, x, y) => c.bezierCurveTo(X(a), Y(b), X(d), Y(e), X(x), Y(y)),
    arc: (x, y, r, a0, a1, ccw) => c.arc(X(x), Y(y), r * s, a0, a1, ccw),
    stroke: () => c.stroke(),
    fill: () => c.fill(),
    get lineWidth() { return c.lineWidth / s; },
    set lineWidth(v: number) { c.lineWidth = v * s; },
    get strokeStyle() { return c.strokeStyle; },
    set strokeStyle(v: unknown) { c.strokeStyle = v; },
    get fillStyle() { return c.fillStyle; },
    set fillStyle(v: unknown) { c.fillStyle = v; },
    get lineCap() { return c.lineCap; },
    set lineCap(v: unknown) { c.lineCap = v; },
    get lineJoin() { return c.lineJoin; },
    set lineJoin(v: unknown) { c.lineJoin = v; },
  };
}

export type TextPainterFactory = (doc: jsPDF, t: PageTransform) => TextPainter;

/** Text in a standard PDF font. It covers Latin letters only. */
export const plainText: TextPainterFactory = (doc, { s, ox, oy }) => t => {
  doc.setFont(t.font ? 'helvetica' : 'times', t.bold ? 'bold' : 'normal');
  doc.setTextColor(t.color ?? STAFF_COLOR);
  let size = t.size * s;                           // mm
  const mmToPt = 72 / 25.4;
  doc.setFontSize(size * mmToPt);
  const width = doc.getTextWidth(t.text);
  if (width > t.maxWidth * s) {
    size *= (t.maxWidth * s) / width;
    doc.setFontSize(size * mmToPt);
  }
  doc.text(t.text, ox + t.x * s, oy + t.y * s, { align: t.align ?? 'center' });
};

/**
 * Text as a picture that the browser draws. The standard PDF fonts have Latin letters
 * only, and a score name can be in any script and direction, so the browser draws the
 * text with its own fonts and the PDF holds the result. Needs a DOM.
 */
export const browserText: TextPainterFactory = (doc, { s, ox, oy }) => (t: TextLayout) => {
  const PX_PER_MM = 16;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const font = (size: number) => `${t.bold ? '600 ' : ''}${(size * PX_PER_MM).toFixed(2)}px ${t.font ?? TITLE_FONT}`;
  ctx.font = font(t.size);
  let size = t.size;
  const natural = ctx.measureText(t.text).width / PX_PER_MM;
  if (natural > t.maxWidth) size *= t.maxWidth / natural;
  ctx.font = font(size);
  const m = ctx.measureText(t.text);
  // Room above and below the baseline for accents and descenders, mm.
  const ascent = size * 1.1;
  const descent = size * 0.45;
  const width = m.width / PX_PER_MM + size * 0.4;
  canvas.width = Math.ceil(width * PX_PER_MM);
  canvas.height = Math.ceil((ascent + descent) * PX_PER_MM);
  ctx.font = font(size);                             // a resized canvas forgets its font
  ctx.fillStyle = t.color ?? STAFF_COLOR;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(t.text, canvas.width / 2, ascent * PX_PER_MM);
  // The picture has room of size * 0.2 at each side of the text.
  const left = t.align === 'left' ? t.x - size * 0.2 : t.x - width / 2;
  doc.addImage(canvas, 'PNG', ox + left * s, oy + (t.y - ascent) * s, width * s, (ascent + descent) * s, undefined, 'FAST');
};

/** A picture of an imported PDF page (a JPEG data URL) and where it sits on the A4 page, mm. */
export type Background = { jpeg: string; box: { x: number; y: number; w: number; h: number } };

/**
 * One PDF page per score page. A4 is drawn one to one. Letter scales the A4 page to fit.
 * backgrounds[i], for a score made from a PDF, is a picture of its page i, drawn under the ink.
 */
export function buildPdf(
  score: Score,
  paper: Paper,
  options: { text?: TextPainterFactory; compress?: boolean; backgrounds?: (Background | null)[] } = {},
): jsPDF {
  const t = pageTransform(paper);
  const doc = new jsPDF({ unit: 'mm', format: [t.width, t.height], orientation: 'portrait', compress: options.compress ?? true });
  doc.setProperties({ title: score.name });
  const text = (options.text ?? browserText)(doc, t);
  score.pages.forEach((_, i) => {
    if (i > 0) doc.addPage([t.width, t.height], 'portrait');
    const bg = options.backgrounds?.[i];
    if (bg) doc.addImage(bg.jpeg, 'JPEG', t.ox + bg.box.x * t.s, t.oy + bg.box.y * t.s, bg.box.w * t.s, bg.box.h * t.s, undefined, 'FAST');
    drawPage(transformed(doc.context2d as unknown as DrawContext, t), score, i, text);
  });
  return doc;
}
