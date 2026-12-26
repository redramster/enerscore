/** Notes for tests, placed the way a tap or an import places them. */
import { beamAcross } from './beams';
import { ledgerLines, STAVE_HEIGHT, STAVE_SPACE as S } from './layout';
import type { Score, Stroke } from './model';
import { noteStrokes } from './notes';
import { signStrokes, type SignKind } from './signs';

/** The y of a step on a stave: 0 is the bottom line, each step is half a space up. */
export const yAt = (top: number, step: number) => top + STAVE_HEIGHT - (step * S) / 2;

/** A note the way a tap or an import places it: the head, its ledger lines and an optional sign. */
export function note(score: Score, x: number, y: number, sign?: SignKind): Stroke[] {
  const out = [...noteStrokes('filled', x, y), ...ledgerLines(score, 0, x, y)];
  if (sign) out.push(...signStrokes(sign, x - (sign === 'flat' ? 3.2 : 2.9), y));
  return out;
}

/** The beam that a line drawn from stem tip to stem tip becomes, or null. */
export function beamDrawn(line: Stroke, strokes: Stroke[]): Stroke | null {
  return beamAcross(line, strokes, true)?.at(-1) ?? null;
}
