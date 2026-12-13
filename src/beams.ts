/**
 * Turns a line drawn from the tip of one stem to the tip of another into a straight
 * beam. Like stems, a beam is an ordinary stroke. Sizes are page units (mm).
 */
import { placedStems, type Stem } from './flags';
import { STAVE_SPACE as S } from './layout';
import type { Stroke } from './model';
import { pointsOf } from './shape';
import { STEM_WIDTH } from './stems';

const BEAM_WIDTH = 0.5 * S;
/** How far each end of the drawn line may be from a stem tip. */
const REACH = 0.75 * S;
const MIN_LENGTH = 2 * S;

/** The stem whose tip is closest to p, within reach. */
function stemNear(stems: Stem[], x: number, y: number): Stem | null {
  let best: Stem | null = null;
  let bestD = REACH;
  for (const s of stems) {
    const d = Math.hypot(s.x - x, s.tipY - y);
    if (d <= bestD) {
      best = s;
      bestD = d;
    }
  }
  return best;
}

/**
 * The beam that a drawn line stands for, or null to keep the line as drawn. The line is
 * straight, no steeper than 45 degrees, and runs from one stem tip to another. The beam
 * lies inside the stems' length: below the tips of up stems, above the tips of down stems.
 */
export function beamFor(line: Stroke, pageStrokes: Stroke[]): Stroke | null {
  const pts = pointsOf(line);
  if (pts.length < 2) return null;
  const a = pts[0];
  const b = pts[pts.length - 1];
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (length < MIN_LENGTH || Math.abs(b.y - a.y) > Math.abs(b.x - a.x)) return null;
  const bend = Math.max(...pts.map(p => Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / length));
  if (bend > Math.max(0.6, 0.08 * length)) return null;

  const stems = placedStems(pageStrokes);
  const s1 = stemNear(stems, a.x, a.y);
  const s2 = stemNear(stems, b.x, b.y);
  if (!s1 || !s2 || s1.index === s2.index) return null;
  const [left, right] = s1.x <= s2.x ? [s1, s2] : [s2, s1];
  // The round ends reach the outer edges of the stems.
  const inset = BEAM_WIDTH / 2 - STEM_WIDTH / 2;
  const y = (s: Stem) => s.tipY + (s.up ? 1 : -1) * (BEAM_WIDTH / 2);
  return { width: BEAM_WIDTH, points: [left.x + inset, y(left), right.x - inset, y(right)] };
}
