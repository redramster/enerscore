import { arcFor } from './arcs';
import { beamEnds, beamFor, joinStemsToBeam, stemToBeam } from './beams';
import type { Command } from './history';
import { layout, snapToStave } from './layout';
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
  if (score.pdf && !nearStaff(score, page, ...middle(drawn))) return { type: 'addStroke', page, stroke: drawn };
  const pageStrokes = score.pages[page].strokes;
  const stem = stemFor(drawn, pageStrokes);
  if (stem) return { type: 'addStroke', page, stroke: stemToBeam(stem, pageStrokes) };
  const beam = beamFor(drawn, pageStrokes);
  if (beam) {
    // Stems between the two that end near the new beam are joined to it.
    const ends = beamEnds(beam, pageStrokes)!;
    const joined = joinStemsToBeam(pageStrokes, ...ends);
    if (joined.some((s, i) => s !== pageStrokes[i])) return { type: 'change', page, before: pageStrokes.slice(), after: [...joined, beam] };
    return { type: 'addStroke', page, stroke: beam };
  }
  const arc = arcFor(drawn, pageStrokes);
  const sign = arc ? null : recognizeSign(drawn);
  const rest = arc || sign ? null : recognizeRest(drawn);
  // A flat or sharp sits on its pitch, like a note.
  const shape = arc ?? (sign ? signStrokes(sign.kind, sign.x, snapToStave(score, page, sign.y)) : rest ? restStrokes('quarter', rest.x, rest.y) : null);
  return shape ? { type: 'addStrokes', page, strokes: shape } : { type: 'addStroke', page, stroke: drawn };
}

/**
 * On a PDF the music tools work only at a staff found on the page (with the tools on):
 * over it, or out to four ledger lines above and below it. Elsewhere the pen draws
 * plain ink, for text and marks around the music.
 */
export function nearStaff(score: Score, page: number, x: number, y: number): boolean {
  return layout(score, page).systems.some(sys => {
    const space = (sys.bottom - sys.top) / 4;
    return x >= sys.x0 - 2 * space && x <= sys.x1 + 2 * space && y >= sys.top - 5 * space && y <= sys.bottom + 5 * space;
  });
}

function middle(s: Stroke): [number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < s.points.length; i += 2) {
    x0 = Math.min(x0, s.points[i]);
    x1 = Math.max(x1, s.points[i]);
    y0 = Math.min(y0, s.points[i + 1]);
    y1 = Math.max(y1, s.points[i + 1]);
  }
  return [(x0 + x1) / 2, (y0 + y1) / 2];
}

/** A pen tap on a PDF away from its staffs: a dot as wide as the pen, where a score would get a note head. */
export function penDot(page: number, x: number, y: number, width: number): Command {
  return { type: 'addStroke', page, stroke: { width, points: [x, y] } };
}
