import { arcFor } from './arcs';
import { beamFor } from './beams';
import type { Command } from './history';
import { snapToStave } from './layout';
import type { Score, Stroke } from './model';
import { recognizeRest, restStrokes } from './rests';
import { recognizeSign, signStrokes } from './signs';
import { stemFor } from './stems';

/**
 * What a finished pen stroke adds to the page. On a score, the first shape the stroke
 * matches replaces it (lines that join notes come first). On a PDF the music is the
 * PDF's own, so every stroke stays as drawn.
 */
export function penStroke(score: Score, page: number, drawn: Stroke): Command {
  if (score.pdf) return { type: 'addStroke', page, stroke: drawn };
  const pageStrokes = score.pages[page].strokes;
  const line = stemFor(drawn, pageStrokes) ?? beamFor(drawn, pageStrokes);
  const arc = line ? null : arcFor(drawn, pageStrokes);
  const sign = line || arc ? null : recognizeSign(drawn);
  const rest = line || arc || sign ? null : recognizeRest(drawn);
  // A flat or sharp sits on its pitch, like a note.
  const shape = arc ?? (sign ? signStrokes(sign.kind, sign.x, snapToStave(score, page, sign.y)) : rest ? restStrokes('quarter', rest.x, rest.y) : null);
  return shape ? { type: 'addStrokes', page, strokes: shape } : { type: 'addStroke', page, stroke: line ?? drawn };
}

/** A pen tap on a PDF: a dot as wide as the pen, where a score would get a note head. */
export function penDot(page: number, x: number, y: number, width: number): Command {
  return { type: 'addStroke', page, stroke: { width, points: [x, y] } };
}
