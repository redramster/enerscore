import { CLEF_PATHS } from './clefs';
import { TEXT_BASELINE, TEXT_FONT, TEXT_LINE, textLines } from './texts';
import { textStrokes, textWidth } from './glyphs';
import { KEY_OFFSET, KEY_STEP, layout, STAVE_SPACE, TIME_WIDTH, type ClefType, type SystemLayout, type TextLayout } from './layout';
import { signStrokes } from './signs';
import type { Score, Stroke } from './model';

export const STAFF_COLOR = '#222';
export const INK_COLOR = '#111';
export const TITLE_FONT = "'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, serif";

/**
 * The part of the canvas 2D API that the drawing code uses. A canvas context has it,
 * and so does the jsPDF `context2d` object, so the screen and the PDF share one
 * drawing routine. Coordinates are page units (mm).
 */
export type DrawContext = Pick<
  CanvasRenderingContext2D,
  'beginPath' | 'closePath' | 'moveTo' | 'lineTo' | 'quadraticCurveTo' | 'bezierCurveTo' | 'arc' | 'stroke' | 'fill'
> & {
  lineWidth: number;
  strokeStyle: unknown;
  fillStyle: unknown;
  lineCap: unknown;
  lineJoin: unknown;
};

/**
 * Draws one text, centred on x. Text is separate from DrawContext because the screen
 * and the PDF draw it in different ways: the standard PDF fonts cover only Latin
 * letters, and a score name can be in any script.
 */
export type TextPainter = (t: TextLayout) => void;

/** A TextPainter for a canvas context. It shrinks a text that is wider than its maxWidth. */
export function canvasText(ctx: CanvasRenderingContext2D): TextPainter {
  return t => {
    const font = (size: number) => `${t.bold ? '600 ' : ''}${size.toFixed(3)}px ${t.font ?? TITLE_FONT}`;
    ctx.fillStyle = t.color ?? STAFF_COLOR;
    ctx.textAlign = t.align ?? 'center';
    ctx.textBaseline = 'alphabetic';
    // Measure at a large size: browsers round small font sizes.
    ctx.font = font(100);
    const width = (ctx.measureText(t.text).width / 100) * t.size;
    ctx.font = font(width > t.maxWidth ? (t.size * t.maxWidth) / width : t.size);
    ctx.fillText(t.text, t.x, t.y);
  };
}

/** Line of the stave that holds the clef origin, counted from the top line. */
const CLEF_LINE: Record<ClefType, number> = { G: 3, F: 1 };

function drawClef(ctx: DrawContext, type: ClefType, x: number, staveTop: number): void {
  const X = (u: number) => x + u * STAVE_SPACE;
  const baseline = staveTop + CLEF_LINE[type] * STAVE_SPACE;
  const Y = (v: number) => baseline - v * STAVE_SPACE;   // the outline has y upward
  ctx.fillStyle = STAFF_COLOR;
  ctx.beginPath();
  for (const c of CLEF_PATHS[type]) {
    if (c[0] === 'M') ctx.moveTo(X(c[1]), Y(c[2]));
    else if (c[0] === 'L') ctx.lineTo(X(c[1]), Y(c[2]));
    else if (c[0] === 'C') ctx.bezierCurveTo(X(c[1]), Y(c[2]), X(c[3]), Y(c[4]), X(c[5]), Y(c[6]));
    else if (c[0] === 'Q') ctx.quadraticCurveTo(X(c[1]), Y(c[2]), X(c[3]), Y(c[4]));
    else ctx.closePath();
  }
  ctx.fill();
}

/** The brace that joins the two staves of a piano system. Its point is at xRight - 3. */
function drawBrace(ctx: DrawContext, xRight: number, yTop: number, yBottom: number): void {
  const w = 3;
  const t = 1.5;   // thickness in the middle of each half
  const h = yBottom - yTop;
  const xl = xRight - w;
  const ym = (yTop + yBottom) / 2;
  ctx.fillStyle = STAFF_COLOR;
  ctx.beginPath();
  ctx.moveTo(xRight, yTop);
  ctx.bezierCurveTo(xl + 0.2 * w, yTop + 0.1 * h, xRight - 0.1 * w, ym - 0.12 * h, xl, ym);
  ctx.bezierCurveTo(xRight - 0.1 * w, ym + 0.12 * h, xl + 0.2 * w, yBottom - 0.1 * h, xRight, yBottom);
  ctx.bezierCurveTo(xl + 0.2 * w + t, yBottom - 0.1 * h, xRight - 0.1 * w + t, ym + 0.12 * h, xl, ym);
  ctx.bezierCurveTo(xRight - 0.1 * w + t, ym - 0.12 * h, xl + 0.2 * w + t, yTop + 0.1 * h, xRight, yTop);
  ctx.closePath();
  ctx.fill();
}

/** The printed part of a page: title, page number, staves, bar lines, braces and clefs. */
export function drawStaffLayer(ctx: DrawContext, score: Score, pageIndex: number, text: TextPainter): void {
  if (score.pdf) return;   // the PDF page is drawn under the ink instead
  const L = layout(score, pageIndex);
  if (L.title) text(L.title);
  if (score.pages.length > 1) text(L.pageNumber);

  for (const sys of L.systems) {
    ctx.strokeStyle = STAFF_COLOR;
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'miter';

    ctx.lineWidth = 0.18;
    ctx.beginPath();
    for (const st of sys.staves) {
      for (let i = 0; i < 5; i++) {
        ctx.moveTo(sys.x0, st.top + i * STAVE_SPACE);
        ctx.lineTo(sys.x1, st.top + i * STAVE_SPACE);
      }
    }
    ctx.stroke();

    // Bar lines run through the whole system, so the two piano staves share them.
    // They extend by half a stave line, so the corners are closed. A repeat takes the
    // place of the plain bar line at its side.
    ctx.lineWidth = 0.28;
    ctx.beginPath();
    const xs = sys.piano ? [sys.x0] : [];
    sys.bars.forEach((bar, k) => {
      const next = sys.bars[k + 1];
      if (!bar.repeatEnd && !next?.repeatStart) xs.push(bar.x1);
    });
    for (const x of xs) {
      ctx.moveTo(x, sys.top - 0.09);
      ctx.lineTo(x, sys.bottom + 0.09);
    }
    ctx.stroke();
    sys.bars.forEach(bar => {
      if (bar.repeatStart) drawRepeat(ctx, sys, bar.x0, 1);
      if (bar.repeatEnd) drawRepeat(ctx, sys, bar.x1, -1);
    });

    if (sys.piano) drawBrace(ctx, sys.x0 - 0.9, sys.top, sys.bottom);
    for (const st of sys.staves) drawClef(ctx, st.clef, sys.x0 + 1.6, st.top);
    if (sys.key) drawKey(ctx, sys, sys.key);
    if (sys.time) drawTime(ctx, sys, sys.time);
    drawVoltas(ctx, sys);
  }
}

/**
 * A repeat bar line at x: a thick line, a thin line and two dots in each stave.
 * side 1 opens a repeat (the dots on the right), -1 closes one (the dots on the left).
 */
function drawRepeat(ctx: DrawContext, sys: SystemLayout, x: number, side: 1 | -1): void {
  ctx.strokeStyle = STAFF_COLOR;
  ctx.fillStyle = STAFF_COLOR;
  ctx.lineCap = 'butt';
  const line = (lx: number, width: number) => {
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(lx, sys.top - 0.09);
    ctx.lineTo(lx, sys.bottom + 0.09);
    ctx.stroke();
  };
  line(x + side * 0.3, 0.6);
  line(x + side * 1.1, 0.28);
  for (const st of sys.staves) {
    for (const space of [1.5, 2.5]) {
      ctx.beginPath();
      ctx.arc(x + side * 1.9, st.top + space * STAVE_SPACE, 0.32, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** Strokes from the chord font, in the staff colour. */
function drawText(ctx: DrawContext, strokes: Stroke[]): void {
  ctx.strokeStyle = STAFF_COLOR;
  ctx.fillStyle = STAFF_COLOR;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const s of strokes) drawStroke(ctx, s);
}

/**
 * Where the sharps and flats of a key signature go, as steps above the bottom line of a
 * treble stave, in the printed order. A bass stave has them two steps lower.
 */
const SHARP_STEPS = [8, 5, 9, 6, 3, 7, 4];
const FLAT_STEPS = [4, 7, 3, 6, 2, 5, 1];

function drawKey(ctx: DrawContext, sys: SystemLayout, key: number): void {
  const steps = key > 0 ? SHARP_STEPS : FLAT_STEPS;
  for (const st of sys.staves) {
    const shift = st.clef === 'F' ? -2 : 0;
    for (let i = 0; i < Math.abs(key); i++) {
      const y = st.top + 4 * STAVE_SPACE - ((steps[i] + shift) * STAVE_SPACE) / 2;
      // A sharp is placed by its center, a flat by its stem.
      const x = sys.x0 + KEY_OFFSET + i * KEY_STEP + (key > 0 ? 1.1 : 0.4);
      drawText(ctx, signStrokes(key > 0 ? 'sharp' : 'flat', x, y));
    }
  }
}

/** The time signature after the clef: the top number fills the upper half of the stave, the bottom number the lower half. */
function drawTime(ctx: DrawContext, sys: SystemLayout, time: string): void {
  const [top, bottom] = time.split('/');
  const size = 1.85 * STAVE_SPACE;
  const cx = sys.firstBarX - TIME_WIDTH / 2;
  for (const st of sys.staves) {
    for (const [num, baseline] of [[top, st.top + 2 * STAVE_SPACE], [bottom, st.top + 4 * STAVE_SPACE]] as const) {
      drawText(ctx, textStrokes(num, cx - (textWidth(num) * size) / 2, baseline - 0.1, size, 0.75));
    }
  }
}

/**
 * Volta brackets over the top stave: one bracket over each run of bars with the same
 * number, with the number at its start. The last ending is open on the right.
 */
function drawVoltas(ctx: DrawContext, sys: SystemLayout): void {
  const y = sys.top - 5;
  let k = 0;
  while (k < sys.bars.length) {
    const n = sys.bars[k].volta;
    if (n === null) {
      k++;
      continue;
    }
    let end = k;
    while (end + 1 < sys.bars.length && sys.bars[end + 1].volta === n) end++;
    const x0 = sys.bars[k].x0 + 0.6;
    const x1 = sys.bars[end].x1 - 0.6;
    const closed = end + 1 < sys.bars.length && sys.bars[end + 1].volta !== null;
    ctx.strokeStyle = STAFF_COLOR;
    ctx.lineWidth = 0.22;
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'miter';
    ctx.beginPath();
    ctx.moveTo(x0, y + 3.2);
    ctx.lineTo(x0, y);
    ctx.lineTo(x1, y);
    if (closed) ctx.lineTo(x1, y + 3.2);
    ctx.stroke();
    drawText(ctx, textStrokes(`${n}.`, x0 + 0.9, y + 3, 2.6, 0.32));
    k = end + 1;
  }
}

export function setInkStyle(ctx: DrawContext): void {
  ctx.strokeStyle = INK_COLOR;
  ctx.fillStyle = INK_COLOR;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
}

/** A smooth curve through the points: quadratic segments between the midpoints. Call setInkStyle first. */
export function drawStroke(ctx: DrawContext, s: Stroke): void {
  const p = s.points;
  const n = p.length / 2;
  if (n === 1) {
    ctx.beginPath();
    ctx.arc(p[0], p[1], s.width / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.lineWidth = s.width;
  ctx.beginPath();
  ctx.moveTo(p[0], p[1]);
  for (let i = 1; i < n - 1; i++) {
    ctx.quadraticCurveTo(p[2 * i], p[2 * i + 1], (p[2 * i] + p[2 * i + 2]) / 2, (p[2 * i + 1] + p[2 * i + 3]) / 2);
  }
  ctx.lineTo(p[2 * n - 2], p[2 * n - 1]);
  ctx.stroke();
}

/** The hand-drawn part of a page. */
export function drawInkLayer(ctx: DrawContext, score: Score, pageIndex: number, text: TextPainter): void {
  const page = score.pages[pageIndex];
  setInkStyle(ctx);
  for (const s of page.strokes) drawStroke(ctx, s);
  for (const t of page.texts ?? []) {
    textLines(t).forEach((line, i) =>
      text({ text: line, x: t.x, y: t.y + (TEXT_BASELINE + i * TEXT_LINE) * t.size, size: t.size, maxWidth: Infinity, bold: false, align: 'left', color: INK_COLOR, font: TEXT_FONT }),
    );
  }
}

export function drawPage(ctx: DrawContext, score: Score, pageIndex: number, text: TextPainter): void {
  drawStaffLayer(ctx, score, pageIndex, text);
  drawInkLayer(ctx, score, pageIndex, text);
}
