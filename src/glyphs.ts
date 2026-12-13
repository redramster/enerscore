/**
 * A small single-line font for chord names: the letters, numbers and signs that a chord
 * name needs. Each glyph is a list of lines in a box one unit tall: y 0 is the cap
 * height and y 1 the baseline. Small letters start at y 0.45. Text made with it is
 * ordinary strokes.
 */
import type { Stroke } from './model';

type P = [number, number];
interface Glyph {
  adv: number;
  paths: P[][];
}

const rad = (d: number) => (d * Math.PI) / 180;

/** Points on an ellipse from angle a0 to a1 (degrees, y down: 90 is the bottom). */
function arc(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n = 12): P[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = rad(a0 + ((a1 - a0) * i) / n);
    return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)] as P;
  });
}

const X = 0.45;   // the top of a small letter
const bowl = (cx: number) => arc(cx, 0.725, 0.24, 0.275, 0, 360, 16);

const GLYPHS: Record<string, Glyph> = {
  A: { adv: 0.78, paths: [[[0, 1], [0.35, 0], [0.7, 1]], [[0.13, 0.64], [0.57, 0.64]]] },
  B: { adv: 0.76, paths: [[[0, 1], [0, 0], [0.34, 0], ...arc(0.34, 0.24, 0.26, 0.24, -90, 90), [0, 0.48]], [[0, 0.48], [0.38, 0.48], ...arc(0.38, 0.74, 0.28, 0.26, -90, 90), [0, 1]]] },
  C: { adv: 0.84, paths: [arc(0.42, 0.5, 0.42, 0.5, -40, -320, 20)] },
  D: { adv: 0.82, paths: [[[0, 0], [0, 1]], [[0, 0], [0.25, 0], ...arc(0.25, 0.5, 0.47, 0.5, -90, 90, 16), [0, 1]]] },
  E: { adv: 0.68, paths: [[[0.6, 0], [0, 0], [0, 1], [0.6, 1]], [[0, 0.5], [0.5, 0.5]]] },
  F: { adv: 0.64, paths: [[[0.6, 0], [0, 0], [0, 1]], [[0, 0.5], [0.5, 0.5]]] },
  G: { adv: 0.92, paths: [[...arc(0.44, 0.5, 0.44, 0.5, -40, -320, 20), [0.86, 0.56], [0.52, 0.56]]] },

  a: { adv: 0.6, paths: [bowl(0.24), [[0.48, X], [0.48, 1]]] },
  b: { adv: 0.6, paths: [[[0, 0], [0, 1]], arc(0.24, 0.725, 0.24, 0.275, 180, 540, 16)] },
  c: { adv: 0.56, paths: [arc(0.26, 0.725, 0.26, 0.275, -40, -320, 16)] },
  d: { adv: 0.6, paths: [bowl(0.24), [[0.48, 0], [0.48, 1]]] },
  e: { adv: 0.58, paths: [[[0.02, 0.73], [0.52, 0.73], ...arc(0.27, 0.725, 0.26, 0.275, 0, -310, 16)]] },
  f: { adv: 0.42, paths: [[...arc(0.32, 0.18, 0.18, 0.18, -10, -180, 8), [0.14, 1]], [[0, X], [0.34, X]]] },
  g: { adv: 0.6, paths: [bowl(0.24), [[0.48, X], [0.48, 1.15], ...arc(0.25, 1.15, 0.23, 0.2, 0, 150, 8)]] },
  i: { adv: 0.24, paths: [[[0.06, X], [0.06, 1]], [[0.06, 0.28]]] },
  j: { adv: 0.32, paths: [[[0.2, X], [0.2, 1.12], ...arc(0.06, 1.12, 0.14, 0.16, 0, 150, 6)], [[0.2, 0.28]]] },
  l: { adv: 0.22, paths: [[[0.06, 0], [0.06, 1]]] },
  n: { adv: 0.52, paths: [[[0, 1], [0, X]], [[0, 0.62], ...arc(0.2, 0.62, 0.2, 0.17, 180, 360, 8), [0.4, 1]]] },
  o: { adv: 0.56, paths: [bowl(0.24)] },
  t: { adv: 0.42, paths: [[[0.16, 0.15], [0.16, 1], [0.36, 1]], [[0, X], [0.36, X]]] },
  m: { adv: 0.86, paths: [[[0, 1], [0, X]], [[0, 0.62], ...arc(0.18, 0.62, 0.18, 0.17, 180, 360, 8), [0.36, 1]], [[0.36, 0.62], ...arc(0.54, 0.62, 0.18, 0.17, 180, 360, 8), [0.72, 1]]] },
  s: { adv: 0.5, paths: [[[0.42, 0.52], [0.32, 0.46], [0.12, 0.46], [0.02, 0.55], [0.06, 0.67], [0.36, 0.77], [0.44, 0.88], [0.36, 0.99], [0.12, 1], [0, 0.93]]] },
  u: { adv: 0.56, paths: [[[0, X], [0, 0.8], ...arc(0.21, 0.8, 0.21, 0.2, 180, 0, 8)], [[0.42, X], [0.42, 1]]] },

  '1': { adv: 0.42, paths: [[[0.04, 0.2], [0.26, 0], [0.26, 1]]] },
  '2': { adv: 0.62, paths: [[...arc(0.27, 0.28, 0.26, 0.28, 190, 370, 10), [0, 1], [0.56, 1]]] },
  '3': { adv: 0.6, paths: [[...arc(0.26, 0.25, 0.25, 0.25, 200, 450, 10), ...arc(0.27, 0.75, 0.28, 0.25, -90, 160, 10)]] },
  '4': { adv: 0.64, paths: [[[0.42, 1], [0.42, 0], [0, 0.7], [0.58, 0.7]]] },
  '5': { adv: 0.62, paths: [[[0.5, 0], [0.08, 0], [0.04, 0.46], ...arc(0.27, 0.7, 0.28, 0.3, -125, 150, 12)]] },
  '6': { adv: 0.62, paths: [[...arc(0.32, 0.6, 0.3, 0.6, -70, -180, 8), ...arc(0.28, 0.73, 0.26, 0.27, 180, 540, 16)]] },
  '7': { adv: 0.58, paths: [[[0, 0], [0.52, 0], [0.18, 1]]] },
  '8': { adv: 0.62, paths: [arc(0.28, 0.25, 0.22, 0.25, 90, 450, 14), arc(0.28, 0.75, 0.27, 0.25, -90, 270, 14)] },
  '.': { adv: 0.22, paths: [[[0.06, 0.96]]] },
  '9': { adv: 0.62, paths: [[...arc(0.26, 0.28, 0.26, 0.28, 0, 360, 16), [0.5, 0.6], [0.36, 1]]] },
  '♭': { adv: 0.42, paths: [[[0, 0], [0, 1]], [[0, 0.62], [0.18, 0.5], [0.32, 0.55], [0.32, 0.7], [0, 1]]] },
  '♯': { adv: 0.56, paths: [[[0.14, 0.06], [0.14, 1]], [[0.34, 0], [0.34, 0.94]], [[0, 0.42], [0.48, 0.32]], [[0, 0.76], [0.48, 0.66]]] },
  '/': { adv: 0.46, paths: [[[0.4, 0], [0, 1]]] },
  '+': { adv: 0.62, paths: [[[0.3, 0.35], [0.3, 0.85]], [[0.05, 0.6], [0.55, 0.6]]] },
  '-': { adv: 0.52, paths: [[[0.05, 0.6], [0.45, 0.6]]] },
  '°': { adv: 0.36, paths: [arc(0.16, 0.2, 0.14, 0.14, 0, 360, 10)] },
  'ø': { adv: 0.42, paths: [arc(0.18, 0.22, 0.15, 0.15, 0, 360, 10), [[0, 0.42], [0.36, 0.02]]] },
  'Δ': { adv: 0.5, paths: [[[0.02, 0.45], [0.22, 0], [0.42, 0.45], [0.02, 0.45]]] },
  '(': { adv: 0.34, paths: [arc(0.32, 0.5, 0.26, 0.56, -115, -245, 8)] },
  ')': { adv: 0.34, paths: [arc(0.02, 0.5, 0.26, 0.56, -65, 65, 8)] },
};

/** Extra space between glyphs, in the same units. */
const TRACK = 0.08;

export function hasGlyph(ch: string): boolean {
  return ch in GLYPHS;
}

/** Every character the font has. */
export const GLYPH_CHARS = Object.keys(GLYPHS);

/** The lines of one glyph, in glyph units. Used to make templates for handwriting. */
export function glyphPaths(ch: string): P[][] {
  return GLYPHS[ch].paths;
}

/** The width of a text, in units of its size. */
export function textWidth(text: string): number {
  return [...text].reduce((w, ch) => w + GLYPHS[ch].adv + TRACK, 0);
}

/** Points along a path, with extra points on long straight parts so the smoothing keeps corners. */
function dense(path: P[]): P[] {
  const out: P[] = [];
  for (let i = 0; i < path.length - 1; i++) {
    const [x1, y1] = path[i];
    const [x2, y2] = path[i + 1];
    const k = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 0.25));
    for (let j = 0; j < k; j++) out.push([x1 + ((x2 - x1) * j) / k, y1 + ((y2 - y1) * j) / k]);
  }
  out.push(path[path.length - 1]);
  return out;
}

/**
 * The strokes of a text whose left edge is at x and whose baseline is at y. `size` is
 * the cap height in mm, `width` the line width.
 */
export function textStrokes(text: string, x: number, y: number, size: number, width: number): Stroke[] {
  const out: Stroke[] = [];
  let cursor = 0;
  for (const ch of text) {
    const g = GLYPHS[ch];
    for (const path of g.paths) {
      const points: number[] = [];
      for (const [gx, gy] of dense(path)) points.push(x + (cursor + gx) * size, y - (1 - gy) * size);
      out.push({ width, points });
    }
    cursor += g.adv + TRACK;
  }
  return out;
}
