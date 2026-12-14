/**
 * Placed signs and rests: finds the one under a tap and changes it to the next kind.
 * A sign goes flat, sharp, natural, and back. A rest goes quarter, eighth, sixteenth,
 * half, and back.
 * They are found by their exact shape, so the file format stays plain strokes.
 */
import { STAVE_SPACE as S } from './layout';
import type { Stroke } from './model';
import { restStrokes } from './rests';
import { signStrokes } from './signs';

export type SymbolKind = 'sharp' | 'flat' | 'natural' | 'quarter' | 'eighth' | 'sixteenth' | 'half';

const SHAPES: Record<SymbolKind, (x: number, y: number) => Stroke[]> = {
  sharp: (x, y) => signStrokes('sharp', x, y),
  flat: (x, y) => signStrokes('flat', x, y),
  natural: (x, y) => signStrokes('natural', x, y),
  quarter: (x, y) => restStrokes('quarter', x, y),
  eighth: (x, y) => restStrokes('eighth', x, y),
  sixteenth: (x, y) => restStrokes('sixteenth', x, y),
  half: (x, y) => restStrokes('half', x, y),
};
const KINDS = Object.keys(SHAPES) as SymbolKind[];
const NEXT: Record<SymbolKind, SymbolKind> = {
  flat: 'sharp',
  sharp: 'natural',
  natural: 'flat',
  quarter: 'eighth',
  eighth: 'sixteenth',
  sixteenth: 'half',
  half: 'quarter',
};
/** A flat is placed by its stem, a sharp and a natural by their center, so a change to or from a flat moves the anchor. */
const SHIFT: Partial<Record<SymbolKind, number>> = { flat: 0.35 * S, natural: -0.35 * S };

/** The score file keeps points to 0.01 mm. */
const SAME = 0.02;
const MARGIN = 0.3;
const round = (v: number) => Math.round(v * 100) / 100;

export interface PlacedSymbol {
  kind: SymbolKind;
  x: number;
  y: number;
  /** The place of its strokes in the page's stroke list. */
  start: number;
  count: number;
}

/** The symbol of this kind whose first stroke is strokes[i], or null. */
function matchAt(strokes: Stroke[], i: number, kind: SymbolKind): PlacedSymbol | null {
  const model = SHAPES[kind](0, 0);
  const first = strokes[i];
  if (first.width !== model[0].width || first.points.length !== model[0].points.length) return null;
  const x = round(first.points[0] - model[0].points[0]);
  const y = round(first.points[1] - model[0].points[1]);
  const shape = SHAPES[kind](x, y);
  if (i + shape.length > strokes.length) return null;
  for (let k = 0; k < shape.length; k++) {
    const s = strokes[i + k];
    if (s.width !== shape[k].width || s.points.length !== shape[k].points.length) return null;
    for (let j = 0; j < s.points.length; j++) if (Math.abs(s.points[j] - shape[k].points[j]) > SAME) return null;
  }
  return { kind, x, y, start: i, count: shape.length };
}

/** Every placed sign and rest on a page (or only the given kinds), in stroke order. */
export function placedSymbols(strokes: Stroke[], kinds: readonly SymbolKind[] = KINDS): PlacedSymbol[] {
  const out: PlacedSymbol[] = [];
  for (let i = 0; i < strokes.length; i++) {
    for (const kind of kinds) {
      const s = matchAt(strokes, i, kind);
      if (!s) continue;
      out.push(s);
      i += s.count - 1;
      break;
    }
  }
  return out;
}

/** Every placed ♯, ♭ and ♮ on a page. */
export const placedSigns = (strokes: Stroke[]) => placedSymbols(strokes, ['sharp', 'flat', 'natural']);

/** The placed sign or rest under a tap, or null. When two are under it, the closer center wins. */
export function findSymbolAt(strokes: Stroke[], tx: number, ty: number): PlacedSymbol | null {
  let best: { s: PlacedSymbol; d: number } | null = null;
  for (let i = 0; i < strokes.length; i++) {
    for (const kind of KINDS) {
      const s = matchAt(strokes, i, kind);
      if (!s) continue;
      let left = Infinity;
      let right = -Infinity;
      let top = Infinity;
      let bottom = -Infinity;
      for (const st of strokes.slice(i, i + s.count)) {
        const h = st.width / 2 + MARGIN;
        for (let j = 0; j < st.points.length; j += 2) {
          left = Math.min(left, st.points[j] - h);
          right = Math.max(right, st.points[j] + h);
          top = Math.min(top, st.points[j + 1] - h);
          bottom = Math.max(bottom, st.points[j + 1] + h);
        }
      }
      if (tx < left || tx > right || ty < top || ty > bottom) continue;
      const d = Math.hypot(tx - (left + right) / 2, ty - (top + bottom) / 2);
      if (!best || d < best.d) best = { s, d };
    }
  }
  return best?.s ?? null;
}

/** The page's strokes with the symbol changed to the next kind, in the same place in the list. */
export function changeSymbol(strokes: Stroke[], s: PlacedSymbol): Stroke[] {
  const next = NEXT[s.kind];
  const result = strokes.slice();
  result.splice(s.start, s.count, ...SHAPES[next](round(s.x + (SHIFT[s.kind] ?? 0)), s.y));
  return result;
}
