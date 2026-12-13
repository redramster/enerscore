/**
 * Turns a straight, nearly vertical line drawn from a note head into a clean stem.
 * Like the heads, a stem is an ordinary stroke, so nothing else needs to know about it.
 * Sizes are page units (mm).
 */
import { STAVE_SPACE } from './layout';
import type { Stroke } from './model';
import { EMPTY_WIDTH, FILLED_WIDTH, head, SAMPLES } from './notes';

/** The printed standard: three and a half stave spaces. */
export const STEM_LENGTH = 3.5 * STAVE_SPACE;
const STEM_WIDTH = 0.3;

const MIN_LENGTH = 1.5 * STAVE_SPACE;
const MAX_LENGTH = 6 * STAVE_SPACE;
const MAX_SLANT = Math.tan((20 * Math.PI) / 180);
/** How far a hand-drawn line can bend and still count as straight. */
const MAX_BEND = 0.35 * STAVE_SPACE;
/** A longer line may bend a little more. */
const BEND_SHARE = 0.08;
/** How far the end of the line can be from the side of the head. */
const MAX_GAP = 1.2 * STAVE_SPACE;

export interface Head {
  x: number;
  y: number;
  stroke: Stroke;
}

/**
 * The center of a head that a tap placed, or null. Only an exact copy of a placed head
 * counts, so a hand-drawn circle never gets a stem attached to it.
 */
export function findHead(s: Stroke): Head | null {
  if ((s.width !== FILLED_WIDTH && s.width !== EMPTY_WIDTH) || s.points.length !== (SAMPLES + 2) * 2) return null;
  let x = 0;
  let y = 0;
  for (let i = 0; i < SAMPLES; i++) {
    x += s.points[2 * i];
    y += s.points[2 * i + 1];
  }
  x /= SAMPLES;
  y /= SAMPLES;
  const copy = head(x, y, s.width).points;
  for (let i = 0; i < copy.length; i++) if (Math.abs(copy[i] - s.points[i]) > 1e-6) return null;
  return { x, y, stroke: s };
}

/** Where a stem joins the head: the outer edge on the right for an up stem, on the left for a down stem. */
function joint(h: Head, up: boolean): { x: number; y: number } {
  const p = h.stroke.points;
  let best = 0;
  for (let i = 1; i < SAMPLES; i++) if (up ? p[2 * i] > p[2 * best] : p[2 * i] < p[2 * best]) best = i;
  const inset = h.stroke.width / 2 - STEM_WIDTH / 2;
  return { x: p[2 * best] + (up ? inset : -inset), y: p[2 * best + 1] };
}

function isStraight(s: Stroke, length: number): boolean {
  const p = s.points;
  const [x1, y1] = [p[0], p[1]];
  const [x2, y2] = [p[p.length - 2], p[p.length - 1]];
  const limit = Math.max(MAX_BEND, BEND_SHARE * length);
  for (let i = 0; i < p.length; i += 2) {
    const d = Math.abs((x2 - x1) * (y1 - p[i + 1]) - (x1 - p[i]) * (y2 - y1)) / length;
    if (d > limit) return false;
  }
  return true;
}

/**
 * The stem that a drawn line stands for, or null to keep the line as drawn. The line must
 * be straight, nearly vertical, and start at the side of a head on the page. It goes up
 * from the right side of the head or down from the left side, as in print.
 */
export function stemFor(line: Stroke, pageStrokes: Stroke[]): Stroke | null {
  const p = line.points;
  if (p.length < 4) return null;
  const a = { x: p[0], y: p[1] };
  const b = { x: p[p.length - 2], y: p[p.length - 1] };
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (length < MIN_LENGTH || length > MAX_LENGTH) return null;
  if (Math.abs(b.x - a.x) > MAX_SLANT * Math.abs(b.y - a.y)) return null;
  if (!isStraight(line, length)) return null;
  const [top, bottom] = a.y < b.y ? [a, b] : [b, a];

  let best: { gap: number; x: number; y: number; up: boolean } | null = null;
  for (const s of pageStrokes) {
    const h = findHead(s);
    if (!h) continue;
    for (const up of [true, false]) {
      const j = joint(h, up);
      const end = up ? bottom : top;
      const gap = Math.hypot(end.x - j.x, end.y - j.y);
      if (gap <= MAX_GAP && (!best || gap < best.gap)) best = { gap, x: j.x, y: j.y, up };
    }
  }
  if (!best) return null;
  return { width: STEM_WIDTH, points: [best.x, best.y, best.x, best.up ? best.y - STEM_LENGTH : best.y + STEM_LENGTH] };
}
