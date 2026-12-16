/**
 * Reads a handwritten letter A to G (capital, or small but for b) from one or more strokes, with
 * the $P point-cloud recognizer (Vatavu, Anthony and Wobbrock, 2012). It compares the
 * strokes, as a cloud of points, with templates: the chord font's letters and letters
 * drawn by hand in the app. Stroke order and direction do not matter.
 */
import type { Root } from './chords';
import { glyphPaths } from './glyphs';
import drawn from './letters.drawn.json';
import type { Stroke } from './model';

type CP = { x: number; y: number; id: number };
const N = 32;

function resample(points: CP[], n: number): CP[] {
  let length = 0;
  for (let i = 1; i < points.length; i++) if (points[i].id === points[i - 1].id) length += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  const step = length / (n - 1);
  if (step === 0) return Array.from({ length: n }, () => ({ ...points[0] }));
  const pts = points.map(p => ({ ...p }));
  const out: CP[] = [{ ...pts[0] }];
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    if (pts[i].id !== pts[i - 1].id) continue;
    const d = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    if (acc + d >= step && d > 0) {
      const t = (step - acc) / d;
      const q = { x: pts[i - 1].x + t * (pts[i].x - pts[i - 1].x), y: pts[i - 1].y + t * (pts[i].y - pts[i - 1].y), id: pts[i].id };
      out.push(q);
      pts.splice(i, 0, q);
      acc = 0;
    } else {
      acc += d;
    }
  }
  while (out.length < n) out.push({ ...pts[pts.length - 1] });
  return out.slice(0, n);
}

/** Scales to a unit box (keeping the proportions) and moves the center to 0. */
function normalize(points: CP[]): CP[] {
  const pts = resample(points, N);
  const xs = pts.map(p => p.x);
  const ys = pts.map(p => p.y);
  const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) || 1;
  const cx = pts.reduce((s, p) => s + p.x, 0) / N;
  const cy = pts.reduce((s, p) => s + p.y, 0) / N;
  return pts.map(p => ({ x: (p.x - cx) / size, y: (p.y - cy) / size, id: p.id }));
}

function cloudDistance(a: CP[], b: CP[], start: number): number {
  const used = new Array<boolean>(N).fill(false);
  let sum = 0;
  let i = start;
  do {
    let best = -1;
    let min = Infinity;
    for (let j = 0; j < N; j++) {
      if (used[j]) continue;
      const d = Math.hypot(a[i].x - b[j].x, a[i].y - b[j].y);
      if (d < min) {
        min = d;
        best = j;
      }
    }
    used[best] = true;
    sum += (1 - ((i - start + N) % N) / N) * min;
    i = (i + 1) % N;
  } while (i !== start);
  return sum;
}

function match(a: CP[], b: CP[]): number {
  const step = Math.floor(Math.pow(N, 0.5));
  let min = Infinity;
  for (let i = 0; i < N; i += step) min = Math.min(min, cloudDistance(a, b, i), cloudDistance(b, a, i));
  return min;
}

function cloud(paths: number[][]): CP[] {
  const out: CP[] = [];
  paths.forEach((p, id) => {
    for (let i = 0; i < p.length; i += 2) out.push({ x: p[i], y: p[i + 1], id });
  });
  return out;
}

interface Template {
  /** The glyph whose box tells where the baseline is: a capital, or a small letter. */
  glyph: string;
  points: CP[];
}

/** No small b: a "b" is a flat, so it is never read as the chord B. */
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'a', 'c', 'd', 'e', 'f', 'g'];

const fontTemplate = (ch: string): Template => ({ glyph: ch, points: normalize(cloud(glyphPaths(ch).map(path => path.flat()))) });

export const TEMPLATES: Template[] = [
  ...LETTERS.map(fontTemplate),
  ...(drawn as { char: string; strokes: number[][] }[]).map(d => ({ glyph: d.char, points: normalize(cloud(d.strokes)) })),
];

/** Above this distance a letter is not read. Tuned on the letters drawn in the app. */
export const MAX_DISTANCE = 3;

export interface ReadLetter {
  root: Root;
  /** Where the typed chord goes: the left edge and the baseline of the written letter. */
  x: number;
  baseline: number;
  distance: number;
}

/**
 * The vertical extent of a letter in glyph units, to find the baseline of a written
 * letter: capitals and b, d, f from the cap height, other small letters from 0.45; the
 * baseline at 1, except for the tail of a g.
 */
function glyphSpan(ch: string): [number, number] {
  const top = ch === ch.toUpperCase() || 'bdf'.includes(ch) ? 0 : 0.45;
  const bottom = ch === 'g' ? Math.max(...glyphPaths('g').flat().map(p => p[1])) : 1;
  return [top, bottom];
}

/** The letter that the strokes spell, or null. `templates` is for tests. */
export function readLetter(strokes: Stroke[], templates = TEMPLATES): ReadLetter | null {
  const all = strokes.flatMap(s => s.points);
  if (all.length < 8) return null;
  const xs = all.filter((_, i) => i % 2 === 0);
  const ys = all.filter((_, i) => i % 2 === 1);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const h = Math.max(...ys) - top;
  const w = Math.max(...xs) - left;
  if (Math.max(w, h) < 1.5 || Math.max(w, h) > 30) return null;
  // A letter has a few lines. A scribble has far more ink than its box, and a point
  // cloud of it matches any letter.
  let ink = 0;
  for (const s of strokes) for (let i = 2; i < s.points.length; i += 2) ink += Math.hypot(s.points[i] - s.points[i - 2], s.points[i + 1] - s.points[i - 1]);
  if (ink > 6 * (w + h)) return null;

  const pts = normalize(cloud(strokes.map(s => s.points)));
  // Strokes that look most like a "b" are a flat, not a letter.
  const flat = match(pts, FLAT.points);
  let best: Template | null = null;
  let distance = Infinity;
  for (const t of templates) {
    const d = match(pts, t.points);
    if (d < distance) {
      distance = d;
      best = t;
    }
  }
  if (!best || distance > MAX_DISTANCE || flat < distance) return null;
  const [g0, g1] = glyphSpan(best.glyph);
  return { root: best.glyph.toUpperCase() as Root, x: left, baseline: top + ((1 - g0) / (g1 - g0)) * h, distance };
}

const FLAT = fontTemplate('b');
const MINOR = fontTemplate('m');

/**
 * The mark that the strokes look like beside a chord: a "b" (a flat) or a small "m"
 * (minor), when it fits better than any letter A to G. Null for anything else.
 */
export function readMark(strokes: Stroke[], templates = TEMPLATES): 'flat' | 'minor' | null {
  const all = strokes.flatMap(s => s.points);
  if (all.length < 8) return null;
  const pts = normalize(cloud(strokes.map(s => s.points)));
  const flat = match(pts, FLAT.points);
  const minor = match(pts, MINOR.points);
  const best = Math.min(flat, minor);
  if (best > MAX_DISTANCE || templates.some(t => match(pts, t.points) <= best)) return null;
  return flat <= minor ? 'flat' : 'minor';
}
